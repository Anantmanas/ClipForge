import { JobOptions } from '@/types'
import { jobStore } from '../store'
import { runPipeline } from '../pipeline'

interface QueuedJob {
  id: string
  options: JobOptions
}

interface QueueState {
  pending: QueuedJob[]
  active: number
}

const globalForQueue = globalThis as unknown as { inMemoryQueue?: QueueState }

function getQueueState(): QueueState {
  if (!globalForQueue.inMemoryQueue) {
    globalForQueue.inMemoryQueue = { pending: [], active: 0 }
  }
  return globalForQueue.inMemoryQueue
}

function getMaxConcurrency(): number {
  const parsed = Number.parseInt(process.env.MAX_CONCURRENT_JOBS ?? '1', 10)
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
}

async function refreshQueuedPositions(pending: QueuedJob[]): Promise<void> {
  await Promise.all(
    pending.map(async (item, idx) => {
      const existing = await jobStore.get(item.id)
      if (!existing || existing.status !== 'queued') return
      await jobStore.update(item.id, {
        message: idx === 0
          ? 'Waiting for current job to finish…'
          : `Queued (#${idx + 1} in line)…`,
      })
    })
  )
}

function drainQueue(): void {
  const state = getQueueState()
  const max = getMaxConcurrency()

  while (state.active < max && state.pending.length > 0) {
    const next = state.pending.shift()!
    state.active++
    void refreshQueuedPositions(state.pending)

    runPipeline(next.id, next.options)
      .catch((err) => {
        console.error(`[queue] Unhandled pipeline error for ${next.id}:`, err)
      })
      .finally(() => {
        state.active--
        drainQueue()
      })
  }
}

export function enqueueJob(id: string, options: JobOptions): { position: number } {
  const state = getQueueState()
  const willWait = state.active >= getMaxConcurrency()
  state.pending.push({ id, options })
  const position = willWait ? state.pending.length : 0
  drainQueue()
  return { position }
}

export function getQueueStats(): { active: number; queued: number; maxConcurrency: number } {
  const state = getQueueState()
  return {
    active: state.active,
    queued: state.pending.length,
    maxConcurrency: getMaxConcurrency(),
  }
}
