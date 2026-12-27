import { NextRequest, NextResponse } from 'next/server'
import { v4 as uuidv4 } from 'uuid'
import { z } from 'zod'
import { jobStore } from '@/lib/store'
import { enqueueJob } from '@/lib/queue'
import { isValidYouTubeUrl } from '@/lib/utils'
import { JobState } from '@/types'

export const dynamic = 'force-dynamic'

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

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    )
  }

  try {
    const jobs = (await jobStore.all())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 10)
      .map((j) => ({
        id: j.id,
        status: j.status,
        progress: j.progress,
        message: j.message,
        videoTitle: j.videoTitle,
        url: j.options.url,
        aspectRatio: j.options.aspectRatio,
        quality: j.options.quality,
        createdAt: j.createdAt,
        updatedAt: j.updatedAt,
      }))

    return NextResponse.json({ success: true, data: jobs })
  } catch (err) {
    console.error('GET /api/jobs error:', err)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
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

    const { position } = enqueueJob(id, options)
    if (position > 0) {
      const queuedMsg =
        position === 1
          ? 'Waiting for current job to finish…'
          : `Queued (#${position} in line)…`
      const updated = await jobStore.update(id, { message: queuedMsg })
      return NextResponse.json({ success: true, data: updated ?? state }, { status: 201 })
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
