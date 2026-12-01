import { expect, test } from '@playwright/test'
import { mangaBooks } from '../src/data/manga-library.ts'

test('the library follows live notes and serves all four complete stories in order', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => { if (request.url().endsWith('.webp')) requests.push(request.url()) })
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'メインナビゲーション', exact: true })
  await expect(nav.locator('button').filter({ hasText: '直播条反' }).locator('+ button')).toHaveText('漫画专栏')
  await nav.getByRole('button', { name: '漫画专栏' }).click()
  await expect(page.getByRole('heading', { name: '漫画专栏' })).toBeVisible()
  const covers = page.locator('.manga-cover img')
  await expect(covers).toHaveCount(4)
  await expect.poll(() => covers.evaluateAll(imgs => imgs.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true)
  expect(requests).toHaveLength(4)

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
  }
  expect(allImages.size).toBe(27)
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
