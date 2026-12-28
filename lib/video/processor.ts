import { execFile } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { AspectRatio, Quality } from '@/types'
import { resolveFFmpegPath } from './ffmpeg-bin'
import { PreparedBrollSegment } from './broll'

const execFileAsync = promisify(execFile)

function getFFmpegBin(): string {
  return resolveFFmpegPath()
}

interface VideoMetadata {
  width: number
  height: number
  duration: number
}

function parseMetadataFromFFmpegStderr(stderr: string): VideoMetadata {
  const dimMatch = stderr.match(/Video:.*?,\s*(\d{2,5})x(\d{2,5})(?:[,\s]|$)/)
  const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  const duration = durMatch
    ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
    : 0
  return {
    width: dimMatch ? Number(dimMatch[1]) : 1920,
    height: dimMatch ? Number(dimMatch[2]) : 1080,
    duration,
  }
}

export async function getVideoMetadata(filePath: string): Promise<VideoMetadata> {
  const ffprobeBin = process.env.FFPROBE_PATH ?? 'ffprobe'
  try {
    const { stdout } = await execFileAsync(
      ffprobeBin,
      [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_streams',
        '-show_format',
        filePath,
      ],
      { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 }
    )
    const data = JSON.parse(stdout)
    const videoStream = data.streams?.find((s: { codec_type: string }) => s.codec_type === 'video')
    return {
      width: videoStream?.width ?? 1920,
      height: videoStream?.height ?? 1080,
      duration: parseFloat(data.format?.duration ?? '0'),
    }
  } catch {
    const ffmpeg = getFFmpegBin()
    try {
      const { stderr } = await execFileAsync(ffmpeg, ['-i', filePath], {
        timeout: 30_000,
        maxBuffer: 10 * 1024 * 1024,
      })
      return parseMetadataFromFFmpegStderr(stderr)
    } catch (err) {
      const stderr = (err as { stderr?: string })?.stderr ?? ''
      if (stderr) return parseMetadataFromFFmpegStderr(stderr)
      return { width: 1920, height: 1080, duration: 0 }
    }
  }
}

function getOutputDimensions(
  quality: Quality,
  aspectRatio: AspectRatio
): { width: number; height: number } {
  const shortEdge = quality === '1080p' ? 1080 : 720
  const longEdge = quality === '1080p' ? 1920 : 1280

  let width: number
  let height: number

  if (aspectRatio === '9:16') {
    width = shortEdge
    height = longEdge
  } else if (aspectRatio === '1:1') {
    width = shortEdge
    height = shortEdge
  } else {
    width = longEdge
    height = shortEdge
  }

  // Ensure dimensions are divisible by 2 (H.264 requirement)
  const safeW = width % 2 === 0 ? width : width + 1
  const safeH = height % 2 === 0 ? height : height + 1
  return { width: safeW, height: safeH }
}

function buildFrameFilter(width: number, height: number): string {
  // Use true post-rotation decoded dimensions, cover target frame, center-crop, and force square pixels.
  return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`
}

interface Caption {
  start: number
  end: number
  text: string
}

function escapeFFmpegPath(filePath: string): string {
  return path
    .resolve(filePath)
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "'\\''")
}

// Split long Whisper segments into short, punchy chunks so text never overflows left/right edges.
function chunkCaptions(
  captions: Caption[],
  aspectRatio: AspectRatio
): Caption[] {
  const maxChars = aspectRatio === '9:16' ? 20 : aspectRatio === '1:1' ? 26 : 36
  const maxWords = aspectRatio === '9:16' ? 4 : 6
  const chunks: Caption[] = []

  for (const cap of captions) {
    const words = cap.text.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) continue

    const groups: string[] = []
    let current: string[] = []

    for (const word of words) {
      const candidate = [...current, word].join(' ')
      if (current.length > 0 && (candidate.length > maxChars || current.length >= maxWords)) {
        groups.push(current.join(' '))
        current = [word]
      } else {
        current.push(word)
      }
    }
    if (current.length > 0) {
      groups.push(current.join(' '))
    }

    const totalChars = groups.reduce((sum, g) => sum + g.length, 0) || 1
    const totalDur = Math.max(0.2, cap.end - cap.start)
    let cursor = cap.start

    for (let i = 0; i < groups.length; i++) {
      const g = groups[i]
      const share = i === groups.length - 1
        ? cap.end - cursor
        : (g.length / totalChars) * totalDur
      const end = Math.min(cap.end, Number((cursor + Math.max(0.15, share)).toFixed(3)))
      if (end > cursor) {
        chunks.push({ start: Number(cursor.toFixed(3)), end, text: g })
      }
      cursor = end
    }
  }

  return chunks
}

function buildCaptionFilter(
  captions: Caption[],
  videoWidth: number,
  videoHeight: number,
  aspectRatio: AspectRatio,
  workDir: string
): string {
  const fontOption = process.env.FONT_FILE
    ? `fontfile='${escapeFFmpegPath(process.env.FONT_FILE)}':`
    : ''
  const y = Math.round(videoHeight * 0.78)
  const fontSize = Math.max(
    24,
    Math.min(44, Math.round(Math.min(videoWidth * 0.052, videoHeight * 0.036)))
  )

  const chunked = chunkCaptions(captions, aspectRatio)
  const filters = chunked.map((cap, idx) => {
    const textPath = path.join(workDir, `cap_${idx}.txt`)
    fs.writeFileSync(textPath, cap.text.replace(/\r?\n/g, ' '), 'utf-8')
    return (
      `drawtext=${fontOption}` +
      `textfile='${escapeFFmpegPath(textPath)}':` +
      `expansion=none:` +
      `fontsize=${fontSize}:fontcolor=white:` +
      `borderw=2:bordercolor=black@0.9:` +
      `box=1:boxcolor=black@0.55:boxborderw=10:` +
      `x=(w-text_w)/2:y=${y}:` +
      `enable='between(t,${cap.start},${cap.end})'`
    )
  })
  return filters.join(',')
}

function buildKineticBrollFilters(
  moments: PreparedBrollSegment[],
  outWidth: number,
  outHeight: number,
  workDir: string
): string[] {
  if (moments.length === 0) return []
  const filters: string[] = []

  // Subtle punch-in zoom during B-roll windows when no stock video file is attached
  const betweenExpr = moments
    .map((m) => `between(t\\,${m.startOffset}\\,${m.endOffset})`)
    .join('+')
  filters.push(
    `crop=w='if(${betweenExpr}\\,trunc(iw*0.86/2)*2\\,iw)':` +
    `h='if(${betweenExpr}\\,trunc(ih*0.86/2)*2\\,ih)':` +
    `x='(iw-ow)/2':y='(ih-oh)/2',` +
    `scale=${outWidth}:${outHeight},setsar=1`
  )

  // Subtle top topic pill during the cutaway
  const fontOption = process.env.FONT_FILE
    ? `fontfile='${escapeFFmpegPath(process.env.FONT_FILE)}':`
    : ''
  const pillY = Math.round(outHeight * 0.1)
  const pillSize = Math.max(18, Math.min(28, Math.round(outWidth * 0.032)))

  moments.forEach((m, idx) => {
    if (!m.label) return
    const labelPath = path.join(workDir, `broll_lbl_${idx}.txt`)
    fs.writeFileSync(labelPath, m.label, 'utf-8')
    filters.push(
      `drawtext=${fontOption}` +
      `textfile='${escapeFFmpegPath(labelPath)}':` +
      `expansion=none:` +
      `fontsize=${pillSize}:fontcolor=black:` +
      `box=1:boxcolor=0xa8ff44@0.92:boxborderw=10:` +
      `x=(w-text_w)/2:y=${pillY}:` +
      `enable='between(t,${m.startOffset},${m.endOffset})'`
    )
  })

  return filters
}

export async function renderClip(params: {
  inputPath: string
  outputPath: string
  startTime: number
  endTime: number
  aspectRatio: AspectRatio
  quality: Quality
  captions?: Caption[]
  broll?: PreparedBrollSegment[]
  sourceOffset?: number
}): Promise<void> {
  const {
    inputPath,
    outputPath,
    startTime,
    endTime,
    aspectRatio,
    quality,
    captions,
    broll,
    sourceOffset = 0,
  } = params
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })

  const { width: outWidth, height: outHeight } = getOutputDimensions(quality, aspectRatio)
  const duration = Math.max(0.5, endTime - startTime)
  const seekTime = Math.max(0, Number((startTime - sourceOffset).toFixed(3)))
  const preset = quality === '1080p' ? 'faster' : 'veryfast'
  console.log(`[processor] Rendering clip: ${aspectRatio} ${quality} (${outWidth}x${outHeight}) | preset=${preset} | seek=${seekTime}s | captions=${captions?.length ?? 0} | broll=${broll?.length ?? 0}`)

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipforge-render-'))

  try {
    // Clamp overlapping captions relative to clip start
    const relativeCaptions = (captions ?? [])
      .filter((c) => c.end > startTime && c.start < endTime)
      .map((c) => ({
        start: Math.max(0, Number((c.start - startTime).toFixed(3))),
        end: Math.min(duration, Number((c.end - startTime).toFixed(3))),
        text: c.text.trim(),
      }))
      .filter((c) => c.end - c.start > 0.05 && c.text.length > 0)

    const captionFilter =
      relativeCaptions.length > 0
        ? buildCaptionFilter(relativeCaptions, outWidth, outHeight, aspectRatio, workDir)
        : ''

    const stockBroll = (broll ?? []).filter((b) => Boolean(b.videoPath && fs.existsSync(b.videoPath)))
    const kineticBroll = (broll ?? []).filter((b) => !b.videoPath || !fs.existsSync(b.videoPath))

    const ffmpeg = getFFmpegBin()

    if (stockBroll.length > 0) {
      // Multi-input filter_complex: composite stock B-roll video cutaways, keep original audio, draw captions on top
      const inputArgs: string[] = ['-ss', String(seekTime), '-i', inputPath, '-t', String(duration)]
      for (const b of stockBroll) {
        inputArgs.push('-stream_loop', '-1', '-i', b.videoPath!)
      }

      const graph: string[] = [`[0:v]${buildFrameFilter(outWidth, outHeight)}[v0]`]
      let currentLabel = 'v0'

      stockBroll.forEach((b, idx) => {
        const inputIdx = idx + 1
        const bDur = Math.max(0.5, Number((b.endOffset - b.startOffset).toFixed(2)))
        const bLabel = `b${idx}`
        const nextLabel = `ov${idx}`
        graph.push(
          `[${inputIdx}:v]trim=duration=${bDur},setpts=PTS-STARTPTS+${b.startOffset}/TB,${buildFrameFilter(outWidth, outHeight)}[${bLabel}]`
        )
        graph.push(
          `[${currentLabel}][${bLabel}]overlay=0:0:enable='between(t,${b.startOffset},${b.endOffset})':eof_action=pass[${nextLabel}]`
        )
        currentLabel = nextLabel
      })

      if (captionFilter) {
        graph.push(`[${currentLabel}]${captionFilter}[vout]`)
        currentLabel = 'vout'
      }

      const filterComplexPath = path.join(workDir, 'filter_complex.txt')
      fs.writeFileSync(filterComplexPath, graph.join(';\n'), 'utf-8')

      await execFileAsync(
        ffmpeg,
        [
          ...inputArgs,
          '-filter_complex_script', filterComplexPath,
          '-map', `[${currentLabel}]`,
          '-map', '0:a?',
          '-threads', '0',
          '-c:v', 'libx264',
          '-preset', preset,
          '-crf', quality === '1080p' ? '18' : '20',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          '-y',
          outputPath,
        ],
        { timeout: 180_000, maxBuffer: 20 * 1024 * 1024 }
      )
    } else {
      const filterParts = [buildFrameFilter(outWidth, outHeight)]
      if (kineticBroll.length > 0) {
        filterParts.push(...buildKineticBrollFilters(kineticBroll, outWidth, outHeight, workDir))
      }
      if (captionFilter) {
        filterParts.push(captionFilter)
      }

      const vf = filterParts.join(',')
      const filterScriptPath = path.join(workDir, 'filter.txt')
      fs.writeFileSync(filterScriptPath, vf, 'utf-8')

      await execFileAsync(
        ffmpeg,
        [
          '-ss', String(seekTime),
          '-i', inputPath,
          '-t', String(duration),
          '-filter_script:v', filterScriptPath,
          '-threads', '0',
          '-c:v', 'libx264',
          '-preset', preset,
          '-crf', quality === '1080p' ? '18' : '20',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          '-y',
          outputPath,
        ],
        { timeout: 180_000, maxBuffer: 20 * 1024 * 1024 }
      )
    }
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true })
    } catch {
      // non-fatal cleanup
    }
  }
}

export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  timestamp: number
): Promise<void> {
  const ffmpeg = getFFmpegBin()
  await execFileAsync(
    ffmpeg,
    [
      '-ss', String(timestamp),
      '-i', videoPath,
      '-vframes', '1',
      '-q:v', '2',
      '-y',
      outputPath,
    ],
    { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 }
  )
}
