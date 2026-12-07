import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'

const expected = [
  {
    "name": "cover.webp",
    "sha256": "1742ffd6f192514e41ab4eb736c75075aeafaec4ff91d140571a9f79e691ee92",
    "bytes": 199874,
    "width": 1180,
    "height": 1860
  },
  {
    "name": "spread-01.webp",
    "sha256": "66113e8e74d458c7540d3f626e5e6f41fa3e720b3f0e5047eb0e21ea8c4e476b",
    "bytes": 390424,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-02.webp",
    "sha256": "37200e725478f41f48afa3b717839f6811f623f07a26a19803e977cd181f9094",
    "bytes": 398394,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-03.webp",
    "sha256": "0afda66cd6c41157a7b1d51de9dc487ce66c5a99ff30145c8c49d4ce11136518",
    "bytes": 447818,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-04.webp",
    "sha256": "52d38beb64f02967c28a6338de37c1a3123cbe8ef297d5f42d11f60e95b55dbf",
    "bytes": 424392,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-05.webp",
    "sha256": "f089e88107b7c6b72715758f4339dab2d4f6f6c6e03244498591595cc2f41803",
    "bytes": 450454,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-06.webp",
    "sha256": "7fca096408f8b1c4f125f024611844659761e666172790b02db20bbaffce7988",
    "bytes": 436814,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-07.webp",
    "sha256": "9d1e6a8b7e62dedfbc47dc46a4de40e478c572e01cbc51f4b3c5b1ff7ccff443",
    "bytes": 434574,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-08.webp",
    "sha256": "0fd61e8a0e4a566224305f97e77bffe965dd36ee6a8cf0da69550b8f3480658a",
    "bytes": 432726,
    "width": 2048,
    "height": 1614
  },
  {
    "name": "spread-09.webp",
    "sha256": "4ab0f3ac48211a473ff74d48c472390acd709bd23bf59e246d397980612a1b6c",
    "bytes": 402058,
    "width": 2048,
    "height": 1614
  }
]

test('Dorami manga keeps every original screenshot and its verified dimensions and reading order', () => {
  for (const id of ['payan-unso', 'warikomi-video', 'kozure-lion', 'ototo-wo-tsukuro']) {
    assert.ok(mangaBooks.some(book => book.id === id), id)
  }
  assert.equal(new Set(mangaBooks.map(book => book.id)).size, mangaBooks.length)
  const book = mangaBooks.find(item => item.id === 'doraemon-to-dorami')
  assert.ok(book)
  assert.equal(book.title, 'ドラえもんとドラミちゃん')
  assert.equal(book.pages.length, expected.length)
  for (const [index, item] of expected.entries()) {
    const page: (typeof mangaBooks)[number]['pages'][number] = book.pages[index]
    assert.equal(page.id + '.webp', item.name)
    assert.equal(page.width, item.width)
    assert.equal(page.height, item.height)
    const image = readFileSync(new URL('../src/assets/manga-library/doraemon-to-dorami/' + item.name, import.meta.url))
    assert.equal(image.length, item.bytes)
    assert.equal(createHash('sha256').update(image).digest('hex'), item.sha256)
  }
  assert.equal(book.pages.at(-1)?.label, '正文第142页（附展览宣传页）')
})
