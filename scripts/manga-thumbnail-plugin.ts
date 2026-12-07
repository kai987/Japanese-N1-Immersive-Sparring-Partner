import type { Plugin } from 'vite'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mangaBooks } from '../src/data/manga-library.ts'
import { coverThumbnailThreshold, coverThumbnailBox, thumbnailRecipe, loadCachedThumbnail, storeCachedThumbnail, validCachedThumbnail } from './lib/mangaThumbnailCache.ts'
export { coverThumbnailThreshold, coverThumbnailBox } from './lib/mangaThumbnailCache.ts'

const originalRoot = new URL('../src/assets/manga-library/', import.meta.url)
const virtualId = 'virtual:manga-shelf-covers'

/** Smaller shelf-only derivatives; never rewrite an original page or cover.
 * Small existing covers remain untouched. */
export function chooseCoverThumbnail(original: Buffer, encode: (bytes: Buffer) => Buffer): Buffer | undefined {
  if (original.length <= coverThumbnailThreshold) return undefined
  const result = encode(original)
  if (result.length < 12 || result.toString('ascii', 0, 4) !== 'RIFF' || result.toString('ascii', 8, 12) !== 'WEBP'
    || result.readUInt32LE(4) + 8 !== result.length)
    throw new Error('Thumbnail encoder did not return WebP')
  return result.length < original.length ? result : undefined
}

export function encodeCoverThumbnail(original: Buffer): Buffer {
  const { width, height } = coverThumbnailBox
  const filter = "scale=w='min(" + width + ",iw)':h='min(" + height + ",ih)':force_original_aspect_ratio=decrease:flags=lanczos"
  // FFmpeg's WebP muxer can leave a zero RIFF size on a non-seekable
  // output pipe. Use a private seekable temporary file and check the header.
  const directory = mkdtempSync(join(tmpdir(), 'n1-manga-thumb-'))
  const output = join(directory, 'cover.webp')
  try {
    const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', '1',
      '-i', 'pipe:0', '-frames:v', '1', '-vf', filter, '-c:v', 'libwebp', '-quality', String(thumbnailRecipe.quality),
      '-compression_level', String(thumbnailRecipe.compression), '-threads', '1', '-f', 'webp', output], {
      input: original, timeout: 20_000, maxBuffer: 8 * 1024 * 1024,
    })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error('ffmpeg WebP thumbnail failed: ' + result.stderr.toString('utf8').slice(0, 500))
    return readFileSync(output)
  } finally { rmSync(directory, { recursive: true, force: true }) }
}

export function mangaThumbnailPlugin(): Plugin {
  let building = false
  let references: Record<string, string> = {}
  return {
    name: 'manga-shelf-thumbnails',
    configResolved(config) { building = config.command === 'build' },
    buildStart() {
      references = {}
      if (!building) return
      let originalBytes = 0, shelfBytes = 0, cacheHits = 0, encoded = 0
      const cacheDirectory = process.env.N1_MANGA_CACHE_DIR
      for (const book of mangaBooks) {
        const source = new URL(book.id + '/cover.webp', originalRoot)
        this.addWatchFile(fileURLToPath(source))
        const original = readFileSync(source)
        originalBytes += original.length
        try {
          let thumbnail = loadCachedThumbnail(cacheDirectory, original)
          if (thumbnail) cacheHits++
          else {
            thumbnail = chooseCoverThumbnail(original, bytes => { encoded++; return encodeCoverThumbnail(bytes) })
            if (thumbnail) {
              if (!validCachedThumbnail(original, thumbnail)) throw Error('Invalid static WebP dimensions')
              if (cacheDirectory) {
                try { storeCachedThumbnail(cacheDirectory, original, thumbnail) }
                catch (error) { this.warn('Thumbnail cache write failed: ' + String(error)) }
              }
            }
          }
          if (thumbnail) {
            references[book.id] = this.emitFile({ type: 'asset', name: 'manga-thumb-' + book.id + '.webp', source: thumbnail })
            shelfBytes += thumbnail.length
          } else shelfBytes += original.length
        } catch (error) {
          // The local preview remains usable without a system image encoder.
          // Hosted releases must not silently skip their intended optimization.
          if (process.env.GITHUB_ACTIONS === 'true') this.error('Cannot prepare manga cover ' + book.id + ': ' + String(error))
          this.warn('Using original shelf cover for ' + book.id + ': ' + String(error))
          shelfBytes += original.length
        }
      }
      console.log('N1 manga shelf budget: ' + JSON.stringify({ books: mangaBooks.length, thumbnails: Object.keys(references).length,
        originalBytes, shelfBytes, savedBytes: originalBytes - shelfBytes, cacheHits, encoded }))
    },
    resolveId(id) { if (id === virtualId) return '\0' + virtualId },
    load(id) {
      if (id !== '\0' + virtualId) return
      return 'export default {' + Object.entries(references).map(([book, reference]) =>
        JSON.stringify(book) + ':import.meta.ROLLUP_FILE_URL_' + reference).join(',') + '};'
    },
  }
}
