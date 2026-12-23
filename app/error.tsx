'use client'

import { useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react'
import { Header } from '@/components/Header'
import { SpotlightCard } from '@/components/SpotlightCard'
import { MagneticWrapper } from '@/components/MagneticButton'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const [showDetails, setShowDetails] = useState(false)

  return (
    <div className="flex min-h-screen flex-col">
      <Header health={{ ok: false, activeJobs: 0, queuedJobs: 0 }} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <SpotlightCard className="w-full border-danger/50 p-7 sm:p-10">
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-danger/40 bg-danger/10 text-danger">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-danger">
                Unexpected error
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-text">
                Something interrupted the studio
              </h1>
              <p className="text-sm leading-relaxed text-text-muted">
                You can retry rendering this view or return to the main screen to start a fresh
                clip.
              </p>

              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-text-muted transition-colors hover:text-text"
              >
                {showDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>{showDetails ? 'Hide details' : 'Show details'}</span>
              </button>

              {showDetails && (
                <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-bg p-3 font-mono text-xs text-text-muted">
                  {error.message || 'Unknown client error'}
                  {error.digest ? `\nDigest: ${error.digest}` : ''}
                </pre>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <MagneticWrapper>
                  <button
                    type="button"
                    onClick={() => reset()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-5 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bg transition-colors hover:bg-[#b8ff63]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Try again</span>
                  </button>
                </MagneticWrapper>

                <Link
                  href="/"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-elevated px-4 font-mono text-xs uppercase tracking-[0.06em] text-text transition-colors hover:border-accent/50 hover:text-accent"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back home</span>
                </Link>
              </div>
            </div>
          </div>
        </SpotlightCard>
      </main>
    </div>
  )
}
