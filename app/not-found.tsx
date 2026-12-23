import Link from 'next/link'
import { ArrowLeft, Film } from 'lucide-react'
import { Header } from '@/components/Header'
import { SpotlightCard } from '@/components/SpotlightCard'
import { MagneticWrapper } from '@/components/MagneticButton'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header health={null} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-4 py-16 sm:px-6">
        <SpotlightCard className="w-full p-8 text-center sm:p-12">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-border-strong bg-elevated text-accent">
            <Film className="h-6 w-6" />
          </div>

          <div className="font-mono text-6xl font-bold tracking-tighter text-accent sm:text-7xl">
            404
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-text sm:text-3xl">
            This frame wasn&apos;t found
          </h1>
          <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-text-muted">
            The page or clip link you opened doesn&apos;t exist, or it expired after the retention
            window.
          </p>

          <div className="mt-7 flex justify-center">
            <MagneticWrapper>
              <Link
                href="/"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-6 font-mono text-xs font-bold uppercase tracking-[0.08em] text-bg shadow-[0_6px_22px_-8px_rgba(168,255,68,0.6)] transition-colors hover:bg-[#b8ff63]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back to ClipForge</span>
              </Link>
            </MagneticWrapper>
          </div>
        </SpotlightCard>
      </main>
    </div>
  )
}
