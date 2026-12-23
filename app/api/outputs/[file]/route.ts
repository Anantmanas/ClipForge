import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { Readable } from 'stream'

export const dynamic = 'force-dynamic'

function resolveOutputDir(): string {
  if (process.env.OUTPUT_DIR) return path.resolve(process.env.OUTPUT_DIR)
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'clipforge-outputs')
  return path.join(process.cwd(), 'public', 'outputs')
}

export async function GET(
  _req: NextRequest,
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

  const baseDir = resolveOutputDir()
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
  const nodeStream = fs.createReadStream(fullPath)
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>

  return new NextResponse(webStream, {
    status: 200,
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(stat.size),
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'no-store',
    },
  })
}
