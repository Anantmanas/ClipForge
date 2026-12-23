export default function Loading() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* Header skeleton */}
      <div className="h-16 border-b border-border/80 bg-bg/75 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="relative h-8 w-8 overflow-hidden rounded-md bg-elevated animate-shimmer" />
            <div className="relative h-4 w-24 overflow-hidden rounded bg-elevated animate-shimmer" />
          </div>
          <div className="relative h-7 w-28 overflow-hidden rounded-full bg-elevated animate-shimmer" />
        </div>
      </div>

      {/* Main skeleton */}
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 pb-16 pt-12 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-4">
          <div className="relative h-6 w-44 overflow-hidden rounded-full bg-elevated animate-shimmer" />
          <div className="relative h-12 w-full overflow-hidden rounded-lg bg-elevated animate-shimmer" />
          <div className="relative h-12 w-4/5 overflow-hidden rounded-lg bg-elevated animate-shimmer" />
          <div className="relative h-5 w-3/4 overflow-hidden rounded bg-surface animate-shimmer" />
        </div>

        <div className="relative h-16 w-full overflow-hidden rounded-xl border border-border bg-surface animate-shimmer" />
        <div className="relative h-80 w-full overflow-hidden rounded-xl border border-border bg-surface animate-shimmer" />
      </main>
    </div>
  )
}
