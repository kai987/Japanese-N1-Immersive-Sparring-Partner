import {test,expect} from '@playwright/test'
import {getLiveMangaGalleries,liveUnitFromSearch} from '../src/data/live-reaction-units.ts'

test('December 10 study cards and every supplied bilingual original are visible and navigable', async ({page})=>{
  await page.goto('/?live-unit=2026-12-10#live-reactions')
  await expect(page.getByLabel('选择学习单元',{exact:true})).toHaveValue('2026-12-10')
  await expect(page.locator('#live-unit-title')).toHaveText('ドラえもん「よかん虫」')
  await expect(page.locator('[data-live-group]')).toHaveCount(19)
  await expect(page.locator('.live-entry')).toHaveCount(41)
  await expect(page.locator('.live-source-quote')).toHaveCount(0)
  const reader=page.locator('details[data-manga-gallery="yokan-mushi"]')
  await expect(reader.locator('summary')).toHaveText('漫画原图 · 17 张')
  await expect(reader.locator('img')).toHaveCount(0)
  await reader.locator('summary').click()
  const picker=reader.getByLabel('选择漫画页',{exact:true})
  const [manga]=getLiveMangaGalleries(liveUnitFromSearch('?live-unit=2026-12-10'))
  await expect(picker.locator('option')).toHaveText(manga.pages.map((item,i)=>`${i+1} / 17 · ${item.label}`))
  const seen=new Set<string>()
  for(const item of manga.pages){
    await picker.selectOption(item.id)
    const image=reader.locator('img')
    await image.scrollIntoViewIfNeeded()
    await expect(image).toHaveJSProperty('naturalWidth',item.width)
    await expect(image).toHaveJSProperty('naturalHeight',item.height)
    await expect(image).toHaveAttribute('alt',item.alt)
    const source=(await image.getAttribute('src'))!
    expect(source).toBeTruthy()
    seen.add(source)
    await expect(reader.getByRole('link',{name:'打开原图',exact:true})).toHaveAttribute('href',source)
  }
  expect(seen.size).toBe(17)
  await expect(reader.getByRole('button',{name:'下一页',exact:true})).toBeDisabled()
})
