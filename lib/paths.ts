import fs from 'fs'
import path from 'path'

export function getOutputDir(): string {
  const dir = process.env.OUTPUT_DIR
    ? path.resolve(/*turbopackIgnore: true*/ process.env.OUTPUT_DIR)
    : path.join(/*turbopackIgnore: true*/ process.cwd(), 'outputs')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function getTempDir(): string {
  const dir = process.env.TEMP_DIR
    ? path.resolve(/*turbopackIgnore: true*/ process.env.TEMP_DIR)
    : path.join(/*turbopackIgnore: true*/ process.cwd(), 'tmp')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
