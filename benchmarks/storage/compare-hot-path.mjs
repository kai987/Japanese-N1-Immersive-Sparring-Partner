import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SharedStorage as Candidate } from '../../src/lib/sharedStorage.ts'
import { applyStorageMutations as candidateReplay, stableValue as candidateStable } from '../../src/lib/storageMerge.ts'
import { initialProgress, decodeProgress } from '../../src/lib/progress.ts'
import { learningHistory, historySizes } from './fixture.ts'

const reference = process.argv[2]
if (!reference) throw Error('Usage: npm run bench:storage:compare -- /path/to/reference-checkout [report.json]')
const referenceRoot = resolve(reference)
const { SharedStorage: Reference } = await import(pathToFileURL(resolve(referenceRoot, 'src/lib/sharedStorage.ts')).href)
const { applyStorageMutations: referenceReplay, stableValue: referenceStable } = await import(pathToFileURL(resolve(referenceRoot, 'src/lib/storageMerge.ts')).href)
const key = 'n1-progress', prefix = 'n1-record-journal-v1:n1-progress:'
class IndexedStorage {
  constructor(entries) { this.values = new Map(entries); this.keys = [...this.values.keys()]; this.reads = 0; this.enumerations = 0 }
  get length() { return this.keys.length }
  key(i) { this.enumerations++; return this.keys[i] ?? null }
  getItem(k) { this.reads++; return this.values.get(k) ?? null }
  setItem(k,v) { if (!this.values.has(k)) this.keys.push(k); this.values.set(k,v) }
}
function run(f, Store) {
  const s = new IndexedStorage(f.entries)
  s.setItem(key, JSON.stringify(initialProgress))
  let decodes = 0
  const decode = x => { decodes++; return decodeProgress(x) }
  function measure(fn) {
    const reads = s.reads, enumerations = s.enumerations, before = decodes, t = performance.now(), value = fn()
    return { value, stats: { ms: performance.now() - t, reads: s.reads - reads, enumerations: s.enumerations - enumerations, decodes: decodes - before } }
  }
  const cold = measure(() => new Store(key,initialProgress,decode,()=>s)), a = cold.value
  assert.deepEqual(a.getSnapshot().value, f.expected)
  a.retry(); a.refresh()
  const b = new Store(key, initialProgress, decode, () => s); b.refresh()
  const unchanged = measure(() => a.refresh())
  const save = measure(() => a.update(p => ({ ...p, vocab: { ...p.vocab, 'benchmark-new': 'mastered' } })))
  const sync = measure(() => b.refresh())
  const expected = { ...f.expected, vocab: { ...f.expected.vocab, 'benchmark-new': 'mastered' } }
  assert.deepEqual(a.getSnapshot().value, expected); assert.deepEqual(b.getSnapshot().value, expected)
  const restored = measure(() => new Store(key, initialProgress, decode, () => s))
  assert.deepEqual(restored.value.getSnapshot().value, expected)
  s.setItem(key, JSON.stringify(initialProgress))
  const recovery = measure(() => new Store(key, initialProgress, decode, () => s))
  assert.deepEqual(recovery.value.getSnapshot().value, expected)
  assert.equal([...s.values.keys()].filter(k => k.startsWith(prefix)).length, f.count + 1)
  return { cold: cold.stats, unchanged: unchanged.stats, save: save.stats, sync: sync.stats, restored: restored.stats, recovery: recovery.stats }
}
// Independent reference on deterministic mixed members, ordered replacement
// and removal. Test pure strings as well as canonical structured equality.
let seed = 314159
const next = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed }
const pool = ['x','y','日本語','"','\\','\u0000','𠮷','',0,1,false,null,{a:1,b:2},{b:2,a:1},['x']]
for (const v of [...pool,undefined,NaN,Infinity,-0]) assert.equal(candidateStable(v), referenceStable(v))
for (let i = 0; i < 300; i++) {
  const domain = i % 2 ? pool : pool.filter(v => typeof v === 'string')
  const values = () => Array.from({ length: next() % 8 }, () => domain[(next() >>> 8) % domain.length])
  const base = { group: { dates: values() }, vocab: {} }, rows = []
  for (let j = 0; j < 35; j++) {
    const kind = (next() >>> 8) % 4
    const change = kind === 0 ? {path:['group'],kind:'set',value:{dates:values()}} : kind === 1
      ? {path:['group','dates'],kind:'remove'} : {path:['group','dates'],kind:'members',add:values(),remove:values()}
    rows.push({ version:1,id:'m'+j,clock:j+1,changes:[change] })
  }
  assert.deepEqual(candidateReplay(base, rows), referenceReplay(base, rows))
}
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
const results = []
for (const count of historySizes) {
  const f = learningHistory(count), samples = { reference: [], candidate: [] }
  run(f,Reference); run(f,Candidate)
  for (let round=0;round<5;round++) for (const mode of round%2?['candidate','reference']:['reference','candidate'])
    samples[mode].push(run(f,mode==='reference'?Reference:Candidate))
  const medians = Object.fromEntries(Object.entries(samples).map(([mode,rows])=>[mode,
    Object.fromEntries(Object.keys(rows[0]).map(p=>[p,Object.fromEntries(Object.keys(rows[0][p]).map(m=>[m,median(rows.map(r=>r[p][m]))]))]))]))
  for (const phase of Object.keys(medians.reference)) {
    assert.equal(medians.reference[phase].reads, medians.candidate[phase].reads)
    assert.equal(medians.reference[phase].enumerations, medians.candidate[phase].enumerations)
  }
  results.push({ count, attempts:f.attemptCount, samples, medians })
  console.log('N1 changed replay comparison: '+JSON.stringify({count,medians}))
}
const fingerprint = root => Object.fromEntries(['src/lib/sharedStorage.ts','src/lib/storageMerge.ts','src/lib/progress.ts'].map(path => [path,
  createHash('sha256').update(readFileSync(resolve(root,path))).digest('hex')]))
const report = { schema:1,node:process.version,reference:fingerprint(referenceRoot),candidate:fingerprint(process.cwd()),differentialCases:300,results,
  scope:'Alternating paired local Node trials with same synthetic mixed histories and O(1) in-memory storage, exact replay enabled in both versions; not browser latency.' }
if (process.argv[3]) { mkdirSync(dirname(resolve(process.argv[3])),{recursive:true}); writeFileSync(process.argv[3],JSON.stringify(report,null,2)+'\n') }
