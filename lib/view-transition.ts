export function runViewTransition(update: () => void): void {
  if (typeof document === 'undefined') {
    update()
    return
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> }
  }

  if (prefersReduced || typeof doc.startViewTransition !== 'function') {
    update()
    return
  }

  try {
    doc.startViewTransition(update)
  } catch {
    update()
  }
}
