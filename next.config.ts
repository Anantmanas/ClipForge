import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Use standalone output for Docker/container builds; Vercel uses its native build output
  output: process.env.VERCEL ? undefined : 'standalone',
  turbopack: {},
  serverExternalPackages: [
    'fluent-ffmpeg',
    '@ffmpeg-installer/ffmpeg',
    'openai',
    'bullmq',
    'ioredis',
  ],
}

export default nextConfig
