import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// This recipe is part of the persistent cache identity. The CI restore key
// additionally fingerprints both the encoder and this validation module.
export const coverThumbnailThreshold = 64 * 1024
export const coverThumbnailBox = { width: 480, height: 720 } as const
export const thumbnailRecipe = { version: 2, box: coverThumbnailBox, quality: 82, compression: 4, scale: 'lanczos', format: 'webp', seekable: true } as const
const recipe = JSON.stringify(thumbnailRecipe)
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')
const keyFor = (original: Buffer) => digest(recipe + ':' + digest(original))
const cacheFile = (directory: string, original: Buffer) => join(directory, keyFor(original) + '.json')

/** Validate the actual static WebP container, not just its filename. */
export function staticWebpDimensions(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP'
    || bytes.readUInt32LE(4) + 8 !== bytes.length) return undefined
  let canvas: { width: number; height: number } | undefined
  let image: { width: number; height: number } | undefined
  let offset = 12
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) return undefined
    const type = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4)
    const start = offset + 8, end = start + size
    offset = end + size % 2
    if (offset > bytes.length) return undefined
    if (type === 'ANIM' || type === 'ANMF') return undefined
    if (type === 'VP8X') {
      if (canvas || size !== 10 || (bytes[start] & 2)) return undefined
      canvas = { width: bytes.readUIntLE(start + 4, 3) + 1, height: bytes.readUIntLE(start + 7, 3) + 1 }
    } else if (type === 'VP8 ') {
      if (image || size < 10 || (bytes[start] & 1) || bytes[start + 3] !== 0x9d || bytes[start + 4] !== 1 || bytes[start + 5] !== 0x2a) return undefined
      image = { width: bytes.readUInt16LE(start + 6) & 0x3fff, height: bytes.readUInt16LE(start + 8) & 0x3fff }
    } else if (type === 'VP8L') {
      if (image || size < 5 || bytes[start] !== 0x2f) return undefined
      const bits = bytes.readUInt32LE(start + 1)
      if (bits >>> 29) return undefined
      image = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
    }
  }
  if (!image || !image.width || !image.height || (canvas && (canvas.width !== image.width || canvas.height !== image.height))) return undefined
  return image
}

export function validCachedThumbnail(original: Buffer, thumb: Buffer) {
  if (thumb.length >= original.length) return false
  const size = staticWebpDimensions(thumb)
  if (!size || size.width > coverThumbnailBox.width || size.height > coverThumbnailBox.height) return false
  const source = staticWebpDimensions(original)
  // Some authored original containers contain other metadata; when their
  // dimensions are available also reject upscaling and aspect-ratio drift.
  return !source || (size.width <= source.width && size.height <= source.height &&
    Math.abs(size.width - source.width / source.height * size.height) <= Math.max(2, source.width / source.height))
}

export function loadCachedThumbnail(directory: string | undefined, original: Buffer): Buffer | undefined {
  if (!directory || original.length <= coverThumbnailThreshold) return undefined
  try {
    const stored = JSON.parse(readFileSync(cacheFile(directory, original), 'utf8'))
    if (stored.version !== 1 || stored.source !== digest(original) || stored.recipe !== recipe || typeof stored.base64 !== 'string'
      || stored.base64.length > Math.ceil(original.length / 3) * 4) return undefined
    const thumb = Buffer.from(stored.base64, 'base64')
    if (thumb.toString('base64') !== stored.base64 || digest(thumb) !== stored.sha256 || !validCachedThumbnail(original, thumb)) return undefined
    return thumb
  } catch { return undefined }
}

export function storeCachedThumbnail(directory: string, original: Buffer, thumb: Buffer) {
  if (!validCachedThumbnail(original, thumb)) throw Error('Invalid generated thumbnail for cache')
  mkdirSync(directory, { recursive: true })
  const temp = mkdtempSync(join(directory, '.write-'))
  try {
    const path = join(temp, 'entry.json')
    writeFileSync(path, JSON.stringify({ version: 1, source: digest(original), recipe, sha256: digest(thumb), base64: thumb.toString('base64') }) + '\n')
    renameSync(path, cacheFile(directory, original))
  } finally { rmSync(temp, { recursive: true, force: true }) }
}
