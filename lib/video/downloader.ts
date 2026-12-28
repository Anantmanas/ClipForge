import { execFile } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import fs from 'fs'
import { resolveFFmpegPath } from './ffmpeg-bin'

const execFileAsync = promisify(execFile)

export interface DownloadResult {
  filePath: string
  title: string
  duration: number
  width: number
  height: number
}

export interface AudioDownloadResult {
  filePath: string
  title: string
  duration: number
}

export interface SectionDownloadResult {
  filePath: string
  sourceOffset: number
}

interface YtDlpCommand {
  bin: string
  prefixArgs: string[]
}

let cachedYtDlp: YtDlpCommand | null = null
let cachedHasDeno: boolean | null = null
let lastWorkingClient: string | null = null

async function findYtDlp(): Promise<YtDlpCommand> {
  if (cachedYtDlp) return cachedYtDlp

  const localAppData = process.env.LOCALAPPDATA
  const binaryCandidates = [
    process.env.YTDLP_PATH,
    'yt-dlp',
    'yt_dlp',
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
    localAppData ? path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe') : undefined,
    localAppData ? path.join(localAppData, 'Microsoft', 'WindowsApps', 'yt-dlp.exe') : undefined,
    'C:\\ProgramData\\chocolatey\\bin\\yt-dlp.exe',
  ].filter((c): c is string => Boolean(c))

  const candidates: YtDlpCommand[] = [
    ...binaryCandidates.map((bin) => ({ bin, prefixArgs: [] })),
    { bin: 'python', prefixArgs: ['-m', 'yt_dlp'] },
    { bin: 'python3', prefixArgs: ['-m', 'yt_dlp'] },
    { bin: 'py', prefixArgs: ['-m', 'yt_dlp'] },
  ]

  for (const cmd of candidates) {
    try {
      await execFileAsync(cmd.bin, [...cmd.prefixArgs, '--version'], { timeout: 10_000 })
      cachedYtDlp = cmd
      return cmd
    } catch {
      // try next
    }
  }
  throw new Error(
    'yt-dlp not found. Please install it: https://github.com/yt-dlp/yt-dlp#installation'
  )
}

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function stripSurroundingQuotes(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function resolveCookiesFile(tempDir: string): { path: string; cleanup: boolean; source: string } | null {
  const explicitPath = process.env.YTDLP_COOKIES_FILE?.trim()
  if (explicitPath) {
    if (fs.existsSync(explicitPath)) {
      return { path: explicitPath, cleanup: false, source: 'YTDLP_COOKIES_FILE' }
    }
    console.warn(`[downloader] YTDLP_COOKIES_FILE is set but file does not exist: ${explicitPath}`)
  }

  const b64Raw = process.env.YTDLP_COOKIES_B64
  if (b64Raw?.trim()) {
    const cleaned = stripSurroundingQuotes(b64Raw).replace(/\s+/g, '')
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned) || cleaned.length % 4 !== 0) {
      console.warn('[downloader] YTDLP_COOKIES_B64 is not valid base64 — ignoring cookies.')
      return null
    }
    try {
      const decoded = normalizeLineEndings(Buffer.from(cleaned, 'base64').toString('utf-8'))
      if (!decoded.trim()) {
        console.warn('[downloader] YTDLP_COOKIES_B64 decoded to an empty string — ignoring cookies.')
        return null
      }
      if (!decoded.includes('youtube.com') && !decoded.includes('Netscape')) {
        console.warn('[downloader] YTDLP_COOKIES_B64 decoded cleanly, but does not look like a Netscape YouTube cookies.txt file.')
      }
      const cookiesPath = path.join(tempDir, 'yt-cookies.txt')
      fs.writeFileSync(cookiesPath, decoded, { encoding: 'utf-8', mode: 0o600 })
      return { path: cookiesPath, cleanup: true, source: 'YTDLP_COOKIES_B64' }
    } catch (err) {
      console.warn('[downloader] Failed to decode YTDLP_COOKIES_B64:', err instanceof Error ? err.message : String(err))
      return null
    }
  }

  const raw = process.env.YTDLP_COOKIES?.trim()
  if (raw) {
    const normalized = normalizeLineEndings(
      raw.includes('\\n') && !raw.includes('\n') ? raw.replace(/\\n/g, '\n') : raw
    )
    const cookiesPath = path.join(tempDir, 'yt-cookies.txt')
    fs.writeFileSync(cookiesPath, normalized, { encoding: 'utf-8', mode: 0o600 })
    return { path: cookiesPath, cleanup: true, source: 'YTDLP_COOKIES' }
  }

  return null
}

async function hasDenoRuntime(): Promise<boolean> {
  if (cachedHasDeno !== null) return cachedHasDeno
  try {
    await execFileAsync('deno', ['--version'], { timeout: 5_000 })
    cachedHasDeno = true
  } catch {
    cachedHasDeno = false
  }
  return cachedHasDeno
}

function isRetryableYouTubeError(msg: string): boolean {
  const lower = msg.toLowerCase()
  return (
    lower.includes('sign in to confirm') ||
    lower.includes('not a bot') ||
    lower.includes('requested format is not available') ||
    lower.includes('403') ||
    lower.includes('failed to extract') ||
    lower.includes('no supported javascript runtime') ||
    lower.includes('unknown option')
  )
}

async function runYtDlpWithFallback(params: {
  url: string
  outputDir: string
  extraArgs: string[]
  timeoutMs?: number
}): Promise<void> {
  const { url, outputDir, extraArgs, timeoutMs = 300_000 } = params
  fs.mkdirSync(outputDir, { recursive: true })

  const ytdlp = await findYtDlp()
  const ffmpegBin = resolveFFmpegPath()
  const ffmpegArgs = ffmpegBin !== 'ffmpeg' ? ['--ffmpeg-location', path.dirname(ffmpegBin)] : []
  const cookies = resolveCookiesFile(outputDir)
  const cookiesArgs = cookies ? ['--cookies', cookies.path] : []
  const proxy = process.env.YTDLP_PROXY?.trim()
  const proxyArgs = proxy ? ['--proxy', proxy] : []
  const potUrl = process.env.YTDLP_POT_URL?.trim().replace(/\/+$/, '')
  const potArgs = potUrl ? ['--extractor-args', `youtubepot-bgutilhttp:base_url=${potUrl}`] : []

  const hasDeno = await hasDenoRuntime()
  const jsRuntimeArgs = hasDeno ? [] : ['--js-runtimes', 'node']

  let potStatus = 'none'
  if (potUrl) {
    try {
      potStatus = `set (${new URL(potUrl).origin})`
    } catch {
      potStatus = 'set (invalid-url)'
    }
  }

  console.log(
    `[downloader] yt-dlp ready | js=${hasDeno ? 'deno' : 'node'} | cookies=${cookies?.source ?? 'none'} | proxy=${proxy ? 'set' : 'none'} | pot=${potStatus}`
  )

  const configuredClients = process.env.YTDLP_PLAYER_CLIENTS
    ?.split('|')
    .map((c) => c.trim())
    .filter(Boolean)

  const baseClients =
    configuredClients && configuredClients.length > 0
      ? configuredClients
      : ['default', 'mweb', 'tv', 'android,web']

  // Put lastWorkingClient first so subsequent downloads avoid failing through earlier strategies
  const clientList = lastWorkingClient && baseClients.includes(lastWorkingClient)
    ? [lastWorkingClient, ...baseClients.filter((c) => c !== lastWorkingClient)]
    : baseClients

  const attempts: Array<{ label: string; clientArgs: string[] }> = [
    ...clientList.map((client) => ({
      label: client,
      clientArgs:
        client === 'default'
          ? jsRuntimeArgs
          : [...jsRuntimeArgs, '--extractor-args', `youtube:player_client=${client}`],
    })),
    { label: 'legacy-no-js-flag', clientArgs: [] },
  ]

  let lastError = ''
  let succeeded = false

  try {
    for (const attempt of attempts) {
      if (attempt.label === 'legacy-no-js-flag' && (jsRuntimeArgs.length === 0 || !lastError.toLowerCase().includes('unknown option'))) {
        continue
      }

      try {
        console.log(`[downloader] Trying yt-dlp strategy: ${attempt.label}`)
        await execFileAsync(
          ytdlp.bin,
          [
            ...ytdlp.prefixArgs,
            ...ffmpegArgs,
            ...cookiesArgs,
            ...proxyArgs,
            ...potArgs,
            ...attempt.clientArgs,
            ...extraArgs,
            '--no-progress',
            '--no-playlist',
            '--no-warnings',
            '--',
            url,
          ],
          {
            maxBuffer: 20 * 1024 * 1024,
            timeout: timeoutMs,
          }
        )
        if (attempt.label !== 'legacy-no-js-flag') {
          lastWorkingClient = attempt.label
        }
        succeeded = true
        break
      } catch (err) {
        const execErr = err as { killed?: boolean; stderr?: string; message?: string }
        if (execErr.killed) {
          throw new Error('Video download timed out after 5 minutes. Try a shorter video or 720p quality.')
        }
        lastError = execErr.stderr?.trim() || execErr.message || String(err)
        console.warn(`[downloader] Strategy "${attempt.label}" failed: ${lastError.slice(0, 240)}`)
        if (!isRetryableYouTubeError(lastError)) {
          break
        }
      }
    }

    if (!succeeded) {
      const isBotCheck = /not a bot|sign in to confirm|login_required/i.test(lastError)
      if (isBotCheck && cookies) {
        throw new Error(
          `YouTube rejected the configured cookies (${cookies.source}) — they may have expired or been invalidated. Re-export fresh Netscape cookies from a secondary Google account, update ${cookies.source}, and redeploy.`
        )
      }
      if (isBotCheck && !cookies) {
        throw new Error(
          `${lastError}\n\nFix on Railway: set YTDLP_COOKIES_B64 (base64-encoded Netscape cookies.txt from a secondary Google account) or YTDLP_PROXY in Service → Variables and redeploy.`
        )
      }
      throw new Error(lastError)
    }
  } finally {
    if (cookies?.cleanup) {
      try {
        if (fs.existsSync(cookies.path)) fs.unlinkSync(cookies.path)
      } catch {
        // non-fatal cleanup
      }
    }
  }
}

function readAndCleanupInfoJson(outputDir: string, prefix: string): {
  title?: string
  duration?: number
  width?: number
  height?: number
} {
  const entries = fs.readdirSync(outputDir)
  const infoFile = entries.find((f) => f.startsWith(prefix) && f.endsWith('.info.json'))
  if (!infoFile) return {}

  const infoPath = path.join(outputDir, infoFile)
  try {
    return JSON.parse(fs.readFileSync(infoPath, 'utf-8'))
  } catch (err) {
    console.warn('[downloader] Failed to parse info.json:', err)
    return {}
  } finally {
    try {
      fs.unlinkSync(infoPath)
    } catch {
      // non-fatal cleanup
    }
  }
}

export async function downloadAudio(
  url: string,
  outputDir: string,
  jobId: string
): Promise<AudioDownloadResult> {
  const prefix = `${jobId}_audio`
  const outputTemplate = path.join(outputDir, `${prefix}.%(ext)s`)

  await runYtDlpWithFallback({
    url,
    outputDir,
    extraArgs: [
      '-f',
      'ba/b',
      '--write-info-json',
      '-o',
      outputTemplate,
    ],
    timeoutMs: 120_000,
  })

  const info = readAndCleanupInfoJson(outputDir, prefix)
  const entries = fs.readdirSync(outputDir)
  const audioFile = entries.find(
    (f) =>
      f.startsWith(`${prefix}.`) &&
      !f.endsWith('.info.json') &&
      !f.endsWith('.part') &&
      !f.endsWith('.ytdl')
  )
  if (!audioFile) {
    throw new Error('Audio download completed but no audio file found')
  }

  return {
    filePath: path.join(outputDir, audioFile),
    title: info.title ?? 'Unknown',
    duration: info.duration ?? 0,
  }
}

export async function downloadVideoSection(
  url: string,
  outputDir: string,
  jobId: string,
  clipIdx: number,
  maxHeight: number,
  startSec: number,
  endSec: number
): Promise<SectionDownloadResult> {
  const padStart = Math.max(0, Math.floor(startSec) - 1)
  const padEnd = Math.ceil(endSec) + 1
  const prefix = `${jobId}_sec${clipIdx}`
  const outputTemplate = path.join(outputDir, `${prefix}.%(ext)s`)

  await runYtDlpWithFallback({
    url,
    outputDir,
    extraArgs: [
      '--download-sections',
      `*${padStart}-${padEnd}`,
      '--force-keyframes-at-cuts',
      '-f',
      `bv*[height<=${maxHeight}]+ba/b[height<=${maxHeight}]/bv*+ba/b`,
      '-S',
      'ext:mp4:m4a',
      '--merge-output-format',
      'mp4',
      '-o',
      outputTemplate,
    ],
    timeoutMs: 180_000,
  })

  const entries = fs.readdirSync(outputDir)
  const mp4File = entries.find((f) => f.startsWith(`${prefix}.`) && f.endsWith('.mp4'))
  if (!mp4File) {
    throw new Error('Section download completed but no mp4 file found')
  }

  return {
    filePath: path.join(outputDir, mp4File),
    sourceOffset: padStart,
  }
}

export async function downloadVideo(
  url: string,
  outputDir: string,
  jobId: string,
  maxHeight = 1080
): Promise<DownloadResult> {
  const outputTemplate = path.join(outputDir, `${jobId}.%(ext)s`)

  await runYtDlpWithFallback({
    url,
    outputDir,
    extraArgs: [
      '-f',
      `bv*[height<=${maxHeight}]+ba/b[height<=${maxHeight}]/bv*+ba/b`,
      '-S',
      'ext:mp4:m4a',
      '--merge-output-format',
      'mp4',
      '--write-info-json',
      '-o',
      outputTemplate,
    ],
    timeoutMs: 300_000,
  })

  const info = readAndCleanupInfoJson(outputDir, jobId)
  const entries = fs.readdirSync(outputDir)
  const files = entries.filter((f) => f.startsWith(`${jobId}.`) && f.endsWith('.mp4'))
  if (files.length === 0) {
    throw new Error('Download completed but no mp4 file found')
  }

  return {
    filePath: path.join(outputDir, files[0]),
    title: info.title ?? 'Unknown',
    duration: info.duration ?? 0,
    width: info.width ?? 1920,
    height: info.height ?? 1080,
  }
}
