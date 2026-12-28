import path from 'path'
import fs from 'fs'
import { JobOptions, JobState } from '@/types'
import { jobStore } from './store'
import { getOutputDir, getTempDir } from './paths'
import { downloadVideo } from './video/downloader'
import { transcribeVideo } from './video/transcriber'
import { findViralClips, generateCaptions, planBrollMoments } from './ai/analyzer'
import { prepareBrollSegments } from './video/broll'
import { renderClip } from './video/processor'

async function progress(jobId: string, status: JobState['status'], pct: number, msg: string) {
  await jobStore.update(jobId, { status, progress: pct, message: msg })
  console.log(`[${jobId}] [${status}] ${pct}% — ${msg}`)
}

export async function runPipeline(jobId: string, options: JobOptions): Promise<void> {
  const tmp = path.join(getTempDir(), jobId)
  fs.mkdirSync(tmp, { recursive: true })
  const renderedPaths: string[] = []

  try {
    // 1. Download
    await progress(jobId, 'downloading', 5, 'Downloading video…')
    const maxHeight = options.quality === '720p' ? 720 : 1080
    const downloaded = await downloadVideo(options.url, tmp, jobId, maxHeight)
    await jobStore.update(jobId, {
      videoTitle: downloaded.title,
      videoDuration: downloaded.duration,
    })

    // 2. Transcribe
    await progress(jobId, 'transcribing', 25, 'Transcribing audio…')
    const segments = await transcribeVideo(downloaded.filePath, tmp)
    if (segments.length === 0) {
      throw new Error('Transcription returned no segments. The video may have no speech.')
    }

    // 3. AI Analysis
    await progress(jobId, 'analyzing', 45, 'AI is scoring clips…')
    const candidates = await findViralClips(segments, options.clipDuration, downloaded.title)
    if (candidates.length === 0) {
      throw new Error('AI could not identify any viral clip candidates.')
    }
    await jobStore.update(jobId, { candidates })

    // 4. Captions + Render requested number of clips (options.numClips)
    const numToRender = Math.min(options.numClips ?? 1, candidates.length)
    const outDir = getOutputDir()

    for (let i = 0; i < numToRender; i++) {
      const clip = candidates[i]

      if (options.addCaptions) {
        await progress(jobId, 'captioning', 55 + Math.round((i / numToRender) * 5), `Generating captions for clip ${i + 1} of ${numToRender}…`)
      }
      const captions = options.addCaptions
        ? await generateCaptions(segments, clip.startTime, clip.endTime)
        : []

      let broll
      if (options.addBroll) {
        await progress(jobId, 'clipping', 57 + Math.round((i / numToRender) * 4), `Preparing AI B-roll for clip ${i + 1} of ${numToRender}…`)
        const moments = await planBrollMoments(clip.transcript, clip.duration)
        broll = await prepareBrollSegments({
          moments,
          aspectRatio: options.aspectRatio,
          workDir: path.join(tmp, `broll_${i}`),
        })
      }

      await progress(jobId, 'rendering', 60 + Math.round((i / numToRender) * 35), `Rendering clip ${i + 1} of ${numToRender}…`)

      const clipOutFile = `${jobId}_clip${i + 1}_${options.aspectRatio.replace(':', 'x')}_${options.quality}.mp4`
      const clipOutputPath = path.join(outDir, clipOutFile)

      await renderClip({
        inputPath: downloaded.filePath,
        outputPath: clipOutputPath,
        startTime: clip.startTime,
        endTime: clip.endTime,
        aspectRatio: options.aspectRatio,
        quality: options.quality,
        captions: options.addCaptions ? captions : undefined,
        broll,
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
