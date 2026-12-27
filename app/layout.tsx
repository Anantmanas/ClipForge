import type { Metadata, Viewport } from 'next'
import './globals.css'
import { StudioCursor } from '@/components/StudioCursor'

export const metadata: Metadata = {
  title: 'ClipForge — Viral Clip Studio',
  description: 'Paste a YouTube URL. Get AI-scored, auto-framed, captioned short-form clips ready to share.',
  keywords: ['youtube shorts', 'clip extractor', 'viral clips', 'AI video', 'short form'],
}

export const viewport: Viewport = {
  themeColor: '#0B0C0E',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="studio-backdrop font-sans antialiased" suppressHydrationWarning>
        <StudioCursor />
        {children}
      </body>
    </html>
  )
}
