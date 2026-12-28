import OpenAI from 'openai'
import { z } from 'zod'
import { ClipCandidate, ClipScore, TranscriptSegment } from '@/types'

function getClient(): { client: OpenAI; baseURL: string } {
  let apiKey = process.env.GEMINI_API_KEY ?? process.env.OPENAI_API_KEY
  let baseURL = process.env.AI_BASE_URL

  if (baseURL?.includes('openrouter')) {
    apiKey = process.env.OPENROUTER_API_KEY ?? apiKey
  } else if (baseURL?.includes('groq')) {
    apiKey = process.env.GROQ_API_KEY ?? apiKey
  } else if (baseURL?.includes('googleapis')) {
    apiKey = process.env.GEMINI_API_KEY ?? process.env.OPENAI_API_KEY ?? apiKey
  }

  if (!apiKey) {
    if (process.env.GEMINI_API_KEY) {
      apiKey = process.env.GEMINI_API_KEY
      baseURL = 'https://generativelanguage.googleapis.com/v1beta/openai/'
    } else if (process.env.OPENROUTER_API_KEY) {
      apiKey = process.env.OPENROUTER_API_KEY
      baseURL = 'https://openrouter.ai/api/v1'
    } else if (process.env.GROQ_API_KEY) {
      apiKey = process.env.GROQ_API_KEY
      baseURL = 'https://api.groq.com/openai/v1'
    }
  }

  if (!apiKey) throw new Error('No AI API key found. Set GEMINI_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, or OPENROUTER_API_KEY in .env')
  const resolvedBaseURL = baseURL ?? 'https://api.openai.com/v1'
  return {
    client: new OpenAI({
      apiKey,
      baseURL: resolvedBaseURL,
    }),
    baseURL: resolvedBaseURL,
  }
}

function getModel(): string {
  return process.env.AI_MODEL ?? 'gpt-4o-mini'
}

const ClipSchema = z.object({
  startIndex: z.number().int(),
  endIndex: z.number().int(),
  scores: z.object({
    hook: z.number().min(0).max(10).default(0),
    emotion: z.number().min(0).max(10).default(0),
    curiosity: z.number().min(0).max(10).default(0),
    retention: z.number().min(0).max(10).default(0),
    humor: z.number().min(0).max(10).default(0),
    storyPayoff: z.number().min(0).max(10).default(0),
  }),
  reason: z.string().default(''),
})

const AnalysisResultSchema = z.object({
  clips: z.array(ClipSchema).default([]),
})

type AnalysisResult = z.infer<typeof AnalysisResultSchema>

function buildTranscriptWithTimestamps(segments: TranscriptSegment[]): string {
  return segments
    .map((s, i) => `[${i}] ${formatTime(s.start)}-${formatTime(s.end)}: ${s.text}`)
    .join('\n')
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

function calcTotal(scores: ClipScore): number {
  const weights = {
    hook: 0.3,
    emotion: 0.2,
    curiosity: 0.2,
    retention: 0.15,
    humor: 0.1,
    storyPayoff: 0.05,
  }
  return (
    scores.hook * weights.hook +
    scores.emotion * weights.emotion +
    scores.curiosity * weights.curiosity +
    scores.retention * weights.retention +
    scores.humor * weights.humor +
    scores.storyPayoff * weights.storyPayoff
  )
}

function adjustClipRange(
  segments: TranscriptSegment[],
  startIndex: number,
  endIndex: number,
  targetDuration: number
): { startIndex: number; endIndex: number } | null {
  if (segments.length === 0) return null
  const maxIdx = segments.length - 1
  let start = Math.max(0, Math.min(maxIdx, Math.floor(startIndex)))
  let end = Math.max(0, Math.min(maxIdx, Math.floor(endIndex)))
  if (start > end) {
    [start, end] = [end, start]
  }

  const getDuration = (s: number, e: number) => segments[e].end - segments[s].start

  // Case 1: Too short -> expand symmetrically
  while (getDuration(start, end) < targetDuration) {
    const canExpandLeft = start > 0
    const canExpandRight = end < maxIdx

    if (!canExpandLeft && !canExpandRight) {
      break
    }

    if (canExpandLeft && canExpandRight) {
      start--
      if (getDuration(start, end) >= targetDuration) break
      end++
    } else if (canExpandLeft) {
      start--
    } else {
      end++
    }
  }

  // Case 2: Too long -> shrink symmetrically
  while (getDuration(start, end) > targetDuration + 2 && start < end) {
    const durationWithStartShrunk = segments[end].end - segments[start + 1].start
    const durationWithEndShrunk = segments[end - 1].end - segments[start].start

    if (Math.abs(durationWithStartShrunk - targetDuration) < Math.abs(durationWithEndShrunk - targetDuration)) {
      start++
    } else {
      end--
    }
  }

  return { startIndex: start, endIndex: end }
}

function extractJsonPayload(raw: string): string {
  const trimmed = raw.trim()
  // Prefer a fenced JSON block if the model wrapped the whole response in one
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed
  if (candidate.startsWith('{') || candidate.startsWith('[')) {
    return candidate
  }
  const firstBrace = candidate.indexOf('{')
  const lastBrace = candidate.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1)
  }
  return candidate
}

async function callGeminiInteractions(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      input: `${systemPrompt}\n\n${userPrompt}`,
    }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 300)}` : ''}`)
  }
  const data = (await res.json()) as {
    steps?: Array<{
      type?: string
      content?: Array<{ type?: string; text?: string }>
    }>
    outputs?: Array<{ type?: string; text?: string }>
  }
  // Extract model output text from Interactions API response
  const stepTexts = (data.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => (s.content ?? []).filter((c) => c.type === 'text' && c.text).map((c) => c.text!))
  if (stepTexts.length > 0) return stepTexts.join('\n')
  const outputTexts = (data.outputs ?? [])
    .filter((o) => o.type === 'text' && o.text)
    .map((o) => o.text!)
  return outputTexts.join('\n')
}

export async function findViralClips(
  segments: TranscriptSegment[],
  targetDuration: number,
  videoTitle: string
): Promise<ClipCandidate[]> {
  if (segments.length === 0) return []

  const { client, baseURL } = getClient()
  const transcript = buildTranscriptWithTimestamps(segments)
  const totalDuration = segments[segments.length - 1].end

  const systemPrompt = `You are a viral content expert specializing in short-form video clips for TikTok, Instagram Reels, and YouTube Shorts.

Your job: analyze a video transcript and identify the BEST ${targetDuration}-second clips that will go viral.

Scoring criteria (0-10 each):
- hook: Does it grab attention in the first 2 seconds?
- emotion: Does it trigger strong emotion (joy, surprise, anger, awe)?
- curiosity: Does it make you want to watch more / share?
- retention: Will viewers watch until the end?
- humor: Is it genuinely funny?
- storyPayoff: Does it have a satisfying arc or reveal?

Return ONLY valid JSON (no markdown, no explanation):
{
  "clips": [
    {
      "startIndex": <segment index number>,
      "endIndex": <segment index number>,
      "scores": { "hook": 0-10, "emotion": 0-10, "curiosity": 0-10, "retention": 0-10, "humor": 0-10, "storyPayoff": 0-10 },
      "reason": "<one sentence why this clip will go viral>"
    }
  ]
}

Find 3-5 candidates. Each clip should be approximately ${targetDuration} seconds long.
Prefer clips that are complete thoughts with a clear beginning, middle, and end.`

  const userPrompt = `Video: "${videoTitle}"
Total duration: ${Math.round(totalDuration)}s
Target clip length: ~${targetDuration}s

Transcript (segment index, timestamp, text):
${transcript}

Find the best viral clip moments.`

  let raw = ''
  const primaryModel = getModel()
  const fallbackModels = [primaryModel]

  // Add current active fallbacks based on resolved baseURL (not just raw env var)
  if (baseURL.includes('googleapis')) {
    if (!fallbackModels.includes('gemini-4-hydrogen')) fallbackModels.push('gemini-4-hydrogen')
    if (!fallbackModels.includes('gemini-3.8-flash')) fallbackModels.push('gemini-3.8-flash')
    if (!fallbackModels.includes('gemini-3.5-flash-lite')) fallbackModels.push('gemini-3.5-flash-lite')
  }

  const errors: string[] = []
  const geminiApiKey = process.env.GEMINI_API_KEY ?? process.env.OPENAI_API_KEY

  // Prefer native Gemini Interactions API when using googleapis (supports AQ.* keys & gemini-4-hydrogen directly)
  if (baseURL.includes('googleapis') && geminiApiKey) {
    for (const modelToTry of fallbackModels) {
      try {
        console.log(`[analyzer] Analyzing clips via Gemini Interactions API: ${modelToTry}...`)
        raw = await callGeminiInteractions(geminiApiKey, modelToTry, systemPrompt, userPrompt)
        if (raw) break
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        errors.push(`interactions/${modelToTry}: ${msg}`)
        console.warn(`[analyzer] Gemini Interactions ${modelToTry} failed (${msg}). Trying next...`)
      }
    }
  }

  if (!raw) {
    for (const modelToTry of fallbackModels) {
      try {
        console.log(`[analyzer] Analyzing clips using model: ${modelToTry}...`)
        const response = await client.chat.completions.create({
          model: modelToTry,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
          max_tokens: 4096,
        })
        raw = response.choices[0]?.message?.content ?? ''
        if (raw) break
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        errors.push(`${modelToTry}: ${msg}`)
        console.warn(`[analyzer] Model ${modelToTry} failed (${msg}). Trying next model...`)
      }
    }
  }

  // If primary provider failed (e.g. 404 or quota) and Groq is available, try active Groq chat models
  if (!raw && process.env.GROQ_API_KEY && !baseURL.includes('groq')) {
    const groqClient = new OpenAI({
      apiKey: process.env.GROQ_API_KEY,
      baseURL: 'https://api.groq.com/openai/v1',
    })
    const groqFallbackModels = [
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'llama-3.1-8b-instant',
    ]
    for (const groqModel of groqFallbackModels) {
      try {
        console.log(`[analyzer] Falling back to Groq (${groqModel})...`)
        const response = await groqClient.chat.completions.create({
          model: groqModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
          max_tokens: 4096,
        })
        raw = response.choices[0]?.message?.content ?? ''
        if (raw) break
      } catch (groqErr) {
        const msg = groqErr instanceof Error ? groqErr.message : String(groqErr)
        errors.push(`groq/${groqModel}: ${msg}`)
        console.error(`[analyzer] Groq fallback ${groqModel} failed:`, msg)
      }
    }
  }

  if (!raw) {
    throw new Error(`AI analysis failed: ${errors.join(' | ') || 'Empty response'}`)
  }

  const cleaned = extractJsonPayload(raw)

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(cleaned)
  } catch (err) {
    throw new Error(
      `Failed to parse AI response as JSON (${err instanceof Error ? err.message : String(err)}). ` +
      `Raw response (first 500 chars): ${raw.slice(0, 500)}`
    )
  }

  const validated = AnalysisResultSchema.safeParse(parsedJson)
  if (!validated.success) {
    throw new Error(
      `AI response did not match expected schema: ${validated.error.issues.map(i => i.message).join(', ')}`
    )
  }
  const parsed: AnalysisResult = validated.data

  const candidates: ClipCandidate[] = []

  for (const clip of parsed.clips) {
    const adjusted = adjustClipRange(segments, clip.startIndex, clip.endIndex, targetDuration)
    if (!adjusted) continue
    const { startIndex, endIndex } = adjusted

    const startSeg = segments[startIndex]
    const endSeg = segments[endIndex]
    if (!startSeg || !endSeg) continue

    const score: ClipScore = {
      ...clip.scores,
      total: 0,
    }
    score.total = calcTotal(score)

    const transcriptText = segments
      .slice(startIndex, endIndex + 1)
      .map(s => s.text)
      .join(' ')

    candidates.push({
      startTime: startSeg.start,
      endTime: endSeg.end,
      duration: endSeg.end - startSeg.start,
      transcript: transcriptText,
      score,
      reason: clip.reason,
    })
  }

  // Sort by total score descending
  return candidates.sort((a, b) => b.score.total - a.score.total)
}

// Generate caption segments from transcript segments for a clip window (including overlapping boundary segments)
export async function generateCaptions(
  segments: TranscriptSegment[],
  startTime: number,
  endTime: number
): Promise<Array<{ start: number; end: number; text: string }>> {
  return segments
    .filter((s) => s.end > startTime && s.start < endTime && s.text.trim().length > 0)
    .map((s) => ({
      start: Math.max(startTime, s.start),
      end: Math.min(endTime, s.end),
      text: s.text.trim(),
    }))
    .filter((s) => s.end - s.start > 0.05)
}

export interface BrollMoment {
  startOffset: number
  duration: number
  query: string
  label: string
}

function fallbackBrollMoments(transcript: string, clipDuration: number): BrollMoment[] {
  const stopWords = new Set([
    'that', 'this', 'with', 'from', 'your', 'have', 'they', 'them', 'were', 'been',
    'what', 'when', 'where', 'which', 'about', 'there', 'their', 'would', 'could',
    'should', 'into', 'just', 'like', 'more', 'some', 'very', 'really', 'going',
    'because', 'people', 'think', 'know', 'make', 'want', 'actually', 'thing',
  ])
  const words = transcript
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w))

  const uniq: string[] = []
  for (const w of words) {
    if (!uniq.includes(w)) uniq.push(w)
    if (uniq.length >= 4) break
  }

  const firstQuery = uniq.slice(0, 2).join(' ') || 'cinematic technology'
  const secondQuery = uniq.slice(2, 4).join(' ') || 'abstract motion'
  const cutawayDur = Math.min(3.2, Math.max(2, clipDuration * 0.14))
  const firstStart = Math.max(1.5, Number((clipDuration * 0.22).toFixed(1)))
  const secondStart = Math.max(firstStart + cutawayDur + 2, Number((clipDuration * 0.62).toFixed(1)))

  const moments: BrollMoment[] = [
    { startOffset: firstStart, duration: cutawayDur, query: firstQuery, label: firstQuery.toUpperCase() },
  ]
  if (secondStart + cutawayDur < clipDuration - 1) {
    moments.push({
      startOffset: secondStart,
      duration: cutawayDur,
      query: secondQuery,
      label: secondQuery.toUpperCase(),
    })
  }
  return moments
}

export async function planBrollMoments(
  transcript: string,
  clipDuration: number
): Promise<BrollMoment[]> {
  if (clipDuration < 6) return []

  const prompt = `Pick 2 short visual B-roll cutaway moments for a ${Math.round(clipDuration)}s short-form video clip.
Transcript: "${transcript.slice(0, 1200)}"

Return ONLY valid JSON:
{
  "moments": [
    { "startOffset": <number in seconds between 1.5 and ${Math.max(2, Math.round(clipDuration - 5))}>, "duration": <2.5 to 3.5>, "query": "<2-3 word stock video search phrase>", "label": "<1-3 word uppercase topic tag>" }
  ]
}`

  try {
    const baseURL = process.env.AI_BASE_URL ?? ''
    const geminiApiKey = process.env.GEMINI_API_KEY ?? process.env.OPENAI_API_KEY
    let raw = ''

    if (baseURL.includes('googleapis') && geminiApiKey) {
      raw = await callGeminiInteractions(
        geminiApiKey,
        getModel(),
        'You are a short-form video editor. Return ONLY valid JSON.',
        prompt
      )
    } else {
      const { client } = getClient()
      const res = await client.chat.completions.create({
        model: getModel(),
        messages: [
          { role: 'system', content: 'You are a short-form video editor. Return ONLY valid JSON.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 400,
      })
      raw = res.choices[0]?.message?.content ?? ''
    }

    if (raw) {
      const parsed = JSON.parse(extractJsonPayload(raw)) as {
        moments?: Array<{ startOffset?: number; duration?: number; query?: string; label?: string }>
      }
      const valid = (parsed.moments ?? [])
        .filter(
          (m) =>
            typeof m.startOffset === 'number' &&
            typeof m.duration === 'number' &&
            m.startOffset >= 1 &&
            m.startOffset + m.duration <= clipDuration - 0.5 &&
            typeof m.query === 'string' &&
            m.query.trim().length > 0
        )
        .slice(0, 2)
        .map((m) => ({
          startOffset: Number(m.startOffset!.toFixed(2)),
          duration: Math.max(2, Math.min(4, Number(m.duration!.toFixed(2)))),
          query: m.query!.trim().slice(0, 40),
          label: (m.label?.trim() || m.query!.trim()).slice(0, 22).toUpperCase(),
        }))

      if (valid.length > 0) return valid
    }
  } catch (err) {
    console.warn('[analyzer] B-roll planning fell back to keyword extraction:', err instanceof Error ? err.message : String(err))
  }

  return fallbackBrollMoments(transcript, clipDuration)
}
