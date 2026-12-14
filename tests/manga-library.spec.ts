import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { mangaPrefetchDelay } from '../src/lib/mangaPrefetch.ts'
import { coverThumbnailThreshold } from '../scripts/manga-thumbnail-plugin.ts'
import { mangaBooks } from '../src/data/manga-library.ts'

test('global search finds manga titles and opens the reader even when lesson and note indexes fail', async ({ page }) => {
  await page.route(/\/assets\/n1-(?:note-)?search-index-.*\.json$/, route => route.fulfill({ status: 503 }))
  await page.goto('/#manga')
  const title = 'パーやん運送でアルバイト'
  const search = page.getByRole('textbox', { name: '全站搜索' })
  const matches = page.getByRole('region', { name: '教材の検索結果' }).getByRole('region', { name: '漫画专栏' })
  await search.fill(title)
  await expect(matches.getByRole('button').locator('mark')).toHaveText(title)
  await search.press('Enter')
  await expect(page).toHaveURL(/#manga\/payan-unso\/1$/)
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeFocused()
  await page.goBack()
  await expect(page.getByRole('heading', { name: '漫画专栏', exact: true })).toBeVisible()
})

test('mobile global search opens a partial manga title match from another section', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#live-reactions')
  const search = page.getByRole('textbox', { name: '全站搜索' })
  await search.fill('わりこみ ﾋﾞﾃﾞｵ')
  const matches = page.getByRole('region', { name: '教材の検索結果' }).getByRole('region', { name: '漫画专栏' })
  await matches.getByRole('button', { name: /わりこみビデオでテレビ出演/ }).click()
  await expect(page).toHaveURL(/#manga\/warikomi-video\/1$/)
  await expect(page.getByRole('heading', { name: 'わりこみビデオでテレビ出演', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})

test('the library follows live notes and serves every registered story in order', async ({ page }) => {
  // This cumulative check opens the entire library. Keep the per-image
  // assertions at their normal deadlines, including both decoded dimensions.
  test.setTimeout(180_000)
  const requests: string[] = []
  page.on('request', request => { if (request.url().endsWith('.webp')) requests.push(request.url()) })
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'メインナビゲーション', exact: true })
  await expect(nav.locator('button').filter({ hasText: '直播条反' }).locator('+ button')).toHaveText('漫画专栏')
  await nav.getByRole('button', { name: '漫画专栏' }).click()
  await expect(page.getByRole('heading', { name: '漫画专栏' })).toBeVisible()
  const covers = page.locator('.manga-cover img')
  await expect(covers).toHaveCount(mangaBooks.length)
  for (const cover of await covers.all()) await cover.scrollIntoViewIfNeeded()
  await expect.poll(() => covers.evaluateAll(imgs => imgs.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true)
  expect(requests).toHaveLength(mangaBooks.length)

  const allImages = new Set()
  for (const book of mangaBooks) {
    await page.getByRole('link', { name: book.title, exact: true }).click()
    await expect(page.getByRole('heading', { name: book.title })).toBeVisible()
    await expect(page.getByRole('button', { name: '上一页' })).toBeDisabled()
    for (const [index, spread] of book.pages.entries()) {
      if (index) await page.getByRole('button', { name: '下一页' }).click()
      const img = page.locator('.live-manga-image')
      await expect(img).toHaveAttribute('alt', spread.alt)
      await img.scrollIntoViewIfNeeded()
      await expect(img).toHaveJSProperty('naturalWidth', spread.width)
      await expect(img).toHaveJSProperty('naturalHeight', spread.height)
      const url = await img.getAttribute('src')
      await expect(page.getByRole('link', { name: '打开原图', exact: true })).toHaveAttribute('href', url!)
      allImages.add(url)
    }
    await expect(page.getByRole('button', { name: '下一页' })).toBeDisabled()
    await page.getByRole('link', { name: '返回漫画目录' }).click()
    await expect(covers).toHaveCount(mangaBooks.length)
  }
  expect(allImages.size).toBe(mangaBooks.reduce((sum, book) => sum + book.pages.length, 0))
})

test('mobile drawer, direct spread links, refresh and browser back preserve the shelf', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'ナビゲーションを開く' }).click()
  await page.getByRole('button', { name: '漫画专栏', exact: true }).click()
  await page.getByRole('link', { name: '子連れライオンを救え' }).click()
  await page.getByLabel('选择漫画页').selectOption('spread-14')
  await expect(page).toHaveURL(/#manga\/kozure-lion\/14$/)
  await page.reload()
  await expect(page.getByLabel('选择漫画页')).toHaveValue('spread-14')
  await expect(page.getByRole('button', { name: '下一页' })).toBeDisabled()
  await page.getByRole('button', { name: '上一页' }).click()
  await expect(page.getByLabel('选择漫画页')).toHaveValue('spread-13')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.goBack()
  await expect(page.getByRole('heading', { name: '漫画专栏' })).toBeVisible()
})

test('a short landscape drawer can scroll to the manga library', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 })
  await page.goto('/')
  await page.getByRole('button', { name: 'ナビゲーションを開く' }).click()
  const drawer = page.locator('.sidebar.open')
  const tab = drawer.getByRole('button', { name: '漫画专栏', exact: true })
  await tab.scrollIntoViewIfNeeded()
  expect(await drawer.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await tab.click()
  await expect(page.getByRole('heading', { name: '漫画专栏' })).toBeVisible()
})

test('library page buttons share a row below the spread at desktop and mobile widths', async ({ page }) => {
  await page.goto('/#manga/payan-unso/2')
  const image = page.getByRole('img', { name: '「パーやん運送でアルバイト」第 2 张双页图' })
  const previous = page.getByRole('button', { name: '上一页', exact: true })
  const next = page.getByRole('button', { name: '下一页', exact: true })
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await image.scrollIntoViewIfNeeded()
    const [spread, left, right] = await Promise.all([image.boundingBox(), previous.boundingBox(), next.boundingBox()])
    if (!spread || !left || !right) throw new Error('Missing spread or page control')
    expect(left.y).toBeGreaterThan(spread.y + spread.height)
    expect(right.y).toBe(left.y)
    expect(left.x + left.width).toBeLessThan(right.x)
  }
  await next.click()
  await expect(page).toHaveURL(/#manga\/payan-unso\/3$/)
  await previous.click()
  await expect(page).toHaveURL(/#manga\/payan-unso\/2$/)
})


test('Dorami story keeps its portrait cover, all nine supplied spreads and direct links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#manga')
  const book = mangaBooks.find(item => item.id === 'doraemon-to-dorami')!
  await expect(page.getByRole('link', { name: book.title, exact: true })).toBeVisible()
  await page.getByRole('link', { name: book.title, exact: true }).click()
  const image = page.locator('.live-manga-image')
  await expect(image).toHaveAttribute('alt', '「ドラえもんとドラミちゃん」封面')
  await image.scrollIntoViewIfNeeded()
  await expect(image).toHaveJSProperty('naturalWidth', 1180)
  await expect(image).toHaveJSProperty('naturalHeight', 1860)
  await expect(page.getByRole('button', { name: '上一页' })).toBeDisabled()
  const select = page.getByLabel('选择漫画页')
  await expect(select.locator('option')).toHaveCount(10)
  await select.selectOption('spread-09')
  await expect(page).toHaveURL(/#manga\/doraemon-to-dorami\/10$/)
  await expect(page.getByRole('status').filter({ hasText: '第142页' })).toBeVisible()
  await page.reload()
  await expect(select).toHaveValue('spread-09')
  await image.scrollIntoViewIfNeeded()
  await expect(image).toHaveJSProperty('naturalWidth', 2048)
  await expect(image).toHaveJSProperty('naturalHeight', 1614)
  await expect(page.getByRole('button', { name: '下一页' })).toBeDisabled()
  await page.setViewportSize({ width: 320, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.getByRole('button', { name: '上一页' }).click()
  await expect(select).toHaveValue('spread-08')
})

test('shelf transfers only covers or smaller derivatives, and every original remains in the verified release', async ({ page }) => {
  const release = await page.request.get('/n1-release.json')
  expect(release.ok()).toBe(true)
  const manifest = await release.json() as { files: Record<string, { sha256: string; bytes: number }> }
  const requests: string[] = []
  page.on('request', request => { if (/\.webp$/.test(new URL(request.url()).pathname)) requests.push(request.url()) })
  await page.goto('/#manga')
  const covers = page.locator('.manga-cover img')
  await expect(covers).toHaveCount(mangaBooks.length)
  let originals = 0, transferred = 0
  for (const [index, book] of mangaBooks.entries()) {
    const original = readFileSync(new URL('../src/assets/manga-library/' + book.id + '/cover.webp', import.meta.url))
    const sha = createHash('sha256').update(original).digest('hex')
    const originalAsset = Object.entries(manifest.files).find(([, file]) => file.sha256 === sha && file.bytes === original.length)
    expect(originalAsset, book.id + ' original bytes').toBeDefined()
    originals += original.length
    const cover = covers.nth(index)
    await cover.scrollIntoViewIfNeeded()
    await expect.poll(() => cover.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    const url = new URL((await cover.getAttribute('src'))!, page.url())
    const path = 'assets/' + url.pathname.split('/').at(-1)
    expect(manifest.files[path]).toBeDefined()
    transferred += manifest.files[path].bytes
    if (path.includes('manga-thumb-')) {
      expect(path).toContain('manga-thumb-' + book.id + '-')
      expect(manifest.files[path].bytes).toBeLessThan(original.length)
      expect(await cover.evaluate(img => Math.max((img as HTMLImageElement).naturalWidth / 480, (img as HTMLImageElement).naturalHeight / 720))).toBeLessThanOrEqual(1)
    } else if (process.env.GITHUB_ACTIONS === 'true') {
      expect(original.length).toBeLessThanOrEqual(coverThumbnailThreshold)
    }
    if (index >= 2) await expect(cover).toHaveAttribute('loading', 'lazy')
  }
  expect(new Set(requests).size).toBe(mangaBooks.length)
  if (process.env.GITHUB_ACTIONS === 'true') expect(transferred).toBeLessThan(originals * .6)
})

test('only the immediate next original is prefetched after the selected page loads', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: false, effectiveType: '4g' } }))
  const requested: string[] = []
  page.on('request', request => { if (/\/spread-\d+-[^/]+\.webp$/.test(new URL(request.url()).pathname)) requested.push(request.url()) })
  await page.goto('/#manga/payan-unso/1')
  const image = page.locator('.live-manga-image')
  await expect(image).toHaveJSProperty('naturalWidth', 2080)
  await expect(image).toHaveAttribute('loading', 'eager')
  await expect.poll(() => requested.some(url => /\/spread-02-/.test(url))).toBe(true)
  expect(new Set(requested).size).toBe(2)
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page.getByLabel('选择漫画页')).toHaveValue('spread-02')
  await expect(image).toHaveJSProperty('naturalWidth', 2080)
  await expect(page.getByRole('link', { name: '打开原图', exact: true })).toHaveAttribute('href', (await image.getAttribute('src'))!)
  await expect.poll(() => requested.some(url => /\/spread-03-/.test(url))).toBe(true)
  expect(new Set(requested).size).toBe(3)
})

test('data saver leaves only the selected manga page on the network', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true, effectiveType: '4g' } }))
  const requested: string[] = []
  page.on('request', request => { if (/\/spread-\d+-[^/]+\.webp$/.test(new URL(request.url()).pathname)) requested.push(request.url()) })
  await page.goto('/#manga/payan-unso/1')
  await expect(page.locator('.live-manga-image')).toHaveJSProperty('naturalWidth', 2080)
  // Observe longer than the deliberate prefetch delay to prove no extra request.
  await page.waitForTimeout(mangaPrefetchDelay + 350)
  expect(new Set(requested).size).toBe(1)
})
