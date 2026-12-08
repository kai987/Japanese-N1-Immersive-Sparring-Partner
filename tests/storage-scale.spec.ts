import { test, expect } from '@playwright/test'
import { historySizes, learningHistory } from '../benchmarks/storage/fixture.ts'
import { initialProgress } from '../src/lib/progress.ts'

for (const size of historySizes) test('browser localStorage scale: ' + size + ' mixed journal operations', async ({ page, context }) => {
  test.setTimeout(120_000)
  const fixture = learningHistory(size), route = '/?date=2026-09-18&section=vocabulary'
  await page.goto('/')
  await expect(page.locator('.hero h1')).toBeVisible()
  await page.evaluate(({ entries, initial }) => {
    localStorage.setItem('n1-progress', JSON.stringify(initial))
    for (const [key, value] of entries) localStorage.setItem(key, value)
  }, { entries: fixture.entries, initial: initialProgress })
  const started = performance.now()
  await page.goto(route)
  const card = page.locator('[data-vocabulary-id]').first()
  await expect(card).toBeVisible()
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('n1-progress')!).vocab).length)).toBe(Object.keys(fixture.expected.vocab).length)
  const restoreMs = performance.now() - started
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('n1-progress')!))).toEqual(fixture.expected)
  const id = await card.getAttribute('data-vocabulary-id')
  if (!id) throw Error('No vocabulary identity')
  const peer = await context.newPage()
  try {
    await peer.goto(route)
    const peerCard = peer.locator('[data-vocabulary-id]').first()
    await expect(peerCard).toHaveAttribute('data-vocabulary-id', id)
    await page.bringToFront()
    const local = card.getByRole('button', { name: '習得済み', exact: true })
    const remote = peerCard.getByRole('button', { name: '習得済み', exact: true })
    await expect(local).not.toHaveClass(/active/)
    await local.scrollIntoViewIfNeeded()
    const start = performance.now()
    await local.click()
    await expect.poll(() => page.evaluate(id => JSON.parse(localStorage.getItem('n1-progress')!).vocab[id], id)).toBe('mastered')
    await expect(local).toHaveClass(/active/)
    const saveMs = performance.now() - start
    await expect(remote).toHaveClass(/active/)
    const syncMs = performance.now() - start
    const actual = await page.evaluate(() => ({
      value: JSON.parse(localStorage.getItem('n1-progress')!),
      journals: Object.keys(localStorage).filter(key => key.startsWith('n1-record-journal-v1:n1-progress:')).length,
    }))
    expect(actual.journals).toBe(size + 1)
    expect(actual.value.vocab).toEqual({ ...fixture.expected.vocab, [id]: 'mastered' })
    expect(actual.value.grammar).toEqual(fixture.expected.grammar)
    expect(actual.value.readingAttempts).toEqual(fixture.expected.readingAttempts)
    expect(actual.value.readingAnswers).toEqual(fixture.expected.readingAnswers)
    expect(actual.value.studyDates).toEqual(expect.arrayContaining(fixture.expected.studyDates))
    await page.reload()
    await expect(page.locator('[data-vocabulary-id]').first().getByRole('button', { name: '習得済み', exact: true })).toHaveClass(/active/)
    console.log('N1 browser storage scale: ' + JSON.stringify({ size, journalTextUnits: fixture.journalTextUnits,
      attempts: fixture.attemptCount, restoreMs, saveMs, syncMs, journals: actual.journals }))
  } finally { await peer.close() }
})
