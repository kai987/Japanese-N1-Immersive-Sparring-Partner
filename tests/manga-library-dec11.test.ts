import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'
import { staticWebpDimensions } from '../scripts/lib/mangaThumbnailCache.ts'

const expected = [
  {
    "id": "nemurenu-yoru-ni-sunaotoko",
    "title": "ねむれぬ夜に砂男",
    "edition": "てんとう虫コミックス『ドラえもん』18巻（提供された本文160〜167ページ・未完）",
    "pages": [
      {
        "id": "spread-01",
        "label": "篇名页・正文第160–161页",
        "alt": "「ねむれぬ夜に砂男」第 1 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-02",
        "label": "正文第162–163页",
        "alt": "「ねむれぬ夜に砂男」第 2 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-03",
        "label": "正文第164–165页",
        "alt": "「ねむれぬ夜に砂男」第 3 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-04",
        "label": "正文第166–167页（后续未提供）",
        "alt": "「ねむれぬ夜に砂男」第 4 张漫画图",
        "width": 2048,
        "height": 1610
      }
    ],
    "files": [
      {
        "name": "spread-01.webp",
        "bytes": 308456,
        "sha256": "4819429dfdb6378999f39e119a6bffbf9b6e29263312ced12858957e50ef6542",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-02.webp",
        "bytes": 349480,
        "sha256": "1c8223fea71bf020c1c15e0ff0e4b828c243ec8f98a9ec921f6178c2b2a8e440",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-03.webp",
        "bytes": 384974,
        "sha256": "c4951fd91081a9d0a5beef6267327e59c817181cceb8670f9ecf315e90ad5b89",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-04.webp",
        "bytes": 398634,
        "sha256": "e202518c5b3fae60df8faa634b0082f7346ed4a440514a461f0aa7f8ea3b6bf6",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "cover.webp",
        "bytes": 32884,
        "sha256": "8f0b216afef18b4f19a25d2220e8c7ffca4a2c83c90c75ea4b0f1025411fb1cd",
        "width": 480,
        "height": 534
      }
    ]
  },
  {
    "id": "nobita-mo-tamani-wa-kangaeru",
    "title": "のび太もたまには考える",
    "edition": "てんとう虫コミックス『ドラえもん』34巻（提供された本文134〜144ページ・未完）",
    "pages": [
      {
        "id": "spread-01",
        "label": "篇名页・正文第134–135页",
        "alt": "「のび太もたまには考える」第 1 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-02",
        "label": "正文第136–137页",
        "alt": "「のび太もたまには考える」第 2 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-03",
        "label": "正文第138–139页",
        "alt": "「のび太もたまには考える」第 3 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-04",
        "label": "正文第140–141页",
        "alt": "「のび太もたまには考える」第 4 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-05",
        "label": "正文第142–143页",
        "alt": "「のび太もたまには考える」第 5 张漫画图",
        "width": 2048,
        "height": 1610
      },
      {
        "id": "spread-06",
        "label": "正文第144页（后续未提供）",
        "alt": "「のび太もたまには考える」第 6 张漫画图",
        "width": 1040,
        "height": 1636
      }
    ],
    "files": [
      {
        "name": "spread-01.webp",
        "bytes": 232428,
        "sha256": "63d47ac10a1736f379cb5838e25d1524be3dbdf7944d405ce44dbf94867a2358",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-02.webp",
        "bytes": 369954,
        "sha256": "ae49e8eb120d73245cb3869ed00d31c10144d891361082b403ab039704cc79c5",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-03.webp",
        "bytes": 392888,
        "sha256": "5c90931a3a305f77d50828bf5226e49d273e5bbb5ea1e377ac572807c0692c28",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-04.webp",
        "bytes": 398124,
        "sha256": "4e2d17d087ac94ab6ea9b26bf3572ab18ff160bb3349ad5b75e3e6e53489729b",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-05.webp",
        "bytes": 429200,
        "sha256": "fba4d155b561b384a07e4bd91e250bc782cdfcb3c6389796a8fdf3331d19bc9c",
        "width": 2048,
        "height": 1610
      },
      {
        "name": "spread-06.webp",
        "bytes": 169148,
        "sha256": "461e175852b6e1843c2d229fb78d56d3a1dad70bd97857fa24d1d5d1c760ad80",
        "width": 1040,
        "height": 1636
      },
      {
        "name": "cover.webp",
        "bytes": 21344,
        "sha256": "3728b7e602ae79201bc20ba84cf164bb7e658e8cd273369cf3dca62bc5a7ad00",
        "width": 480,
        "height": 526
      }
    ]
  }
]

test('December 11 manga preserve all supplied screenshots, reading order, and incomplete-source labels', () => {
  assert.equal(new Set(mangaBooks.map(book => book.id)).size, mangaBooks.length)
  for (const item of expected) {
    const matches = mangaBooks.filter(book => book.id === item.id || book.title === item.title)
    assert.equal(matches.length, 1, item.id)
    const book = matches[0]!
    assert.equal(book.id, item.id)
    assert.equal(book.title, item.title)
    assert.equal(book.edition, item.edition)
    assert.deepEqual(book.pages, item.pages)
    assert.ok(book.pages.at(-1)?.label.includes('后续未提供'))
    for (const file of item.files) {
      const image = readFileSync(new URL('../src/assets/manga-library/' + item.id + '/' + file.name, import.meta.url))
      assert.equal(image.length, file.bytes, file.name)
      assert.equal(createHash('sha256').update(image).digest('hex'), file.sha256, file.name)
      assert.deepEqual(staticWebpDimensions(image), { width: file.width, height: file.height }, file.name)
    }
  }
})
