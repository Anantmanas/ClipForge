'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Plus } from 'lucide-react'
import { JobStatus } from '@/types'
import { cn } from '@/lib/utils'

export interface ServerHealth {
  ok: boolean
  activeJobs: number
  queuedJobs: number
}

export interface RecentJobSummary {
  id: string
  status: JobStatus
  progress: number
  message: string
  videoTitle?: string
  url: string
  aspectRatio: string
  quality: string
  createdAt: number
  updatedAt: number
}

interface HeaderProps {
  health: ServerHealth | null
  showReset?: boolean
  onReset?: () => void
  onSelectJob?: (id: string) => void
  activeJobId?: string | null
}

function statusDotColor(status: JobStatus): string {
  if (status === 'done') return 'bg-accent'
  if (status === 'error') return 'bg-danger'
  if (status === 'queued') return 'bg-warning animate-pulse-dot'
  return 'bg-accent animate-pulse-dot'
}

function statusText(status: JobStatus, progress: number): string {
  if (status === 'done') return 'Ready'
  if (status === 'error') return 'Failed'
  if (status === 'queued') return 'Queued'
  return `${progress}%`
}

export function Header({
  health,
  showReset = false,
  onReset,
  onSelectJob,
  activeJobId,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [jobs, setJobs] = useState<RecentJobSummary[]>([])
  const [loadingJobs, setLoadingJobs] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  let statusLabel = 'Checking'
  let dotClass = 'bg-text-subtle'

  if (health) {
    if (!health.ok) {
      statusLabel = 'Offline'
      dotClass = 'bg-danger'
    } else if (health.queuedJobs > 0) {
      statusLabel = `${health.activeJobs} active · ${health.queuedJobs} queued`
      dotClass = 'bg-warning animate-pulse-dot'
    } else if (health.activeJobs > 0) {
      statusLabel = `${health.activeJobs} processing`
      dotClass = 'bg-accent animate-pulse-dot'
    } else {
      statusLabel = 'Studio ready'
      dotClass = 'bg-accent'
    }
  }

  useEffect(() => {
    if (!menuOpen) return
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [menuOpen])

  const handleToggleMenu = async () => {
    if (!onSelectJob) return
    const nextOpen = !menuOpen
    setMenuOpen(nextOpen)
    if (!nextOpen) return
    setLoadingJobs(true)
    try {
      const res = await fetch('/api/jobs', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      if (data.success && Array.isArray(data.data)) {
        setJobs(data.data)
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingJobs(false)
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-bg/75 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          onClick={(e) => {
            if (showReset && onReset) {
              e.preventDefault()
              onReset()
            }
          }}
          className="group flex items-center gap-2.5 rounded-lg py-1 pr-2 transition-opacity hover:opacity-90"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent font-mono text-xs font-bold tracking-tight text-bg shadow-[0_0_20px_rgba(168,255,68,0.22)] transition-transform duration-200 group-hover:scale-105">
            CF
          </span>
          <div className="leading-tight">
            <div className="font-display text-[15px] font-bold tracking-tight text-text">
              ClipForge
            </div>
            <div className="hidden font-mono text-[9px] uppercase tracking-[0.14em] text-text-subtle sm:block">
              Viral Clip Studio
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          <div ref={menuRef} className="relative">
            {onSelectJob ? (
              <button
                type="button"
                onClick={() => void handleToggleMenu()}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-live="polite"
                title="View active and recent jobs"
                className="flex items-center gap-2 rounded-full border border-border bg-surface/90 px-2.5 py-1 transition-colors hover:border-border-strong hover:bg-elevated sm:px-3"
              >
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} />
                <span className="max-w-[140px] truncate whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.08em] text-text-muted sm:max-w-none sm:text-[11px]">
                  {statusLabel}
                </span>
                <ChevronDown
                  className={cn(
                    'h-3 w-3 text-text-subtle transition-transform duration-150',
                    menuOpen && 'rotate-180'
                  )}
                />
              </button>
            ) : (
              <div
                className="flex items-center gap-2 rounded-full border border-border bg-surface/90 px-2.5 py-1 sm:px-3"
                aria-live="polite"
              >
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} />
                <span className="max-w-[140px] truncate whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.08em] text-text-muted sm:max-w-none sm:text-[11px]">
                  {statusLabel}
                </span>
              </div>
            )}

            {menuOpen && onSelectJob && (
              <div
                role="menu"
                className="animate-slide-down fixed inset-x-3 top-[68px] overflow-hidden rounded-xl border border-border-strong bg-surface/98 shadow-[0_18px_48px_-14px_rgba(0,0,0,0.9)] backdrop-blur-md sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80"
              >
                <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-text-subtle">
                  <span>Recent jobs</span>
                  <span className="tabular-nums">{jobs.length}</span>
                </div>

                <div className="max-h-72 overflow-y-auto p-1.5">
                  {loadingJobs ? (
                    <div className="px-3 py-4 text-center font-mono text-xs text-text-subtle">
                      Loading…
                    </div>
                  ) : jobs.length === 0 ? (
                    <div className="px-3 py-4 text-center font-mono text-xs text-text-subtle">
                      No active or recent jobs yet.
                    </div>
                  ) : (
                    jobs.map((item) => {
                      const isCurrent = activeJobId === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuOpen(false)
                            onSelectJob(item.id)
                          }}
                          className={cn(
                            'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                            isCurrent
                              ? 'bg-elevated text-text'
                              : 'hover:bg-elevated/70'
                          )}
                        >
                          <span
                            className={cn(
                              'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                              statusDotColor(item.status)
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-text">
                              {item.videoTitle || item.url}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[10px] text-text-subtle">
                              <span className="truncate">{item.message}</span>
                              <span className="shrink-0 tabular-nums text-text-muted">
                                {statusText(item.status, item.progress)}
                              </span>
                            </div>
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {showReset && onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-elevated px-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-text transition-colors hover:border-accent/60 hover:text-accent sm:px-3"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New clip</span>
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
