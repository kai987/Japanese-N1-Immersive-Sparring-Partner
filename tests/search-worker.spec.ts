import { test, expect, type Page } from '@playwright/test'

const input = (page: Page) => page.getByRole('textbox', { name: '全站搜索', exact: true })
const popup = (page: Page) => page.getByRole('region', { name: '教材の検索結果', exact: true })
const engine = (page: Page) => page.locator('.daily-search')
async function waitResults(page: Page) {
  await expect(popup(page)).toHaveAttribute('aria-busy', 'false')
  await expect(popup(page).getByRole('status')).toHaveCount(0)
}
async function readRows(page: Page, query: string) {
  await input(page).fill(query)
  await waitResults(page)
  return popup(page).locator('.project-search-group').evaluateAll(groups => groups.map(group => ({
    title: group.querySelector('h2')?.textContent,
    rows: [...group.querySelectorAll('.daily-search-result')].map(row => ({
      kind: row.getAttribute('data-search-kind'), target: row.getAttribute('data-search-target'),
      anchor: row.getAttribute('data-search-anchor'), text: row.textContent,
    })),
  })))
}
test('a lazy real Worker and unavailable-Worker fallback return identical grouped results', async ({ browser, baseURL }) => {
  const contexts = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL })])
  try {
    await contexts[1].addInitScript(() => Object.defineProperty(window, 'Worker', { configurable: true, value: undefined }))
    const [a, b] = await Promise.all(contexts.map(context => context.newPage()))
    const workers: string[] = []
    a.on('worker', worker => workers.push(worker.url()))
    await Promise.all([a.goto('/'), b.goto('/')])
    await expect(a.locator('.hero h1')).toBeVisible()
    await expect(engine(a)).toHaveAttribute('data-search-engine', 'idle')
    expect(workers).toEqual([])
    for (const query of ['間に合う', 'いけない', 'おりかえす', 'ＡＰＩ', '期限', 'not-a-matching-word-zzzzzz']) {
      const [worker, fallback] = await Promise.all([readRows(a, query), readRows(b, query)])
      expect(worker).toEqual(fallback)
    }
    await expect(engine(a)).toHaveAttribute('data-search-engine', 'worker')
    await expect(engine(b)).toHaveAttribute('data-search-engine', 'main')
    expect(workers).toHaveLength(1)
    expect(workers[0]).toMatch(/projectSearch\.worker-.*\.js/)
  } finally { await Promise.all(contexts.map(context => context.close())) }
})
test('blocked Worker script automatically falls back, with the current keyword and both resource results', async ({ page }) => {
  await page.route('**/assets/projectSearch.worker-*.js', route => route.abort())
  await page.goto('/')
  await input(page).fill('間に合う')
  await expect(engine(page)).toHaveAttribute('data-search-engine', 'main')
  await expect(popup(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(popup(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  await waitResults(page)
  await expect(input(page)).toHaveValue('間に合う')
})
test('a running Worker crash falls back offline using verified indexes, and stale queries cannot override the latest input', async ({ page, context }) => {
  let indexRequests = 0
  page.on('request', request => { if (/n1-(?:note-)?search-index-.*\.json/.test(request.url())) indexRequests++ })
  await page.addInitScript(() => {
    const Native = window.Worker
    const state = window as unknown as { searchTestWorker?: Worker }
    class ObservedWorker extends Native {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        if (String(url).includes('projectSearch.worker')) state.searchTestWorker = this
      }
    }
    window.Worker = ObservedWorker
  })
  await page.goto('/')
  await input(page).fill('間に合う')
  await waitResults(page)
  await expect(engine(page)).toHaveAttribute('data-search-engine', 'worker')
  await expect(popup(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  expect(indexRequests).toBe(2)
  await context.setOffline(true)
  await page.evaluate(() => {
    const worker = (window as unknown as { searchTestWorker?: Worker }).searchTestWorker
    if (!worker) throw Error('Expected real search Worker')
    worker.dispatchEvent(new ErrorEvent('error', { cancelable: true, message: 'simulated worker failure' }))
  })
  await input(page).fill('期限')
  await input(page).fill('いけない')
  await expect(engine(page)).toHaveAttribute('data-search-engine', 'main')
  await expect(popup(page).locator('[data-search-kind="live"]').first()).toHaveAttribute('data-search-target', 'live-2026-10-29-prohibition')
  await waitResults(page)
  await expect(input(page)).toHaveValue('いけない')
  await input(page).fill('間に合う')
  await waitResults(page)
  await expect(popup(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(popup(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  expect(indexRequests).toBe(2)
  await context.setOffline(false)
  await page.getByRole('button', { name: '検索をクリア' }).click()
  await expect(popup(page)).toHaveCount(0)
})


test('cached offline document can search even when Worker construction is unavailable', async ({ page, context }) => {
  let downloads = 0
  page.on('request', request => { if (/n1-(?:note-)?search-index-.*\.json/.test(request.url())) downloads++ })
  await page.goto('/')
  const expected = await readRows(page, '間に合う')
  await expect(engine(page)).toHaveAttribute('data-search-engine', 'worker')
  await expect(popup(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await expect(popup(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  expect(downloads).toBe(2)
  // A new document must not rely on an already-started Worker or a lazy
  // network import of the fallback module. The saved indexes are sufficient.
  await page.addInitScript(() => Object.defineProperty(window, 'Worker', { configurable: true, value: undefined }))
  await page.reload()
  await expect(page.locator('.hero h1')).toBeVisible()
  await expect(engine(page)).toHaveAttribute('data-search-engine', 'idle')
  await context.setOffline(true)
  try {
    expect(await readRows(page, '間に合う')).toEqual(expected)
    await expect(engine(page)).toHaveAttribute('data-search-engine', 'main')
    await expect(popup(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
    await expect(popup(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
    expect(downloads).toBe(2)
  } finally { await context.setOffline(false) }
})
