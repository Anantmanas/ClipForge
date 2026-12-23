import fs from 'fs'
import path from 'path'
import { JobState } from '@/types'
import { getOutputDir } from './paths'

const DEFAULT_TTL_MS = 1000 * 60 * 60 * 2 // 2 hours
const SWEEP_INTERVAL_MS = 1000 * 60 * 30 // 30 minutes

function getJobTtlMs(): number {
  const parsed = Number.parseInt(process.env.JOB_TTL_MS ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TTL_MS
}

function safeDeleteOutputFile(filePath: string | undefined): void {
  if (!filePath) return
  try {
    const outputDir = getOutputDir()
    const resolved = path.resolve(filePath)
    if (!resolved.startsWith(outputDir + path.sep)) return
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved)
    }
  } catch (err) {
    console.warn('[store] Failed to remove expired output file:', err)
  }
}

function removeJobOutputs(state: JobState | undefined): void {
  if (!state) return
  const paths = new Set<string>()
  if (state.outputPath) paths.add(state.outputPath)
  for (const candidate of state.candidates ?? []) {
    if (candidate.outputPath) paths.add(candidate.outputPath)
  }
  for (const filePath of paths) {
    safeDeleteOutputFile(filePath)
  }
}

function cleanupExpiredOutputFiles(): void {
  try {
    const outputDir = getOutputDir()
    const ttlMs = getJobTtlMs()
    const cutoff = Date.now() - ttlMs

    for (const entry of fs.readdirSync(outputDir)) {
      if (!entry.endsWith('.mp4')) continue
      const fullPath = path.join(outputDir, entry)
      try {
        const stat = fs.statSync(fullPath)
        if (stat.isFile() && stat.mtimeMs < cutoff) {
          fs.unlinkSync(fullPath)
        }
      } catch {
        // Non-fatal; file may already have been deleted
      }
    }
  } catch (err) {
    console.warn('[store] Output cleanup sweep failed:', err)
  }
}

// Pure in-memory job store with TTL expiry and automatic MP4 disk cleanup
class JobStore {
  private jobs = new Map<string, JobState>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private sweepTimer?: ReturnType<typeof setInterval>

  constructor() {
    cleanupExpiredOutputFiles()
    this.sweepTimer = setInterval(cleanupExpiredOutputFiles, SWEEP_INTERVAL_MS)
    this.sweepTimer.unref?.()
  }

  private scheduleExpiry(id: string): void {
    const existingTimer = this.timers.get(id)
    if (existingTimer) clearTimeout(existingTimer)
    const timer = setTimeout(() => {
      const expired = this.jobs.get(id)
      this.jobs.delete(id)
      this.timers.delete(id)
      removeJobOutputs(expired)
    }, getJobTtlMs())
    timer.unref?.()
    this.timers.set(id, timer)
  }

  async set(id: string, state: JobState): Promise<void> {
    this.jobs.set(id, state)
    this.scheduleExpiry(id)
  }

  async get(id: string): Promise<JobState | undefined> {
    return this.jobs.get(id)
  }

  async update(id: string, patch: Partial<JobState>): Promise<JobState | null> {
    const existing = this.jobs.get(id)
    if (!existing) return null
    const updated: JobState = { ...existing, ...patch, updatedAt: Date.now() }
    this.jobs.set(id, updated)
    this.scheduleExpiry(id)
    return updated
  }

  async delete(id: string): Promise<void> {
    const existing = this.jobs.get(id)
    this.jobs.delete(id)
    const timer = this.timers.get(id)
    if (timer) {
      clearTimeout(timer)
      this.timers.delete(id)
    }
    removeJobOutputs(existing)
  }

  async all(): Promise<JobState[]> {
    return Array.from(this.jobs.values())
  }

  count(): number {
    return this.jobs.size
  }
}

// Singleton — survives HMR in dev and stays shared in a single Node.js process in prod
const globalForStore = globalThis as unknown as { jobStore?: JobStore }
export const jobStore = globalForStore.jobStore ?? new JobStore()
globalForStore.jobStore = jobStore
