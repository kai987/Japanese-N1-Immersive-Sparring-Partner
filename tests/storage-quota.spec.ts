import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { learningHistory } from '../benchmarks/storage/fixture.ts'
import { parseProgressBackup } from '../src/lib/progressBackup.ts'

test('real Chromium quota failure protects accepted journal bytes in a 50k candidate history', async ({ page }) => {
  test.setTimeout(120_000)
  // No application is mounted while deliberately filling a fresh origin.
  // All keys belong only to this disposable test context.
  await page.goto('/n1-release.json')
  const fixture = learningHistory(50000)
  const result = await page.evaluate(entries => {
    let accepted = 0, units = 0, failure = ''
    for (const [key, value] of entries) {
      try { localStorage.setItem(key,value); accepted++; units += key.length + value.length }
      catch (error) { failure = (error as Error).name; break }
    }
    let preserved = true
    for (let i = 0; i < accepted; i++) if (localStorage.getItem(entries[i][0]) !== entries[i][1]) { preserved = false; break }
    return { accepted, units, failure, preserved, rejectedAbsent: accepted === entries.length || localStorage.getItem(entries[accepted][0]) === null,
      journals: Object.keys(localStorage).filter(key => key.startsWith('n1-record-journal-v1:n1-progress:')).length }
  }, fixture.entries)
  expect(result.preserved).toBe(true)
  expect(result.rejectedAbsent).toBe(true)
  expect(result.journals).toBe(result.accepted)
  expect(result.accepted).toBeGreaterThanOrEqual(10000)
  if (result.accepted < fixture.count) expect(result.failure).toBe('QuotaExceededError')
  else expect(result.failure).toBe('')
  console.log('N1 real Chromium quota: '+JSON.stringify({ attempted: fixture.count, ...result }))
})

test('real quota-full UI exports pending edits offline, guards navigation, and retries safely', async ({ page, context }) => {
  test.setTimeout(90_000)
  await page.goto('/?date=2026-09-18&section=vocabulary')
  const card = page.locator('[data-vocabulary-id]').first()
  await expect(card).toBeVisible()
  const id = await card.getAttribute('data-vocabulary-id')
  if (!id) throw Error('Missing vocabulary identity')
  const button = card.getByRole('button', { name: '習得済み', exact: true })
  await expect(button).not.toHaveClass(/active/)
  const filler = 'n1-disposable-quota-filler'
  const result = await page.evaluate(key => {
    // Binary search the actual remaining quota in this temporary context,
    // leaving no useful space. Never remove an application record.
    let low = 0, high = 16 * 1024 * 1024, failed = false
    while (low < high) {
      const middle = Math.floor((low + high + 1)/2)
      try { localStorage.setItem(key,'x'.repeat(middle)); low = middle }
      catch (error) {
        if ((error as Error).name !== 'QuotaExceededError') throw error
        failed = true; high = middle - 1
      }
    }
    localStorage.setItem(key,'x'.repeat(low))
    return { filled: low, failed, journals: Object.keys(localStorage).filter(k=>k.startsWith('n1-record-journal-v1:n1-progress:')).length }
  }, filler)
  expect(result.failed).toBe(true)
  expect(result.filled).toBeGreaterThan(0)
  await context.setOffline(true)
  try {
    await button.click()
    await expect(button).toHaveClass(/active/)
    const warning = page.locator('.storage-notice').filter({ hasText: 'このブラウザーに学習記録を保存できません' })
    await expect(warning).toBeVisible()
    expect(await page.evaluate(id=>JSON.parse(localStorage.getItem('n1-progress')!).vocab[id],id)).not.toBe('mastered')
    const guarded = () => page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    })
    expect(await guarded()).toBe(true)
    const [download] = await Promise.all([page.waitForEvent('download'), warning.getByRole('button', { name: '現在の学習記録をバックアップ' }).click()])
    const path = await download.path()
    if (!path) throw Error('Missing emergency backup')
    const backup = parseProgressBackup(await readFile(path,'utf8'))
    expect(backup.records['n1-progress'].vocab[id]).toBe('mastered')
    expect(await guarded()).toBe(true)
    // Free only the fixture filler and explicitly retry.
    await page.evaluate(key => localStorage.removeItem(key), filler)
    await warning.getByRole('button',{ name:'保存を再試行' }).click()
    await expect(warning).toHaveCount(0)
    expect(await page.evaluate(id=>JSON.parse(localStorage.getItem('n1-progress')!).vocab[id],id)).toBe('mastered')
    expect(await guarded()).toBe(false)
    expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('n1-record-journal-v1:n1-progress:')).length)).toBe(result.journals + 1)
  } finally { await context.setOffline(false) }
  await page.reload()
  await expect(page.locator('[data-vocabulary-id]').first().getByRole('button',{name:'習得済み',exact:true})).toHaveClass(/active/)
})
