'use client'

import Link from 'next/link'
import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ServerHealth {
  ok: boolean
  activeJobs: number
  queuedJobs: number
}

interface HeaderProps {
  health: ServerHealth | null
  showReset?: boolean
  onReset?: () => void
}

export function Header({ health, showReset = false, onReset }: HeaderProps) {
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
          <div
            className="flex items-center gap-2 rounded-full border border-border bg-surface/90 px-2.5 py-1 sm:px-3"
            aria-live="polite"
          >
            <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', dotClass)} />
            <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.08em] text-text-muted sm:text-[11px]">
              {statusLabel}
            </span>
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
