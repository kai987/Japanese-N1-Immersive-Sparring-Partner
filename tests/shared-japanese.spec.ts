import {test,expect} from '@playwright/test'
import {dictionaryBase,japaneseCatalog} from './japanese-dictionary-fixture'

test('Japanese explanations are scoped, attributed, switchable and preserve the source lesson and handoff',async({page})=>{
 let files=new Map<string,string>(),requests=0
 await page.route(dictionaryBase+'data/**',async route=>{
  requests++;const path=route.request().url().slice((dictionaryBase+'data/').length)
  await route.fulfill({status:files.has(path)?200:503,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:files.get(path)??'{}'})
 })
 await page.goto('/');await page.getByRole('button',{name:'N1 語彙',exact:true}).click()
 const card=page.locator('.learning-card[data-vocabulary-id]').first(),box=card.locator('[data-shared-dictionary]')
 const original=await card.locator('.meaning').innerText(),word=(await box.getAttribute('data-word'))!,reading=(await box.getAttribute('data-reading'))!
 files=(await japaneseCatalog(word,reading)).files
 const storage=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)))
 expect(requests).toBe(0)
 await box.getByRole('button',{name:'共通辞書で確認'}).click()
 await expect(box.locator('[data-definition-language="ja"]')).toContainText('日本語の補足説明です。')
 await expect(box).toContainText('AI 辅助补充');await expect(box).toContainText('未审校')
 await expect(box.locator('[data-japanese-references="reference"]')).toContainText('辞書の参考説明です。')
 await expect(box.locator('[data-japanese-references="candidate"]')).toContainText('辞書の候補説明です。')
 await expect(box.locator('.dictionary-sense')).not.toContainText('辞書の候補説明です。')
 await expect(box).not.toContainText('別の表記だけの説明。');await expect(box).not.toContainText('表示してはいけない別表記の参考。')
 expect(await box.getByRole('link',{name:'Fixture WordNet',exact:true}).first().getAttribute('href')).toBe('https://example.invalid/wordnet')
 const handoff=await box.locator('[data-review-handoff]').getAttribute('href')
 expect(requests).toBe(7)
 await box.getByRole('button',{name:'中文',exact:true}).click();await expect(box.locator('[data-definition-language="zh"]')).toContainText('中文补充释义')
 await expect(box.locator('[data-japanese-references]')).toHaveCount(0)
 await box.getByRole('button',{name:'English / 原文',exact:true}).click();await expect(box.locator('[data-definition-language="en"]')).toContainText('fixture English definition')
 expect(requests).toBe(7);expect(await box.locator('[data-review-handoff]').getAttribute('href')).toBe(handoff)
 await expect(card.locator('.meaning')).toHaveText(original)
 const after=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)))
 expect(after['jlpt-dictionary-language-v1']).toBe('en');delete after['jlpt-dictionary-language-v1'];expect(after).toEqual(storage)
 await box.getByRole('button',{name:'关闭词库补充',exact:true}).click();await box.getByRole('button',{name:'共通辞書で確認'}).click()
 await expect(box.getByRole('button',{name:'English / 原文',exact:true})).toHaveAttribute('aria-pressed','true')
 await expect(box.locator('[data-definition-language="en"]')).toBeVisible()
})

for(const state of ['missing','error'] as const)test('Japanese '+state+' retains core Chinese and English definitions',async({page})=>{
 let files=new Map<string,string>(),failSidecar=state==='error'
 await page.route(dictionaryBase+'data/**',async route=>{
  const path=route.request().url().slice((dictionaryBase+'data/').length),failed=failSidecar&&path.includes('/japanese/entries/')
  await route.fulfill({status:!failed&&files.has(path)?200:503,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:failed?'{}':files.get(path)??'{}'})
 })
 await page.goto('/');await page.getByRole('button',{name:'N1 語彙',exact:true}).click()
 const card=page.locator('.learning-card[data-vocabulary-id]').first(),box=card.locator('[data-shared-dictionary]')
 files=(await japaneseCatalog((await box.getAttribute('data-word'))!,(await box.getAttribute('data-reading'))!,state==='missing')).files
 const original=await card.locator('.meaning').innerText()
 await box.getByRole('button',{name:'共通辞書で確認'}).click()
 await expect(box.locator('[data-japanese-status="'+state+'"]')).toBeVisible()
 await expect(box.locator('[data-definition-language="zh"]')).toContainText('中文补充释义')
 await expect(box.locator('[data-japanese-definition]')).toHaveCount(0)
 await expect(box.locator('[data-review-handoff]')).toBeVisible()
 await box.getByRole('button',{name:'English / 原文',exact:true}).click();await expect(box).toContainText('fixture English definition')
 if(state==='error'){
  await box.getByRole('button',{name:'日本語',exact:true}).click();failSidecar=false
  await box.getByRole('button',{name:'重试日语资料',exact:true}).click()
  await expect(box.locator('[data-definition-language="ja"]')).toContainText('日本語の補足説明です。')
 }
 await expect(card.locator('.meaning')).toHaveText(original)
})
