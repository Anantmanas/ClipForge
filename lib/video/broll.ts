import fs from 'fs'
import path from 'path'
import { AspectRatio } from '@/types'
import { BrollMoment } from '@/lib/ai/analyzer'

export interface PreparedBrollSegment {
  startOffset: number
  endOffset: number
  label: string
  videoPath?: string
}

interface PexelsVideoFile {
  link: string
  width?: number
  height?: number
  file_type?: string
}

interface PexelsResponse {
  videos?: Array<{
    video_files?: PexelsVideoFile[]
  }>
}

function getPexelsOrientation(aspectRatio: AspectRatio): 'portrait' | 'square' | 'landscape' {
  if (aspectRatio === '9:16') return 'portrait'
  if (aspectRatio === '1:1') return 'square'
  return 'landscape'
}

async function fetchPexelsClip(
  query: string,
  aspectRatio: AspectRatio,
  destPath: string,
  apiKey: string
): Promise<string | undefined> {
  const orientation = getPexelsOrientation(aspectRatio)
  const url = new URL('https://api.pexels.com/videos/search')
  url.searchParams.set('query', query)
  url.searchParams.set('orientation', orientation)
  url.searchParams.set('per_page', '3')
  url.searchParams.set('size', 'medium')

  const res = await fetch(url.toString(), {
    headers: { Authorization: apiKey },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    console.warn(`[broll] Pexels search failed (${res.status}) for "${query}"`)
    return undefined
  }

  const data = (await res.json()) as PexelsResponse
  const firstVideo = data.videos?.[0]
  const files = (firstVideo?.video_files ?? []).filter(
    (f) => f.link && (!f.file_type || f.file_type.includes('mp4'))
  )
  if (files.length === 0) return undefined

  // Prefer 720p-ish stream so download and FFmpeg scale stay fast
  const chosen =
    files.find((f) => (f.width ?? 0) >= 640 && (f.width ?? 0) <= 1280) ?? files[0]

  const videoRes = await fetch(chosen.link, {
    signal: AbortSignal.timeout(30_000),
  })
  if (!videoRes.ok) return undefined

  const buf = Buffer.from(await videoRes.arrayBuffer())
  if (buf.byteLength === 0 || buf.byteLength > 35 * 1024 * 1024) return undefined

  fs.writeFileSync(destPath, buf)
  return destPath
}

export async function prepareBrollSegments(params: {
  moments: BrollMoment[]
  aspectRatio: AspectRatio
  workDir: string
}): Promise<PreparedBrollSegment[]> {
  const { moments, aspectRatio, workDir } = params
  if (moments.length === 0) return []

  fs.mkdirSync(workDir, { recursive: true })
  const pexelsKey = process.env.PEXELS_API_KEY?.trim()

  const results: PreparedBrollSegment[] = []
  for (let i = 0; i < moments.length; i++) {
    const m = moments[i]
    let videoPath: string | undefined

    if (pexelsKey) {
      try {
        const dest = path.join(workDir, `broll_${i}.mp4`)
        videoPath = await fetchPexelsClip(m.query, aspectRatio, dest, pexelsKey)
      } catch (err) {
        console.warn('[broll] Failed to fetch stock clip, using kinetic zoom fallback:', err instanceof Error ? err.message : String(err))
      }
    }

    results.push({
      startOffset: m.startOffset,
      endOffset: Number((m.startOffset + m.duration).toFixed(2)),
      label: m.label,
      videoPath,
    })
  }

  return results
}
