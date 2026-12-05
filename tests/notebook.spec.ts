import { test, expect } from '@playwright/test'
import { notebookSeeds } from '../src/data/notebook.ts'

const seedWordCount = notebookSeeds.filter(item => item.kind === 'word').length
const seedSentenceCount = notebookSeeds.filter(item => item.kind === 'sentence').length

test('notebook sits before learning history, shows original entries, and supports independent filters and durable edits', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'メインナビゲーション', exact: true })
  const buttons = await nav.getByRole('button').allTextContents()
  expect(buttons.indexOf('记事本')).toBe(buttons.indexOf('学習履歴') - 1)
  await nav.getByRole('button', { name: '记事本', exact: true }).click()
  await expect(page).toHaveURL(/#notebook$/)
  const notebook = page.locator('.notebook-page')
  await expect(notebook.getByRole('heading', { name: '记事本', exact: true })).toBeVisible()
  await expect(notebook.getByRole('heading', { name: '姿', exact: true })).toBeVisible()
  await expect(notebook.getByRole('heading', { name: '養う', exact: true })).toBeVisible()
  await expect(notebook.getByRole('heading', { name: '認めて', exact: true })).toBeVisible()
  for (const [id, word, reading, comparison] of [
    ['seed-2026-12-05-setsujoku', '雪辱を果たす', 'せつじょくをはたす', '雪辱を期す'],
    ['seed-2026-12-05-ikoi-no-ba', '憩いの場', 'いこいのば', '休憩所'],
    ['seed-2026-12-05-hachiku', '破竹の勢い', 'はちくのいきおい', '飛ぶ鳥を落とす勢い'],
    ['seed-2026-12-05-mi-wo-musubu', '実を結ぶ', 'みをむすぶ', '成果を上げる'],
    ['seed-2026-12-05-hana-sakasete', '花咲かせて', 'はなさかせて', '話に花を咲かせる'],
    ['seed-2026-12-05-zurashite', 'ずらして', 'ずらして', '予定をずらす'],
    ['seed-2026-12-05-funbari', 'ふんばり', 'ふんばり', '最後の踏ん張り'],
    ['seed-2026-12-05-tsuranuku', '貫く', 'つらぬく', '信念を貫く'],
  ]) {
    const card = notebook.locator('[data-notebook-id="' + id + '"]')
    await expect(card).toHaveAttribute('data-notebook-kind', 'word')
    await expect(card.getByRole('heading', { name: word, exact: true })).toBeVisible()
    await expect(card.locator('.notebook-reading')).toHaveText(reading)
    await expect(card.locator('.notebook-usage')).toContainText(comparison)
    await expect(card.locator('.notebook-usage strong').filter({ hasText: comparison }).first()).toBeVisible()
    await expect(card.locator('.notebook-sentence-analysis')).toHaveCount(0)
  }
  const original = 'InterBEE に無事多くの方に来ていただいて盛況でした！ ただお一人 Discord に参加されている方で自分がお話できなかった人がいるっぽく、申し訳ないです。'
  await expect(notebook.locator('[data-notebook-id="seed-2026-12-03-interbee"] h3')).toHaveText(original)
  await notebook.getByRole('button', { name: /^句子 / }).click()
  await expect(notebook.locator('.notebook-card')).toHaveCount(seedSentenceCount)
  await expect(notebook.locator('[data-notebook-id="seed-2026-12-03-funbatteru"] h3')).toHaveText('自分ができることで踏ん張ってるだけ')
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).fill('ふんばってる')
  await expect(notebook.locator('.notebook-card h3')).toHaveText('自分ができることで踏ん張ってるだけ')
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).clear()
  await notebook.getByRole('button', { name: /^全部 / }).click()
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).fill('やしなう')
  await expect(notebook.locator('.notebook-card h3')).toHaveText('養う')
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).clear()
  await notebook.getByRole('button', { name: '＋ 新增笔记' }).click()
  await notebook.getByLabel('日语原文', { exact: true }).fill('姿')
  await notebook.getByRole('button', { name: '保存笔记' }).click()
  await expect(notebook.getByRole('alert')).toContainText('已经收录')
  await expect(notebook.getByRole('form', { name: '新增笔记' })).toBeVisible()
  await expect(notebook.getByLabel('日语原文', { exact: true })).toHaveValue('姿')
  await expect(notebook.getByLabel('日语原文', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await expect(notebook.getByLabel('日语原文', { exact: true })).toBeFocused()
  await notebook.getByLabel('日语原文', { exact: true }).fill('取り組む')
  await expect(notebook.getByRole('alert')).toHaveCount(0)
  await notebook.getByLabel('读音（可选）', { exact: true }).fill('とりくむ')
  await notebook.getByLabel('中文释义（可选）', { exact: true }).fill('致力于')
  await notebook.getByRole('button', { name: '保存笔记' }).click()
  // A has locator is evaluated relative to each candidate card, not the page.
  // Do not put the notebook ancestor into the inner selector.
  await expect(notebook.getByRole('form', { name: '新增笔记' })).toHaveCount(0)
  await expect(notebook.getByRole('heading', { name: '取り組む', exact: true })).toBeVisible()
  const added = notebook.locator('.notebook-card').filter({ has: page.getByRole('heading', { name: '取り組む', exact: true }) })
  await expect(added).toHaveCount(1)
  await expect(added).toBeVisible()
  expect(await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('n1-notebook-v1') || '{}')
    return Object.values(state.overrides ?? {}).some(value => typeof value === 'string' && JSON.parse(value).text === '取り組む')
  })).toBe(true)
  await added.getByRole('button', { name: '编辑', exact: true }).click()
  await expect(notebook.getByLabel('日语原文', { exact: true })).toHaveValue('取り組む')
  await expect(notebook.getByLabel('读音（可选）', { exact: true })).toHaveValue('とりくむ')
  await expect(notebook.getByLabel('中文释义（可选）', { exact: true })).toHaveValue('致力于')
  await notebook.getByLabel('中文释义（可选）', { exact: true }).fill('着手处理')
  await notebook.getByRole('button', { name: '保存笔记' }).click()
  await expect(added).toContainText('着手处理')
  await page.reload()
  await expect(added).toContainText('着手处理')
  await added.getByRole('button', { name: '删除', exact: true }).click()
  await added.getByRole('button', { name: '确认删除', exact: true }).click()
  await expect(added).toHaveCount(0)
  const seed = notebook.locator('[data-notebook-id="seed-2026-12-03-sugata"]')
  await seed.getByRole('button', { name: '删除', exact: true }).click()
  await seed.getByRole('button', { name: '确认删除', exact: true }).click()
  await page.reload()
  await expect(seed).toHaveCount(0)
  await expect(added).toHaveCount(0)
  await nav.getByRole('button', { name: '学習履歴', exact: true }).click()
  await expect(page).toHaveURL(/section=history/)
  await expect(page.locator('.history-summary')).toBeVisible()
})

test('mobile notebook is reachable via the sidebar, handles long sentences and follows theme', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'ナビゲーションを開く', exact: true }).click()
  const sidebar = page.locator('.sidebar')
  await sidebar.getByRole('button', { name: '记事本', exact: true }).click()
  const notebook = page.locator('.notebook-page')
  await expect(notebook).toBeVisible()
  const card = notebook.locator('[data-notebook-id="seed-2026-12-03-interbee"]')
  await card.scrollIntoViewIfNeeded()
  await expect(card).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.getByRole('button', { name: 'ナビゲーションを開く', exact: true }).click()
  await sidebar.getByRole('button', { name: '表示テーマを切り替える', exact: true }).click()
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'dark')
  const close = page.getByRole('button', { name: 'ナビゲーションを閉じる', exact: true })
  await close.click()
  await expect(sidebar).not.toHaveClass(/\bopen\b/)
  await expect(close).toHaveCount(0)
  await expect(card).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await page.setViewportSize({ width: 320, height: 844 })
  await page.getByRole('button', { name: 'ナビゲーションを開く', exact: true }).click()
  await expect(sidebar).toHaveClass(/\bopen\b/)
  await expect(close).toBeVisible()
  await expect.poll(async () => {
    const [drawer, overlay] = await Promise.all([sidebar.boundingBox(), close.boundingBox()])
    return !!drawer && !!overlay && overlay.x >= drawer.x + drawer.width - 1 && overlay.width >= 44
  }).toBe(true)
  await close.click()
  await expect(close).toHaveCount(0)
  await expect(card).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
})


test('notebook vocabulary uses compact responsive columns and sentences keep the full reading width', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/#notebook')
  const notebook = page.locator('.notebook-page')
  const results = notebook.locator('.notebook-results')
  const words = results.locator('[data-notebook-kind="word"]')
  const sentence = results.locator('[data-notebook-kind="sentence"]')
  await expect(words).toHaveCount(seedWordCount)
  await expect(sentence).toHaveCount(seedSentenceCount)
  const geometry = () => results.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    const shell = el.closest<HTMLElement>('.content-shell')!
    const shellStyle = getComputedStyle(shell)
    const padding = parseFloat(shellStyle.paddingLeft)
    const columns = getComputedStyle(el).gridTemplateColumns.split(/\s+/).length
    const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-notebook-kind="word"]'), card => {
      const rect = card.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, right: rect.right, bottom: rect.bottom,
        fits: card.scrollWidth <= card.clientWidth + 1 }
    })
    const sentences = Array.from(el.querySelectorAll<HTMLElement>('[data-notebook-kind="sentence"]'), card => {
      const rect = card.getBoundingClientRect()
      return { x: rect.x, width: rect.width, y: rect.y, bottom: rect.bottom, fits: card.scrollWidth <= card.clientWidth + 1 }
    })
    return { viewport: innerWidth, padding, columns, x: bounds.x, width: bounds.width, right: bounds.right, cards,
      sentences,
      overflow: document.documentElement.scrollWidth > innerWidth + 1 }
  })
  // Chromium can report the new viewport and columns before the ancestor's
  // responsive padding has settled. Poll the complete geometry, not only the
  // row count, and compare the filtered card to the original stable desktop.
  const waitForLayout = async (width: number, columns: number) => {
    const padding = width <= 680 ? 16 : width <= 900 ? 28 : 44
    const shellWidth = Math.min(1080, width - (width > 900 ? 248 : 0))
    const expectedWidth = shellWidth - 2 * padding
    await expect.poll(async () => {
      const layout = await geometry()
      const first = layout.cards[0]
      return layout.viewport === width && layout.padding === padding
        && layout.columns === columns && Math.abs(layout.width - expectedWidth) <= 1
        && !!first && Math.abs(first.width - (expectedWidth - (columns - 1) * 14) / columns) <= 1
    }).toBe(true)
    return geometry()
  }
  let originalWidth = 0
  for (const [width, columns] of [[1440, 3], [1024, 2], [768, 2], [390, 1], [320, 1]]) {
    await page.setViewportSize({ width, height: 1000 })
    const layout = await waitForLayout(width, columns)
    expect(layout.cards.filter(card => Math.abs(card.y - layout.cards[0].y) < 1)).toHaveLength(columns)
    if (width === 1440) originalWidth = layout.cards[0].width
    const first = layout.cards[0]
    expect(first.width).toBeCloseTo((layout.width - (columns - 1) * 14) / columns, 0)
    expect(layout.cards.every(card => card.fits && card.right <= layout.right + 1)).toBe(true)
    expect(layout.sentences).toHaveLength(seedSentenceCount)
    let previousBottom = Math.max(...layout.cards.map(card => card.bottom))
    for (const card of layout.sentences) {
      expect(card.width).toBeCloseTo(layout.width, 0)
      expect(card.x).toBeCloseTo(layout.x, 0)
      expect(card.y).toBeGreaterThanOrEqual(previousBottom)
      expect(card.fits).toBe(true)
      previousBottom = card.bottom
    }
    expect(layout.overflow).toBe(false)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  const restored = await waitForLayout(1440, 3)
  expect(restored.cards[0].width).toBeCloseTo(originalWidth, 0)
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).fill('やしなう')
  await expect(words).toHaveCount(1)
  await expect(sentence).toHaveCount(0)
  const filtered = await waitForLayout(1440, 3)
  expect(filtered.cards[0].width).toBeCloseTo(originalWidth, 0)
  expect(filtered.cards[0].fits).toBe(true)
  expect(filtered.overflow).toBe(false)
  await expect(words.first().locator('.notebook-usage')).toContainText('判断力を養う')
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).fill('no-match-fixture-8295')
  await expect(results.locator('.empty-state')).toBeVisible()
  const empty = await results.locator('.empty-state').boundingBox()
  expect(empty!.width).toBeCloseTo((await results.boundingBox())!.width, 0)
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).clear()
  await notebook.getByRole('button', { name: /^句子 / }).click()
  await expect(sentence).toHaveCount(seedSentenceCount)
  const sentenceOnly = await geometry()
  expect(sentenceOnly.sentences).toHaveLength(seedSentenceCount)
  for (const card of sentenceOnly.sentences) {
    expect(card.width).toBeCloseTo(sentenceOnly.width, 0)
    expect(card.fits).toBe(true)
  }
})

test('curated sentence analysis renders five sections, searchable tables and personal notes without stale explanations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/#notebook')
  const notebook = page.locator('.notebook-page')
  await notebook.getByRole('button', { name: /^句子 / }).click()
  const sentences = notebook.locator('[data-notebook-kind="sentence"]')
  await expect(sentences).toHaveCount(seedSentenceCount)
  for (const seed of notebookSeeds.filter(item => item.kind === 'sentence')) {
    const card = notebook.locator('[data-notebook-id="' + seed.id + '"]')
    await expect(card.locator('h3')).toHaveText(seed.text)
    await expect(card.locator('.notebook-sentence-analysis h4')).toHaveText([
      '1. 全文翻译', '2. 词汇解析', '3. 语法解析', '4. 长句结构拆解', '5. 更正式的日语表达',
    ])
    const sections = card.locator('.notebook-sentence-analysis section[data-analysis-section]')
    await expect(sections).toHaveCount(5)
    // Each disclosure starts in the documented state, changes only its own
    // panel and supports opening and closing without losing the content.
    for (let i = 0; i < 5; i++) {
      const section = sections.nth(i)
      const toggle = section.getByRole('button')
      const content = section.locator('.notebook-analysis-content')
      const initiallyOpen = i === 0
      await expect(toggle).toHaveAttribute('aria-expanded', String(initiallyOpen))
      await expect(content).toHaveJSProperty('hidden', !initiallyOpen)
      await expect(toggle).toHaveAttribute('aria-controls', (await content.getAttribute('id'))!)
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', String(!initiallyOpen))
      await expect(content).toHaveJSProperty('hidden', initiallyOpen)
      // Other panels are still in their original state.
      for (let j = 0; j < 5; j++) {
        if (i !== j) await expect(sections.nth(j).getByRole('button')).toHaveAttribute('aria-expanded', String(j === 0))
      }
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', String(initiallyOpen))
      await expect(content).toHaveJSProperty('hidden', !initiallyOpen)
    }
    await card.getByRole('button', { name: '全部展开', exact: true }).click()
    await expect(sections.locator('button[aria-expanded="true"]')).toHaveCount(5)
    await expect(card.getByRole('table', { name: '词汇解析', exact: true })).toBeVisible()
    await expect(card.locator('[data-analysis-section="translation"]')).toContainText(seed.meaning)
    await card.getByRole('button', { name: '全部折叠', exact: true }).click()
    await expect(sections.locator('button[aria-expanded="false"]')).toHaveCount(5)
    await expect(card.locator('h3')).toHaveText(seed.text)
    await expect(card.locator('.notebook-analysis-content[hidden]')).toHaveCount(5)
    await card.getByRole('button', { name: '全部展开', exact: true }).click()
    await expect(sections.locator('button[aria-expanded="true"]')).toHaveCount(5)
    await expect(card.locator('.notebook-usage')).toHaveCount(0)
  }
  const interbee = notebook.locator('[data-notebook-id="seed-2026-12-03-interbee"]')
  await expect(interbee.getByRole('table', { name: '～っぽく：口语推测的连用形：表达辨析', exact: true })).toContainText('人がいるらしいです')
  const fun = notebook.locator('[data-notebook-id="seed-2026-12-03-funbatteru"]')
  await expect(fun.getByRole('table', { name: '踏ん張る 与 頑張る：表达辨析', exact: true })).toContainText('持ちこたえる')
  // The data remains searchable while its grammar panel is collapsed.
  await fun.getByRole('button', { name: '全部折叠', exact: true }).click()
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).fill('持ちこたえる')
  await expect(sentences).toHaveCount(1)
  await expect(fun).toBeVisible()
  await expect(fun.locator('[data-analysis-section="grammar"] .notebook-analysis-content')).toBeHidden()
  await fun.locator('[data-analysis-section="grammar"]').getByRole('button').click()
  await expect(fun.getByRole('table', { name: '踏ん張る 与 頑張る：表达辨析', exact: true })).toBeVisible()
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).clear()
  await expect(sentences).toHaveCount(seedSentenceCount)
  for (const seed of notebookSeeds.filter(item => item.kind === 'sentence')) {
    const card = notebook.locator('[data-notebook-id="' + seed.id + '"]')
    const expand = card.getByRole('button', { name: '全部展开', exact: true })
    if (await expand.count()) await expand.click()
    await expect(card.locator('button[aria-expanded="true"]')).toHaveCount(5)
  }
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 &&
      [...document.querySelectorAll<HTMLElement>('.notebook-sentence-analysis table')].every(table => {
        const card = table.closest<HTMLElement>('.notebook-card')!
        return table.scrollWidth <= table.clientWidth + 1 && table.getBoundingClientRect().right <= card.getBoundingClientRect().right + 1
      }))).toBe(true)
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await fun.getByRole('button', { name: '编辑', exact: true }).click()
  await notebook.getByLabel('用法与例句（可选）', { exact: true }).fill('个人补充：继续坚持')
  await notebook.getByRole('button', { name: '保存笔记' }).click()
  await expect(fun.locator('.notebook-sentence-analysis h4')).toHaveCount(5)
  await expect(fun.locator('.notebook-usage')).toContainText('个人补充：继续坚持')
  await page.reload()
  await expect(fun.locator('.notebook-usage')).toContainText('个人补充：继续坚持')
  await fun.getByRole('button', { name: '编辑', exact: true }).click()
  await notebook.getByLabel('日语原文', { exact: true }).fill('今日も頑張る')
  await notebook.getByRole('button', { name: '保存笔记' }).click()
  await expect(fun.locator('h3')).toHaveText('今日も頑張る')
  await expect(fun.locator('.notebook-sentence-analysis')).toHaveCount(0)
  await expect(fun.locator('.notebook-usage')).toContainText('个人补充：继续坚持')
  await page.reload()
  await expect(fun.locator('.notebook-sentence-analysis')).toHaveCount(0)
  await expect(fun.locator('h3')).toHaveText('今日も頑張る')
})

test('word usage displays emphasized collocations and inflected examples with intact notes in light and dark mode', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/#notebook')
  const notebook = page.locator('.notebook-page')
  await notebook.getByRole('button', { name: /^词汇 / }).click()
  for (const seed of notebookSeeds.filter(item => item.kind === 'word')) {
    const usage = notebook.locator('[data-notebook-id="' + seed.id + '"] .notebook-usage')
    await expect(usage.locator('strong').first()).toBeVisible()
    expect(await usage.locator('p').textContent()).toBe(seed.notes)
  }
  const convictions = notebook.locator('[data-notebook-id="seed-2026-12-05-tsuranuku"]')
  const example = convictions.locator('.notebook-usage strong').filter({ hasText: /^信念を貫いた$/ })
  await expect(example).toBeVisible()
  expect(await example.evaluate(el => Number(getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700)
  const app = page.locator('.app')
  await page.locator('.sidebar').getByRole('button', { name: '表示テーマを切り替える', exact: true }).click()
  await expect(app).toHaveAttribute('data-theme', 'dark')
  expect(await example.evaluate(el => Number(getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  await notebook.getByRole('searchbox', { name: '搜索记事本' }).fill('信念を貫く')
  await expect(notebook.locator('.notebook-card')).toHaveCount(1)
  await expect(convictions.locator('.notebook-usage strong').filter({ hasText: /^信念を貫く$/ }).first()).toBeVisible()
})
