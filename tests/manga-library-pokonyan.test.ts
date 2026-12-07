import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'

const expected = [
  {
    "name": "cover.webp",
    "label": "篇名页・正文第165页",
    "width": 1308,
    "height": 1860,
    "sha256": "d3c55d48d74b0b05a97ff6c4bb5c64e09c84b20a380e8341b7af7f3ee997a8e5",
    "bytes": 170378
  },
  {
    "name": "spread-01.webp",
    "label": "正文第166–167页",
    "width": 2048,
    "height": 1456,
    "sha256": "dfb01fec0fd0313f0083d8e2ee3ca082a8e0b77055c6c9a21c8d3cb6fa759850",
    "bytes": 424566
  },
  {
    "name": "spread-02.webp",
    "label": "正文第168–169页",
    "width": 2048,
    "height": 1456,
    "sha256": "6f1fa6e835990022dfc5e911b529da6f8ac7b0db3cf28eebf8ddeb62e092fac4",
    "bytes": 389346
  },
  {
    "name": "spread-03.webp",
    "label": "正文第170–171页",
    "width": 2048,
    "height": 1456,
    "sha256": "0347ae72de45fe2e2e471a7ce7e73a3036a97a72743344b381c0073550958960",
    "bytes": 395712
  },
  {
    "name": "spread-04.webp",
    "label": "正文第172–173页",
    "width": 2048,
    "height": 1456,
    "sha256": "b826a2cb4b68d7154f7cb6341ea615d406157d9ce6f337c34a7709e431ec3576",
    "bytes": 408940
  },
  {
    "name": "spread-05.webp",
    "label": "正文第174–175页",
    "width": 2048,
    "height": 1456,
    "sha256": "465e77cd229dc8250e82fadf69f5b672f9d71c6e9e0f01598e65572c066a6493",
    "bytes": 460186
  },
  {
    "name": "spread-06.webp",
    "label": "正文第176页（附展览宣传页）",
    "width": 2048,
    "height": 1456,
    "sha256": "0b57bb5d3c8c8a21f78bf392247cc89830a3ae2157809fb0e859511c50fb50ed",
    "bytes": 371424
  }
]

test('Pokonyan keeps the seven supplied originals, order, labels, and dimensions', () => {
  const book = mangaBooks.find(item => item.id === 'pokonyan-gyaku-modoshi')
  assert.ok(book)
  assert.equal(book.title, 'ポコニャン「逆もどし」')
  assert.equal(book.pages.length, expected.length)
  assert.equal(new Set(mangaBooks.map(item => item.id)).size, mangaBooks.length)
  for (const [index, item] of expected.entries()) {
    const page: (typeof mangaBooks)[number]['pages'][number] = book.pages[index]
    assert.equal(page.id + '.webp', item.name)
    assert.equal(page.label, item.label)
    assert.equal(page.width, item.width)
    assert.equal(page.height, item.height)
    const data = readFileSync(new URL('../src/assets/manga-library/pokonyan-gyaku-modoshi/' + item.name, import.meta.url))
    assert.equal(data.length, item.bytes)
    assert.equal(createHash('sha256').update(data).digest('hex'), item.sha256)
  }
})
