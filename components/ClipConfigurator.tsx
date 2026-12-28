'use client'

import { useState } from 'react'
import { Captions, Sparkles } from 'lucide-react'
import { AspectRatio, Quality } from '@/types'
import { cn, formatDuration } from '@/lib/utils'
import { SpotlightCard } from './SpotlightCard'

interface SegmentOption<T extends string> {
  value: T
  label: string
}

function SegmentGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: SegmentOption<T>[]
  value: T
  onChange: (v: T) => void
}) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  )

  return (
    <div className="space-y-2">
      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-subtle">
        {label}
      </div>
      <div
        role="radiogroup"
        aria-label={label}
        className="relative grid rounded-lg border border-border bg-bg p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1 top-1 left-1 rounded-md bg-accent shadow-[0_2px_12px_rgba(168,255,68,0.28)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            width: `calc((100% - 8px) / ${options.length})`,
            transform: `translateX(${activeIdx * 100}%)`,
          }}
        />
        {options.map((opt) => {
          const active = opt.value === value
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                'relative z-10 h-8 rounded-md font-mono text-xs transition-colors duration-150',
                active ? 'font-bold text-bg' : 'font-medium text-text-muted hover:text-text'
              )}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function StudioSwitch({
  checked,
  onChange,
  label,
  description,
  icon,
  disabled,
  badge,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  description: string
  icon: React.ReactNode
  disabled?: boolean
  badge?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg border border-border bg-elevated/60 p-3 text-left transition-colors',
        disabled
          ? 'cursor-not-allowed opacity-55'
          : 'hover:border-border-strong hover:bg-elevated'
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors duration-200',
          checked ? 'border-accent bg-accent' : 'border-border-strong bg-bg'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 h-3.5 w-3.5 rounded-full transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            checked ? 'translate-x-4 bg-bg' : 'translate-x-0 bg-text-subtle'
          )}
        />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-text">
          <span className="text-text-muted">{icon}</span>
          <span>{label}</span>
          {badge && (
            <span className="rounded border border-border-strong bg-bg px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-text-subtle">
              {badge}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-text-subtle">{description}</p>
      </div>
    </button>
  )
}

function getResolution(aspectRatio: AspectRatio, quality: Quality): string {
  const shortEdge = quality === '1080p' ? 1080 : 720
  const longEdge = quality === '1080p' ? 1920 : 1280
  if (aspectRatio === '9:16') return `${shortEdge}×${longEdge}`
  if (aspectRatio === '1:1') return `${shortEdge}×${shortEdge}`
  return `${longEdge}×${shortEdge}`
}

function FramePreview({
  aspectRatio,
  quality,
  clipDuration,
  addCaptions,
  addBroll,
}: {
  aspectRatio: AspectRatio
  quality: Quality
  clipDuration: number
  addCaptions: boolean
  addBroll: boolean
}) {
  const [scrubPct, setScrubPct] = useState<number | null>(null)

  const frameSizeClass =
    aspectRatio === '9:16'
      ? 'w-[104px] aspect-[9/16]'
      : aspectRatio === '1:1'
        ? 'w-[144px] aspect-square'
        : 'w-full max-w-[208px] aspect-video'

  const scrubTime = scrubPct !== null ? Math.round((scrubPct / 100) * clipDuration) : null

  return (
    <div className="flex flex-col items-center justify-between gap-3 rounded-lg border border-border bg-bg/75 p-4 lg:h-full">
      <div className="flex w-full items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-text-subtle">
        <span>Output frame</span>
        <span className="tabular-nums text-text-muted">{getResolution(aspectRatio, quality)}</span>
      </div>

      <div className="flex min-h-[192px] w-full flex-1 items-center justify-center">
        <div
          data-cursor="preview"
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse') return
            const rect = e.currentTarget.getBoundingClientRect()
            const pct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100))
            setScrubPct(pct)
          }}
          onPointerLeave={() => setScrubPct(null)}
          className={cn(
            'relative overflow-hidden rounded-lg border border-border-strong bg-[linear-gradient(155deg,#1d222b_0%,#111317_55%,#0e1014_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_30px_-14px_rgba(0,0,0,0.85)] transition-[width,aspect-ratio] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
            frameSizeClass
          )}
        >
          {/* Subtle rule-of-thirds guides */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-20">
            <div className="absolute left-1/3 top-0 bottom-0 w-px bg-text-subtle" />
            <div className="absolute left-2/3 top-0 bottom-0 w-px bg-text-subtle" />
            <div className="absolute left-0 right-0 top-1/3 h-px bg-text-subtle" />
            <div className="absolute left-0 right-0 top-2/3 h-px bg-text-subtle" />
          </div>

          {/* Aspect label */}
          <div className="absolute left-2 top-2 rounded bg-bg/75 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-accent">
            {aspectRatio}
          </div>

          {/* B-Roll badge */}
          <div
            aria-hidden={!addBroll}
            className={cn(
              'pointer-events-none absolute right-2 top-2 rounded bg-accent/90 px-1.5 py-0.5 font-mono text-[8px] font-bold tracking-wider text-bg transition-all duration-200',
              addBroll ? 'scale-100 opacity-100' : 'scale-90 opacity-0'
            )}
          >
            B-ROLL
          </div>

          {/* Interactive caption bar preview */}
          <div
            aria-hidden={!addCaptions}
            className={cn(
              'pointer-events-none absolute inset-x-1.5 bottom-[14%] flex flex-col items-center gap-1 transition-all duration-250',
              addCaptions ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
            )}
          >
            <span className="whitespace-nowrap rounded bg-bg/85 px-1.5 py-0.5 font-mono text-[8px] font-bold tracking-wide text-text shadow-sm">
              WAIT FOR IT…
            </span>
          </div>

          {/* Hover playhead crosshair */}
          {scrubPct !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-accent/90 shadow-[0_0_8px_rgba(168,255,68,0.8)]"
              style={{ left: `${scrubPct}%` }}
            >
              <span className="absolute -top-0.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-accent" />
            </div>
          )}
        </div>
      </div>

      <div className="flex w-full items-center justify-between font-mono text-[10px] tabular-nums text-text-subtle">
        <span>{scrubTime !== null ? formatDuration(scrubTime) : '0:00'}</span>
        <span className="text-text-muted">{clipDuration}s clip</span>
      </div>
    </div>
  )
}

interface ClipConfiguratorProps {
  aspectRatio: AspectRatio
  quality: Quality
  numClips: number
  clipDuration: number
  addCaptions: boolean
  addBroll: boolean
  onAspectRatioChange: (v: AspectRatio) => void
  onQualityChange: (v: Quality) => void
  onNumClipsChange: (v: number) => void
  onClipDurationChange: (v: number) => void
  onAddCaptionsChange: (v: boolean) => void
  onAddBrollChange: (v: boolean) => void
}

const DURATION_PRESETS = [20, 30, 45]

export function ClipConfigurator({
  aspectRatio,
  quality,
  numClips,
  clipDuration,
  addCaptions,
  addBroll,
  onAspectRatioChange,
  onQualityChange,
  onNumClipsChange,
  onClipDurationChange,
  onAddCaptionsChange,
  onAddBrollChange,
}: ClipConfiguratorProps) {
  return (
    <SpotlightCard className="p-4 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.14em] text-text-subtle">
          Clip settings
        </h2>
        <span className="hidden font-mono text-[10px] text-text-subtle sm:inline">
          Hover frame to scrub timecode
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_248px]">
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SegmentGroup
              label="Aspect Ratio"
              value={aspectRatio}
              onChange={onAspectRatioChange}
              options={[
                { value: '9:16', label: '9:16' },
                { value: '1:1', label: '1:1' },
                { value: '16:9', label: '16:9' },
              ]}
            />
            <SegmentGroup
              label="Quality"
              value={quality}
              onChange={onQualityChange}
              options={[
                { value: '720p', label: '720p' },
                { value: '1080p', label: '1080p' },
              ]}
            />
            <SegmentGroup
              label="Variants"
              value={numClips === 1 ? '1' : '2'}
              onChange={(v) => onNumClipsChange(Number(v))}
              options={[
                { value: '1', label: '1 Clip' },
                { value: '2', label: '2 Clips' },
              ]}
            />
          </div>

          {/* Clip length slider + quick presets */}
          <div className="space-y-2.5 rounded-lg border border-border bg-elevated/45 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="clip-duration-slider"
                className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-subtle"
              >
                Target clip length
              </label>
              <div className="flex items-center gap-1.5">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onClipDurationChange(preset)}
                    className={cn(
                      'rounded px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors',
                      clipDuration === preset
                        ? 'bg-accent font-bold text-bg'
                        : 'border border-border bg-bg text-text-muted hover:border-border-strong hover:text-text'
                    )}
                  >
                    {preset}s
                  </button>
                ))}
                <span className="ml-1 font-mono text-xs font-bold tabular-nums text-accent">
                  {clipDuration}s
                </span>
              </div>
            </div>
            <input
              id="clip-duration-slider"
              type="range"
              min={20}
              max={45}
              value={clipDuration}
              onChange={(e) => onClipDurationChange(Number(e.target.value))}
              className="studio-slider"
            />
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-text-subtle">
              <span>20s · snappy hook</span>
              <span>45s · full story arc</span>
            </div>
          </div>

          {/* Feature switches */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <StudioSwitch
              checked={addCaptions}
              onChange={onAddCaptionsChange}
              label="Auto Captions"
              description="Burn timed subtitles into the clip"
              icon={<Captions className="h-4 w-4" />}
            />
            <StudioSwitch
              checked={addBroll}
              onChange={onAddBrollChange}
              label="AI B-Roll"
              description="Smart visual cutaways & punch-in zooms"
              icon={<Sparkles className="h-4 w-4" />}
            />
          </div>
        </div>

        <FramePreview
          aspectRatio={aspectRatio}
          quality={quality}
          clipDuration={clipDuration}
          addCaptions={addCaptions}
          addBroll={addBroll}
        />
      </div>
    </SpotlightCard>
  )
}
