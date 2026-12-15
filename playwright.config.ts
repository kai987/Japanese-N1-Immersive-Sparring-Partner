import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@playwright/test'
import { verifiedSuites } from './tests/helpers/audioLessonScope.ts'
const port = Number(process.env.N1_PREVIEW_PORT || 4173)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid N1_PREVIEW_PORT')
const previewUrl = `http://127.0.0.1:${port}`
const hosted = process.env.GITHUB_ACTIONS === 'true'
const audioWorker = !hosted && process.env.N1_AUDIO_WORKER_E2E === '1'
export default defineConfig({
  testIgnore: audioWorker ? verifiedSuites(process.cwd()) : [],
  outputDir: process.env.N1_TEST_OUTPUT_DIR || join(tmpdir(), 'n1-improvements-playwright'),
  testDir: './tests', testMatch: '**/*.spec.ts', fullyParallel: true,
  // The unattended audio worker shares the Mac with other daily tasks. Avoid
  // CPU-count-based fan-out starving short recordings and cumulative UI flows.
  // Hosted daily CI may use up to four CPUs; six Pages shards explicitly use two each.
  // On the local worker leave capacity for other applications; repair and
  // ordinary test sessions keep their usual concurrency.
  workers: hosted ? Math.max(1, Math.min(4, availableParallelism()))
    : audioWorker && process.env.N1_INCREMENTAL_LESSONS === '1' ? Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))) : 2,
  // Background macOS scheduling can delay loading an archived lesson and
  // rendering its route. Allow more time for the same assertions.
  ...(audioWorker ? { timeout: 90_000, expect: { timeout: 15_000 } } : {}),
  use: {
    baseURL: previewUrl,
    // Existing legacy regression fixtures deliberately exercise the old
    // engine. The default-storage suite overrides this to a fresh profile.
    storageState: { origins: [], cookies: [{
      name: 'n1-learning-prefer-legacy-v1', value: '1', domain: '127.0.0.1', path: '/',
      expires: -1, httpOnly: false, secure: false, sameSite: 'Strict',
    }] },
    viewport: { width: 1440, height: 1000 },
    contextOptions: { reducedMotion: 'reduce' },
    ...(hosted || audioWorker ? { screenshot: 'only-on-failure' as const } : {}),
    // Preserve failed actions and their call logs without capturing a
    // screenshot stream and DOM snapshots throughout every passing test.
    ...(audioWorker ? { trace: { mode: 'retain-on-failure' as const, screenshots: false, snapshots: false } } : {}),
  },
  webServer: { command: `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`, url: previewUrl, reuseExistingServer: false },
})
