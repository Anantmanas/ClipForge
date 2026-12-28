'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { Captions, Crop, Flame } from 'lucide-react'
import { JobState, AspectRatio, Quality } from '@/types'
import { isValidYouTubeUrl } from '@/lib/utils'
import { runViewTransition } from '@/lib/view-transition'
import { Header, ServerHealth } from '@/components/Header'
import { UrlDropzone } from '@/components/UrlDropzone'
import { ClipConfigurator } from '@/components/ClipConfigurator'
import { PipelineStepper } from '@/components/PipelineStepper'
import { ClipResults, ErrorPanel } from '@/components/ClipResults'
import { Toast } from '@/components/Toast'

const FEATURES = [
  {
    icon: Flame,
    title: 'Viral moment scoring',
    desc: 'Ranks candidate clips on hook strength, emotion, curiosity, retention, humor, and payoff.',
  },
  {
    icon: Crop,
    title: 'Smart aspect framing',
    desc: 'Exports crisp H.264 MP4s ready for TikTok, Reels, YouTube Shorts, square, or widescreen.',
  },
  {
    icon: Captions,
    title: 'Timed burned-in captions',
    desc: 'Adds clean, readable subtitles synced to speech automatically.',
  },
]

const ACTIVE_JOB_STORAGE_KEY = 'clipforge:activeJobId'

function persistJobId(id: string | null): void {
  if (typeof window === 'undefined') return
  try {
    if (id) {
      window.localStorage.setItem(ACTIVE_JOB_STORAGE_KEY, id)
    } else {
      window.localStorage.removeItem(ACTIVE_JOB_STORAGE_KEY)
    }
    const nextUrl = new URL(window.location.href)
    if (id) {
      nextUrl.searchParams.set('job', id)
    } else {
      nextUrl.searchParams.delete('job')
    }
    window.history.replaceState(null, '', nextUrl.pathname + nextUrl.search + nextUrl.hash)
  } catch {
    // Non-fatal in private browsing or restricted contexts
  }
}

export default function Home() {
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState('')
  const [job, setJob] = useState<JobState | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [health, setHealth] = useState<ServerHealth | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // Options
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16')
  const [quality, setQuality] = useState<Quality>('720p')
  const [clipDuration, setClipDuration] = useState(30)
  const [addCaptions, setAddCaptions] = useState(true)
  const [addBroll, setAddBroll] = useState(false)
  const [numClips, setNumClips] = useState(1)

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const notify = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 2600)
  }, [])

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' })
      if (!res.ok) {
        setHealth({ ok: false, activeJobs: 0, queuedJobs: 0 })
        return
      }
      const data = await res.json()
      setHealth({
        ok: data?.status === 'ok',
        activeJobs: Number(data?.activeJobs ?? 0),
        queuedJobs: Number(data?.queuedJobs ?? 0),
      })
    } catch {
      setHealth({ ok: false, activeJobs: 0, queuedJobs: 0 })
    }
  }, [])

  useEffect(() => {
    void fetchHealth()
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [fetchHealth])

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [])

  const startPolling = useCallback(
    (jobId: string) => {
      stopPolling()
      let consecutiveErrors = 0
      pollRef.current = setInterval(async () => {
        try {
          const res = await fetch(`/api/jobs/${jobId}`, { cache: 'no-store' })
          if (!res.ok) {
            consecutiveErrors++
            if (res.status === 404 || consecutiveErrors >= 5) {
              stopPolling()
              runViewTransition(() => {
                setJob((prev) =>
                  prev
                    ? {
                        ...prev,
                        status: 'error',
                        progress: 0,
                        message: 'Failed to retrieve job status',
                        error:
                          res.status === 404
                            ? 'Job was not found on the server (it may have expired or restarted).'
                            : `Lost connection to server (HTTP ${res.status}).`,
                      }
                    : prev
                )
              })
              void fetchHealth()
            }
            return
          }
          const contentType = res.headers.get('content-type') ?? ''
          if (!contentType.includes('application/json')) {
            consecutiveErrors++
            if (consecutiveErrors >= 5) {
              stopPolling()
              runViewTransition(() => {
                setJob((prev) =>
                  prev
                    ? {
                        ...prev,
                        status: 'error',
                        progress: 0,
                        message: 'Failed to retrieve job status',
                        error: 'Server returned an unexpected non-JSON response.',
                      }
                    : prev
                )
              })
            }
            return
          }
          const data = await res.json()
          consecutiveErrors = 0
          if (data.success) {
            const nextJob: JobState = data.data
            if (nextJob.status === 'done' || nextJob.status === 'error') {
              stopPolling()
              runViewTransition(() => setJob(nextJob))
              void fetchHealth()
              if (nextJob.status === 'done') notify('Your clip is ready!')
            } else {
              setJob(nextJob)
            }
          }
        } catch {
          consecutiveErrors++
          if (consecutiveErrors >= 5) {
            stopPolling()
            runViewTransition(() => {
              setJob((prev) =>
                prev
                  ? {
                      ...prev,
                      status: 'error',
                      progress: 0,
                      message: 'Connection lost',
                      error: 'Unable to reach the server while checking job status.',
                    }
                  : prev
              )
            })
          }
        }
      }, 1500)
    },
    [stopPolling, fetchHealth, notify]
  )

  const loadJobById = useCallback(
    async (jobId: string, opts?: { silentIfMissing?: boolean }) => {
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: 'no-store' })
        if (!res.ok) {
          if (res.status === 404) {
            persistJobId(null)
            if (!opts?.silentIfMissing) {
              notify('That job has expired or restarted')
            }
          }
          return
        }
        const data = await res.json()
        if (data.success && data.data) {
          const loaded: JobState = data.data
          persistJobId(loaded.id)
          runViewTransition(() => setJob(loaded))
          if (loaded.status !== 'done' && loaded.status !== 'error') {
            startPolling(loaded.id)
          } else {
            stopPolling()
          }
          void fetchHealth()
        }
      } catch {
        if (!opts?.silentIfMissing) {
          notify('Could not load that job')
        }
      }
    },
    [startPolling, stopPolling, fetchHealth, notify]
  )

  useEffect(() => () => stopPolling(), [stopPolling])

  // Auto-restore active or recent job after page reload
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const fromUrl = params.get('job')?.trim()
    let fromStorage: string | null = null
    try {
      fromStorage = window.localStorage.getItem(ACTIVE_JOB_STORAGE_KEY)?.trim() ?? null
    } catch {
      fromStorage = null
    }
    const candidateId = fromUrl || fromStorage
    if (candidateId) {
      void loadJobById(candidateId, { silentIfMissing: true })
    }
  }, [loadJobById])

  const handleSubmit = useCallback(async () => {
    setUrlError('')
    const trimmed = url.trim()
    if (!trimmed) {
      setUrlError('Paste a YouTube URL to get started.')
      inputRef.current?.focus()
      return
    }
    if (!isValidYouTubeUrl(trimmed)) {
      setUrlError('Enter a valid YouTube link (youtube.com/watch, youtu.be, or /shorts/).')
      inputRef.current?.focus()
      return
    }
    setIsSubmitting(true)

    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: trimmed,
          aspectRatio,
          quality,
          clipDuration,
          addCaptions,
          addBroll,
          numClips,
        }),
      })
      const contentType = res.headers.get('content-type') ?? ''
      if (!contentType.includes('application/json')) {
        setUrlError(`Server error (HTTP ${res.status}). Please try again.`)
        return
      }
      const data = await res.json()
      if (!res.ok || !data.success) {
        setUrlError(data.error ?? `Failed to start job (HTTP ${res.status}).`)
        return
      }
      persistJobId(data.data.id)
      runViewTransition(() => setJob(data.data))
      startPolling(data.data.id)
      void fetchHealth()
      notify('Job started')
    } catch {
      setUrlError('Network error — check that the server is running and try again.')
    } finally {
      setIsSubmitting(false)
    }
  }, [url, aspectRatio, quality, clipDuration, addCaptions, addBroll, numClips, startPolling, fetchHealth, notify])

  const handleReset = useCallback(() => {
    stopPolling()
    persistJobId(null)
    runViewTransition(() => {
      setJob(null)
      setUrl('')
      setUrlError('')
    })
    void fetchHealth()
    window.setTimeout(() => inputRef.current?.focus(), 80)
  }, [stopPolling, fetchHealth])

  // Global Cmd/Ctrl + Enter shortcut when idle
  useEffect(() => {
    if (job) return
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isSubmitting) {
        e.preventDefault()
        void handleSubmit()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [job, isSubmitting, handleSubmit])

  const isActive = Boolean(job && job.status !== 'done' && job.status !== 'error')
  const isDone = job?.status === 'done'
  const isError = job?.status === 'error'

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        health={health}
        showReset={Boolean(job)}
        onReset={handleReset}
        onSelectJob={(id) => void loadJobById(id)}
        activeJobId={job?.id ?? null}
      />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8 lg:pt-14">
        {!job && (
          <div className="animate-view-enter space-y-6 sm:space-y-8">
            {/* Hero */}
            <section className="max-w-2xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                <span>One link → viral short</span>
              </div>

              <h1 className="font-display text-[clamp(2rem,5vw,3.45rem)] font-bold leading-[1.06] tracking-[-0.03em] text-text">
                Turn long videos into{' '}
                <span className="text-accent">shareable clips</span> in under two minutes.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-text-muted sm:text-base">
                Paste a YouTube link. ClipForge finds the strongest hooks, reframes the video to
                your format, burns in timed captions, and hands you a ready-to-post MP4.
              </p>
            </section>

            {/* URL Input + live thumbnail */}
            <UrlDropzone
              url={url}
              urlError={urlError}
              isSubmitting={isSubmitting}
              inputRef={inputRef}
              onUrlChange={(val) => {
                setUrl(val)
                if (urlError) setUrlError('')
              }}
              onSubmit={() => void handleSubmit()}
              onNotify={notify}
            />

            {/* Configurator + live frame preview */}
            <ClipConfigurator
              aspectRatio={aspectRatio}
              quality={quality}
              numClips={numClips}
              clipDuration={clipDuration}
              addCaptions={addCaptions}
              addBroll={addBroll}
              onAspectRatioChange={setAspectRatio}
              onQualityChange={setQuality}
              onNumClipsChange={setNumClips}
              onClipDurationChange={setClipDuration}
              onAddCaptionsChange={setAddCaptions}
              onAddBrollChange={setAddBroll}
            />

            {/* Value props */}
            <section
              aria-label="Features"
              className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3 sm:gap-4"
            >
              {FEATURES.map((item, i) => {
                const Icon = item.icon
                return (
                  <div
                    key={item.title}
                    className="animate-fade-up rounded-xl border border-border/80 bg-surface/55 p-4 transition-colors hover:border-border-strong"
                    style={{ animationDelay: `${120 + i * 70}ms` }}
                  >
                    <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-elevated text-accent">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="font-display text-sm font-semibold text-text">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-text-muted">
                      {item.desc}
                    </p>
                  </div>
                )
              })}
            </section>
          </div>
        )}

        {job && isActive && (
          <div className="animate-view-enter pt-2">
            <PipelineStepper job={job} onCancel={handleReset} />
          </div>
        )}

        {job && isError && (
          <div className="animate-view-enter pt-2">
            <ErrorPanel
              message={job.error ?? job.message}
              onReset={handleReset}
              onNotify={notify}
            />
          </div>
        )}

        {job && isDone && (
          <div className="animate-view-enter pt-2">
            <ClipResults job={job} onReset={handleReset} onNotify={notify} />
          </div>
        )}
      </main>

      <footer className="mt-auto border-t border-border/70">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4 font-mono text-[11px] text-text-subtle sm:px-6 lg:px-8">
          <span>ClipForge · Self-contained viral clip studio</span>
          <span className="hidden sm:inline">
            Shortcut: <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-text-muted">Ctrl+Enter</kbd> to analyze
          </span>
        </div>
      </footer>

      <Toast message={toast} />
    </div>
  )
}
