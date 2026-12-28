'use client'

import { useEffect, useState } from 'react'
import { Check, Clock, X } from 'lucide-react'
import { JobState } from '@/types'
import { cn, formatDuration } from '@/lib/utils'
import { SpotlightCard } from './SpotlightCard'

const STEPS: Array<{ key: string; label: string }> = [
  { key: 'downloading', label: 'Download' },
  { key: 'transcribing', label: 'Transcribe' },
  { key: 'analyzing', label: 'AI Score' },
  { key: 'captioning', label: 'Captions' },
  { key: 'rendering', label: 'Render' },
  { key: 'done', label: 'Done' },
]

interface PipelineStepperProps {
  job: JobState
  onCancel: () => void
}

export function PipelineStepper({ job, onCancel }: PipelineStepperProps) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const elapsedSeconds = Math.max(0, Math.floor((now - job.createdAt) / 1000))
  const stepKeys = STEPS.map((s) => s.key)
  const currentIdx = stepKeys.indexOf(job.status)
  const isQueued = job.status === 'queued'

  return (
    <SpotlightCard className="overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-7 sm:py-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
            <span className="h-2 w-2 rounded-full bg-accent animate-pulse-dot" />
            <span>{isQueued ? 'Queued' : 'Processing'}</span>
          </div>
          {job.videoTitle ? (
            <h2 className="mt-1 truncate font-display text-base font-semibold text-text sm:text-lg">
              {job.videoTitle}
            </h2>
          ) : (
            <p className="mt-1 truncate font-mono text-xs text-text-muted">
              {job.options.url}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-elevated px-2.5 py-1 font-mono text-xs tabular-nums text-text-muted">
            <Clock className="h-3.5 w-3.5 text-text-subtle" />
            <span>{formatDuration(elapsedSeconds)}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel tracking and start over"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-bg px-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-muted transition-colors hover:border-danger/60 hover:text-danger"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cancel</span>
          </button>
        </div>
      </div>

      {/* Stepper + Progress */}
      <div className="space-y-6 px-4 py-5 sm:px-7 sm:py-7">
        {/* Mobile/Tablet compact grid */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:hidden">
          {STEPS.map((step, i) => {
            const done = currentIdx > -1 && i < currentIdx
            const active = i === currentIdx
            return (
              <div
                key={step.key}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-2.5 py-2 font-mono text-[10px] uppercase tracking-[0.06em] transition-colors',
                  done
                    ? 'border-accent/40 bg-accent/10 text-accent'
                    : active
                      ? 'border-accent bg-elevated text-text'
                      : 'border-border bg-bg/60 text-text-subtle'
                )}
              >
                <span
                  className={cn(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                    done
                      ? 'bg-accent text-bg'
                      : active
                        ? 'border border-accent bg-accent/20'
                        : 'border border-border-strong'
                  )}
                >
                  {done ? (
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  ) : (
                    active && <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse-dot" />
                  )}
                </span>
                <span className="truncate">{step.label}</span>
              </div>
            )
          })}
        </div>

        {/* Desktop horizontal timeline */}
        <div className="hidden items-center md:flex">
          {STEPS.map((step, i) => {
            const done = currentIdx > -1 && i < currentIdx
            const active = i === currentIdx
            return (
              <div
                key={step.key}
                className={cn('flex items-center', i < STEPS.length - 1 && 'flex-1')}
              >
                <div className="flex flex-col items-center gap-2">
                  <div
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-300',
                      done
                        ? 'border-accent bg-accent text-bg shadow-[0_0_16px_rgba(168,255,68,0.3)]'
                        : active
                          ? 'border-accent bg-accent/15 shadow-[0_0_18px_rgba(168,255,68,0.22)]'
                          : 'border-border-strong bg-bg'
                    )}
                  >
                    {done ? (
                      <Check className="h-4 w-4 stroke-[2.75]" />
                    ) : (
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          active ? 'bg-accent animate-pulse-dot' : 'bg-border-strong'
                        )}
                      />
                    )}
                  </div>
                  <span
                    className={cn(
                      'whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.1em]',
                      done || active ? 'text-accent' : 'text-text-subtle'
                    )}
                  >
                    {step.label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className="mx-2 mb-6 h-px flex-1 overflow-hidden bg-border">
                    <div
                      className={cn(
                        'h-full bg-accent transition-all duration-500',
                        done ? 'w-full' : 'w-0'
                      )}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Progress bar */}
        <div className="space-y-2.5">
          <div
            role="progressbar"
            aria-valuenow={job.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={job.message}
            className="relative h-2 w-full overflow-hidden rounded-full bg-bg border border-border"
          >
            <div
              className={cn(
                'relative h-full overflow-hidden rounded-full bg-accent shadow-[0_0_16px_rgba(168,255,68,0.55)] transition-[width] duration-500 ease-out',
                isQueued ? 'animate-shimmer w-1/4 opacity-70' : 'animate-shimmer'
              )}
              style={isQueued ? undefined : { width: `${Math.max(3, job.progress)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <span className="text-text-muted">{job.message}</span>
            <span className="tabular-nums font-semibold text-accent">
              {isQueued ? 'Waiting' : `${job.progress}%`}
            </span>
          </div>
        </div>

        {/* Config summary pills */}
        <div className="flex flex-wrap gap-1.5 border-t border-border pt-4">
          {[
            job.options.aspectRatio,
            job.options.quality,
            `${job.options.clipDuration}s target`,
            `${job.options.numClips ?? 1} ${(job.options.numClips ?? 1) > 1 ? 'clips' : 'clip'}`,
            job.options.addCaptions ? 'Captions on' : 'Captions off',
            job.options.addBroll ? 'B-Roll on' : 'B-Roll off',
          ].map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-border bg-bg/70 px-2 py-0.5 font-mono text-[10px] text-text-subtle"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </SpotlightCard>
  )
}
