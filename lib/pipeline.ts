import path from 'path'
import fs from 'fs'
import { JobOptions, JobState } from '@/types'
import { jobStore } from './store'
import { getOutputDir, getTempDir } from './paths'
import { downloadAudio, downloadVideo, downloadVideoSection } from './video/downloader'
import { transcribeVideo } from './video/transcriber'
import { findViralClips, generateCaptions, planBrollMoments } from './ai/analyzer'
import { prepareBrollSegments, PreparedBrollSegment } from './video/broll'
import { renderClip } from './video/processor'

const SECTION_THRESHOLD_SECONDS = 180 // Use section slicing for videos longer than 3 minutes

async function progress(jobId: string, status: JobState['status'], pct: number, msg: string) {
  await jobStore.update(jobId, { status, progress: pct, message: msg })
  console.log(`[${jobId}] [${status}] ${pct}% — ${msg}`)
}

export async function runPipeline(jobId: string, options: JobOptions): Promise<void> {
  const tmp = path.join(getTempDir(), jobId)
  fs.mkdirSync(tmp, { recursive: true })
  const renderedPaths: string[] = []

  try {
    // 1. Fast audio + metadata download
    await progress(jobId, 'downloading', 5, 'Fetching audio & video info…')
    const audio = await downloadAudio(options.url, tmp, jobId)
    await jobStore.update(jobId, {
      videoTitle: audio.title,
      videoDuration: audio.duration,
    })

    // 2. Transcribe
    await progress(jobId, 'transcribing', 25, 'Transcribing audio…')
    const segments = await transcribeVideo(audio.filePath, tmp)
    if (segments.length === 0) {
      throw new Error('Transcription returned no segments. The video may have no speech.')
    }

    // 3. AI Analysis
    await progress(jobId, 'analyzing', 45, 'AI is scoring clips…')
    const candidates = await findViralClips(segments, options.clipDuration, audio.title)
    if (candidates.length === 0) {
      throw new Error('AI could not identify any viral clip candidates.')
    }
    await jobStore.update(jobId, { candidates })

    // 4. Prepare B-roll (parallel) + fetch video clip source(s)
    const numToRender = Math.min(options.numClips ?? 1, candidates.length)
    const selectedClips = candidates.slice(0, numToRender)
    const maxHeight = options.quality === '720p' ? 720 : 1080
    const outDir = getOutputDir()

    const brollPromise: Promise<PreparedBrollSegment[][]> = options.addBroll
      ? Promise.all(
          selectedClips.map(async (clip, idx) => {
            const moments = await planBrollMoments(clip.transcript, clip.duration)
            return prepareBrollSegments({
              moments,
              aspectRatio: options.aspectRatio,
              workDir: path.join(tmp, `broll_${idx}`),
            })
          })
        )
      : Promise.resolve(selectedClips.map(() => []))

    // Fetch video: section slices for long videos (>3m), full video once for short videos
    const useSections = audio.duration > SECTION_THRESHOLD_SECONDS
    let fullVideoPath: string | null = null
    const clipSources: Array<{ filePath: string; sourceOffset: number }> = []

    if (useSections) {
      await progress(
        jobId,
        'clipping',
        56,
        options.addBroll ? 'Downloading clip segments & preparing B-roll…' : 'Downloading selected clip segments…'
      )
      try {
        for (let i = 0; i < selectedClips.length; i++) {
          const clip = selectedClips[i]
          const sec = await downloadVideoSection(
            options.url,
            tmp,
            jobId,
            i,
            maxHeight,
            clip.startTime,
            clip.endTime
          )
          clipSources.push(sec)
        }
      } catch (secErr) {
        console.warn(`[${jobId}] Section download failed, falling back to full video:`, secErr instanceof Error ? secErr.message : String(secErr))
        clipSources.length = 0
        const full = await downloadVideo(options.url, tmp, jobId, maxHeight)
        fullVideoPath = full.filePath
      }
    } else {
      await progress(
        jobId,
        'clipping',
        56,
        options.addBroll ? 'Downloading video & preparing B-roll…' : 'Downloading video…'
      )
      const full = await downloadVideo(options.url, tmp, jobId, maxHeight)
      fullVideoPath = full.filePath
    }

    const brollPerClip = await brollPromise

    // 5. Render each clip sequentially to keep container RAM safe
    for (let i = 0; i < numToRender; i++) {
      const clip = candidates[i]
      const source = clipSources[i] ?? { filePath: fullVideoPath!, sourceOffset: 0 }
      const broll = brollPerClip[i]

      if (options.addCaptions) {
        await progress(jobId, 'captioning', 60 + Math.round((i / numToRender) * 8), `Generating captions for clip ${i + 1} of ${numToRender}…`)
      }
      const captions = options.addCaptions
        ? await generateCaptions(segments, clip.startTime, clip.endTime)
        : []

      await progress(jobId, 'rendering', 68 + Math.round((i / numToRender) * 28), `Rendering clip ${i + 1} of ${numToRender}…`)

      const clipOutFile = `${jobId}_clip${i + 1}_${options.aspectRatio.replace(':', 'x')}_${options.quality}.mp4`
      const clipOutputPath = path.join(outDir, clipOutFile)

      await renderClip({
        inputPath: source.filePath,
        outputPath: clipOutputPath,
        startTime: clip.startTime,
        endTime: clip.endTime,
        aspectRatio: options.aspectRatio,
        quality: options.quality,
        captions: options.addCaptions ? captions : undefined,
        broll: options.addBroll ? broll : undefined,
        sourceOffset: source.sourceOffset,
      })

      renderedPaths.push(clipOutputPath)
      clip.outputPath = clipOutputPath
      clip.outputUrl = `/api/outputs/${clipOutFile}`
    }

    // Atomically write final clip metadata together with 'done' status
    const best = candidates[0]
    await jobStore.update(jobId, {
      status: 'done',
      progress: 100,
      message: 'Clips ready!',
      selectedClip: best,
      candidates,
      outputPath: best.outputPath,
      outputUrl: best.outputUrl,
    })
    console.log(`[${jobId}] [done] 100% — Clips ready!`)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[${jobId}] Pipeline error:`, message)
    for (const filePath of renderedPaths) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
      } catch {
        // Non-fatal cleanup
      }
    }
    await jobStore.update(jobId, {
      status: 'error',
      progress: 0,
      message: 'An error occurred',
      error: message,
    })
  } finally {
    // Cleanup temp files
    try {
      fs.rmSync(tmp, { recursive: true, force: true })
    } catch {
      // Non-fatal
    }
  }
}
