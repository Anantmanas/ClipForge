'use client'

import { CheckCircle2 } from 'lucide-react'

export function Toast({ message }: { message: string | null }) {
  if (!message) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-slide-down pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 sm:left-auto sm:right-6 sm:translate-x-0"
    >
      <div className="flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-accent/45 bg-surface/95 px-4 py-2 font-mono text-xs text-text shadow-[0_12px_36px_-10px_rgba(0,0,0,0.85)] backdrop-blur-md">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-accent" />
        <span className="truncate">{message}</span>
      </div>
    </div>
  )
}
