'use client'

import { useEffect, useRef } from 'react'

type CursorMode = 'default' | 'action' | 'preview' | 'play' | 'copy' | 'input'

const PILL_LABELS: Partial<Record<CursorMode, string>> = {
  preview: 'FRAME',
  play: 'PLAY',
  copy: 'COPY',
}

function resolveCursorMode(target: EventTarget | null): CursorMode {
  if (!(target instanceof Element)) return 'default'
  if (target.closest('input:not([type="range"]), textarea, [contenteditable="true"]')) {
    return 'input'
  }
  const tagged = target.closest('[data-cursor]')?.getAttribute('data-cursor')
  if (tagged === 'preview' || tagged === 'play' || tagged === 'copy' || tagged === 'action' || tagged === 'input') {
    return tagged
  }
  if (target.closest('a, button, [role="switch"], [role="radio"], summary')) {
    return 'action'
  }
  return 'default'
}

export function StudioCursor() {
  const dotRef = useRef<HTMLDivElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!finePointer.matches || reducedMotion.matches) return

    const root = document.documentElement
    root.classList.add('studio-cursor-active')

    let mouseX = window.innerWidth / 2
    let mouseY = window.innerHeight / 2
    let ringX = mouseX
    let ringY = mouseY
    let visible = false
    let mode: CursorMode = 'default'
    let pressed = false
    let rafId = 0

    const applyModeStyles = () => {
      const dot = dotRef.current
      const ring = ringRef.current
      const label = labelRef.current
      if (!dot || !ring || !label) return

      const pillText = PILL_LABELS[mode]
      const show = visible && mode !== 'input'

      dot.style.opacity = show && !pillText ? '1' : '0'
      ring.style.opacity = show ? '1' : '0'

      if (pillText) {
        ring.style.width = '64px'
        ring.style.height = '28px'
        ring.style.borderRadius = '9999px'
        ring.style.borderColor = 'rgba(168, 255, 68, 0.75)'
        ring.style.backgroundColor = 'rgba(11, 12, 14, 0.88)'
        label.textContent = pillText
        label.style.opacity = '1'
      } else if (mode === 'action') {
        const size = pressed ? '34px' : '42px'
        ring.style.width = size
        ring.style.height = size
        ring.style.borderRadius = '9999px'
        ring.style.borderColor = 'rgba(168, 255, 68, 0.65)'
        ring.style.backgroundColor = 'rgba(168, 255, 68, 0.08)'
        label.style.opacity = '0'
      } else {
        const size = pressed ? '22px' : '28px'
        ring.style.width = size
        ring.style.height = size
        ring.style.borderRadius = '9999px'
        ring.style.borderColor = 'rgba(238, 240, 243, 0.35)'
        ring.style.backgroundColor = 'transparent'
        label.style.opacity = '0'
      }
    }

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      mouseX = e.clientX
      mouseY = e.clientY
      if (!visible) {
        visible = true
        ringX = mouseX
        ringY = mouseY
      }
      const nextMode = resolveCursorMode(e.target)
      if (nextMode !== mode) {
        mode = nextMode
      }
      applyModeStyles()
    }

    const handleDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      pressed = true
      applyModeStyles()
    }

    const handleUp = () => {
      pressed = false
      applyModeStyles()
    }

    const handleLeave = () => {
      visible = false
      applyModeStyles()
    }

    const tick = () => {
      ringX += (mouseX - ringX) * 0.2
      ringY += (mouseY - ringY) * 0.2

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`
      }
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`
      }
      rafId = window.requestAnimationFrame(tick)
    }

    window.addEventListener('pointermove', handleMove, { passive: true })
    window.addEventListener('pointerdown', handleDown, { passive: true })
    window.addEventListener('pointerup', handleUp, { passive: true })
    document.addEventListener('mouseleave', handleLeave)
    rafId = window.requestAnimationFrame(tick)

    return () => {
      root.classList.remove('studio-cursor-active')
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerdown', handleDown)
      window.removeEventListener('pointerup', handleUp)
      document.removeEventListener('mouseleave', handleLeave)
      window.cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100] hidden [@media(hover:hover)_and_(pointer:fine)]:block">
      <div
        ref={ringRef}
        className="fixed left-0 top-0 flex items-center justify-center border opacity-0 backdrop-blur-[2px] transition-[width,height,background-color,border-color,opacity,border-radius] duration-150 ease-out will-change-transform"
        style={{ width: 28, height: 28, borderRadius: 9999 }}
      >
        <span
          ref={labelRef}
          className="font-mono text-[9px] font-bold tracking-[0.12em] text-accent opacity-0 transition-opacity duration-150"
        />
      </div>
      <div
        ref={dotRef}
        className="fixed left-0 top-0 h-1.5 w-1.5 rounded-full bg-accent opacity-0 shadow-[0_0_8px_rgba(168,255,68,0.85)] transition-opacity duration-150 will-change-transform"
      />
    </div>
  )
}
