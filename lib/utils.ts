import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
])

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/

export function extractVideoId(url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null

  const host = parsed.hostname.toLowerCase()
  if (!ALLOWED_YT_HOSTS.has(host)) return null

  if (host === 'youtu.be') {
    const id = parsed.pathname.slice(1).split('/')[0]
    return VIDEO_ID_RE.test(id) ? id : null
  }

  if (parsed.pathname === '/watch') {
    const id = parsed.searchParams.get('v') ?? ''
    return VIDEO_ID_RE.test(id) ? id : null
  }

  const pathMatch = parsed.pathname.match(/^\/(?:embed|shorts)\/([a-zA-Z0-9_-]{11})(?:\/|$)/)
  return pathMatch ? pathMatch[1] : null
}

export function isValidYouTubeUrl(url: string): boolean {
  return extractVideoId(url) !== null
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
