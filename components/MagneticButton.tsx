'use client'

import { useRef } from 'react'
import { cn } from '@/lib/utils'

interface MagneticWrapperProps {
  children: React.ReactNode
  strength?: number
  className?: string
}

export function MagneticWrapper({ children, strength = 4, className }: MagneticWrapperProps) {
  const ref = useRef<HTMLDivElement>(null)

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !ref.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = ref.current.getBoundingClientRect()
    const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)
    const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)
    ref.current.style.transform = `translate3d(${relX * strength}px, ${relY * strength}px, 0)`
  }

  const handleLeave = () => {
    if (!ref.current) return
    ref.current.style.transform = 'translate3d(0, 0, 0)'
  }

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={cn(
        'inline-flex transition-transform duration-200 ease-out will-change-transform active:scale-[0.98]',
        className
      )}
    >
      {children}
    </div>
  )
}
