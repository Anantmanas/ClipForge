import { JobState } from '@/types'
import Redis from 'ioredis'

// Singleton for Redis connection to prevent creating new connections on HMR reloads
const globalForRedis = globalThis as unknown as {
  redis?: Redis
  lastStoreConnResetLog?: number
}

function getRedisClient(): Redis | undefined {
  const redisUrl = process.env.REDIS_URL
  if (!redisUrl) return undefined
  if (!globalForRedis.redis) {
    const client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: false,
      connectTimeout: 5000,
      commandTimeout: 5000,
      keepAlive: 30000,
      retryStrategy(times: number) {
        if (times > 5) return Math.min(times * 500, 10000)
        return Math.min(times * 200, 2000)
      },
      reconnectOnError: (err) => {
        const targetErrors = ['READONLY', 'ECONNRESET', 'ETIMEDOUT']
        return targetErrors.some((e) => err.message.includes(e))
      },
    })
    client.on('error', (err: Error) => {
      // Rate-limit ECONNRESET logs so TLS mismatches remain visible without flooding stdout
      if ((err as NodeJS.ErrnoException).code === 'ECONNRESET') {
        const now = Date.now()
        if (!globalForRedis.lastStoreConnResetLog || now - globalForRedis.lastStoreConnResetLog > 30000) {
          globalForRedis.lastStoreConnResetLog = now
          console.warn('[ioredis] Store client ECONNRESET (check REDIS_URL scheme/TLS; will retry):', err.message)
        }
        return
      }
      console.error('[ioredis] Store client connection error:', err)
    })
    // Cache the Redis singleton globally in all environments
    globalForRedis.redis = client
  }
  return globalForRedis.redis
}

// Simple store supporting Redis with in-memory fallback
class JobStore {
  private jobs = new Map<string, JobState>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly TTL = 1000 * 60 * 60 * 2 // 2 hours

  private get redis(): Redis | undefined {
    return getRedisClient()
  }

  private setMemory(id: string, state: JobState): void {
    this.jobs.set(id, state)
    const existingTimer = this.timers.get(id)
    if (existingTimer) clearTimeout(existingTimer)
    const timer = setTimeout(() => {
      this.jobs.delete(id)
      this.timers.delete(id)
    }, this.TTL)
    timer.unref?.()
    this.timers.set(id, timer)
  }

  async set(id: string, state: JobState): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.setex(`job:${id}`, Math.ceil(this.TTL / 1000), JSON.stringify(state))
        return
      } catch (err) {
        console.error('[store] Redis set failed, using memory fallback:', err)
      }
    }
    this.setMemory(id, state)
  }

  async get(id: string): Promise<JobState | undefined> {
    if (this.redis) {
      try {
        const data = await this.redis.get(`job:${id}`)
        if (data) return JSON.parse(data)
        return this.jobs.get(id)
      } catch (err) {
        console.error('[store] Redis get failed, using memory fallback:', err)
      }
    }
    return this.jobs.get(id)
  }

  async update(id: string, patch: Partial<JobState>): Promise<JobState | null> {
    const existing = await this.get(id)
    if (!existing) return null
    const updated: JobState = { ...existing, ...patch, updatedAt: Date.now() }
    await this.set(id, updated)
    return updated
  }

  async delete(id: string): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.del(`job:${id}`)
      } catch (err) {
        console.error('[store] Redis delete failed, clearing memory fallback:', err)
      }
    }
    this.jobs.delete(id)
    const timer = this.timers.get(id)
    if (timer) {
      clearTimeout(timer)
      this.timers.delete(id)
    }
  }

  async all(): Promise<JobState[]> {
    if (this.redis) {
      try {
        const keys: string[] = []
        let cursor = '0'
        do {
          const [nextCursor, batch] = await this.redis.scan(cursor, 'MATCH', 'job:*', 'COUNT', 100)
          cursor = nextCursor
          keys.push(...batch)
        } while (cursor !== '0')

        if (keys.length === 0) return []
        const list = await this.redis.mget(...keys)
        return list.map(item => (item ? JSON.parse(item) : null)).filter(Boolean) as JobState[]
      } catch (err) {
        console.error('[store] Redis all failed, using memory fallback:', err)
      }
    }
    return Array.from(this.jobs.values())
  }
}

// Singleton - survives HMR in dev and module reloads in prod via globalThis
const globalForStore = globalThis as unknown as { jobStore?: JobStore }
export const jobStore = globalForStore.jobStore ?? new JobStore()
globalForStore.jobStore = jobStore

