import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mangaBooks } from '../src/data/manga-library.ts'

const expected = [
  {
    "name": "cover.webp",
    "label": null,
    "width": 1024,
    "height": 1500,
    "sha256": "f30551f790fdad4b41f33996558b9d1d06d2fbd01d76d4ed51e0c4cfc865cc26",
    "bytes": 287984
  },
  {
    "name": "spread-01.webp",
    "label": "篇名页・正文第67页",
    "width": 2048,
    "height": 1614,
    "sha256": "5a0fa9101aeb05c000c0493286a492c14aa6edf8794f41925a44a2f46aa28db7",
    "bytes": 317664
  },
  {
    "name": "spread-02.webp",
    "label": "正文第68–69页",
    "width": 2048,
    "height": 1614,
    "sha256": "796e294ef4736e90d2bd0e072593c2b005ca522c4434172ccaffc977c54ed6c4",
    "bytes": 440094
  },
  {
    "name": "spread-03.webp",
    "label": "正文第70–71页",
    "width": 2048,
    "height": 1614,
    "sha256": "07e4a1c710027693e1a3df3b9517aa4602fc9b5e117a82102aa01ce6ba826fed",
    "bytes": 475578
  },
  {
    "name": "spread-04.webp",
    "label": "正文第72–73页",
    "width": 2048,
    "height": 1614,
    "sha256": "3624e1ddcb60a3c614cc925e7f2d8505456edf3ab2db281c107e48d52bc7e1ac",
    "bytes": 428540
  },
  {
    "name": "spread-05.webp",
    "label": "正文第74–75页",
    "width": 2048,
    "height": 1614,
    "sha256": "5a7e4f88b013f5cbb3a8eb91e75f57624dac96b2912195016f4e591058b835e3",
    "bytes": 485104
  },
  {
    "name": "spread-06.webp",
    "label": "正文第76–77页",
    "width": 2048,
    "height": 1614,
    "sha256": "1113988a56812ffbed71a49c3493ece0ddb4d717122d543edf81162fac80e776",
    "bytes": 458420
  },
  {
    "name": "spread-07.webp",
    "label": "正文第78–79页",
    "width": 2048,
    "height": 1614,
    "sha256": "ceb5473b847ae3a33961fc78113dfd50987db145dec421e266c69cc906c3774f",
    "bytes": 381450
  },
  {
    "name": "spread-08.webp",
    "label": "正文第80–81页",
    "width": 2048,
    "height": 1614,
    "sha256": "69ed4cf9c334c0d82fe8aaf5bbba98b07a01aff7be481fddd0f4596c2a0049a0",
    "bytes": 442934
  },
  {
    "name": "spread-09.webp",
    "label": "正文第82页（附展览宣传页）",
    "width": 2048,
    "height": 1614,
    "sha256": "ddc980c76858ecd72188f200db0f84ba0b2aeb274512da9026fb25ca93809f06",
    "bytes": 316612
  }
]

test('Yamaoku village keeps the nine supplied original spreads in reading order and a separate shelf cover', () => {
  const book = mangaBooks.find(item => item.id === 'dorami-yamaoku-mura')
  assert.ok(book)
  assert.equal(book.title, '山おく村の怪事件')
  assert.equal(book.pages.length, 9)
  assert.equal(new Set(mangaBooks.map(item => item.id)).size, mangaBooks.length)
  for (const [index, item] of expected.entries()) {
    const data = readFileSync(new URL('../src/assets/manga-library/dorami-yamaoku-mura/' + item.name, import.meta.url))
    assert.equal(data.length, item.bytes)
    assert.equal(createHash('sha256').update(data).digest('hex'), item.sha256)
    if (index === 0) continue // The shelf thumbnail is not an additional reading page.
    const page: (typeof mangaBooks)[number]['pages'][number] = book.pages[index - 1]
    assert.equal(page.id + '.webp', item.name)
    assert.equal(page.label, item.label)
    assert.equal(page.width, item.width)
    assert.equal(page.height, item.height)
  }
})
