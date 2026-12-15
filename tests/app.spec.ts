import { selectedLessons } from './helpers/audioLessonScope.ts'
import { test, expect, type Locator } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { validateContent } from '../scripts/validate-content.ts'
import { practiceHref } from '../src/lib/questionReview.ts'
import { validateStudySnapshot, withItStudy, type StudySnapshot } from '../src/lib/itStudy.ts'

const catalog = validateContent().lessons
const studySnapshot = validateStudySnapshot(JSON.parse(readFileSync(new URL('../src/data/it-study-snapshot.json', import.meta.url), 'utf8')) as StudySnapshot)
const latest = withItStudy(catalog[0], studySnapshot)
const question = latest.reading.question
const wrongAnswer = (question.answer + 1) % 4
const correctLetter = String.fromCharCode(65 + (latest.day - 1) % 4)
const partialProgress = JSON.stringify({ vocab: { [latest.vocabulary[0].id]: 'mastered' }, readingAnswers: null })
const canonicalDate = '2026-09-08'
const canonicalDateIndex = catalog.findIndex((lesson) => lesson.date === canonicalDate)

async function reading(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: '読解練習', exact: true }).click()
  await openLegacyQuestion(page)
}
async function openLegacyQuestion(page: import('@playwright/test').Page) {
  await expect(page.locator('.reading-page')).toBeVisible()
  const legacy = page.locator('details.legacy-reading')
  if (await legacy.count() && await legacy.getAttribute('open') === null) await legacy.locator(':scope > summary').click()
  await expect(page.locator('#reading-question')).toBeVisible()
}
test('fresh activity starts at zero and completion, theme and review status persist', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await expect(page).toHaveTitle('N1 Immersive Sparring Partner')
  await expect(page.locator('.hero h1')).toBeVisible()
  await expect(page.locator('vite-error-overlay')).toHaveCount(0)
  await expect(page.locator('.mini-streak')).toContainText('0日')
  await page.getByRole('button', { name: '没入読解', exact: true }).click()
  await page.getByRole('button', { name: '日中対訳', exact: true }).click()
  await expect(page.locator('.zh-translation')).toHaveCount(latest.immersion.paragraphs.length)
  await page.getByRole('button', { name: '解説', exact: true }).click()
  await expect(page.locator('.analysis-note')).toHaveCount(latest.immersion.paragraphs.length)
  await page.getByRole('button', { name: '読了にする', exact: true }).click()
  await expect(page.locator('.mini-streak')).toContainText('1日')
  await page.getByRole('button', { name: 'N1 語彙', exact: true }).click()
  await page.getByRole('button', { name: '要復習', exact: true }).first().click()
  await page.getByRole('button', { name: '読解テーマを切り替える', exact: true }).click()
  await page.reload()
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.mini-streak')).toContainText('1日')
  await page.getByRole('button', { name: '没入読解', exact: true }).click()
  await expect(page.getByRole('button', { name: '読了済み', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '誤答復習', exact: true }).click()
  await expect(page.locator('.manual-review-row').filter({ hasText: latest.vocabulary[0].word })).toBeVisible()
  await expect(page.locator('.review-row')).toHaveCount(0)
  expect(errors).toEqual([])
})
test('wrong answer can be retried from review without losing the earlier attempt', async ({ page }, testInfo) => {
  await page.goto('/'); await reading(page)
  const exercise = page.locator('#reading-question')
  await exercise.locator('.answer-option').filter({ hasText: question.options[wrongAnswer] }).click()
  await exercise.getByRole('button', { name: '回答する', exact: true }).click()
  await expect(exercise.locator('.result-title')).toHaveText(`正解：${correctLetter}`)
  await page.getByRole('button', { name: '誤答復習', exact: true }).click()
  const wrong = page.locator(`.review-row[data-review-question="${question.id}"]`)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await wrong.getByRole('link', { name: /復習する/ }).click()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await expect(exercise).toBeFocused()
  await expect(exercise.locator('.answer-option:disabled')).toHaveCount(0)
  await expect(exercise.locator('.result-panel')).toHaveCount(0)
  expect(await page.evaluate(id => JSON.parse(localStorage.getItem('n1-progress')!).readingAnswers[id], question.id)).toBe(wrongAnswer)
  await exercise.getByRole('button', { name: '前回の結果に戻る' }).click()
  await expect(exercise.locator('.result-title')).toHaveText(`正解：${correctLetter}`)
  await exercise.getByRole('button', { name: 'もう一度挑戦する', exact: true }).click()
  await exercise.locator('.answer-option').filter({ hasText: question.options[question.answer] }).click()
  await exercise.getByRole('button', { name: '回答する', exact: true }).click()
  await expect(exercise.locator('.result-title')).toHaveText('正解です')
  await page.reload(); await reading(page)
  await exercise.getByText('回答履歴（2回）', { exact: true }).click()
  await expect(exercise.locator('.attempt-history li')).toHaveCount(2)
  await expect(exercise.locator('.attempt-history li').first()).toContainText('不正解')
  await exercise.locator('.result-panel').scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('reading-retry-history.png') })
  await page.getByRole('button', { name: '誤答復習', exact: true }).click()
  await expect(wrong).toContainText('連続正解 1/2')
  await expect(wrong).toContainText('1日間隔')
  await wrong.getByRole('link', { name: /復習する/ }).click()
  await exercise.locator('.answer-option').filter({ hasText: question.options[question.answer] }).click()
  await exercise.getByRole('button', { name: '回答する', exact: true }).click()
  await page.getByRole('button', { name: '誤答復習', exact: true }).click()
  await expect(wrong).toContainText('連続正解 2回')
  await expect(wrong).toContainText('3日間隔')
  await expect(wrong).toHaveAttribute('data-due', 'false')
  await page.locator('.date-dropdown-trigger').click()
  await page.locator('.date-dropdown-option').last().click(); await reading(page)
  await expect(exercise.getByRole('button', { name: '回答する', exact: true })).toBeDisabled()
  await expect(exercise.locator('.answer-option:disabled')).toHaveCount(0)
})
test('old canonical answers remain correct after display reordering', async ({ page }) => {
  expect(canonicalDateIndex).toBeGreaterThanOrEqual(0)
  await page.addInitScript(() => localStorage.setItem('n1-progress', JSON.stringify({
    vocab: { 'v-haaku': 'mastered' }, grammar: {}, readingAnswers: { '2026-09-08-q-main': 2 }, streak: 11,
  })))
  await page.goto('/')
  await expect(page.locator('.mini-streak')).toContainText('0日')
  await page.locator('.date-dropdown-trigger').click()
  await page.locator('.date-dropdown-option').nth(canonicalDateIndex).click(); await reading(page)
  const exercise = page.locator('#reading-question')
  await expect(exercise.locator('.result-title')).toHaveText('正解です')
  await expect(exercise.locator('.answer-option.correct .answer-letter')).toHaveText('B')
  await expect(exercise.locator('.answer-option.selected .answer-letter')).toHaveText('B')
  await exercise.getByText('回答履歴（1回）', { exact: true }).click()
  await expect(exercise.locator('.attempt-history')).toContainText('以前の記録（日付不明） · B · 正解')
})
for (const damaged of ['{}', 'null', '{broken', partialProgress]) {
  test(`damaged progress recovers visibly: ${damaged}`, async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(value => localStorage.setItem('n1-progress', value), damaged)
    await page.goto('/')
    await expect(page.locator('.hero h1')).toBeVisible()
    await expect(page.getByRole('status')).toContainText('読み込めなかった')
    await page.getByRole('button', { name: 'N1 語彙', exact: true }).click()
    if (damaged === partialProgress) await expect(page.locator('.status-btn.mastered')).toHaveCount(1)
    expect(errors).toEqual([])
  })
}
test('blocked writes keep the app usable and retry persists in-memory work', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function(key, value) {
      if (!sessionStorage.getItem('allow-write')) throw new DOMException('Quota exceeded', 'QuotaExceededError')
      return original.call(this, key, value)
    }
    Object.defineProperty(window, 'allowWrites', { value: () => original.call(sessionStorage, 'allow-write', 'yes') })
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('保存できません')
  await page.getByRole('button', { name: '没入読解', exact: true }).click()
  await page.getByRole('button', { name: '読了にする', exact: true }).click()
  await page.evaluate(() => (window as unknown as {allowWrites: () => void}).allowWrites())
  await page.getByRole('button', { name: '保存を再試行' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: '没入読解', exact: true }).click()
  await expect(page.getByRole('button', { name: '読了済み', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})
async function submitDisplayedOptionC(exercise: Locator, day: number) {
  await exercise.locator('.answer-option').nth(2).press('Enter')
  const submit = exercise.getByRole('button', { name: '回答する', exact: true })
  await expect(submit).toBeEnabled()
  await submit.press('Enter')
  const correctChoice = ['A', 'B', 'C', 'D'][(day - 1) % 4]
  await expect(exercise.locator('.result-title')).toHaveText(correctChoice === 'C' ? '正解です' : `正解：${correctChoice}`)
}

test('the keyboard opens an archived lesson and submits its reading answer', async ({ page }) => {
  const archived = catalog.at(-1)!
  await page.goto('/')
  const datePicker = page.locator('.date-dropdown-trigger')
  await datePicker.press('Enter')
  await page.getByRole('option', { name: new RegExp(`^Day ${archived.day}\\b`) }).press('Enter')
  await expect(datePicker).toContainText(`Day ${archived.day} ·`)
  await page.getByRole('button', { name: '読解練習', exact: true }).press('Enter')
  await openLegacyQuestion(page)
  await submitDisplayedOptionC(page.locator('#reading-question'), archived.day)
})

// Use the public question link for each saved lesson. The separate keyboard
// walkthrough exercises the date picker; these batches exercise answer order.
const answerBatchSize = 2
const answerLessons = selectedLessons(catalog)
const answerBatches = Array.from({ length: Math.ceil(answerLessons.length / answerBatchSize) }, (_, index) =>
  answerLessons.slice(index * answerBatchSize, (index + 1) * answerBatchSize))
for (const batch of answerBatches) test(`choosing C for every lesson checks ${batch[0].date} through ${batch.at(-1)!.date}`, async ({ page }) => {
  const datePicker = page.locator('.date-dropdown-trigger')
  const exercise = page.locator('#reading-question')
  for (const lesson of batch) {
    const { id, prompt } = lesson.reading.question
    await page.goto(`/${practiceHref(lesson.date, 'reading', id)}`, { waitUntil: 'domcontentloaded' })
    await Promise.all([
      expect(datePicker).toContainText(`Day ${lesson.day} ·`),
      expect(exercise.getByRole('heading', { name: prompt, exact: true })).toBeVisible(),
      expect(exercise).toBeFocused(),
    ])
    await submitDisplayedOptionC(exercise, lesson.day)
  }
})
test('search and mobile Japanese reading remain usable in dark mode', async ({ page }, testInfo) => {
  const logs: string[] = []; page.on('console', message => { if (['error', 'warning'].includes(message.type())) logs.push(message.text()) })
  await page.goto('/')
  await page.getByRole('textbox', { name: '全站搜索' }).fill('かんかつ')
  // New daily review questions legitimately add search hits. Select the vocabulary
  // result by its meaning, not a fixed historical count or the first overall hit.
  const vocabularyResult = page.locator('.daily-search-result').filter({
    has: page.locator('.daily-search-label').filter({ hasText: /^語彙 · 管轄$/ }),
  }).first()
  await expect(vocabularyResult).toBeVisible()
  await vocabularyResult.click()
  await expect(page.locator('.section-header h2')).toHaveText('N1 語彙')
  await expect(page.getByRole('heading', { name: '管轄', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '没入読解', exact: true }).click()
  await page.getByRole('button', { name: '読解テーマを切り替える', exact: true }).click()
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  // Verify reading contrast rather than pinning a particular palette's RGB.
  await expect.poll(() => page.locator('.jp-body').first().evaluate(element => {
    const luminance = (color: string) => {
      const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(value => {
        const channel = Number(value) / 255
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
      })
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
    }
    const text = luminance(getComputedStyle(element).color)
    const paper = luminance(getComputedStyle(element.closest('.reading-paper')!).backgroundColor)
    return (Math.max(text, paper) + .05) / (Math.min(text, paper) + .05)
  })).toBeGreaterThanOrEqual(7)
  await page.screenshot({ path: testInfo.outputPath('desktop-dark.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: '日中対訳', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('mobile-dark.png') })
  await page.getByRole('button', { name: 'ナビゲーションを開く' }).click()
  await page.getByRole('button', { name: '学習履歴', exact: true }).click()
  await expect(page.locator('.history-row-button')).toHaveCount(catalog.length)
  expect(logs).toEqual([])
})
