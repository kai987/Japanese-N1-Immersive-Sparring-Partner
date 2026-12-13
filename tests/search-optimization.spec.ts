import { test, expect } from '@playwright/test'
import { liveUnits } from '../src/data/live-reaction-units.ts'
import { matchesLiveGroup } from '../src/lib/liveReactions.ts'

// Browser plugin not available; exercise the configured production preview with Playwright.
const search = (page: import('@playwright/test').Page) => page.getByRole('textbox', { name: '全站搜索', exact: true })
const results = (page: import('@playwright/test').Page) => page.getByRole('region', { name: '教材の検索結果', exact: true })

test('precise live expressions lead incidental examples and still open a highlighted card', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await search(page).fill('いけない')
  const first = results(page).locator('[data-search-kind="live"]').first()
  await expect(first).toHaveAttribute('data-search-target', 'live-2026-10-29-prohibition')
  await first.click()
  const card = page.locator('[data-live-group="live-2026-10-29-prohibition"]')
  await expect(card.locator('mark.search-hit').first()).toBeInViewport()
  await expect(results(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('all matching notes are accessible with keyboard navigation on a narrow dark screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('n1-theme', JSON.stringify('dark')))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const input = search(page)
  await input.fill('ない')
  const liveRows = () => results(page).locator('[data-search-kind="live"]')
  await expect(liveRows()).toHaveCount(4)
  const previews = await liveRows().evaluateAll(rows => rows.map(row => row.getAttribute('data-search-target')))
  await results(page).getByRole('button', { name: /查看全部结果/ }).click()
  const expected = liveUnits.flatMap(unit => unit.groups.filter(group => matchesLiveGroup(group, 'ない'))).length
  await expect(liveRows()).toHaveCount(expected)
  const target = await liveRows().last().getAttribute('data-search-target')
  expect(previews).not.toContain(target)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(input).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  }
  // Live rows can arrive before the lesson index. Wait for the expanded
  // keyboard order and verify its last target before testing wrap-around.
  await expect(results(page)).toHaveAttribute('aria-busy', 'false')
  await expect(results(page).locator('.daily-search-result').last()).toHaveAttribute('data-search-target', target!)
  await input.press('ArrowUp')
  await expect(liveRows().last()).toHaveClass(/is-selected/)
  await input.press('Enter')
  await expect(page.locator(`[data-live-group="${target}"] mark.search-hit`).first()).toBeInViewport()
  await expect(input).toHaveValue('ない')
  await expect(page.locator('input')).toHaveCount(1)
})

test('a failed lesson index leaves loaded note candidates available offline and can recover after connectivity returns', async ({ page, context }) => {
  let denyLesson = true
  await page.route('**/assets/n1-search-index-*.json', route => denyLesson ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.continue())
  await page.goto('/')
  await expect(page.locator('.hero h1')).toBeVisible()
  await search(page).fill('いけない')
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await context.setOffline(true)
  await expect(results(page).getByText('每日教材的搜索索引暂时无法加载，已输入的关键词会保留。')).toBeVisible()
  await expect(search(page)).toHaveValue('いけない')
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await context.setOffline(false)
  denyLesson = false
  await results(page).getByRole('button', { name: '重试加载搜索', exact: true }).click()
  await expect(results(page).getByRole('status')).toHaveCount(0)
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await page.getByRole('button', { name: '検索をクリア', exact: true }).click()
  await expect(results(page)).toHaveCount(0)
  await expect(search(page)).toHaveValue('')
  await search(page).fill('期待外れ')
  await expect(results(page).locator('[data-search-kind="live"]')).not.toHaveCount(0)
})

test('clearing a query while the JSON index loads cannot restore stale search results', async ({ page }) => {
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  let requests = 0
  await page.route('**/assets/n1-search-index-*.json', async route => {
    requests++
    await delayed
    await route.continue()
  })
  await page.goto('/')
  await search(page).fill('いけない')
  await expect(results(page).getByText('正在加载搜索索引…')).toBeVisible()
  await page.getByRole('button', { name: '検索をクリア', exact: true }).click()
  await expect(search(page)).toHaveValue('')
  const loaded = page.waitForResponse(response => /n1-search-index-.*\.json/.test(response.url()))
  release()
  await loaded
  await expect(results(page)).toHaveCount(0)
  await search(page).fill('期待外れ')
  await expect(results(page).locator('[data-search-kind="live"]')).not.toHaveCount(0)
  await expect(search(page)).toHaveValue('期待外れ')
  expect(requests).toBe(1)
})

test('a removed index leaves live candidates usable and refresh resumes the same search', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('n1-theme', JSON.stringify('dark')))
  await page.setViewportSize({ width: 390, height: 844 })
  let outdated = true
  await page.route('**/assets/n1-search-index-*.json', route => outdated
    ? route.fulfill({ status: 404, contentType: 'text/html', body: 'Not found' })
    : route.continue())
  await page.goto('/?live-unit=2026-11-09#live-reactions')
  const input = search(page)
  await input.fill('恨み')
  const candidate = results(page).locator('[data-search-target="live-2026-11-09-errands-and-conflict"]')
  const refresh = results(page).getByRole('button', { name: '刷新页面并继续搜索', exact: true })
  await expect(refresh).toBeVisible()
  await expect(candidate).toBeVisible()
  await candidate.click()
  const card = page.locator('[data-live-group="live-2026-11-09-errands-and-conflict"]')
  await expect(card.locator('mark.search-hit').first()).toBeInViewport()
  await input.click()
  outdated = false
  await refresh.click()
  await expect(input).toHaveValue('恨み')
  await expect(page).toHaveURL(/\?live-unit=2026-11-09#live-reactions$/)
  await expect(candidate).toBeVisible()
  await expect(results(page).getByRole('status')).toHaveCount(0)
})

test('deferred note index failure does not hide lesson results and only the failed resource retries', async ({ page }) => {
  let denyNotes = true, noteRequests = 0, lessonRequests = 0
  await page.route('**/assets/n1-note-search-index-*.json', route => {
    noteRequests++
    return denyNotes ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : route.continue()
  })
  page.on('request', request => { if (/n1-search-index-.*\.json/.test(request.url())) lessonRequests++ })
  await page.goto('/')
  await expect(page.locator('.hero h1')).toBeVisible()
  expect(noteRequests).toBe(0)
  await search(page).fill('間に合う')
  await expect(results(page).getByRole('button', { name: '重试加载笔记搜索' })).toBeVisible()
  await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(search(page)).toHaveValue('間に合う')
  denyNotes = false
  await results(page).getByRole('button', { name: '重试加载笔记搜索' }).click()
  await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  await expect(results(page).getByRole('status')).toHaveCount(0)
  expect(noteRequests).toBe(2)
  expect(lessonRequests).toBe(1)
})

test('cold offline search preserves the query and reports both unavailable indexes until a retry', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.locator('.hero h1')).toBeVisible()
  await context.setOffline(true)
  await search(page).fill('いけない')
  await expect(results(page).getByRole('button', { name: '重试加载搜索', exact: true })).toBeVisible()
  await expect(results(page).getByRole('button', { name: '重试加载笔记搜索', exact: true })).toBeVisible()
  await expect(search(page)).toHaveValue('いけない')
  await context.setOffline(false)
  await results(page).getByRole('button', { name: '重试加载笔记搜索', exact: true }).click()
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await results(page).getByRole('button', { name: '重试加载搜索', exact: true }).click()
  await expect(results(page).getByRole('status')).toHaveCount(0)
})


test('a verified note index survives a new page load and supports offline search without fetching stale releases', async ({ page, context }) => {
  let noteRequests = 0
  page.on('request', request => { if (/n1-note-search-index-.*\.json/.test(request.url())) noteRequests++ })
  await page.goto('/')
  await search(page).fill('いけない')
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await expect(results(page).getByRole('status')).toHaveCount(0)
  expect(noteRequests).toBe(1)
  const savedUrls = await page.evaluate(async () => (await (await caches.open('n1-note-index-v1')).keys()).map(request => request.url))
  expect(savedUrls.filter(url => /n1-note-search-index-.*\.json/.test(url))).toHaveLength(1)
  // Remove only the lesson cache to exercise independent partial recovery.
  await page.evaluate(() => caches.delete('n1-lesson-index-v1'))
  // A fresh document has no in-memory note index. The exact-version cache
  // must work even though the daily lesson index is unavailable.
  await page.goto('/')
  await expect(page.locator('.hero h1')).toBeVisible()
  await context.setOffline(true)
  await search(page).fill('いけない')
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await expect(results(page).getByRole('button', { name: '重试加载搜索', exact: true })).toBeVisible()
  await expect(results(page).getByRole('button', { name: '重试加载笔记搜索', exact: true })).toHaveCount(0)
  expect(noteRequests).toBe(1)
  await context.setOffline(false)
})

test('tampered cached JSON and a valid-looking wrong network payload cannot become note results', async ({ page }) => {
  let requests = 0, wrong = false
  await page.route('**/assets/n1-note-search-index-*.json', route => {
    requests++
    return wrong ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"version":1,"strings":[],"compounds":[],"live":[]}' }) : route.continue()
  })
  await page.goto('/')
  await search(page).fill('いけない')
  await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
  await expect(results(page).getByRole('status')).toHaveCount(0)
  await page.evaluate(async () => {
    const cache = await caches.open('n1-note-index-v1')
    const entry = (await cache.keys()).find(request => /n1-note-search-index-.*\.json/.test(request.url))
    if (!entry) throw Error('Missing saved note index')
    await cache.put(entry, new Response('{"version":1,"strings":[],"compounds":[],"live":[]}'))
  })
  wrong = true
  await page.goto('/')
  await search(page).fill('間に合う')
  await expect(results(page).getByRole('button', { name: '重试加载笔记搜索', exact: true })).toBeVisible()
  await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(0)
  wrong = false
  await results(page).getByRole('button', { name: '重试加载笔记搜索', exact: true }).click()
  await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  await expect(results(page).getByRole('status')).toHaveCount(0)
  expect(requests).toBe(3)
})


test('same-release lesson and note indexes survive a new document and full offline search without new downloads', async ({ page, context }) => {
  let lessons = 0, notes = 0
  page.on('request', request => {
    if (/n1-search-index-.*\.json/.test(request.url())) lessons++
    if (/n1-note-search-index-.*\.json/.test(request.url())) notes++
  })
  await page.goto('/')
  await search(page).fill('間に合う')
  await expect(results(page)).toHaveAttribute('aria-busy', 'false')
  await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  const before = await results(page).locator('.project-search-group').allTextContents()
  expect(lessons).toBe(1)
  expect(notes).toBe(1)
  const lessonKeys = await page.evaluate(async () => (await (await caches.open('n1-lesson-index-v1')).keys()).map(request => request.url))
  expect(lessonKeys.filter(url => /n1-search-index-.*\.json/.test(url))).toHaveLength(1)
  await page.reload()
  await expect(page.locator('.hero h1')).toBeVisible()
  await context.setOffline(true)
  try {
    await search(page).fill('間に合う')
    await expect(results(page)).toHaveAttribute('aria-busy', 'false')
    await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
    await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
    expect(await results(page).locator('.project-search-group').allTextContents()).toEqual(before)
    await search(page).fill('いけない')
    await expect(results(page).locator('[data-search-target="live-2026-10-29-prohibition"]')).toBeVisible()
    await expect(results(page)).toHaveAttribute('aria-busy', 'false')
    await expect(results(page).getByRole('status')).toHaveCount(0)
    expect(lessons).toBe(1)
    expect(notes).toBe(1)
  } finally { await context.setOffline(false) }
})

test('tampered lesson cache and wrong network bytes cannot become a complete index', async ({ page }) => {
  let requests = 0, wrong = false
  await page.route('**/assets/n1-search-index-*.json', route => {
    requests++
    return wrong ? route.fulfill({ status: 200, contentType: 'application/json', body: '{"version":3,"strings":[],"texts":[],"lessons":[]}' }) : route.continue()
  })
  await page.goto('/')
  await search(page).fill('間に合う')
  await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(results(page)).toHaveAttribute('aria-busy', 'false')
  await page.evaluate(async () => {
    const cache = await caches.open('n1-lesson-index-v1')
    const entry = (await cache.keys()).find(request => /n1-search-index-.*\.json/.test(request.url))
    if (!entry) throw Error('Missing lesson cache')
    await cache.put(entry, new Response('{"version":3,"strings":[],"texts":[],"lessons":[]}'))
  })
  wrong = true
  await page.reload()
  await search(page).fill('間に合う')
  await expect(results(page).getByRole('button', { name: '重试加载搜索', exact: true })).toBeVisible()
  await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  await expect(results(page).locator('[data-search-kind="lesson"]')).toHaveCount(0)
  expect(await page.evaluate(async () => (await (await caches.open('n1-lesson-index-v1')).keys()).length)).toBe(0)
  wrong = false
  await results(page).getByRole('button', { name: '重试加载搜索', exact: true }).click()
  await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(results(page)).toHaveAttribute('aria-busy', 'false')
  expect(requests).toBe(3)
})
