import ffmpegInstaller from '@ffmpeg-installer/ffmpeg'
import fs from 'fs'

export function resolveFFmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  try {
    if (ffmpegInstaller?.path && fs.existsSync(ffmpegInstaller.path)) {
      return ffmpegInstaller.path
    }
  } catch {
    // fall through to system binary
  }
  return 'ffmpeg'
}
