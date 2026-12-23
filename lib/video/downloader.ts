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

interface YtDlpCommand {
  bin: string
  prefixArgs: string[]
}

async function findYtDlp(): Promise<YtDlpCommand> {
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
    // Fallback to Python module when standalone yt-dlp.exe is blocked or unavailable
    { bin: 'python', prefixArgs: ['-m', 'yt_dlp'] },
    { bin: 'python3', prefixArgs: ['-m', 'yt_dlp'] },
    { bin: 'py', prefixArgs: ['-m', 'yt_dlp'] },
  ]

  for (const cmd of candidates) {
    try {
      await execFileAsync(cmd.bin, [...cmd.prefixArgs, '--version'], { timeout: 10_000 })
      return cmd
    } catch {
      // try next
    }
  }
  throw new Error(
    'yt-dlp not found. Please install it: https://github.com/yt-dlp/yt-dlp#installation'
  )
}

function resolveCookiesFile(tempDir: string): { path: string; cleanup: boolean } | null {
  const explicitPath = process.env.YTDLP_COOKIES_FILE?.trim()
  if (explicitPath && fs.existsSync(explicitPath)) {
    return { path: explicitPath, cleanup: false }
  }

  const b64 = process.env.YTDLP_COOKIES_B64?.trim()
  if (b64) {
    const decoded = Buffer.from(b64, 'base64').toString('utf-8')
    const cookiesPath = path.join(tempDir, 'yt-cookies.txt')
    fs.writeFileSync(cookiesPath, decoded, { encoding: 'utf-8', mode: 0o600 })
    return { path: cookiesPath, cleanup: true }
  }

  const raw = process.env.YTDLP_COOKIES?.trim()
  if (raw) {
    const normalized = raw.includes('\\n') && !raw.includes('\n') ? raw.replace(/\\n/g, '\n') : raw
    const cookiesPath = path.join(tempDir, 'yt-cookies.txt')
    fs.writeFileSync(cookiesPath, normalized, { encoding: 'utf-8', mode: 0o600 })
    return { path: cookiesPath, cleanup: true }
  }

  return null
}

export async function downloadVideo(
  url: string,
  outputDir: string,
  jobId: string,
  maxHeight = 1080
): Promise<DownloadResult> {
  fs.mkdirSync(outputDir, { recursive: true })
  const outputTemplate = path.join(outputDir, `${jobId}.%(ext)s`)
  const ytdlp = await findYtDlp()
  const ffmpegBin = resolveFFmpegPath()
  const ffmpegArgs = ffmpegBin !== 'ffmpeg' ? ['--ffmpeg-location', path.dirname(ffmpegBin)] : []
  const cookies = resolveCookiesFile(outputDir)
  const cookiesArgs = cookies ? ['--cookies', cookies.path] : []
  const proxy = process.env.YTDLP_PROXY?.trim()
  const proxyArgs = proxy ? ['--proxy', proxy] : []

  // Single invocation: write metadata JSON alongside video download.
  // Use yt-dlp's default player client (avoid hardcoding android,web which causes "Requested format is not available").
  try {
    await execFileAsync(
      ytdlp.bin,
      [
        ...ytdlp.prefixArgs,
        ...ffmpegArgs,
        ...cookiesArgs,
        ...proxyArgs,
        '-f',
        `bv*[height<=${maxHeight}]+ba/b[height<=${maxHeight}]/bv*+ba/b`,
        '-S',
        'ext:mp4:m4a',
        '--merge-output-format',
        'mp4',
        '--write-info-json',
        '--no-progress',
        '-o',
        outputTemplate,
        '--no-playlist',
        '--no-warnings',
        '--',
        url,
      ],
      {
        maxBuffer: 20 * 1024 * 1024,
        timeout: 300_000,
      }
    )
  } catch (err) {
    const execErr = err as { killed?: boolean; stderr?: string; message?: string }
    if (execErr.killed) {
      throw new Error('Video download timed out after 5 minutes. Try a shorter video or 720p quality.')
    }
    throw new Error(execErr.stderr?.trim() || execErr.message || String(err))
  } finally {
    if (cookies?.cleanup) {
      try {
        if (fs.existsSync(cookies.path)) fs.unlinkSync(cookies.path)
      } catch {
        // non-fatal cleanup
      }
    }
  }

  const entries = fs.readdirSync(outputDir)

  // Find the downloaded mp4 file
  const files = entries.filter(f => f.startsWith(jobId) && f.endsWith('.mp4'))
  if (files.length === 0) {
    throw new Error('Download completed but no mp4 file found')
  }

  // Read metadata written by --write-info-json
  let info: { title?: string; duration?: number; width?: number; height?: number } = {}
  const infoFile = entries.find(f => f.startsWith(jobId) && f.endsWith('.info.json'))
  if (infoFile) {
    const infoPath = path.join(outputDir, infoFile)
    try {
      info = JSON.parse(fs.readFileSync(infoPath, 'utf-8'))
    } catch (err) {
      console.warn('[downloader] Failed to parse info.json:', err)
    } finally {
      try {
        fs.unlinkSync(infoPath)
      } catch {
        // non-fatal cleanup
      }
    }
  }

  return {
    filePath: path.join(outputDir, files[0]),
    title: info.title ?? 'Unknown',
    duration: info.duration ?? 0,
    width: info.width ?? 1920,
    height: info.height ?? 1080,
  }
}
