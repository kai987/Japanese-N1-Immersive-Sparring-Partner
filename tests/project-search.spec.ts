import { test, expect, type Page } from '@playwright/test'

const search = (page: Page) => page.getByRole('textbox', { name: '全站搜索', exact: true })
const results = (page: Page) => page.getByRole('region', { name: '教材の検索結果', exact: true })
const current = (page: Page) => page.locator('.compound-detail mark.is-current[aria-current="true"]')
const nav = (page: Page) => page.getByRole('navigation', { name: 'メインナビゲーション', exact: true })

function errors(page: Page) {
  const messages: string[] = []
  page.on('pageerror', error => messages.push(error.message))
  page.on('console', message => { if (message.type() === 'error') messages.push(message.text()) })
  return messages
}

test('every section shares exactly one persistent search input and shortcut', async ({ page }) => {
  const messages = errors(page)
  await page.goto('/')
  const input = search(page)
  const handle = await input.elementHandle()
  for (const name of ['複合動詞', '直播条反', 'N1 語彙', 'N1 文法', '没入読解', '読解練習', '誤答復習', '学習履歴', '今日の学習']) {
    await nav(page).getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole('textbox')).toHaveCount(1)
    await expect(page.locator('.daily-search input')).toHaveCount(1)
    await expect(input).toBeVisible()
    expect(await input.evaluate((element, original) => element === original, handle)).toBe(true)
    await page.keyboard.press('Control+k')
    await expect(input).toBeFocused()
  }
  expect(messages).toEqual([])
})

test('global search groups daily and compound results and opens highlighted series from today', async ({ page }, testInfo) => {
  const messages = errors(page)
  await page.goto('/')
  await search(page).fill('間に合う')
  await expect(results(page).getByRole('heading', { name: /每日教材/ })).toBeVisible()
  await expect(results(page).getByRole('heading', { name: /复合动词/ })).toBeVisible()
  await expect(results(page).locator('[data-search-kind="lesson"]')).not.toHaveCount(0)
  await expect(results(page).locator('[data-search-kind="compound"]')).toHaveCount(2)
  await expect(results(page).locator('mark.search-hit').first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('unified-search-desktop.png') })
  await results(page).locator('[data-search-target="time-quantity"]').click()
  await expect(page).toHaveURL(/#compound-verbs\/time-quantity$/)
  await expect(search(page)).toHaveValue('間に合う')
  await expect(current(page)).toHaveText('間に合う')
  await expect(current(page)).toBeInViewport()
  await expect(results(page)).toHaveCount(0)
  await expect(page.locator('input')).toHaveCount(1)
  // Reopening all results does not discard the current match or shared query.
  await search(page).click()
  await expect(results(page).locator('[data-search-kind="lesson"]').first()).toBeVisible()
  await results(page).locator('[data-search-kind="lesson"]').first().click()
  await expect(search(page)).toHaveValue('間に合う')
  await expect(page.locator('.lesson-search-hit.is-current')).toBeInViewport()
  await expect(page.locator('.compound-page')).toHaveCount(0)
  expect(messages).toEqual([])
})

test('search opens live results across units, clears restrictive filters and locates a highlighted match', async ({ page }) => {
  const messages = errors(page)
  await page.goto('/?live-unit=2026-09-30-okashi-bokuso#live-reactions')
  await page.getByRole('group', { name: '内容分类', exact: true }).getByRole('button', { name: /漫画双关/ }).click()
  await page.getByRole('group', { name: '筛选学习状态', exact: true }).getByRole('button', { name: '習得済み', exact: true }).click()
  await search(page).fill('果断')
  const legacy = results(page).locator('[data-search-kind="live"]').first()
  const targetId = await legacy.getAttribute('data-search-target')
  await legacy.click()
  await expect(page.locator('.live-page')).toHaveAttribute('data-live-unit', '2026-09-28')
  await expect(page.getByLabel('选择知识组', { exact: true })).toHaveValue('all')
  await expect(page.locator(`[data-live-group="${targetId}"] mark.search-hit`).first()).toBeInViewport()
  await expect(search(page)).toHaveValue('果断')
  await search(page).fill('ふたたびチョコレート')
  await results(page).locator('[data-search-kind="live"]').first().click()
  await expect(page.locator('.live-page')).toHaveAttribute('data-live-unit', '2026-09-30-okashi-bokuso')
  await expect(page.locator('.live-source-quote mark.search-hit').first()).toBeInViewport()
  await page.getByRole('button', { name: '検索をクリア', exact: true }).click()
  await expect(page.locator('[data-live-group]')).toHaveCount(28)
  await expect(page.locator('.live-page mark')).toHaveCount(0)
  await page.getByLabel('选择学习单元', { exact: true }).selectOption('2026-09-28')
  await nav(page).getByRole('button', { name: '複合動詞', exact: true }).click()
  await nav(page).getByRole('button', { name: '直播条反', exact: true }).click()
  await expect(page.locator('.live-page')).toHaveAttribute('data-live-unit', '2026-09-28')
  expect(messages).toEqual([])
})

test('IME Enter does not navigate until committed; arrows and Enter open the chosen global result', async ({ page }) => {
  await page.goto('/')
  const input = search(page)
  await input.dispatchEvent('compositionstart')
  await input.fill('おりかえす')
  await input.press('Enter')
  await expect(page.locator('.hero h1')).toBeVisible()
  await expect(page.locator('.compound-page')).toHaveCount(0)
  await expect(results(page)).toHaveCount(0)
  await input.dispatchEvent('compositionend', { data: 'おりかえす' })
  const target = results(page).locator('[data-search-kind="compound"][data-search-target="naosu-kaesu"]')
  await expect(target).toBeVisible()
  // The asynchronously loaded daily hit can be inserted before this compound
  // result. Select its stable identity, never an index captured before loading.
  await expect(results(page).getByRole('status')).toHaveCount(0)
  const buttons = results(page).locator('.daily-search-result')
  const maximumSteps = await buttons.count()
  for (let step = 0; step < maximumSteps; step++) {
    await input.press('ArrowDown')
    if (await target.evaluate(element => element.classList.contains('is-selected'))) break
  }
  await expect(target).toHaveClass(/is-selected/)
  await input.press('Enter')
  await expect(page).toHaveURL(/#compound-verbs\/naosu-kaesu$/)
  await expect(current(page)).toHaveText('おりかえす')
  await expect(current(page)).toBeInViewport()
})

test('single global input and grouped popup work on 390px and 320px dark screens', async ({ page }, testInfo) => {
  const messages = errors(page)
  await page.addInitScript(() => localStorage.setItem('n1-theme', JSON.stringify('dark')))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await search(page).fill('間に合う')
  await expect(results(page).locator('.daily-search-result')).not.toHaveCount(0)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(search(page)).toBeInViewport()
    await expect(results(page)).toBeInViewport()
    // Native scrollbars consume viewport space; innerWidth includes that gutter.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath(`unified-search-mobile-dark-${width}.png`) })
  }
  await results(page).locator('[data-search-target="au"]').click()
  await expect(current(page)).toBeInViewport()
  await expect(search(page)).toBeInViewport()
  const [hit, toolbar] = await Promise.all([current(page).boundingBox(), page.locator('.compound-search').boundingBox()])
  expect(hit!.y).toBeGreaterThanOrEqual(toolbar!.y + toolbar!.height)
  await page.getByRole('button', { name: '次の一致へ', exact: true }).click()
  await expect(current(page)).toBeInViewport()
  await expect(page.locator('input')).toHaveCount(1)
  expect(messages).toEqual([])
})

for (const activate of ['while pending', 'after refresh', 'across mouse press', 'across touch press'] as const) {
  test(`320px dark compound result opens ${activate} during lesson index load`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('n1-theme', JSON.stringify('dark')))
    await page.setViewportSize({ width: 320, height: 844 })
    let release!: () => void
    const delayed = new Promise<void>(resolve => { release = resolve })
    let requestStarted = false
    await page.route('**/assets/n1-search-index-*.json', async route => {
      requestStarted = true
      await delayed
      await route.continue()
    })
    try {
      await page.goto('/')
      await search(page).fill('間に合う')
      const popup = results(page)
      const target = popup.locator('[data-search-kind="compound"][data-search-target="au"]')
      await expect.poll(() => requestStarted).toBe(true)
      await expect(popup).toHaveAttribute('aria-busy', 'true')
      await expect(target).toBeVisible()
      if (activate === 'after refresh') {
        release()
        await expect(popup).toHaveAttribute('aria-busy', 'false')
      }
      if (activate.startsWith('across')) {
        const box = (await target.boundingBox())!
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        const cdp = activate === 'across touch press' ? await page.context().newCDPSession(page) : null
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
        else {
          await page.mouse.move(point.x, point.y)
          await page.mouse.down()
        }
        release()
        await expect(popup).toHaveAttribute('aria-busy', 'false')
        expect(await page.evaluate(({ x, y }) =>
          document.elementFromPoint(x, y)?.closest('button')?.dataset.searchTarget, point)).toBe('au')
        if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        else await page.mouse.up()
      } else await target.click()
      await expect(page).toHaveURL(/#compound-verbs\/au$/)
      await expect(current(page)).toHaveText('間に合う')
      await expect(current(page)).toBeInViewport()
    } finally {
      release()
    }
  })
}
