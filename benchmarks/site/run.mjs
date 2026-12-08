import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { availableParallelism, cpus, platform, release, arch, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium, expect as baseExpect } from '@playwright/test'
import { mangaBooks } from '../../src/data/manga-library.ts'
import { storageJournalPrefix } from '../../src/lib/storageMerge.ts'
import { completedCiTimings, summarizeSamples, balancedSearchOrder } from './report.ts'
import { decodeLessonSearchIndex, packLessonSearchIndexV2, packLessonSearchIndex } from '../../src/lib/searchIndexCodec.ts'

const root = fileURLToPath(new URL('../../', import.meta.url))
const dist = join(root, 'dist')
const manifestBytes = readFileSync(join(dist, 'n1-release.json'))
const manifest = JSON.parse(manifestBytes)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const reportPath = resolve(process.env.N1_SITE_REPORT || process.argv[2] || join(tmpdir(), 'n1-site-performance.json'))
const rounds = Number(process.env.N1_SITE_ROUNDS || 7)
if (!Number.isInteger(rounds) || rounds < 3 || rounds > 30) throw Error('N1_SITE_ROUNDS must be an integer from 3 to 30')
const expect = baseExpect.configure({ timeout: 15_000 })
const profiles = { desktop: { width: 1440, height: 1000 }, mobile: { width: 390, height: 844 } }
const settings = { rounds, profiles, deviceScaleFactor: 1, reducedMotion: 'reduce', journalRows: 100,
  firstQuery: '間に合う', warmQuery: 'いけない', mangaId: 'payan-unso', pageDwellMs: 400, archivedDate: '2026-09-18',
  server: 'loopback raw HTTP with immutable hashed assets', measurement: 'Playwright action to verified state plus two animation frames' }
assert.ok(manifest.lessons[settings.archivedDate], 'Fixed archive fixture is missing')
const book = mangaBooks.find(item => item.id === settings.mangaId)
assert.ok(book && book.pages.length > 1)
const mime = { js: 'text/javascript', css: 'text/css', json: 'application/json', html: 'text/html', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', avif: 'image/avif' }
const validPath = path => /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(path) && !path.split('/').some(part => !part || part === '.' || part === '..')
// The normal benchmark always serves the exact verified release bytes.
// Only the isolated matrix substitutes a losslessly equivalent encoding in
// memory. Never write alternate indexes to dist or the Pages archive.
const threadSettings = { rounds: 4, viewport: profiles.mobile, pageCpuThrottle: 4,
  networks: { fast: { initialDelayMs: 0, bytesPerSecondPerIndex: null },
    paced: { initialDelayMs: 80, bytesPerSecondPerIndex: 625_000 } },
  chunkBytes: 32_768, encoding: 'gzip',
  firstQuery: settings.firstQuery, warmQuery: settings.warmQuery }
const combinations = ['v2-main', 'v2-worker', 'v3-main', 'v3-worker']
const searchPaths = new Set([manifest.searchIndex, manifest.noteSearchIndex].filter(Boolean))
let matrixTrial = null
let matrixAssets
let matrixOverrides
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname
    if (!pathname.startsWith('/n1/')) { response.writeHead(404); response.end(); return }
    const path = pathname.slice('/n1/'.length) || 'index.html'
    if (!validPath(path) || (!Object.hasOwn(manifest.files, path) && path !== 'n1-release.json')) { response.writeHead(404); response.end(); return }
    const trial = matrixTrial
    const body = (trial && matrixOverrides?.[trial.version]?.get(path)) || await readFile(join(dist, path))
    if (trial && searchPaths.has(path)) {
      const key = path === manifest.searchIndex ? trial.version : 'notes'
      const payload = matrixAssets[key]
      assert.ok(payload, 'Missing benchmark payload ' + key)
      trial.requests.push({ path, encoding: key, rawBytes: payload.raw.length, gzipBytes: payload.gzip.length, sha256: payload.sha256 })
      const { initialDelayMs, bytesPerSecondPerIndex } = threadSettings.networks[trial.network]
      if (initialDelayMs) await sleep(initialDelayMs)
      if (response.destroyed) return
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip',
        'Content-Length': payload.gzip.length, 'Cache-Control': 'no-store' })
      if (bytesPerSecondPerIndex === null) { response.end(payload.gzip); return }
      const start = performance.now()
      for (let offset = 0; offset < payload.gzip.length; offset += threadSettings.chunkBytes) {
        const end = Math.min(payload.gzip.length, offset + threadSettings.chunkBytes)
        const due = start + end / bytesPerSecondPerIndex * 1000
        await sleep(Math.max(0, due - performance.now()))
        if (response.destroyed) return
        response.write(payload.gzip.subarray(offset, end))
      }
      response.end()
      return
    }
    response.writeHead(200, { 'Content-Type': mime[path.split('.').at(-1)] || 'application/octet-stream',
      'Content-Length': body.length, 'Cache-Control': path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' })
    response.end(body)
  } catch { response.writeHead(500); response.end() }
})
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
const base = 'http://127.0.0.1:' + server.address().port + '/n1/'
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
const metric = async (page, task) => {
  const started = performance.now()
  await task()
  await frame(page)
  return performance.now() - started
}
const pathFor = url => url.startsWith(base) ? new URL(url).pathname.slice('/n1/'.length) : ''
function assets(urls) {
  const paths = [...new Set(urls.map(pathFor).filter(path => path && Object.hasOwn(manifest.files, path)))].sort()
  let bytes = 0, gzipBytes = 0
  for (const path of paths) {
    const body = readFileSync(join(dist, path))
    const expected = manifest.files[path]
    assert.equal(body.length, expected.bytes, path + ' size')
    assert.equal(hash(body), expected.sha256, path + ' hash')
    bytes += body.length
    gzipBytes += gzipSync(body).length
  }
  return { paths, bytes, gzipBytes }
}
async function heap(context, page) {
  const cdp = await context.newCDPSession(page)
  try {
    await cdp.send('HeapProfiler.collectGarbage')
    return (await cdp.send('Runtime.getHeapUsage')).usedSize
  } finally { await cdp.detach() }
}
async function decodedImage(page, pageMeta) {
  const image = page.locator('.live-manga-image')
  await expect(image).toHaveAttribute('alt', pageMeta.alt)
  await expect(image).toHaveJSProperty('naturalWidth', pageMeta.width)
  await expect(image).toHaveJSProperty('naturalHeight', pageMeta.height)
  await image.evaluate(img => img.decode())
  return image
}
async function trial(browser, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  // This paired historical benchmark includes localStorage journal timings.
  // Keep the measured engine explicit; fresh IndexedDB has its own capacity gate.
  await context.addCookies([{name:'n1-learning-prefer-legacy-v1',value:'1',url:base,sameSite:'Strict'}])
  await context.addInitScript(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: false, effectiveType: '4g' } }))
  context.setDefaultTimeout(15_000)
  context.setDefaultNavigationTimeout(20_000)
  try {
    const page = await context.newPage()
    const requests = [], errors = []
    page.on('request', request => requests.push(request.url()))
    page.on('pageerror', error => errors.push(error.message))
    const coldReadyMs = await metric(page, async () => {
      await page.goto(base, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('.hero h1')).toBeVisible()
    })
    const startupRequests = [...requests]
    assert.ok(!startupRequests.some(url => /n1-(?:note-)?search-index-.*\.json/.test(url)), 'Search data requested before interaction')
    assert.ok(!startupRequests.some(url => /\.webp(?:\?|$)/.test(url)), 'Manga images requested on the home page')
    const initialJs = assets(startupRequests.filter(url => /\.js(?:\?|$)/.test(url)))
    const initialCss = assets(startupRequests.filter(url => /\.css(?:\?|$)/.test(url)))
    assert.ok(initialJs.bytes && initialCss.bytes, 'Missing measured initial assets')
    const coldHeapBytes = await heap(context, page)
    const search = page.getByRole('textbox', { name: '全站搜索', exact: true })
    const popup = page.getByRole('region', { name: '教材の検索結果', exact: true })
    const firstSearchMs = await metric(page, async () => {
      await search.fill(settings.firstQuery)
      await expect(popup.locator('[data-search-kind="lesson"]').first()).toBeVisible()
      await expect(popup.locator('[data-search-kind="compound"]')).toHaveCount(2)
      await expect(popup.getByRole('status')).toHaveCount(0)
    })
    const warmSearchMs = await metric(page, async () => {
      await search.fill(settings.warmQuery)
      await expect(popup.locator('[data-search-kind="live"]').first()).toHaveAttribute('data-search-target', 'live-2026-10-29-prohibition')
      await expect(popup.getByRole('status')).toHaveCount(0)
    })
    assert.equal(new Set(requests.filter(url => /\/n1-search-index-.*\.json/.test(url))).size, 1, 'Lesson index missing')
    const shelfStart = requests.length
    const shelfAllCoversMs = await metric(page, async () => {
      await page.goto(base + '#manga', { waitUntil: 'domcontentloaded' })
      const covers = page.locator('.manga-cover img')
      await expect(covers).toHaveCount(mangaBooks.length)
      for (const cover of await covers.all()) {
        await cover.scrollIntoViewIfNeeded()
        await expect.poll(() => cover.evaluate(img => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0)
        await cover.evaluate(img => img.decode())
      }
    })
    const shelf = assets(requests.slice(shelfStart).filter(url => /\.webp(?:\?|$)/.test(url)))
    assert.equal(shelf.paths.length, mangaBooks.length, 'Shelf requests contain missing covers or unexpected original fallbacks')
    const mangaOpenMs = await metric(page, async () => {
      await page.getByRole('link', { name: book.title, exact: true }).click()
      await decodedImage(page, book.pages[0])
    })
    // This fixed reading dwell is not included in the page-turn latency.
    await page.waitForTimeout(settings.pageDwellMs)
    const mangaNextMs = await metric(page, async () => {
      await page.getByRole('button', { name: '下一页', exact: true }).click()
      await decodedImage(page, book.pages[1])
      await expect(page.getByLabel('选择漫画页')).toHaveValue(book.pages[1].id)
    })
    // Fresh, synthetic journal data in an isolated temporary browser context.
    // Never access a learner's browser profile or send any record to a service.
    await page.evaluate(({ count, prefix }) => {
      localStorage.setItem('n1-progress', JSON.stringify({ version: 2, vocab: {}, grammar: {}, readingAnswers: {}, readingAttempts: {}, studyDates: [] }))
      for (let i = 0; i < count; i++) {
        const id = 'benchmark-' + i
        localStorage.setItem(prefix + id, JSON.stringify({ version: 1, id, clock: i + 1, changes: [{ path: ['vocab', id], kind: 'set', value: 'review' }] }))
      }
    }, { count: settings.journalRows, prefix: storageJournalPrefix('n1-progress') })
    const vocabularyUrl = base + '?date=' + settings.archivedDate + '&section=vocabulary'
    await page.goto(vocabularyUrl)
    const card = page.locator('[data-vocabulary-id]').first()
    await expect(card).toBeVisible()
    const id = await card.getAttribute('data-vocabulary-id')
    assert.ok(id)
    const second = await context.newPage()
    second.on('pageerror', error => errors.push(error.message))
    await second.goto(vocabularyUrl)
    const secondCard = second.locator('[data-vocabulary-id]').first()
    await expect(secondCard).toHaveAttribute('data-vocabulary-id', id)
    await page.bringToFront()
    const button = card.getByRole('button', { name: '習得済み', exact: true })
    await button.scrollIntoViewIfNeeded()
    await expect(button).not.toHaveClass(/active/)
    const start = performance.now()
    await button.click()
    await expect.poll(() => page.evaluate(id => JSON.parse(localStorage.getItem('n1-progress')).vocab[id], id)).toBe('mastered')
    await expect(button).toHaveClass(/active/)
    await frame(page)
    const storageSaveMs = performance.now() - start
    await expect(secondCard.getByRole('button', { name: '習得済み', exact: true })).toHaveClass(/active/)
    const storageSyncMs = performance.now() - start
    const journalCount = await page.evaluate(prefix => Object.keys(localStorage).filter(key => key.startsWith(prefix)).length, storageJournalPrefix('n1-progress'))
    assert.equal(journalCount, settings.journalRows + 1, 'Unexpected synthetic journal mutation count')
    await second.close()
    const finalHeapBytes = await heap(context, page)
    assert.deepEqual(errors, [], 'Uncaught browser errors')
    return { metrics: { coldReadyMs, firstSearchMs, warmSearchMs, shelfAllCoversMs, mangaOpenMs, mangaNextMs, storageSaveMs, storageSyncMs,
      coldHeapBytes, finalHeapBytes, initialJsBytes: initialJs.bytes, initialJsGzipBytes: initialJs.gzipBytes,
      initialCssBytes: initialCss.bytes, initialCssGzipBytes: initialCss.gzipBytes, shelfBytes: shelf.bytes },
      assets: { initialJs: initialJs.paths, initialCss: initialCss.paths, shelf: shelf.paths } }
  } finally { await context.close() }
}

async function observeSearch(page, action) {
  // Chromium Long Tasks API observes only the document's main thread.
  // Keep the observer alive through paint/record delivery, not a synthetic
  // estimate of worker CPU time or field INP.
  await page.evaluate(() => {
    const entries = []
    const start = performance.now()
    const observer = new PerformanceObserver(list => entries.push(...list.getEntries()))
    observer.observe({ type: 'longtask' })
    window.__n1ThreadObservation = { start, entries, observer }
  })
  const elapsedMs = await metric(page, action)
  const tasks = await page.evaluate(() => {
    const { start, entries, observer } = window.__n1ThreadObservation
    entries.push(...observer.takeRecords())
    observer.disconnect()
    delete window.__n1ThreadObservation
    return entries.filter(entry => entry.startTime >= start).map(entry => entry.duration)
  })
  return { elapsedMs, longTaskCount: tasks.length, longTaskTotalMs: tasks.reduce((sum, ms) => sum + ms, 0),
    longestTaskMs: Math.max(0, ...tasks), longTasksMs: tasks }
}
async function threadTrial(browser, mode) {
  const context = await browser.newContext({ viewport: threadSettings.viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  try {
    if (mode === 'main') await context.addInitScript(() => Object.defineProperty(window, 'Worker', { configurable: true, value: undefined }))
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: threadSettings.pageCpuThrottle })
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.hero h1')).toBeVisible()
    await expect(page.locator('.daily-search')).toHaveAttribute('data-search-engine', 'idle')
    assert.ok(await page.evaluate(() => PerformanceObserver.supportedEntryTypes.includes('longtask')), 'Long Task API unavailable')
    assert.equal(matrixTrial.requests.length, 0, 'Search index loaded before first interaction')
    const input = page.getByRole('textbox', { name: '全站搜索', exact: true })
    const popup = page.getByRole('region', { name: '教材の検索結果', exact: true })
    const waitComplete = async () => {
      await expect(popup).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
      await expect(popup.getByRole('status')).toHaveCount(0)
      await expect(page.locator('.daily-search')).toHaveAttribute('data-search-engine', mode)
    }
    const signatures = []
    const signature = () => popup.locator('.project-search-group').evaluateAll(groups => groups.map(group => ({
      header: group.querySelector('h2')?.textContent, rows: [...group.querySelectorAll('.daily-search-result')].map(row =>
        [row.getAttribute('data-search-kind'), row.getAttribute('data-search-target'), row.getAttribute('data-search-anchor'), row.textContent])
    })))
    const first = await observeSearch(page, async () => {
      await input.fill(threadSettings.firstQuery)
      await expect(popup.locator('[data-search-kind="lesson"]').first()).toBeVisible()
      await expect(popup.locator('[data-search-kind="compound"]')).toHaveCount(2)
      await waitComplete()
    })
    signatures.push(await signature())
    const warm = await observeSearch(page, async () => {
      await input.fill(threadSettings.warmQuery)
      await expect(popup.locator('[data-search-kind="live"]').first()).toHaveAttribute('data-search-target', 'live-2026-10-29-prohibition')
      await waitComplete()
    })
    signatures.push(await signature())
    assert.equal(matrixTrial.requests.length, searchPaths.size, 'Unexpected index downloads/retries during cold and warm search')
    assert.equal(matrixTrial.requests.filter(request => request.path === manifest.searchIndex && request.encoding === matrixTrial.version).length, 1)
    if (manifest.noteSearchIndex) assert.equal(matrixTrial.requests.filter(request => request.path === manifest.noteSearchIndex && request.encoding === 'notes').length, 1)
    return { first, warm, signature: hash(JSON.stringify(signatures)), requests: [...matrixTrial.requests] }
  } finally { await context.close() }
}
async function compareSearchMatrix(browser) {
  const original = readFileSync(join(dist, manifest.searchIndex))
  assert.equal(hash(original), manifest.files[manifest.searchIndex].sha256)
  const wire = JSON.parse(original)
  const decoded = decodeLessonSearchIndex(wire)
  const v2 = wire.version === 2 ? original : Buffer.from(JSON.stringify(packLessonSearchIndexV2(decoded)))
  const v3 = wire.version === 3 ? original : Buffer.from(JSON.stringify(packLessonSearchIndex(decoded)))
  assert.deepEqual(decodeLessonSearchIndex(JSON.parse(v2)), decoded, 'V2 matrix corpus parity')
  assert.deepEqual(decodeLessonSearchIndex(JSON.parse(v3)), decoded, 'V3 matrix corpus parity')
  const makePayload = raw => ({ raw, gzip: gzipSync(raw), sha256: hash(raw) })
  matrixAssets = { v2: makePayload(v2), v3: makePayload(v3) }
  matrixOverrides = { v2: new Map(), v3: new Map() }
  // The production bundle now pins the lesson digest. The alternate codec
  // test must provide its own digest, not disable verification. Rewrite only
  // that exact 64-character literal in a verified in-memory JS copy.
  const releasedHash = manifest.files[manifest.searchIndex].sha256
  const matching = Object.keys(manifest.files).filter(path => path.endsWith('.js')).flatMap(path => {
    const bytes = readFileSync(join(dist, path))
    const source = bytes.toString('utf8')
    if (!source.includes(releasedHash)) return []
    assert.equal(hash(bytes), manifest.files[path].sha256)
    return [{ path, source }]
  })
  assert.ok(matching.length, 'Release bundle is missing the pinned lesson digest')
  for (const version of ['v2', 'v3']) {
    const digest = matrixAssets[version].sha256
    if (digest === releasedHash) continue
    for (const { path, source } of matching) matrixOverrides[version].set(path, Buffer.from(source.replaceAll(releasedHash, digest)))
  }
  if (manifest.noteSearchIndex) {
    const notes = readFileSync(join(dist, manifest.noteSearchIndex))
    assert.equal(hash(notes), manifest.files[manifest.noteSearchIndex].sha256)
    matrixAssets.notes = makePayload(notes)
  }
  const samples = {}, signatures = new Set()
  // Counterbalance the four modes; alternate which network runs first.
  for (let round = 0; round < threadSettings.rounds; round++) {
    for (const network of round % 2 ? ['paced', 'fast'] : ['fast', 'paced']) {
      samples[network] ??= Object.fromEntries(combinations.map(key => [key, []]))
      for (const key of balancedSearchOrder(combinations, round)) {
        const [version, mode] = key.split('-')
        matrixTrial = { version, network, requests: [] }
        try {
          const row = await threadTrial(browser, mode)
          samples[network][key].push({ round: round + 1, ...row })
          signatures.add(row.signature)
          assert.equal(signatures.size, 1, 'Four-way result signatures differ')
          console.log('Search matrix sample ' + (round + 1) + ' ' + network + ' ' + key + ': ' + JSON.stringify(row))
        } finally { matrixTrial = null }
      }
    }
  }
  const summarize = rows => Object.fromEntries(['first', 'warm'].map(phase => [phase,
    Object.fromEntries(['elapsedMs', 'longTaskCount', 'longTaskTotalMs', 'longestTaskMs'].map(key =>
      [key, summarizeSamples(rows.map(row => row[phase][key]))]))]))
  const summaries = Object.fromEntries(Object.entries(samples).map(([network, groups]) =>
    [network, Object.fromEntries(Object.entries(groups).map(([key, rows]) => [key, summarize(rows)]))]))
  return { settings: threadSettings, releaseEncoding: wire.version,
    corpus: { lessons: decoded.length, chunks: decoded.reduce((sum, lesson) => sum + lesson.chunks.length, 0) },
    assets: Object.fromEntries(Object.entries(matrixAssets).map(([key, payload]) => [key,
      { rawBytes: payload.raw.length, gzipBytes: payload.gzip.length, sha256: payload.sha256 }])),
    signature: [...signatures][0], substitutedDigestFiles: Object.fromEntries(Object.entries(matrixOverrides).map(([version, files]) => [version, [...files.keys()]])), samples, summaries }
}


async function comparePersistentCache(browser) {
  assert.equal(JSON.parse(matrixAssets.v3.raw).version, 3)
  assert.equal(matrixAssets.v3.sha256, manifest.files[manifest.searchIndex].sha256, 'Cache benchmark requires actual V3 release bytes')
  const samples = []
  for (let round = 0; round < 3; round++) {
    const context = await browser.newContext({ viewport: threadSettings.viewport, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    matrixTrial = { version: 'v3', network: 'paced', requests: [] }
    try {
      const page = await context.newPage()
      const cdp = await context.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: threadSettings.pageCpuThrottle })
      const search = page.getByRole('textbox', { name: '全站搜索', exact: true })
      const popup = page.getByRole('region', { name: '教材の検索結果', exact: true })
      const ready = async () => {
        await expect(page.locator('.hero h1')).toBeVisible()
        await expect(page.locator('.daily-search')).toHaveAttribute('data-search-engine', 'idle')
      }
      const searchOnce = async () => {
        await search.fill(threadSettings.firstQuery)
        await expect(popup.locator('[data-search-kind="lesson"]').first()).toBeVisible()
        await expect(popup.locator('[data-search-kind="compound"]')).toHaveCount(2)
        await expect(popup).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
        await expect(page.locator('.daily-search')).toHaveAttribute('data-search-engine', 'worker')
      }
      await page.goto(base); await ready()
      const cold = await observeSearch(page, searchOnce)
      const expected = await popup.locator('.project-search-group').allTextContents()
      const downloads = [...matrixTrial.requests]
      assert.equal(downloads.length, searchPaths.size)
      assert.equal(downloads.filter(row => row.encoding === 'v3').length, 1)
      const cacheKeys = await page.evaluate(async () => (await (await caches.open('n1-lesson-index-v1')).keys()).map(request => request.url))
      assert.equal(cacheKeys.filter(url => /n1-search-index-.*\.json/.test(url)).length, 1)
      await page.reload(); await ready()
      const cached = await observeSearch(page, searchOnce)
      assert.deepEqual(await popup.locator('.project-search-group').allTextContents(), expected)
      assert.equal(matrixTrial.requests.length, downloads.length, 'Cached search downloaded an index again')
      const row = { cold, cached, coldDownloads: downloads, cachedDownloads: 0,
        avoidedRawBytes: downloads.reduce((sum, item) => sum + item.rawBytes, 0),
        avoidedGzipBytes: downloads.reduce((sum, item) => sum + item.gzipBytes, 0) }
      samples.push(row)
      console.log('Persistent search cache sample ' + (round + 1) + ': ' + JSON.stringify(row))
    } finally { await context.close(); matrixTrial = null }
  }
  return { settings: { rounds: 3, network: 'paced', viewport: threadSettings.viewport, pageCpuThrottle: threadSettings.pageCpuThrottle,
    comparison: 'first query in a new document, same context and release, with/without verified cache' }, samples,
    summaries: { coldMs: summarizeSamples(samples.map(row => row.cold.elapsedMs)), cachedMs: summarizeSamples(samples.map(row => row.cached.elapsedMs)),
      coldLongTasksMs: summarizeSamples(samples.map(row => row.cold.longTaskTotalMs)),
      cachedLongTasksMs: summarizeSamples(samples.map(row => row.cached.longTaskTotalMs)),
      avoidedRawBytes: summarizeSamples(samples.map(row => row.avoidedRawBytes)), avoidedGzipBytes: summarizeSamples(samples.map(row => row.avoidedGzipBytes)) } }
}

let browser
try {
  browser = await chromium.launch({ headless: true })
  const samples = { desktop: [], mobile: [] }
  for (let round = 0; round < rounds; round++) {
    for (const name of round % 2 ? ['mobile', 'desktop'] : ['desktop', 'mobile']) {
      const sample = await trial(browser, profiles[name])
      samples[name].push(sample)
      console.log('Site performance sample ' + (round + 1) + '/' + rounds + ' ' + name + ': ' + JSON.stringify(sample.metrics))
    }
  }
  const summaries = Object.fromEntries(Object.entries(samples).map(([name, rows]) => [name, Object.fromEntries(Object.keys(rows[0].metrics).map(key =>
    [key, summarizeSamples(rows.map(row => row.metrics[key]))]))]))
  const searchMatrix = await compareSearchMatrix(browser)
  const persistentCache = await comparePersistentCache(browser)
  // Keep the previous V3-only report surface readable for existing consumers.
  const threadComparison = { settings: { ...threadSettings, network: 'paced' },
    samples: { worker: searchMatrix.samples.paced['v3-worker'], main: searchMatrix.samples.paced['v3-main'] },
    summaries: { worker: searchMatrix.summaries.paced['v3-worker'], main: searchMatrix.summaries.paced['v3-main'] } }
  const ci = process.env.N1_CI_JOBS && existsSync(process.env.N1_CI_JOBS) ? completedCiTimings(JSON.parse(readFileSync(process.env.N1_CI_JOBS, 'utf8'))) : null
  const git = args => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null } }
  const report = { schema: 1, generatedAt: new Date().toISOString(), settings,
    source: { checkout: git(['rev-parse', 'HEAD']), releaseSha256: hash(manifestBytes), latestDate: manifest.latestDate,
      lessonCount: Object.keys(manifest.lessons).length, studySnapshotCommit: manifest.studySnapshotCommit, searchIndex: manifest.files[manifest.searchIndex],
      ...(manifest.noteSearchIndex ? { noteSearchIndex: manifest.files[manifest.noteSearchIndex] } : {}),
      workflowRun: process.env.GITHUB_RUN_ID || null, attempt: process.env.GITHUB_RUN_ATTEMPT || null },
    environment: { node: process.version, chromium: browser.version(), platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model || 'unknown', availableParallelism: availableParallelism(), runnerImage: process.env.ImageVersion || null },
    samples, summaries, ci, threadComparison, searchMatrix, persistentCache }
  mkdirSync(dirname(reportPath), { recursive: true })
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n')
  const lines = ['### Exact-release site performance (observational)', 'Release SHA-256: ' + report.source.releaseSha256,
    'Five or more samples are preferred; P95 uses nearest rank (with five samples it is the maximum). Browser action latency includes automation overhead; not field INP or LCP.',
    '', '| Metric | Desktop median / P95 | Mobile median / P95 |', '| --- | ---: | ---: |',
    ...Object.keys(summaries.desktop).map(key => {
      const format = profile => summaries[profile][key].median.toFixed(1) + ' / ' + summaries[profile][key].p95.toFixed(1)
      return '| ' + key + ' | ' + format('desktop') + ' | ' + format('mobile') + ' |'
    }),
    '', ci ? 'Completed validation/deploy job span (not sum of parallel jobs): ' + ci.observedSpanSeconds + ' s.' : 'CI timing metadata unavailable or not requested.',
    'No wall-clock threshold blocks deployment.', '', '### Four-way search encoding × execution backend',
    'Same application and decoded corpus; only the isolated alternate-codec response and its pinned SHA-256 literal differ in memory. Four fresh contexts per combination/network, balanced order.',
    '390px, page CPU ×4 (Worker CPU may not be throttled). Fast = gzip loopback; paced = 80ms delay + 625,000 bytes/s per index response.',
    '| Encoding | Raw bytes | Gzip bytes | SHA-256 |', '| --- | ---: | ---: | --- |',
    ...Object.entries(searchMatrix.assets).map(([key, value]) => '| ' + key + ' | ' + value.rawBytes + ' | ' + value.gzipBytes + ' | ' + value.sha256 + ' |'),
    ...Object.entries(searchMatrix.summaries).flatMap(([network, groups]) => [
      '', '#### ' + network, '| Metric | V2 main | V2 Worker | V3 main | V3 Worker |', '| --- | ---: | ---: | ---: | ---: |',
      ...['first', 'warm'].flatMap(phase => ['elapsedMs', 'longTaskCount', 'longTaskTotalMs', 'longestTaskMs'].map(key =>
        '| ' + phase + ' ' + key + ' | ' + combinations.map(mode => groups[mode][phase][key].median.toFixed(1)).join(' | ') + ' |'))
    ]), 'All 32 result signatures agree. Long tasks measure document main-thread work only.',
    '', '### Persistent exact-release search cache',
    'Three cold/cached document pairs, same Worker, V3 release, paced gzip network. Both complete indexes are verified; cached visits issue no index requests.',
    '| Metric | Median |', '| --- | ---: |',
    ...Object.entries(persistentCache.summaries).map(([key, value]) => '| ' + key + ' | ' + value.median.toFixed(1) + ' |')]
  const markdown = lines.join('\n') + '\n'
  console.log(markdown)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
  console.log('Site performance report: ' + reportPath)
} finally {
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}
