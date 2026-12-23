'use client'

import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Link2,
  Plus,
  RotateCcw,
  Star,
} from 'lucide-react'
import { AspectRatio, ClipCandidate, JobState } from '@/types'
import { cn, formatDuration } from '@/lib/utils'
import { SpotlightCard } from './SpotlightCard'
import { MagneticWrapper } from './MagneticButton'

const SCORE_META: Array<{
  key: keyof Omit<ClipCandidate['score'], 'total'>
  label: string
  weight: string
}> = [
  { key: 'hook', label: 'Hook', weight: '30% weight — grabs attention in first 2s' },
  { key: 'emotion', label: 'Emotion', weight: '20% weight — triggers joy, surprise, or awe' },
  { key: 'curiosity', label: 'Curiosity', weight: '20% weight — drives shares & comments' },
  { key: 'retention', label: 'Retention', weight: '15% weight — keeps viewers watching to the end' },
  { key: 'humor', label: 'Humor', weight: '10% weight — genuine comedic payoff' },
  { key: 'storyPayoff', label: 'Payoff', weight: '5% weight — satisfying arc or reveal' },
]

function ScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score * 10)))
  const radius = 26
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference
  const color = clamped >= 70 ? 'var(--accent)' : clamped >= 50 ? 'var(--warning)' : 'var(--text-muted)'

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center" aria-label={`Viral score ${clamped} out of 100`}>
      <svg className="h-full w-full -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="var(--border)"
          strokeWidth="4.5"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-mono text-lg font-bold tabular-nums" style={{ color }}>
          {clamped}
        </span>
        <span className="font-mono text-[9px] text-text-subtle">/100</span>
      </div>
    </div>
  )
}

function ScoreBar({
  label,
  value,
  tooltip,
}: {
  label: string
  value: number
  tooltip: string
}) {
  const pct = Math.max(0, Math.min(100, Math.round((value / 10) * 100)))
  const barClass =
    value >= 7 ? 'bg-accent' : value >= 5 ? 'bg-warning' : 'bg-text-subtle'

  return (
    <div className="flex items-center gap-2.5" title={tooltip}>
      <span className="w-[72px] shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] text-text-subtle">
        {label}
      </span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-bg">
        <div
          className={cn('h-full rounded-full transition-[width] duration-700 ease-out', barClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        className={cn(
          'w-7 shrink-0 text-right font-mono text-[11px] tabular-nums',
          value >= 7 ? 'text-accent' : 'text-text-muted'
        )}
      >
        {value.toFixed(1)}
      </span>
    </div>
  )
}

function getInlinePreviewUrl(outputUrl: string): string {
  return outputUrl.includes('?') ? `${outputUrl}&inline=1` : `${outputUrl}?inline=1`
}

function ClipCard({
  clip,
  rank,
  aspectRatio,
  onNotify,
}: {
  clip: ClipCandidate
  rank: number
  aspectRatio: AspectRatio
  onNotify: (msg: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [copiedTranscript, setCopiedTranscript] = useState(false)

  const handleCopyTranscript = async () => {
    try {
      await navigator.clipboard.writeText(clip.transcript)
      setCopiedTranscript(true)
      onNotify('Transcript copied')
      window.setTimeout(() => setCopiedTranscript(false), 1800)
    } catch {
      onNotify('Could not copy transcript')
    }
  }

  const handleCopyLink = async () => {
    if (!clip.outputUrl) return
    try {
      const fullUrl = new URL(clip.outputUrl, window.location.origin).toString()
      await navigator.clipboard.writeText(fullUrl)
      onNotify('Download link copied')
    } catch {
      onNotify('Could not copy link')
    }
  }

  const videoAspectClass =
    aspectRatio === '9:16'
      ? 'aspect-[9/16] max-w-[210px]'
      : aspectRatio === '1:1'
        ? 'aspect-square max-w-[230px]'
        : 'aspect-video max-w-[280px]'

  return (
    <SpotlightCard
      className="animate-fade-up overflow-hidden p-4 sm:p-5"
      style={{ animationDelay: `${rank * 85}ms` }}
    >
      <div className={cn('grid gap-5', clip.outputUrl ? 'lg:grid-cols-[auto_1fr]' : 'grid-cols-1')}>
        {/* Inline playable preview */}
        {clip.outputUrl && (
          <div className="flex justify-center lg:justify-start">
            <div
              data-cursor="play"
              className={cn(
                'w-full overflow-hidden rounded-lg border border-border-strong bg-bg shadow-[0_12px_30px_-16px_rgba(0,0,0,0.9)]',
                videoAspectClass
              )}
            >
              <video
                src={getInlinePreviewUrl(clip.outputUrl)}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full bg-black object-contain"
              />
            </div>
          </div>
        )}

        {/* Details & scores */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em]',
                    rank === 0 ? 'bg-accent text-bg' : 'border border-border-strong bg-elevated text-text-muted'
                  )}
                >
                  {rank === 0 && <Star className="h-2.5 w-2.5 fill-current" />}
                  #{rank + 1} {rank === 0 ? 'Best match' : 'Candidate'}
                </span>
                <span className="font-mono text-xs tabular-nums text-text-muted">
                  {formatDuration(clip.startTime)} → {formatDuration(clip.endTime)}
                </span>
                <span className="rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-text-subtle">
                  {clip.duration.toFixed(1)}s
                </span>
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-text">
                {clip.reason}
              </p>
            </div>

            <ScoreRing score={clip.score.total} />
          </div>

          {/* Breakdown bars */}
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border pt-3.5 sm:grid-cols-2">
            {SCORE_META.map((item) => (
              <ScoreBar
                key={item.key}
                label={item.label}
                value={clip.score[item.key]}
                tooltip={item.weight}
              />
            ))}
          </div>

          {/* Transcript */}
          <div className="rounded-lg border border-border bg-bg/70 p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-text-subtle">
                Transcript
              </span>
              <div className="flex items-center gap-1.5">
                {clip.transcript.length > 160 && (
                  <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] text-text-muted transition-colors hover:bg-elevated hover:text-text"
                  >
                    {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    <span>{expanded ? 'Less' : 'More'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-cursor="copy"
                  onClick={handleCopyTranscript}
                  className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 font-mono text-[10px] text-text-muted transition-colors hover:border-border-strong hover:text-text"
                >
                  {copiedTranscript ? (
                    <>
                      <Check className="h-3 w-3 text-accent" />
                      <span className="text-accent">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <p
              className={cn(
                'font-mono text-[11.5px] leading-relaxed text-text-muted',
                !expanded && 'line-clamp-3'
              )}
            >
              {clip.transcript}
            </p>
          </div>

          {/* Actions */}
          {clip.outputUrl && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <MagneticWrapper>
                <a
                  href={clip.outputUrl}
                  download
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bg shadow-[0_6px_22px_-8px_rgba(168,255,68,0.6)] transition-colors hover:bg-[#b8ff63]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download MP4</span>
                </a>
              </MagneticWrapper>

              <button
                type="button"
                data-cursor="copy"
                onClick={handleCopyLink}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-elevated px-3.5 font-mono text-xs text-text-muted transition-colors hover:border-accent/50 hover:text-text"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Copy link</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </SpotlightCard>
  )
}

export function ClipResults({
  job,
  onReset,
  onNotify,
}: {
  job: JobState
  onReset: () => void
  onNotify: (msg: string) => void
}) {
  const candidates = job.candidates ?? []
  const renderedCount = candidates.filter((c) => Boolean(c.outputUrl)).length

  return (
    <div className="space-y-6">
      {/* Success banner */}
      <SpotlightCard className="border-accent/50 bg-[linear-gradient(135deg,rgba(168,255,68,0.11)_0%,rgba(18,20,24,0.96)_60%)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-accent">
              <Check className="h-3.5 w-3.5 stroke-[3]" />
              <span>{renderedCount > 1 ? `${renderedCount} clips ready` : 'Clip ready'}</span>
            </div>
            <h2 className="mt-1 truncate font-display text-lg font-bold text-text sm:text-xl">
              {job.videoTitle ?? 'Your viral clip'}
            </h2>
            {job.selectedClip && (
              <p className="mt-1 font-mono text-xs tabular-nums text-text-muted">
                Top moment: {formatDuration(job.selectedClip.startTime)} →{' '}
                {formatDuration(job.selectedClip.endTime)} ·{' '}
                {Math.round(job.selectedClip.score.total * 10)}/100 score
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {job.outputUrl && (
              <MagneticWrapper>
                <a
                  href={job.outputUrl}
                  download
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-5 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bg shadow-[0_6px_22px_-8px_rgba(168,255,68,0.65)] transition-colors hover:bg-[#b8ff63]"
                >
                  <Download className="h-4 w-4" />
                  <span>{renderedCount > 1 ? 'Download #1' : 'Download MP4'}</span>
                </a>
              </MagneticWrapper>
            )}
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-elevated px-4 font-mono text-xs uppercase tracking-[0.06em] text-text transition-colors hover:border-accent/50 hover:text-accent"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New clip</span>
            </button>
          </div>
        </div>
      </SpotlightCard>

      {/* Candidates */}
      {candidates.length > 0 && (
        <section className="space-y-3" aria-label="AI scored clip candidates">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-subtle">
              Ranked moments ({candidates.length})
            </h3>
            <span className="hidden font-mono text-[10px] text-text-subtle sm:inline">
              Hover any score bar for its weight
            </span>
          </div>
          <div className="space-y-4">
            {candidates.map((clip, i) => (
              <ClipCard
                key={`${clip.startTime}-${clip.endTime}-${i}`}
                clip={clip}
                rank={i}
                aspectRatio={job.options.aspectRatio}
                onNotify={onNotify}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export function ErrorPanel({
  message,
  onReset,
  onNotify,
}: {
  message: string
  onReset: () => void
  onNotify: (msg: string) => void
}) {
  const [showDetails, setShowDetails] = useState(true)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      onNotify('Error details copied')
    } catch {
      onNotify('Could not copy error')
    }
  }

  return (
    <SpotlightCard className="border-danger/55 bg-[linear-gradient(135deg,rgba(255,84,84,0.09)_0%,rgba(18,20,24,0.97)_60%)] p-5 sm:p-7">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-danger/40 bg-danger/10 text-danger">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-danger">
              Could not create clip
            </div>
            <h2 className="mt-1 font-display text-lg font-semibold text-text">
              Processing stopped before finishing
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="inline-flex items-center gap-1 font-mono text-[11px] text-text-muted transition-colors hover:text-text"
          >
            {showDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            <span>{showDetails ? 'Hide details' : 'Show details'}</span>
          </button>

          {showDetails && (
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-bg/85 p-3 font-mono text-xs leading-relaxed text-text-muted">
              {message || 'An unexpected error occurred during processing.'}
            </pre>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <MagneticWrapper>
              <button
                type="button"
                onClick={onReset}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-5 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bg transition-colors hover:bg-[#b8ff63]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Try again</span>
              </button>
            </MagneticWrapper>

            <button
              type="button"
              data-cursor="copy"
              onClick={handleCopy}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-elevated px-3.5 font-mono text-xs text-text-muted transition-colors hover:text-text"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy error</span>
            </button>
          </div>
        </div>
      </div>
    </SpotlightCard>
  )
}
