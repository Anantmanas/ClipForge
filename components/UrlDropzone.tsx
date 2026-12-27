'use client'

import { useState, RefObject } from 'react'
import { ArrowRight, ClipboardPaste, Loader2, X, CheckCircle2, AlertCircle } from 'lucide-react'
import { extractVideoId, cn } from '@/lib/utils'
import { YouTubeIcon } from './Icons'
import { SpotlightCard } from './SpotlightCard'
import { MagneticWrapper } from './MagneticButton'

interface UrlDropzoneProps {
  url: string
  urlError: string
  isSubmitting: boolean
  inputRef: RefObject<HTMLInputElement | null>
  onUrlChange: (val: string) => void
  onSubmit: () => void
  onNotify: (msg: string) => void
}

export function UrlDropzone({
  url,
  urlError,
  isSubmitting,
  inputRef,
  onUrlChange,
  onSubmit,
  onNotify,
}: UrlDropzoneProps) {
  const [focused, setFocused] = useState(false)
  const [thumbFailedFor, setThumbFailedFor] = useState<string | null>(null)

  const videoId = extractVideoId(url.trim())
  const showThumb = Boolean(videoId && thumbFailedFor !== videoId)

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text.trim()) {
        onUrlChange(text.trim())
        onNotify('Link pasted from clipboard')
        inputRef.current?.focus()
      } else {
        onNotify('Clipboard is empty')
      }
    } catch {
      onNotify('Press Ctrl+V (or ⌘V) to paste')
      inputRef.current?.focus()
    }
  }

  return (
    <div className="space-y-3">
      <SpotlightCard
        className={cn(
          'p-1.5 transition-[border-color,box-shadow] duration-200 sm:p-2',
          urlError
            ? 'border-danger/70 shadow-[0_0_0_3px_rgba(255,84,84,0.12)]'
            : focused
              ? 'border-accent/60 shadow-[0_0_0_3px_rgba(168,255,68,0.1)]'
              : 'border-border'
        )}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-2.5 pr-1 sm:pl-3">
            <span className={cn('shrink-0 transition-colors', videoId ? 'text-accent' : 'text-text-subtle')}>
              <YouTubeIcon className="h-5 w-5" />
            </span>

            <input
              ref={inputRef}
              id="youtube-url-input"
              name="youtubeUrl"
              type="url"
              value={url}
              onChange={(e) => onUrlChange(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isSubmitting) onSubmit()
              }}
              placeholder="https://www.youtube.com/watch?v=..."
              aria-label="YouTube video URL"
              aria-invalid={Boolean(urlError)}
              autoComplete="off"
              spellCheck={false}
              data-cursor="input"
              className="h-11 min-w-0 flex-1 bg-transparent font-mono text-[13px] text-text placeholder:text-text-subtle focus:outline-none sm:text-sm"
            />

            {url ? (
              <button
                type="button"
                onClick={() => {
                  onUrlChange('')
                  inputRef.current?.focus()
                }}
                aria-label="Clear URL"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-subtle transition-colors hover:bg-elevated hover:text-text"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePaste}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border bg-elevated px-2.5 font-mono text-[11px] text-text-muted transition-colors hover:border-border-strong hover:text-text"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span>Paste</span>
              </button>
            )}
          </div>

          <MagneticWrapper className="w-full sm:w-auto">
            <button
              type="button"
              onClick={onSubmit}
              disabled={isSubmitting}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-6 font-mono text-xs font-bold uppercase tracking-[0.08em] text-bg shadow-[0_6px_24px_-6px_rgba(168,255,68,0.55)] transition-[background-color,opacity,box-shadow] hover:bg-[#b8ff63] hover:shadow-[0_10px_30px_-6px_rgba(168,255,68,0.7)] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:min-w-[146px]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Starting…</span>
                </>
              ) : (
                <>
                  <span>Analyze</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </MagneticWrapper>
        </div>
      </SpotlightCard>

      {urlError && (
        <div
          role="alert"
          className="animate-slide-down flex items-center gap-2 px-1 font-mono text-xs text-danger"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{urlError}</span>
        </div>
      )}

      {videoId && !urlError && (
        <div className="animate-slide-down flex items-center gap-3 rounded-xl border border-border bg-surface/85 p-2.5 sm:gap-4 sm:p-3">
          {showThumb && (
            <div
              data-cursor="preview"
              className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-elevated sm:w-32"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://img.youtube.com/vi/${videoId}/hqdefault.jpg`}
                alt="YouTube video preview thumbnail"
                onError={() => setThumbFailedFor(videoId)}
                className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
              />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-accent">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>YouTube link detected</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-xs text-text-muted">
              Video ID: {videoId}
            </div>
            <div className="mt-1 hidden text-xs text-text-subtle sm:block">
              Press <kbd className="rounded border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-text-muted">Enter</kbd> to start extracting clips.
            </div>
          </div>

          <button
            type="button"
            onClick={() => onUrlChange('')}
            aria-label="Remove video link"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-transparent text-text-subtle transition-colors hover:border-border hover:bg-elevated hover:text-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
