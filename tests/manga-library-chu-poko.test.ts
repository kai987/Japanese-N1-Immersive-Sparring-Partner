import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'

const expected = [
  {
    "name": "cover.webp",
    "label": "篇名页",
    "width": 1308,
    "height": 1860,
    "sha256": "9f9dc226b952ebdaead86bdf6b349f6c233a8c268c8fa174d680d64f16a740a4",
    "bytes": 184896
  },
  {
    "name": "spread-01.webp",
    "label": "正文第156–157页",
    "width": 2048,
    "height": 1456,
    "sha256": "375f90e59670bf5f3bbf8af7e51e4963f81669fa1ef6092a30160bf289040a5c",
    "bytes": 334688
  },
  {
    "name": "spread-02.webp",
    "label": "正文第158–159页",
    "width": 2048,
    "height": 1456,
    "sha256": "eac81755169f2ea2ee1751ba48728e95d0c04d00ba7a8a172c053e7ca8901d19",
    "bytes": 419972
  },
  {
    "name": "spread-03.webp",
    "label": "正文第160–161页",
    "width": 2048,
    "height": 1456,
    "sha256": "d913f50c5e27081294959d5f963815230cfa24d06e923e2f804a4c19ff2aa085",
    "bytes": 461860
  },
  {
    "name": "spread-04.webp",
    "label": "正文第162–163页",
    "width": 2048,
    "height": 1456,
    "sha256": "313a0ea63d901e2ba0d24be3183efb30689cd184c657d0b2ffa58c02fcc26285",
    "bytes": 376010
  },
  {
    "name": "spread-05.webp",
    "label": "正文第164–165页",
    "width": 2048,
    "height": 1456,
    "sha256": "0a8bd8a4362245210e97b3e868957ec8d27306a7fdf158b1f0dff5e308d9999a",
    "bytes": 369536
  },
  {
    "name": "spread-06.webp",
    "label": "正文第166–167页",
    "width": 2048,
    "height": 1456,
    "sha256": "f8e75b977155ebfbff258ee2da62ac6d1f0f21f0f9049db36afb12f8c93d716b",
    "bytes": 402806
  },
  {
    "name": "spread-07.webp",
    "label": "正文第168–169页",
    "width": 2048,
    "height": 1456,
    "sha256": "b6ad4d467fdeafc3dc8c71c72d72926fd7d7726b0f9faf48c68d4efd2bab51a2",
    "bytes": 486448
  },
  {
    "name": "spread-08.webp",
    "label": "正文第170–171页",
    "width": 2048,
    "height": 1456,
    "sha256": "84bc997a9988d969e02b0d00ad6eff8fff609b2b815ba1b67ff032cdd3c2e97f",
    "bytes": 393758
  },
  {
    "name": "spread-09.webp",
    "label": "正文第172–173页",
    "width": 2048,
    "height": 1456,
    "sha256": "d7bd69e8f79f6861b63c23a30abb50642ba00afd9a5c26d203b19a42181f35ce",
    "bytes": 379372
  }
]

test('Chu Poko keeps the ten supplied originals, order, labels, and dimensions', () => {
  const book = mangaBooks.find(item => item.id === 'chu-poko-toujou')
  assert.ok(book)
  assert.equal(book.title, '宙ポコ登場!!')
  assert.equal(book.pages.length, expected.length)
  assert.equal(new Set(mangaBooks.map(item => item.id)).size, mangaBooks.length)
  for (const [index, item] of expected.entries()) {
    const page: (typeof mangaBooks)[number]['pages'][number] = book.pages[index]
    assert.equal(page.id + '.webp', item.name)
    assert.equal(page.label, item.label)
    assert.equal(page.width, item.width)
    assert.equal(page.height, item.height)
    const data = readFileSync(new URL('../src/assets/manga-library/chu-poko-toujou/' + item.name, import.meta.url))
    assert.equal(data.length, item.bytes)
    assert.equal(createHash('sha256').update(data).digest('hex'), item.sha256)
  }
})
