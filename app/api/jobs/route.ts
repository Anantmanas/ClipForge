import { NextRequest, NextResponse, after } from 'next/server'
import { v4 as uuidv4 } from 'uuid'
import { z } from 'zod'
import { jobStore } from '@/lib/store'
import { getVideoQueue, initWorker } from '@/lib/queue'
import { runPipeline } from '@/lib/pipeline'
import { isValidYouTubeUrl } from '@/lib/utils'
import { JobState } from '@/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const CreateJobSchema = z.object({
  url: z.string().url(),
  aspectRatio: z.enum(['9:16', '1:1', '16:9']).default('9:16'),
  quality: z.enum(['720p', '1080p']).default('720p'),
  clipDuration: z.number().int().min(20).max(45).default(30),
  addCaptions: z.boolean().default(true),
  addBroll: z.boolean().default(false),
  numClips: z.number().int().min(1).max(2).default(1),
})

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.API_SECRET
  if (!secret) return true
  const authHeader = req.headers.get('authorization')
  const apiKeyHeader = req.headers.get('x-api-key')
  return authHeader === `Bearer ${secret}` || apiKeyHeader === secret
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400 }
    )
  }

  try {
    const parsed = CreateJobSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map(i => i.message).join(', ') },
        { status: 400 }
      )
    }

    const options = parsed.data

    if (!isValidYouTubeUrl(options.url)) {
      return NextResponse.json(
        { success: false, error: 'Invalid YouTube URL' },
        { status: 400 }
      )
    }

    const id = uuidv4()
    const now = Date.now()

    const state: JobState = {
      id,
      status: 'queued',
      progress: 0,
      message: 'Job queued…',
      options,
      createdAt: now,
      updatedAt: now,
    }

    await jobStore.set(id, state)

    const videoQueue = getVideoQueue()
    let enqueued = false

    if (videoQueue) {
      let timeoutId: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([
          videoQueue.add('process', { id, options }),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('Queue enqueue timed out')), 5000)
            timeoutId.unref?.()
          }),
        ])
        enqueued = true
        if (process.env.INLINE_WORKER === 'true') {
          initWorker()
        }
      } catch (queueErr) {
        console.error('[jobs] Queue enqueue failed, falling back to inline run:', queueErr)
      } finally {
        if (timeoutId) clearTimeout(timeoutId)
      }
    }

    if (!enqueued) {
      // Use Next.js after() so serverless runtimes don't freeze before starting the pipeline
      after(async () => {
        await runPipeline(id, options)
      })
    }

    return NextResponse.json({ success: true, data: state }, { status: 201 })
  } catch (err) {
    console.error('POST /api/jobs error:', err)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
