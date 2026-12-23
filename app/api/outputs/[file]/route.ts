import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import { Readable } from 'stream'
import { getOutputDir } from '@/lib/paths'

export const dynamic = 'force-dynamic'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  const { file } = await params

  // Strict basename + .mp4 check to prevent path traversal
  if (!file || !/^[a-zA-Z0-9._-]+\.mp4$/.test(file) || path.basename(file) !== file) {
    return NextResponse.json(
      { success: false, error: 'Invalid file name' },
      { status: 400 }
    )
  }

  const baseDir = getOutputDir()
  const fullPath = path.resolve(baseDir, file)
  if (!fullPath.startsWith(baseDir + path.sep)) {
    return NextResponse.json(
      { success: false, error: 'Invalid file path' },
      { status: 400 }
    )
  }

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json(
      { success: false, error: 'File not found' },
      { status: 404 }
    )
  }

  const stat = fs.statSync(fullPath)
  if (!stat.isFile()) {
    return NextResponse.json(
      { success: false, error: 'File not found' },
      { status: 404 }
    )
  }

  const isInline = req.nextUrl.searchParams.get('inline') === '1'
  const disposition = `${isInline ? 'inline' : 'attachment'}; filename="${file}"`
  const fileSize = stat.size
  const rangeHeader = req.headers.get('range')

  // Support HTTP Range requests for smooth scrubbing in inline <video> previews
  if (rangeHeader) {
    const match = rangeHeader.match(/bytes=(\d*)-(\d*)/)
    if (match) {
      const start = match[1] ? Number.parseInt(match[1], 10) : 0
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1

      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && end < fileSize) {
        const chunkSize = end - start + 1
        const nodeStream = fs.createReadStream(fullPath, { start, end })
        const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>

        return new NextResponse(webStream, {
          status: 206,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(chunkSize),
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Disposition': disposition,
            'Cache-Control': 'no-store',
          },
        })
      }
    }

    return new NextResponse(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${fileSize}` },
    })
  }

  const nodeStream = fs.createReadStream(fullPath)
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(fileSize),
      'Accept-Ranges': 'bytes',
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store',
    },
  })
}
