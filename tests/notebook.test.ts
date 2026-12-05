import test from 'node:test'
import assert from 'node:assert/strict'
import { notebookSeeds } from '../src/data/notebook.ts'
import { notebookWordKeywords } from '../src/data/notebook-word-keywords.ts'
import { notebookWordUsageParts } from '../src/lib/notebookWordUsage.ts'
import { notebookSentenceAnalyses } from '../src/data/notebook-sentence-analyses.ts'
import { getNotebookSentenceAnalysis, getNotebookVisibleNotes, notebookAnalysisSearchFields } from '../src/lib/notebookSentenceAnalysis.ts'
import { decodeNotebook, initialNotebook, notebookEntries, saveNotebookEntry, removeNotebookEntry,
  filterNotebookEntries, notebookKey, type NotebookEntry } from '../src/lib/notebook.ts'
import { SharedStorage, type StorageLike } from '../src/lib/sharedStorage.ts'

const seed = notebookSeeds[0]
const sample: NotebookEntry = { id: 'local-example', kind: 'word', createdOn: '2026-12-03',
  text: '取り組む', reading: 'とりくむ', meaning: '致力于', notes: '' }

test('initial personal notebook keeps original selections and the full original message', () => {
  const entries = notebookEntries(initialNotebook)
  assert.deepEqual(entries.slice(0, 3).map(item => item.text), ['姿', '養う', '認めて'])
  assert.equal(entries.find(item => item.id === 'seed-2026-12-03-interbee')?.text, 'InterBEE に無事多くの方に来ていただいて盛況でした！ ただお一人 Discord に参加されている方で自分がお話できなかった人がいるっぽく、申し訳ないです。')
  const perseverance = entries.find(item => item.id === 'seed-2026-12-03-funbatteru')
  assert.equal(perseverance?.kind, 'sentence')
  assert.equal(perseverance?.text, '自分ができることで踏ん張ってるだけ')
  assert.equal(perseverance?.reading, 'じぶんが できることで ふんばってるだけ')
  assert.equal(filterNotebookEntries(entries, 'sentence', 'ふんばってる')[0]?.id, 'seed-2026-12-03-funbatteru')
  assert.equal(filterNotebookEntries(entries, 'word', '自分ができることで踏ん張ってるだけ').length, 0)
  assert.equal(new Set(entries.map(item => item.id)).size, entries.length)
  assert.equal(filterNotebookEntries(entries, 'word', 'やしなう')[0]?.text, '養う')
  assert.equal(filterNotebookEntries(entries, 'sentence', 'Ｄｉｓｃｏｒｄ 申し訳ない').length, 1)
  assert.equal(filterNotebookEntries(entries, 'word', 'Discord').length, 0)
})

test('save, edit, delete, new repository seeds and recovery preserve independent personal records', () => {
  let state = saveNotebookEntry(initialNotebook, sample)
  state = saveNotebookEntry(state, { ...seed, meaning: '个人补充' })
  assert.throws(() => saveNotebookEntry(state, { ...sample, id: 'local-other', text: '姿' }), /已经收录/)
  state = removeNotebookEntry(state, notebookSeeds[1].id)
  assert.equal(notebookEntries(state).some(item => item.id === notebookSeeds[1].id), false)
  const laterSeed = { ...sample, id: 'seed-future', text: '未来の表現' }
  assert.ok(notebookEntries(state, [...notebookSeeds, laterSeed]).some(item => item.id === laterSeed.id))
  const decoded = decodeNotebook(JSON.parse(JSON.stringify(state)))
  assert.equal(decoded.recovered, false)
  assert.equal(notebookEntries(decoded.value).find(item => item.id === seed.id)?.meaning, '个人补充')
  assert.ok(notebookEntries(decoded.value).some(item => item.id === sample.id))
  const partial = decodeNotebook({ ...state, overrides: { ...state.overrides, broken: 'not JSON' } })
  assert.equal(partial.recovered, true)
  assert.deepEqual(notebookEntries(partial.value), notebookEntries(state))
  assert.deepEqual(notebookEntries(removeNotebookEntry(state, sample.id)).filter(item => item.id === sample.id), [])
})

test('different tabs merge independent note edits and preserve deletions using the existing journal', () => {
  class MemoryStorage implements StorageLike {
    values = new Map<string, string>()
    get length() { return this.values.size }
    key(index: number) { return [...this.values.keys()][index] ?? null }
    getItem(key: string) { return this.values.get(key) ?? null }
    setItem(key: string, value: string) { this.values.set(key, value) }
  }
  const storage = new MemoryStorage()
  const a = new SharedStorage(notebookKey, initialNotebook, decodeNotebook, () => storage)
  const b = new SharedStorage(notebookKey, initialNotebook, decodeNotebook, () => storage)
  a.update(previous => saveNotebookEntry(previous, sample))
  b.update(previous => saveNotebookEntry(previous, { ...seed, notes: '编辑内容' }))
  b.update(previous => removeNotebookEntry(previous, notebookSeeds[1].id))
  a.refresh()
  const entries = notebookEntries(a.getSnapshot().value)
  assert.ok(entries.some(item => item.id === sample.id))
  assert.equal(entries.find(item => item.id === seed.id)?.notes, '编辑内容')
  assert.ok(!entries.some(item => item.id === notebookSeeds[1].id))
  assert.equal(a.getSnapshot().recovered, false)
})

test('every repository sentence has exact-source five-part intensive reading with complete vocabulary, grammar, structure and formal usage', () => {
  const sentences = notebookSeeds.filter(item => item.kind === 'sentence')
  assert.equal(notebookSentenceAnalyses.length, sentences.length)
  assert.equal(new Set(notebookSentenceAnalyses.map(item => item.id)).size, sentences.length)
  for (const seed of sentences) {
    const analysis = getNotebookSentenceAnalysis(seed)
    assert.ok(analysis, seed.id)
    assert.equal(analysis.sourceText, seed.text)
    assert.ok(seed.meaning.trim())
    assert.ok(analysis.vocabulary.length >= 5)
    assert.ok(analysis.grammar.length >= 4)
    assert.ok(analysis.vocabulary.every(item => item.word.trim() && item.reading.trim() && item.meaning.trim()))
    for (const grammar of analysis.grammar) {
      assert.ok(seed.text.includes(grammar.excerpt), grammar.title)
      assert.ok(grammar.title && grammar.translation && grammar.explanation)
      assert.ok(grammar.examples.length >= 2)
      assert.ok(grammar.examples.every(item => item.japanese.trim() && item.chinese.trim()))
      if (grammar.comparison) {
        assert.ok(grammar.comparison.headers.length >= 2)
        assert.ok(grammar.comparison.rows.length >= 2)
        assert.ok(grammar.comparison.rows.every(row => row.length === grammar.comparison!.headers.length && row.every(cell => cell.trim())))
      }
    }
    assert.equal(analysis.structure.map(part => part.japanese).join('').replace(/\s/g, ''), seed.text.replace(/\s/g, ''))
    assert.ok(analysis.structure.every(part => part.chinese.trim() && part.role.trim()))
    assert.ok(analysis.formal.context && analysis.formal.japanese && analysis.formal.chinese && analysis.register)
    assert.equal(getNotebookVisibleNotes(seed), '', 'avoid duplicate legacy seed explanation')
  }
})

test('detailed notes follow the exact original, preserve local changes and remain searchable without stale analysis', () => {
  const seed = notebookSeeds.find(item => item.id === 'seed-2026-12-03-funbatteru')!
  assert.ok(getNotebookSentenceAnalysis(seed))
  const updated = { ...seed, notes: '自己的补充说明', meaning: '我的译文' }
  const stored = saveNotebookEntry(initialNotebook, updated)
  const preserved = notebookEntries(decodeNotebook(JSON.parse(JSON.stringify(stored))).value).find(item => item.id === seed.id)!
  assert.equal(preserved.meaning, '我的译文')
  assert.equal(getNotebookVisibleNotes(preserved), '自己的补充说明')
  assert.ok(getNotebookSentenceAnalysis(preserved))
  assert.equal(getNotebookSentenceAnalysis({ ...preserved, text: '別の文章' }), undefined)
  assert.equal(getNotebookSentenceAnalysis({ ...preserved, kind: 'word' }), undefined)
  assert.deepEqual(notebookAnalysisSearchFields({ ...preserved, text: '別の文章' }), [])
  assert.equal(getNotebookVisibleNotes({ ...preserved, text: '別の文章' }), '自己的补充说明')
  assert.ok(!notebookEntries(removeNotebookEntry(stored, seed.id)).some(item => item.id === seed.id))
  assert.equal(filterNotebookEntries(notebookEntries(initialNotebook), 'sentence', '持ちこたえる')[0]?.id, seed.id)
  assert.equal(filterNotebookEntries(notebookEntries(initialNotebook), 'sentence', '怒りっぽい')[0]?.id, 'seed-2026-12-03-interbee')
  assert.equal(getNotebookSentenceAnalysis({ ...seed, id: 'local-other' }), undefined)
})

test('December 5 idioms and phrases retain their original wording, readings and searchable explanations', () => {
  const entries = notebookEntries(initialNotebook)
  for (const [id, text, reading, term] of [
    ['seed-2026-12-05-setsujoku', '雪辱を果たす', 'せつじょくをはたす', '雪辱を期す'],
    ['seed-2026-12-05-ikoi-no-ba', '憩いの場', 'いこいのば', '休憩所'],
    ['seed-2026-12-05-hachiku', '破竹の勢い', 'はちくのいきおい', '飛ぶ鳥を落とす勢い'],
    ['seed-2026-12-05-mi-wo-musubu', '実を結ぶ', 'みをむすぶ', '成果を上げる'],
    ['seed-2026-12-05-hana-sakasete', '花咲かせて', 'はなさかせて', '話に花を咲かせる'],
    ['seed-2026-12-05-zurashite', 'ずらして', 'ずらして', '予定をずらす'],
    ['seed-2026-12-05-funbari', 'ふんばり', 'ふんばり', '最後の踏ん張り'],
    ['seed-2026-12-05-tsuranuku', '貫く', 'つらぬく', '信念を貫く'],
  ]) {
    const entry = entries.find(item => item.id === id)
    assert.ok(entry)
    assert.equal(entry.kind, 'word')
    assert.equal(entry.createdOn, '2026-12-05')
    assert.equal(entry.text, text)
    assert.equal(entry.reading, reading)
    assert.ok(entry.notes.includes(term))
    assert.equal(filterNotebookEntries(entries, 'word', reading)[0]?.id, id)
    assert.equal(filterNotebookEntries(entries, 'word', term)[0]?.id, id)
    assert.equal(filterNotebookEntries(entries, 'sentence', text).length, 0)
    assert.equal(getNotebookSentenceAnalysis(entry), undefined)
  }
})

test('the Japanese spelling 貫く remains searchable by the supplied simplified spelling', () => {
  const entry = filterNotebookEntries(notebookEntries(initialNotebook), 'word', '贯く')[0]
  assert.equal(entry?.text, '貫く')
  assert.equal(entry?.reading, 'つらぬく')
  assert.ok(entry?.notes.includes('原输入：贯く'))
})

test('all curated vocabulary notes emphasize literal keywords without changing any stored text', () => {
  const words = notebookSeeds.filter(item => item.kind === 'word')
  assert.deepEqual(Object.keys(notebookWordKeywords).sort(), words.map(item => item.id).sort())
  for (const word of words) {
    const annotation = notebookWordKeywords[word.id]
    assert.equal(annotation.sourceText, word.text)
    assert.ok(annotation.terms.length >= 3)
    assert.ok(annotation.terms.every(term => term.trim() && word.notes.includes(term)))
    const parts = notebookWordUsageParts(word)
    assert.equal(parts.map(part => part.text).join(''), word.notes)
    assert.ok(parts.some(part => part.bold))
    assert.ok(parts.some(part => !part.bold))
    assert.ok(parts.filter(part => part.bold).every(part => annotation.terms.includes(part.text) || part.text === word.text))
  }
  const perseverance = notebookSeeds.find(item => item.id === 'seed-2026-12-05-funbari')!
  assert.ok(notebookWordUsageParts(perseverance).some(part => part.bold && part.text === '踏ん張りどころ'))
  const result = notebookSeeds.find(item => item.id === 'seed-2026-12-05-mi-wo-musubu')!
  assert.ok(notebookWordUsageParts(result).some(part => part.bold && part.text === '実を結んだ'))
  const convictions = notebookSeeds.find(item => item.id === 'seed-2026-12-05-tsuranuku')!
  assert.ok(notebookWordUsageParts(convictions).some(part => part.bold && part.text === '信念を貫いた'))
})

test('usage emphasis supports local edits and new vocabulary without stale markup or HTML interpretation', () => {
  const original = notebookSeeds.find(item => item.id === 'seed-2026-12-05-tsuranuku')!
  const notes = '信念を貫く。\n<strong>个人备注</strong>。'
  const edited = { ...original, notes }
  assert.deepEqual(notebookWordUsageParts(edited), [
    { text: '信念を貫く', bold: true }, { text: '。\n<strong>个人备注</strong>。', bold: false },
  ])
  const renamed = { ...edited, text: '続く' }
  assert.deepEqual(notebookWordUsageParts(renamed), [{ text: notes, bold: false }])
  const added: NotebookEntry = { ...sample, text: 'a+b', notes: 'a+b と a+b。<img src=x>' }
  assert.deepEqual(notebookWordUsageParts(added), [
    { text: 'a+b', bold: true }, { text: ' と ', bold: false },
    { text: 'a+b', bold: true }, { text: '。<img src=x>', bold: false },
  ])
  const sentence = notebookSeeds.find(item => item.kind === 'sentence')!
  assert.deepEqual(notebookWordUsageParts(sentence), [{ text: sentence.notes, bold: false }])
  assert.deepEqual(notebookWordUsageParts({ ...sample, notes: '' }), [])
})
