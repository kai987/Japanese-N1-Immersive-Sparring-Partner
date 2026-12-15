import { test, expect, type Page } from '@playwright/test'
import { audioPlaybackUrl, hostedRecording } from '../src/lib/audioSources'
import { audioId } from '../src/lib/audioText'
import { readFileSync } from 'node:fs'
import { createBrowserLessons } from '../scripts/lib/browserData'
import { expectedAudioUrl, observeAudioPlayback, playbackMarker, playbackProof, playbackSamplesAfter, playRecording, recordedPlayback } from './helpers/audioPlayback.ts'

test.beforeEach(async ({ page }) => observeAudioPlayback(page))

// New daily text can be published before its local speech generation finishes.
// Exercise a recorded lesson instead of assuming today's lesson has audio.
const recordedDates = new Set<string>(JSON.parse(readFileSync(new URL('../public/audio/manifest.json', import.meta.url), 'utf8')).lessonDates)
const { lessons } = createBrowserLessons()
const recordedLesson = lessons.find(lesson => recordedDates.has(lesson.date))!
async function openRecordedLesson(page: Page, lesson = recordedLesson) {
  await page.goto('/')
  await page.locator('.date-dropdown-trigger').click()
  await page.getByRole('option').and(page.locator(`[data-lesson-date="${lesson.date}"]`)).click()
}

// Browser plugin not available. Verify real MP3 responses and actual media
// playback in the configured browser; do not mock HTMLMediaElement.play().
const vocabulary = (page: Page) => page.getByRole('navigation', { name: 'メインナビゲーション', exact: true }).getByRole('button', { name: 'N1 語彙', exact: true })
const player = (page: Page) => page.locator('audio[data-study-audio]')
const firstWord = (page: Page) => page.locator('.learning-card .vocabulary-heading .audio-play-button').first()
const firstExample = (page: Page) => page.locator('.learning-card .example-box .audio-play-button').first()

test('word and sentence buttons play real morioki audio, pause/resume, and keep a single active recording', async ({ page }, testInfo) => {
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => requests.push(request.url()))
  await openRecordedLesson(page)
  await vocabulary(page).click()
  await expect(firstWord(page)).toBeEnabled()
  expect(requests.filter(url => url.endsWith('.mp3'))).toHaveLength(0)
  const sentence = await playRecording(page, firstExample(page))
  const sentenceSource = sentence.source
  const pauseTime = await player(page).evaluate(element => (element as HTMLAudioElement).currentTime)
  await firstExample(page).click()
  await expect(firstExample(page)).toHaveClass(/paused/)
  await expect.poll(() => player(page).evaluate(element => (element as HTMLAudioElement).paused)).toBe(true)
  const resumed = await playRecording(page, firstExample(page))
  expect(resumed.source).toBe(sentenceSource)
  expect(resumed.time).toBeGreaterThan(pauseTime)
  const word = await playRecording(page, firstWord(page))
  expect(word.source).not.toBe(sentenceSource)
  // Check both buttons at the observed playing instant. A one-second word may
  // legitimately have ended by the next automation round trip on a busy host.
  expect(word.activeIds).toContain(await firstWord(page).getAttribute('data-audio-id'))
  expect(word.activeIds).not.toContain(await firstExample(page).getAttribute('data-audio-id'))
  expect(requests.some(url => url.includes(':10101') || url.includes(':10102'))).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('audio-vocabulary-desktop.png') })
  await page.getByRole('navigation', { name: 'メインナビゲーション', exact: true }).getByRole('button', { name: 'N1 文法', exact: true }).click()
  await expect.poll(() => player(page).evaluate(element => (element as HTMLAudioElement).paused)).toBe(true)
  await expect(player(page)).not.toHaveAttribute('src')
  expect(errors).toEqual([])
})

test('an audio load failure offers retry and successfully reloads the same recording', async ({ page }) => {
  await openRecordedLesson(page)
  await vocabulary(page).click()
  const id = await firstWord(page).getAttribute('data-audio-id')
  const pattern = audioPlaybackUrl(id!)
  if (expectedAudioUrl(id!) !== pattern) await page.route(expectedAudioUrl(id!), route => route.abort())
  await page.route(pattern, route => route.fulfill({ status: 503, body: 'Temporary audio failure' }))
  await firstWord(page).click()
  await expect(firstWord(page)).toHaveClass(/error/)
  await expect(page.locator('.audio-play-error')).toContainText('再試行')
  await page.unroute(pattern)
  if (expectedAudioUrl(id!) !== pattern) await page.unroute(expectedAudioUrl(id!))
  await playRecording(page, firstWord(page))
  await expect(page.locator('.audio-play-error')).toHaveCount(0)
})

test('unique compound audio plays from R2 while shared daily vocabulary uses R2', async ({ page }) => {
  // The IT snapshot can replace vocabulary cards in a previously recorded lesson.
  const fixture = lessons
    .filter(lesson => recordedDates.has(lesson.date))
    .flatMap(lesson => lesson.vocabulary.map(card => ({ lesson, card, id: audioId(card.reading || card.word) })))
    .find(({ id }) => hostedRecording(id)?.provider === 'daily' && expectedAudioUrl(id) === audioPlaybackUrl(id))
  if (!fixture) throw new Error('No recorded vocabulary card has verified shared audio')
  await openRecordedLesson(page, fixture.lesson)
  await vocabulary(page).click()
  const sharedWord = page.locator(`[data-vocabulary-id="${fixture.card.id}"] .vocabulary-heading .audio-play-button[data-audio-id="${fixture.id}"]`)
  await expect(sharedWord).toHaveAttribute('data-audio-provider', 'daily')
  const shared = await playRecording(page, sharedWord)
  expect(shared.source).toMatch(/^https:\/\/pub-[a-f0-9]+\.r2\.dev\//)
  await page.getByRole('navigation', { name: 'メインナビゲーション', exact: true }).getByRole('button', { name: '複合動詞', exact: true }).click()
  const unique = await playRecording(page, page.locator('.compound-word-card .audio-play-button[data-audio-provider="r2"]').first())
  expect(unique.source.startsWith('https://n1-audio-r2.kai987.workers.dev/morioki-normal/')).toBe(true)
})

test('short real playback remains provable after natural completion without reusing earlier clicks', async ({ page }) => {
  await openRecordedLesson(page)
  await vocabulary(page).click()
  const button = firstWord(page), id = (await button.getAttribute('data-audio-id'))!
  const after = await playbackMarker(page)
  await button.click()
  // Deliberately read the proof late: the real recording must end naturally.
  await expect.poll(async () => (await playbackSamplesAfter(page, after)).some(sample => sample.event === 'ended')).toBe(true)
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  const proof = await recordedPlayback(page, id, after)
  expect(proof.time).toBeGreaterThan(proof.initialTime)
  expect(proof.activeIds).toContain(id)
  const nextClick = await playbackMarker(page)
  if (expectedAudioUrl(id) !== audioPlaybackUrl(id)) await page.route(expectedAudioUrl(id), route => route.abort())
  await page.route(audioPlaybackUrl(id), route => route.fulfill({ status: 503, body: 'Unavailable' }))
  // Disable the browser cache for this intentional failure through routing.
  await button.click()
  await expect(button).toHaveClass(/error/)
  const samples = await playbackSamplesAfter(page, nextClick)
  expect(samples.filter(sample => sample.time > .04 && !sample.paused && sample.error === null)).toEqual([])
  expect(await playbackProof(page, id, nextClick)).toBeUndefined()
})

test('supplementary knowledge on the Today page exposes playable Japanese audio', async ({ page }) => {
  await openRecordedLesson(page)
  const supplementary = page.getByRole('region', { name: '補充知識', exact: true })
  await expect(supplementary).toBeVisible()
  const button = supplementary.locator('.audio-play-button:enabled').first()
  await expect(button).toBeEnabled()
  await playRecording(page, button)
})

test('reading choices can be heard without selecting or submitting an answer', async ({ page }) => {
  await openRecordedLesson(page)
  await page.getByRole('navigation', { name: 'メインナビゲーション', exact: true }).getByRole('button', { name: '読解練習', exact: true }).click()
  await expect(page.locator('.reading-page')).toBeVisible()
  const archived = page.locator('details.legacy-reading')
  if (await archived.count() && await archived.getAttribute('open') === null) await archived.locator('summary').click()
  await expect(page.locator('.quiz-paper .spoken-sentence.has-audio').first()).toBeVisible()
  const originalQuestion = page.locator('#reading-question')
  const before = await page.evaluate(() => localStorage.getItem('n1-progress'))
  await playRecording(page, originalQuestion.locator('.answer-choice-audio .audio-play-button').first())
  await expect(originalQuestion.locator('.answer-option[aria-pressed="true"]')).toHaveCount(0)
  await expect(originalQuestion.getByRole('button', { name: '回答する', exact: true })).toBeDisabled()
  await expect(originalQuestion.locator('.result-panel')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('n1-progress'))).toBe(before)
})

test('audio controls fit 390px and 320px dark vocabulary, compound and live cards', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('n1-theme', JSON.stringify('dark')))
  await page.setViewportSize({ width: 390, height: 844 })
  await openRecordedLesson(page)
  await page.getByRole('button', { name: 'ナビゲーションを開く', exact: true }).click()
  await vocabulary(page).click()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(firstWord(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`audio-vocabulary-mobile-dark-${width}.png`) })
  }
  for (const name of ['複合動詞', '直播条反']) {
    await page.getByRole('button', { name: 'ナビゲーションを開く', exact: true }).click()
    await page.getByRole('navigation', { name: 'メインナビゲーション', exact: true }).getByRole('button', { name, exact: true }).click()
    const cards = page.locator(name === '複合動詞' ? '.compound-word-card' : '.live-group-card')
    await expect(cards.first().locator('.audio-play-button').first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  }
})


test('changing live note filters stops audio from the previous visible group', async ({ page }) => {
  // Pin a recorded archive; the newest study notes may legitimately await audio.
  await page.goto('/?live-unit=2026-09-30-okashi-bokuso#live-reactions')
  await playRecording(page, page.locator('.live-examples .audio-play-button').first())
  await page.getByRole('group', { name: '内容分类', exact: true }).getByRole('button', { name: /漫画双关/ }).click()
  await expect.poll(() => player(page).evaluate(element => (element as HTMLAudioElement).paused)).toBe(true)
  await expect(player(page)).not.toHaveAttribute('src')
})

// A repair must exercise each newly completed lesson, not only older shared audio.
const requestedDates = process.env.N1_AUDIO_VERIFY_DATES?.split(',')
const recentLessons = requestedDates ? requestedDates.map(date => {
  const lesson = lessons.find(lesson => lesson.date === date)
  if (!lesson || !recordedDates.has(date)) throw new Error(`Requested audio lesson is incomplete: ${date}`)
  return lesson
}) : lessons.filter(lesson => recordedDates.has(lesson.date)).slice(0, 2)
for (const lesson of recentLessons) {
  test(`completed Day ${lesson.day} (${lesson.date}) immersion recording really plays`, async ({ page }) => {
    await openRecordedLesson(page, lesson)
    await page.getByRole('navigation', { name: 'メインナビゲーション', exact: true }).getByRole('button', { name: '没入読解', exact: true }).click()
    const button = page.locator('#immersion-title .audio-play-button')
    await expect(button).toBeEnabled()
    await playRecording(page, button)
    await expect.poll(() => player(page).evaluate(element => (element as HTMLAudioElement).error?.code ?? null)).toBe(null)
  })
}

test('reviewed JLPT readings play first and a missing pack falls back to the original R2 clip', async ({ page }) => {
  const choice = lessons.filter(l => recordedDates.has(l.date))
    .flatMap(lesson => lesson.vocabulary.map(card => ({ lesson, id: audioId(card.reading || card.word) })))
    .find(({ id }) => expectedAudioUrl(id) !== audioPlaybackUrl(id))
  if (!choice) throw new Error('Expected a reviewed reading')
  const { lesson, id } = choice
  await openRecordedLesson(page, lesson)
  await vocabulary(page).click()
  const button = page.locator('.vocabulary-heading .audio-play-button[data-audio-id="' + id + '"]').first()
  await expect(button).toHaveAttribute('data-audio-provider', 'jlpt')
  const good = await playRecording(page, button)
  expect(good.source).toBe(expectedAudioUrl(id))
  await expect(button).toHaveAttribute('aria-pressed', 'false')
  await page.route(expectedAudioUrl(id), route => route.fulfill({ status: 503, body: 'Missing pack' }))
  const marker = await playbackMarker(page)
  await button.click()
  await expect.poll(async () => (await playbackSamplesAfter(page, marker)).some(s =>
    s.source === audioPlaybackUrl(id) && s.activeIds.includes(id) && s.time > .04 && !s.paused && s.error === null)).toBe(true)
})
