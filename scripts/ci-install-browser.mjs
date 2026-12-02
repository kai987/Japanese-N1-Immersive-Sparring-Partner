import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// This installer is used only by the Ubuntu hosted workflows. Browser setup
// must succeed before any existing browser assertion can run. A cache hit is
// never trusted as a successful probe or a validated build.
export async function prepareCiBrowser({ install, probe, refreshFonts, rememberFonts, warn = console.warn }) {
  try {
    await refreshFonts()
    await install(false)
    await probe()
    return 'fast'
  } catch (error) {
    warn('Fast browser preparation needs the standard dependency installer: ' + String(error))
  }
  await install(true)
  await probe()
  try { await rememberFonts() } catch (error) {
    // Font cache population is optional, not a release gate.
    warn('Could not prepare optional font cache: ' + String(error))
  }
  return 'fallback'
}

const fontDir = join(homedir(), '.local', 'share', 'fonts', 'n1-ci')
const run = (command, args, options = {}) => execFileSync(command, args, { stdio: 'inherit', ...options })
const capture = (command, args) => execFileSync(command, args, { encoding: 'utf8', timeout: 20_000 }).trim()

function cachedFonts() {
  return existsSync(fontDir) && readdirSync(fontDir).some(name => /\.(ttf|ttc|otf)$/i.test(name) && statSync(join(fontDir, name)).isFile())
}

async function probe() {
  // Without real CJK coverage a Japanese-learning screenshot/layout test can
  // silently render replacement boxes. Keep this check even on a cache hit.
  for (const lang of ['ja', 'zh-cn']) {
    if (!capture('fc-list', [':lang=' + lang, 'family'])) throw new Error('No installed font covers ' + lang)
  }
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch({ headless: true, timeout: 20_000 })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(10_000)
    await page.setContent('<html lang="ja"><p>日本語の学習</p><p lang="zh-CN">中文学习</p></html>', { timeout: 10_000 })
    const ready = await page.evaluate(() => !!document.querySelector('p')?.getBoundingClientRect().width
      && !!document.createElement('audio').canPlayType('audio/mpeg'))
    if (!ready) throw new Error('Chromium layout or MP3 capability probe failed')
  } finally { await browser.close() }
}

function rememberFonts() {
  // Only copy the two known CJK font packages installed by Playwright's
  // Ubuntu dependency installer. Do not cache executables, apt state, site
  // data or any other files from the runner.
  const names = capture('dpkg-query', ['-L', 'fonts-ipafont-gothic', 'fonts-wqy-zenhei']).split('\n')
  const fonts = names.filter(path => path.startsWith('/usr/share/fonts/') && /\.(ttf|ttc|otf)$/i.test(path)
    && existsSync(path) && statSync(path).isFile())
  if (!fonts.length) return
  mkdirSync(fontDir, { recursive: true })
  for (const path of fonts) copyFileSync(path, join(fontDir, basename(path)))
}

async function main() {
  if (process.platform !== 'linux' || process.env.GITHUB_ACTIONS !== 'true') {
    throw new Error('Hosted browser installer is restricted to GitHub Actions Linux runners')
  }
  const started = Date.now()
  const cli = resolve('node_modules/playwright/cli.js')
  const mode = await prepareCiBrowser({
    refreshFonts: () => { if (cachedFonts()) run('fc-cache', ['-f', fontDir], { timeout: 30_000 }) },
    install: withDeps => run(process.execPath, [cli, 'install', ...(withDeps ? ['--with-deps'] : []), '--only-shell', 'chromium'], { timeout: 6 * 60_000 }),
    probe,
    rememberFonts,
  })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  console.log('Browser preparation: ' + mode + ', ' + seconds + 's; Chromium launch, MP3 and CJK fonts verified.')
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'cache_ready=' + cachedFonts() + '\n')
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, 'Browser preparation: **' + mode + '** · ' + seconds + 's (launch, MP3, CJK fonts verified).\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
