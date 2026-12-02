import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareCiBrowser } from '../scripts/ci-install-browser.mjs'

function fixture({ fastFailure, fallbackFailure, refreshFailure, cacheFailure }: {
  fastFailure?: 'install' | 'probe'
  fallbackFailure?: 'install' | 'probe'
  refreshFailure?: boolean
  cacheFailure?: boolean
} = {}) {
  const calls: string[] = []
  let full = false
  return { calls, operations: {
    refreshFonts: () => { calls.push('refresh'); if (refreshFailure) throw Error('cache refresh failed') },
    install: (withDeps: boolean) => { full = withDeps; calls.push(withDeps ? 'full-install' : 'shell-install')
      if ((full ? fallbackFailure : fastFailure) === 'install') throw Error('installer failed') },
    probe: () => { calls.push('probe'); if ((full ? fallbackFailure : fastFailure) === 'probe') throw Error('missing library/font/codec') },
    rememberFonts: () => { calls.push('cache'); if (cacheFailure) throw Error('cache write failed') },
    warn: (_message: string) => { calls.push('warning') },
  } }
}

test('fast path validates the actual browser environment and avoids apt when ready', async () => {
  const { calls, operations } = fixture()
  assert.equal(await prepareCiBrowser(operations), 'fast')
  assert.deepEqual(calls, ['refresh', 'shell-install', 'probe'])
})

test('a failed download, probe or font restore uses the complete dependency installer and rechecks', async () => {
  for (const fastFailure of ['install', 'probe'] as const) {
    const { calls, operations } = fixture({ fastFailure })
    assert.equal(await prepareCiBrowser(operations), 'fallback')
    assert.deepEqual(calls, ['refresh', 'shell-install', ...(fastFailure === 'probe' ? ['probe'] : []), 'warning', 'full-install', 'probe', 'cache'])
  }
  const { calls, operations } = fixture({ refreshFailure: true })
  assert.equal(await prepareCiBrowser(operations), 'fallback')
  assert.deepEqual(calls, ['refresh', 'warning', 'full-install', 'probe', 'cache'])
})

test('failed fallback never certifies browser readiness; optional cache writes cannot mask probe results', async () => {
  for (const fallbackFailure of ['install', 'probe'] as const) {
    const { calls, operations } = fixture({ fastFailure: 'probe', fallbackFailure })
    await assert.rejects(prepareCiBrowser(operations))
    assert.ok(!calls.includes('cache'))
  }
  const { calls, operations } = fixture({ fastFailure: 'probe', cacheFailure: true })
  assert.equal(await prepareCiBrowser(operations), 'fallback')
  assert.deepEqual(calls.slice(-3), ['probe', 'cache', 'warning'])
})
