import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'
import { coverThumbnailThreshold, loadCachedThumbnail } from './lib/mangaThumbnailCache.ts'

const directory = process.env.N1_MANGA_CACHE_DIR
const missing: string[] = []
let hits = 0
for (const book of mangaBooks) {
  const original = readFileSync(new URL('../src/assets/manga-library/' + book.id + '/cover.webp', import.meta.url))
  if (original.length <= coverThumbnailThreshold) continue
  if (loadCachedThumbnail(directory, original)) hits++
  else missing.push(book.id)
}
console.log('N1 thumbnail cache: ' + JSON.stringify({ hits, missing }))
if (missing.length) process.exitCode = 1
