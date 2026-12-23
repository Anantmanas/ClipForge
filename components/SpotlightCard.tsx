'use client'

import { useRef } from 'react'
import { cn } from '@/lib/utils'

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode
}

export function SpotlightCard({ children, className, onPointerMove, onPointerLeave, ...props }: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null)

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && ref.current) {
      const rect = ref.current.getBoundingClientRect()
      ref.current.style.setProperty('--mx', `${e.clientX - rect.left}px`)
      ref.current.style.setProperty('--my', `${e.clientY - rect.top}px`)
      ref.current.style.setProperty('--spot-opacity', '1')
    }
    onPointerMove?.(e)
  }

  const handleLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    if (ref.current) {
      ref.current.style.setProperty('--spot-opacity', '0')
    }
    onPointerLeave?.(e)
  }

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={cn(
        'spotlight-card rounded-xl border border-border bg-surface/95 shadow-[0_12px_40px_-24px_rgba(0,0,0,0.85)] backdrop-blur-sm',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}
