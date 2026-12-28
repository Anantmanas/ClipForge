import { execFile } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import fs from 'fs'
import OpenAI from 'openai'
import { TranscriptSegment } from '@/types'
import { resolveFFmpegPath } from './ffmpeg-bin'

const execFileAsync = promisify(execFile)
const MAX_UPLOAD_BYTES = 24.5 * 1024 * 1024 // Stay safely under Groq/OpenAI 25 MB upload limit
let cachedLocalWhisperMissing = false

async function extractAudio(videoPath: string, audioPath: string): Promise<void> {
  const ffmpegBin = resolveFFmpegPath()
  // Compressed mono 16kHz 32kbps MP3 (~240 KB/min vs ~1.92 MB/min uncompressed WAV)
  await execFileAsync(
    ffmpegBin,
    [
      '-threads', '0',
      '-i', videoPath,
      '-vn',
      '-ar', '16000',
      '-ac', '1',
      '-b:a', '32k',
      '-f', 'mp3',
      '-y',
      audioPath,
    ],
    { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }
  )
}

async function transcribeWithOpenAI(audioPath: string): Promise<TranscriptSegment[]> {
  const stat = fs.statSync(audioPath)
  if (stat.size > MAX_UPLOAD_BYTES) {
    const mb = (stat.size / (1024 * 1024)).toFixed(1)
    throw new Error(`Extracted audio is too large for Whisper API (${mb} MB, limit 25 MB). Try a shorter video.`)
  }

  let apiKey: string | undefined
  let baseURL = 'https://api.openai.com/v1'
  let model = process.env.AI_AUDIO_MODEL ?? 'whisper-1'

  // Prefer Groq for Whisper audio transcription (free, fast, and avoids sending Gemini keys to api.openai.com)
  if (process.env.GROQ_API_KEY) {
    apiKey = process.env.GROQ_API_KEY
    baseURL = 'https://api.groq.com/openai/v1'
    model = process.env.AI_AUDIO_MODEL ?? 'whisper-large-v3'
  } else if (process.env.OPENAI_API_KEY) {
    apiKey = process.env.OPENAI_API_KEY
    baseURL = 'https://api.openai.com/v1'
    model = process.env.AI_AUDIO_MODEL ?? 'whisper-1'
  } else {
    throw new Error('No compatible audio API key found. Set GROQ_API_KEY or OPENAI_API_KEY in .env (OpenRouter does not support audio transcription)')
  }

  const client = new OpenAI({ apiKey, baseURL })

  const audioStream = fs.createReadStream(audioPath)
  let response: unknown
  try {
    response = await client.audio.transcriptions.create({
      model,
      file: audioStream,
      response_format: 'verbose_json',
      timestamp_granularities: ['segment'],
    })
  } catch (err) {
    throw new Error(`Audio transcription failed (${model}): ${err instanceof Error ? err.message : String(err)}`)
  }

  // verbose_json returns segments
  const typed = response as {
    segments?: Array<{ start: number; end: number; text: string }>
  }
  return (typed.segments ?? []).map(s => ({
    start: s.start,
    end: s.end,
    text: s.text.trim(),
  }))
}

async function tryLocalWhisper(audioPath: string): Promise<TranscriptSegment[] | null> {
  // Skip probing missing local binaries when cloud Whisper API keys are configured
  if (process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || cachedLocalWhisperMissing) {
    return null
  }
  const candidates = ['whisper', 'whisper.cpp', '/usr/local/bin/whisper']
  for (const bin of candidates) {
    try {
      const outDir = path.dirname(audioPath)
      await execFileAsync(
        bin,
        [
          audioPath,
          '--output_format', 'json',
          '--output_dir', outDir,
          '--model', 'base',
          '--language', 'en',
        ],
        { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 }
      )
      const jsonFile = audioPath.replace(/\.[^.]+$/, '.json')
      if (fs.existsSync(jsonFile)) {
        const data = JSON.parse(fs.readFileSync(jsonFile, 'utf-8'))
        return (data.segments ?? []).map((s: { start: number; end: number; text: string }) => ({
          start: s.start,
          end: s.end,
          text: s.text.trim(),
        }))
      }
    } catch {
      // try next
    }
  }
  cachedLocalWhisperMissing = true
  return null
}

export async function transcribeVideo(
  mediaPath: string,
  tempDir: string
): Promise<TranscriptSegment[]> {
  fs.mkdirSync(tempDir, { recursive: true })
  const isAlreadySmallMp3 =
    mediaPath.toLowerCase().endsWith('.mp3') &&
    fs.existsSync(mediaPath) &&
    fs.statSync(mediaPath).size <= MAX_UPLOAD_BYTES

  const extractedPath = isAlreadySmallMp3
    ? null
    : path.join(tempDir, `audio_${Date.now()}.mp3`)
  const audioPath = extractedPath ?? mediaPath

  try {
    if (extractedPath) {
      await extractAudio(mediaPath, extractedPath)
    }

    // Try local whisper only when no cloud API key is configured
    const localResult = await tryLocalWhisper(audioPath)
    if (localResult && localResult.length > 0) return localResult

    // Fall back to OpenAI/Groq Whisper API
    return await transcribeWithOpenAI(audioPath)
  } finally {
    // Guard cleanup so it never deletes the caller's original mediaPath or masks an error
    if (extractedPath) {
      try {
        if (fs.existsSync(extractedPath)) fs.unlinkSync(extractedPath)
      } catch {
        // non-fatal
      }
    }
  }
}
