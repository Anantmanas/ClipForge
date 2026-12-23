import { NextResponse } from 'next/server'
import { jobStore } from '@/lib/store'
import { getQueueStats } from '@/lib/queue'

export const dynamic = 'force-dynamic'

export async function GET() {
  const queue = getQueueStats()
  return NextResponse.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    mode: 'in-memory',
    storedJobs: jobStore.count(),
    activeJobs: queue.active,
    queuedJobs: queue.queued,
    maxConcurrency: queue.maxConcurrency,
  })
}
