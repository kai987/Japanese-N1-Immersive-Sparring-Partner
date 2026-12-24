import { test, expect } from '@playwright/test'
import { getLiveMangaGalleries, liveUnitFromSearch } from '../src/data/live-reaction-units.ts'

test('wedding-eve reader links the 20 originals to the narrated study cards', async ({ page }) => {
  const query = '?live-unit=2026-12-23'
  const unit = liveUnitFromSearch(query)
  const [manga] = getLiveMangaGalleries(unit)
  await page.goto('/' + query + '#live-reactions')
  await expect(page.locator('#live-unit-title')).toHaveText(unit.title)
  await expect(page.locator('.live-page [data-audio-id]:enabled')).toHaveCount(139)
  const reader = page.locator('details[data-manga-gallery="nobita-no-kekkon-zenya"]')
  await expect(reader.locator('summary')).toHaveText('漫画原图 · 20 张')
  await expect(reader.locator('img')).toHaveCount(0)
  await reader.locator('summary').click()
  const picker = reader.getByLabel('选择漫画页', { exact: true })
  const next = reader.getByRole('button', { name: '下一页', exact: true })
  const image = reader.locator('img')
  for (const [index, item] of manga.pages.entries()) {
    if (index) await next.click()
    await expect(picker).toHaveValue(item.id)
    await image.scrollIntoViewIfNeeded()
    await expect(image).toHaveAttribute('alt', item.alt)
    await expect(image).toHaveJSProperty('naturalWidth', item.width)
    await expect(image).toHaveJSProperty('naturalHeight', item.height)
    await expect(reader.getByRole('link', { name: '打开原图' })).toHaveAttribute('href', (await image.getAttribute('src'))!)
  }
  await expect(next).toBeDisabled()
  await page.reload()
  await expect(picker).toHaveValue('page-621-ja')
})
