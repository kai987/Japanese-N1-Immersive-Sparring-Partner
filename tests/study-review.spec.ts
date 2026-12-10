import { test,expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { validateContent } from '../scripts/validate-content.ts'
import type { StudySnapshot } from '../src/lib/itStudy.ts'
const source=JSON.parse(readFileSync(new URL('../src/data/it-study-snapshot.json',import.meta.url),'utf8')) as StudySnapshot
const reportDays=source.totalDays
const selectedIndex=validateContent().lessons.findIndex(lesson=>lesson.date==='2026-09-18')
async function selectDatedLesson(page:import('@playwright/test').Page){
 if(selectedIndex<0)throw new Error('September 18 regression fixture is missing')
 await page.locator('.date-dropdown-trigger').click()
 await page.locator('.date-dropdown-option').nth(selectedIndex).click()
}
test('new and review learning cards expose source frequency and keep progress',async({page},testInfo)=>{
 const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message))
 await page.goto('/')
 await selectDatedLesson(page)
 await expect(page.locator('.hero h1')).toContainText('（第38号）')
 await expect(page.locator('.source-issue')).toContainText('Day 20')
 await page.getByRole('button',{name:'N1 語彙',exact:true}).click()
 await expect(page.locator('.learning-card')).toHaveCount(20)
 await expect(page.locator('.learning-card[data-study-kind="review"]')).toHaveCount(3)
 await expect(page.getByRole('heading',{name:'本文で復習できる既習語彙'})).toBeVisible()
 const first=page.locator('.study-frequency').first()
 await expect(first).toHaveAttribute('data-frequency-total',String(reportDays))
 await first.locator('summary').click(); await expect(first).toHaveAttribute('open','')
 await expect(first).toContainText('2026-09-18')
 const review=page.locator('.learning-card[data-study-kind="review"]').first()
 await review.getByRole('button',{name:'要復習',exact:true}).click()
 await page.reload()
 await selectDatedLesson(page)
 await page.getByRole('button',{name:'N1 語彙',exact:true}).click()
 await expect(page.locator('.learning-card[data-study-kind="review"]').first().locator('.status-btn.review')).toHaveCount(1)
 await page.getByRole('button',{name:'N1 文法',exact:true}).click()
 const grammar = source.grammarLessons!['2026-09-18'].grammar
 await expect(page.locator('.learning-card h3')).toHaveText(grammar.map(card => card.pattern))
 await expect(page.locator('.learning-card[data-study-kind="review"]')).toHaveCount(grammar.filter(card => card.studyKind === 'review').length)
 await expect(page.getByRole('heading',{name:'本文で復習できる既習文法'})).toBeVisible()
 await page.locator('.learning-card').first().scrollIntoViewIfNeeded()
 await page.screenshot({path:testInfo.outputPath('n1-study-desktop.png')})
 await page.setViewportSize({width:390,height:844})
 await page.screenshot({path:testInfo.outputPath('n1-study-mobile.png')})
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await expect(page.locator('.study-reference').first()).toContainText('参考：')
 expect(errors).toEqual([])
})

test('historical IT cards use snapshot order and preserve legacy vocabulary when it is unavailable',async({page},testInfo)=>{
 const date='2026-09-09',expected=source.grammarLessons![date].grammar
 const index=validateContent().lessons.findIndex(lesson=>lesson.date===date)
 const raw=JSON.parse(readFileSync(new URL(`../src/data/daily/${date}.json`,import.meta.url),'utf8')).lesson
 await page.goto('/')
 await page.locator('.date-dropdown-trigger').click()
 await page.locator('.date-dropdown-option').nth(index).click()
 await page.getByRole('button',{name:'N1 文法',exact:true}).click()
 await expect(page.locator('.learning-card h3')).toHaveText(expected.map(card => card.pattern))
 await expect(page.locator('.learning-card[data-study-kind="review"]')).toHaveCount(expected.filter(card=>card.studyKind==='review').length)
 await expect(page.getByRole('heading',{name:'本文で復習できる既習文法'})).toBeVisible()
 await page.locator('.learning-card[data-study-kind="review"]').first().scrollIntoViewIfNeeded()
 await page.screenshot({path:testInfo.outputPath('n1-grammar-history.png')})
 await page.getByRole('button',{name:'N1 語彙',exact:true}).click()
 const historical = source.historicalVocabularyLessons?.[date]
 const words = historical ? historical.vocabulary.map(card => card.term) : raw.vocabulary.map((card: { word: string }) => card.word)
 await expect(page.locator('.learning-card h3')).toHaveText(words)
})
