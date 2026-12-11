import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'
import { staticWebpDimensions } from '../scripts/lib/mangaThumbnailCache.ts'

const expected = [
  {
    "id": "akichi-no-ginsekai",
    "title": "空き地の銀世界",
    "edition": "キテレツ大百科3巻（提供された日本語版・本文54〜72ページ・未完）",
    "pages": [
      {
        "id": "spread-01",
        "label": "篇名页・正文第54–55页",
        "alt": "「空き地の銀世界」第 1 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-02",
        "label": "正文第56–57页",
        "alt": "「空き地の銀世界」第 2 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-03",
        "label": "正文第58–59页",
        "alt": "「空き地の銀世界」第 3 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-04",
        "label": "正文第60–61页",
        "alt": "「空き地の銀世界」第 4 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-05",
        "label": "正文第62–63页",
        "alt": "「空き地の銀世界」第 5 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-06",
        "label": "正文第64–65页",
        "alt": "「空き地の銀世界」第 6 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-07",
        "label": "正文第66–67页",
        "alt": "「空き地の銀世界」第 7 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-08",
        "label": "正文第68–69页",
        "alt": "「空き地の銀世界」第 8 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-09",
        "label": "正文第70–71页",
        "alt": "「空き地の銀世界」第 9 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-10",
        "label": "正文第72页（原阅读器第11/11张未提供）",
        "alt": "「空き地の銀世界」第 10 张漫画图",
        "width": 1040,
        "height": 1636
      }
    ],
    "files": [
      {
        "name": "spread-01.webp",
        "bytes": 410190,
        "sha256": "f171f5a2ccd88e0137acb1bb5938ff77670fb1c056be01cf9ef64e0d444fd704",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-02.webp",
        "bytes": 446978,
        "sha256": "cdb7c3d9b14b0ae45425154ac121aebb29d9aa2640c3099fb64f062eb79a22b2",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-03.webp",
        "bytes": 381728,
        "sha256": "846ad6d3838eedd6f837759fd6679732aaafb8b53c2a7d04b0b426beb3ac566a",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-04.webp",
        "bytes": 305746,
        "sha256": "e9c0d44fe74de1815c8f2db30c716f3bc310feebba9e77ded06d65157c2aa5c9",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-05.webp",
        "bytes": 378476,
        "sha256": "e6fc35aa1956bd6e9066ec9e9298490788162d4d00e87c81a316f48f17217899",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-06.webp",
        "bytes": 216600,
        "sha256": "aba85f3651b38c7c97af49aa0487c6303db045bb9cd734e06847f8fb21b7c238",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-07.webp",
        "bytes": 376502,
        "sha256": "92c7e2b8e1a370813f558419d4586ba0e4b303bc7ee2e553ca2d0cd79ac8e1df",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-08.webp",
        "bytes": 393298,
        "sha256": "e57b58ec53845b2f810d9d815e9d31895028237b0885cd2cb897247934138c09",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-09.webp",
        "bytes": 378226,
        "sha256": "cd3b5776323dcbdc3bd25e8348bec01c79b263ab6eabb34815c66b650e1a86a5",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-10.webp",
        "bytes": 195310,
        "sha256": "74dba22d884f164f0afc7e45fd00d228c0fd159a221a0b438a97a5ca544d035d",
        "width": 1040,
        "height": 1636
      },
      {
        "name": "cover.webp",
        "bytes": 63018,
        "sha256": "cf078194f5bbebbbaaed5b064454378c1a2876b8986a7e8ce8ffb9fd78c51f4f",
        "width": 467,
        "height": 720
      }
    ]
  }
]

test('Kiteretsu manga preserves all ten supplied screenshots, reading order, and incomplete-source label', () => {
  assert.equal(new Set(mangaBooks.map(book => book.id)).size, mangaBooks.length)
  for (const item of expected) {
    const matches = mangaBooks.filter(book => book.id === item.id || book.title === item.title)
    assert.equal(matches.length, 1, item.id)
    const book = matches[0]!
    assert.equal(book.id, item.id)
    assert.equal(book.title, item.title)
    assert.equal(book.edition, item.edition)
    assert.deepEqual(book.pages, item.pages)
    assert.ok(book.pages.at(-1)?.label.includes('第11/11张未提供'))
    for (const file of item.files) {
      const image = readFileSync(new URL('../src/assets/manga-library/' + item.id + '/' + file.name, import.meta.url))
      assert.equal(image.length, file.bytes, file.name)
      assert.equal(createHash('sha256').update(image).digest('hex'), file.sha256, file.name)
      assert.deepEqual(staticWebpDimensions(image), { width: file.width, height: file.height }, file.name)
    }
  }
})
