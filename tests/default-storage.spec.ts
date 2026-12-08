import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {parseProgressBackup} from '../src/lib/progressBackup.ts'
import {initialProgress} from '../src/lib/progress.ts'
import {learningAuthorityKey,productionCompactDatabase} from '../src/lib/learningAuthority.ts'

// Unlike the legacy regression suite, exercise an unconfigured profile.
test.use({storageState:{cookies:[],origins:[]}})
const route=(section:string)=>'/?date=2026-09-18&section='+section
const notice=(page:Page)=>page.locator('[data-production-storage="active"]')
async function ready(page:Page,strategy='incremental'){
  await expect(notice(page)).toHaveAttribute('data-event-replay',strategy)
  await expect(notice(page)).toHaveAttribute('data-compact-ui-phase','ready')
}
async function readBackup(page:Page){
  await page.goto(route('history')+(await notice(page).getAttribute('data-event-replay')==='reference'?'&storage-safe=1':''))
  const strategy=new URL(page.url()).searchParams.has('storage-safe')?'reference':'incremental'
  await ready(page,strategy)
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'学習記録をエクスポート',exact:true}).click()])
  const path=await download.path()
  if(!path)throw Error('Missing learning backup')
  return parseProgressBackup(await readFile(path,'utf8')).records
}
const marker=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??'null'),learningAuthorityKey)
const noLegacyLearningData=(page:Page)=>page.evaluate(()=>Object.keys(localStorage).filter(key=>
  ['n1-progress','n1-completed-lessons','n1-theme','n1-live-reactions-progress-v1'].includes(key)||key.startsWith('n1-record-journal-v1:')))

test('pristine profile defaults to one IndexedDB generation across simultaneous tabs, real learning writes and conservative replay',async({page,context})=>{
  test.setTimeout(120000)
  const peer=await context.newPage()
  try{
    await Promise.all([page.goto(route('vocabulary')),peer.goto(route('vocabulary'))])
    await Promise.all([ready(page),ready(peer)])
    const authority=await marker(page)
    expect(authority.state).toBe('active')
    expect(await marker(peer)).toEqual(authority)
    const vocab=page.locator('[data-vocabulary-id]').first()
    const vocabId=await vocab.getAttribute('data-vocabulary-id')
    if(!vocabId)throw Error('Missing vocabulary identity')
    await vocab.getByRole('button',{name:'習得済み',exact:true}).click();await ready(page)
    await page.getByRole('button',{name:'表示テーマを切り替える'}).click();await ready(page)
    await page.goto(route('grammar'));await ready(page)
    const grammar=page.locator('[data-grammar-id]').first()
    const grammarId=await grammar.getAttribute('data-grammar-id')
    if(!grammarId)throw Error('Missing grammar identity')
    await grammar.getByRole('button',{name:'習得済み',exact:true}).click();await ready(page)
    await page.goto(route('reading'));await ready(page)
    const question=page.locator('.question-block:visible').first()
    await expect(question).toBeVisible()
    await question.locator('.answer-option').first().click()
    await question.getByRole('button',{name:'回答する',exact:true}).click();await ready(page)
    await question.getByRole('button',{name:'もう一度挑戦する',exact:true}).click()
    await question.locator('.answer-option').first().click()
    await question.getByRole('button',{name:'回答する',exact:true}).click();await ready(page)
    await expect(question.locator('.attempt-history summary')).toHaveText('回答履歴（2回）')
    await page.goto(route('immersion'));await ready(page)
    await page.getByRole('button',{name:'読了にする',exact:true}).click();await ready(page)
    await page.goto('/#live-reactions');await ready(page)
    const group=page.locator('[data-live-group]').first()
    const groupId=await group.getAttribute('data-live-group')
    if(!groupId)throw Error('Missing live group identity')
    await group.getByRole('button',{name:'習得済み',exact:true}).click();await ready(page)
    const initial=await readBackup(page)
    expect(initial['n1-progress'].vocab[vocabId]).toBe('mastered')
    expect(initial['n1-progress'].grammar[grammarId]).toBe('mastered')
    expect(initial['n1-theme']).toBe('dark')
    expect(initial['n1-completed-lessons']['2026-09-18']).toBe(true)
    expect(initial['n1-live-reactions-progress-v1'].groups[groupId]).toBe('mastered')
    expect(Object.values(initial['n1-progress'].readingAttempts).some(h=>h.length===2)).toBe(true)
    expect(await noLegacyLearningData(page)).toEqual([])
    // Conservative replay must keep the same durable head and all
    // acknowledged learning edits, even if the opt-out URL is requested.
    await notice(page).getByRole('button',{name:'互換再生に切り替える',exact:true}).click()
    await ready(page,'reference')
    expect(await readBackup(page)).toEqual(initial)
    await page.getByRole('button',{name:'表示テーマを切り替える'}).click();await ready(page,'reference')
    const changed=await readBackup(page)
    expect(changed).toEqual({...initial,'n1-theme':'light'})
    await notice(page).getByRole('button',{name:'高速再生に戻す',exact:true}).click()
    await ready(page)
    expect(await readBackup(page)).toEqual(changed)
    await peer.goto(route('history')+'&storage-legacy=1');await ready(peer)
    expect(await readBackup(peer)).toEqual(changed)
    expect(await marker(page)).toEqual(authority)
    expect(await noLegacyLearningData(page)).toEqual([])
  }finally{await peer.close()}
})

test('existing legacy data is never automatically migrated; unseeded intent can be canceled without deleting any learning evidence',async({page})=>{
  await page.goto('/n1-release.json')
  await page.evaluate(initial=>{
    localStorage.setItem('n1-progress',JSON.stringify({...initial,vocab:{prior:'mastered'}}))
    localStorage.setItem('n1-theme','"dark"')
  },initialProgress)
  await page.goto(route('history'))
  await expect(page.getByRole('button',{name:'IndexedDBの試用を準備'})).toBeVisible()
  expect(await marker(page)).toBeNull()
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('n1-progress')!).vocab.prior)).toBe('mastered')
  const legacy=await page.evaluate(key=>Object.keys(localStorage).filter(k=>k!==key).sort().map(k=>[k,localStorage.getItem(k)]),learningAuthorityKey)
  await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({version:1,generation:'f8ff4500-9eb0-4ddd-8ac8-000000000010',state:'migrating'})),learningAuthorityKey)
  await page.reload()
  await expect(page.locator('[data-production-storage="migration"]')).toBeVisible()
  await page.getByRole('button',{name:'試用せず通常の学習に戻る'}).click()
  await expect(page.getByRole('button',{name:'IndexedDBの試用を準備'})).toBeVisible()
  expect(await marker(page)).toBeNull()
  expect(await page.evaluate(key=>Object.keys(localStorage).filter(k=>k!==key).sort().map(k=>[k,localStorage.getItem(k)]),learningAuthorityKey)).toEqual(legacy)
})

test('missing active head never falls back to stale legacy data',async({page})=>{
  await page.goto('/n1-release.json')
  await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({version:1,generation:'f8ff4500-9eb0-4ddd-8ac8-000000000011',state:'active'})),learningAuthorityKey)
  await page.goto(route('history')+'&storage-legacy=1')
  await expect(page.locator('[data-production-storage="recovery"]')).toBeVisible()
  await page.getByRole('button',{name:'互換再生で再確認'}).click()
  await expect(page.locator('[data-production-storage="recovery"]')).toBeVisible()
  expect(await page.evaluate(()=>localStorage.getItem('n1-progress'))).toBeNull()
  expect(await marker(page)).toMatchObject({state:'active'})
})

test('explicit preactivation legacy preference remains supported without creating a production generation',async({page})=>{
  await page.goto(route('vocabulary')+'&storage-legacy=1')
  await expect(page.locator('[data-vocabulary-id]').first()).toBeVisible()
  expect(await marker(page)).toBeNull()
  const databases=await page.evaluate(()=>indexedDB.databases())
  expect(databases.some(db=>db.name===productionCompactDatabase)).toBe(false)
  await page.reload()
  await expect(page.locator('[data-vocabulary-id]').first()).toBeVisible()
  expect(await marker(page)).toBeNull()
})
