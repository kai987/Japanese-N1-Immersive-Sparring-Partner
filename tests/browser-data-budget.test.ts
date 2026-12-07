import assert from 'node:assert/strict'
import test from 'node:test'
import { assertBrowserDataBudget, browserDataBudget } from '../scripts/lib/browserDataBudget.ts'

const chunk = (fileName: string, imports: string[] = [], modules = {}) => ({ type: 'chunk' as const, fileName, isEntry: fileName === 'index.js', code: 'export{}', imports, modules })
const fixture = () => ({ 'index.js': chunk('index.js', ['shared.js']), 'shared.js': chunk('shared.js'),
  'lazy.js': chunk('lazy.js', [], { '/project/src/data/live-reaction-units.ts': {} }),
  'search.json': { type: 'asset' as const, fileName: 'search.json', source: '{"version":2}' } })

test('the budget allows lazy lesson data and counts all statically reachable chunks', () => {
  const bundle = fixture()
  const result = assertBrowserDataBudget(bundle, 'search.json')
  assert.equal(result.initialJavaScript.bytes, Buffer.byteLength(bundle['index.js'].code + bundle['shared.js'].code))
  bundle['shared.js'].imports.push('lazy.js')
  assert.throws(() => assertBrowserDataBudget(bundle, 'search.json'), /Full learning data entered initial JavaScript/)
})

test('splitting an oversized entry into static chunks cannot bypass the initial transfer budget', () => {
  const bundle = fixture()
  bundle['shared.js'].code = ' '.repeat(browserDataBudget.initialJavaScript.bytes)
  assert.throws(() => assertBrowserDataBudget(bundle, 'search.json'), /Initial JavaScript exceeds/)
})

test('lexical engine and reviewed evidence must remain outside the static entry graph', () => {
  for (const name of ['lexical', 'context-data', 'extension-data']) {
    const bundle = fixture()
    bundle['lazy.js'].modules = { ['/project/src/vendor/jlpt-vocab/' + name + '.mjs']: {} }
    assert.doesNotThrow(() => assertBrowserDataBudget(bundle, 'search.json'))
    bundle['shared.js'].imports.push('lazy.js')
    assert.throws(() => assertBrowserDataBudget(bundle, 'search.json'), /On-demand lexical evidence/)
  }
})

test('note search must be a separate verified asset and stay out of static JavaScript', () => {
  const bundle = { ...fixture(), 'notes.json': { type: 'asset' as const, fileName: 'notes.json', source: '{"version":1}' } }
  assert.equal(assertBrowserDataBudget(bundle, 'search.json', 'notes.json').noteSearchIndex?.bytes, Buffer.byteLength(bundle['notes.json'].source))
  assert.throws(() => assertBrowserDataBudget(bundle, 'search.json', 'missing.json'), /Note search payload missing/)
  bundle['shared.js'].modules = { '\0virtual:n1-note-search': {} }
  assert.throws(() => assertBrowserDataBudget(bundle, 'search.json', 'notes.json'), /Note search projection entered/)
})
