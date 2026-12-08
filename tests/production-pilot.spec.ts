import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {initialProgress} from '../src/lib/progress.ts'
import {decodeFullLearningArchive} from '../src/lib/learningArchive.ts'
import {parseProgressBackup} from '../src/lib/progressBackup.ts'
import {learningAuthorityKey,productionCompactDatabase} from '../src/lib/learningAuthority.ts'

const route=(section:string)=>'/?date=2026-09-18&section='+section
const mode=(page:Page)=>page.locator('[data-production-storage]')
const active=(page:Page)=>expect(mode(page)).toHaveAttribute('data-production-storage','active')
const ready=async(page:Page)=>{await active(page);await expect(mode(page)).toHaveAttribute('data-compact-ui-phase','ready')}
const legacy=(page:Page)=>page.evaluate(key=>Object.keys(localStorage).filter(k=>k!==key).sort().map(k=>[k,localStorage.getItem(k)]),learningAuthorityKey)
async function fileBytes(page:Page,button:string){
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:button,exact:true}).click()])
  const path=await file.path()
  if(!path)throw Error('Missing downloaded learning archive')
  return readFile(path)
}
async function beginPilot(page:Page){
  await page.goto(route('history'))
  await page.getByRole('button',{name:'IndexedDBの試用を準備',exact:true}).click()
  await expect(mode(page)).toHaveAttribute('data-production-storage','migration')
  const start=page.getByRole('button',{name:'IndexedDBの実記録試用を開始',exact:true})
  await expect(start).toBeDisabled()
  const backup=await fileBytes(page,'移行前の完全バックアップを作成')
  await decodeFullLearningArchive(backup.toString('utf8'))
  await page.getByRole('checkbox',{name:'バックアップを確認し、他の学習タブを閉じました'}).check()
  await start.click()
  await ready(page)
}
async function fixture(page:Page){
  await page.goto('/n1-release.json')
  await page.evaluate(initial=>{
    localStorage.setItem('n1-progress',JSON.stringify({...initial,vocab:{'legacy-only':'mastered'},readingAnswers:{legacy:1},
      readingAttempts:{legacy:[{answer:1,at:null},{answer:1,at:null}]},studyDates:['2026-12-08']}))
    localStorage.setItem('n1-theme','"dark"')
    localStorage.setItem('n1-completed-lessons','{"2026-12-08":true}')
    localStorage.setItem('n1-live-reactions-progress-v1','{"version":1,"groups":{"legacy-group":"review"}}')
    localStorage.setItem('unrelated-pilot-fixture','preserve')
  },initialProgress)
}
function archiveData(bytes:Buffer){
  const envelope=JSON.parse(bytes.toString('utf8'))
  expect(envelope.format).toBe('n1-compact-learning-archive')
  expect(envelope.digest).toBe(createHash('sha256').update(envelope.payload).digest('hex'))
  return JSON.parse(envelope.payload)
}
test('production pilot requires explicit backup then persists real learning data and reconciles an unaware old writer',async({page,context})=>{
  test.setTimeout(120000)
  await fixture(page)
  await page.goto(route('vocabulary'))
  const vocab=page.locator('[data-vocabulary-id]').first()
  await expect(vocab).toBeVisible()
  const id=await vocab.getAttribute('data-vocabulary-id')
  if(!id)throw Error('Missing vocabulary identity')
  await expect(mode(page)).toHaveCount(0)
  const original=await legacy(page)
  const peer=await context.newPage()
  try{
    await peer.goto(route('vocabulary'))
    await expect(peer.locator('[data-vocabulary-id]').first()).toBeVisible()
    await beginPilot(page)
    await expect(peer.locator('[data-legacy-migration-blocked="true"]')).toBeVisible()
    expect(await legacy(page)).toEqual(original)
    const marker=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),learningAuthorityKey)
    expect(marker.state).toBe('active')
    await page.goto(route('vocabulary'));await ready(page)
    await vocab.getByRole('button',{name:'習得済み',exact:true}).click()
    await ready(page)
    await expect(vocab.getByRole('button',{name:'習得済み',exact:true})).toHaveClass(/active/)
    expect(await legacy(page)).toEqual(original)
    await page.goto(route('reading'));await ready(page)
    const question=page.locator('.question-block:visible').first()
    await expect(question).toBeVisible()
    await question.locator('.answer-option').first().click()
    await question.getByRole('button',{name:'回答する',exact:true}).click();await ready(page)
    await question.getByRole('button',{name:'もう一度挑戦する',exact:true}).click()
    await question.locator('.answer-option').first().click()
    await question.getByRole('button',{name:'回答する',exact:true}).click();await ready(page)
    await expect(question.locator('.attempt-history summary')).toHaveText('回答履歴（2回）')
    // An old cached page is not subject to the upgraded guard. Simulate
    // its append-only mutation without running a current application.
    await peer.goto('/n1-release.json')
    const op={version:1,id:'unaware-old-page',clock:Date.now()*1000+1000000,changes:[
      {kind:'set',path:['vocab','old-after-migration'],value:'review'},
      {kind:'set',path:['readingAnswers','legacy'],value:1},
      {kind:'attempts',path:['readingAttempts','legacy'],before:[],add:[{answer:1,at:null}]},
    ]}
    await peer.evaluate(op=>localStorage.setItem('n1-record-journal-v1:n1-progress:'+op.id,JSON.stringify(op)),op)
    await page.goto(route('history'));await ready(page)
    const bytes=await fileBytes(page,'学習記録をエクスポート')
    const records=parseProgressBackup(bytes.toString('utf8')).records
    expect(records['n1-progress'].vocab[id]).toBe('mastered')
    expect(records['n1-progress'].vocab['legacy-only']).toBe('mastered')
    expect(records['n1-progress'].vocab['old-after-migration']).toBe('review')
    expect(records['n1-progress'].readingAttempts.legacy).toHaveLength(3)
    expect(records['n1-live-reactions-progress-v1'].groups['legacy-group']).toBe('review')
    const full=await fileBytes(page,'IndexedDB完全バックアップ')
    const data=archiveData(full)
    expect(data.head.generation).toBe(marker.generation)
    expect(data.head.mode).toBe('event-v2')
    expect(data.commits.length).toBeGreaterThan(0)
    expect(data.pending).toEqual([])
    expect(JSON.parse(data.frontier.raw).source.stores[0].rows.some((r:{name:string})=>r.name.endsWith('unaware-old-page'))).toBe(true)
    // Removing the advisory marker alone must not select stale legacy.
    await page.evaluate(key=>localStorage.removeItem(key),learningAuthorityKey)
    await page.reload();await ready(page)
    expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!).generation,learningAuthorityKey)).toBe(marker.generation)
    expect(parseProgressBackup((await fileBytes(page,'学習記録をエクスポート')).toString('utf8')).records).toEqual(records)
  }finally{await peer.close()}
})
test('production pilot complete archive retains memory-only work and restores only a matching empty generation',async({page,context})=>{
  test.setTimeout(120000)
  await fixture(page);await beginPilot(page)
  const original=await legacy(page)
  await page.goto(route('vocabulary'));await ready(page)
  const vocab=page.locator('[data-vocabulary-id]').first()
  const id=await vocab.getAttribute('data-vocabulary-id')
  if(!id)throw Error('Missing vocabulary identity')
  await page.evaluate(database=>{
    const original=IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add=function(value,key){
      if(this.transaction.db.name===database&&this.name==='pending')
        throw new DOMException('Injected pending quota failure','QuotaExceededError')
      return key===undefined?original.call(this,value):original.call(this,value,key)
    }
  },productionCompactDatabase)
  await vocab.getByRole('button',{name:'習得済み',exact:true}).click()
  await expect(mode(page)).toHaveAttribute('data-compact-ui-phase','failed')
  await expect(mode(page)).toHaveAttribute('data-compact-ui-memory','1')
  const bytes=await fileBytes(page,'IndexedDB完全バックアップ'),data=archiveData(bytes)
  expect(data.pending).toHaveLength(1)
  expect(JSON.parse(data.pending[0].raw)[0].mutation.changes.some((c:{path:string[];value:string})=>c.path[1]===id&&c.value==='mastered')).toBe(true)
  expect(await legacy(page)).toEqual(original)
  // Disposable test context only: simulate loss after taking a backup.
  await page.close({runBeforeUnload:false})
  const restored=await context.newPage()
  try{
    await restored.goto('/n1-release.json')
    await restored.evaluate(name=>new Promise<void>((resolve,reject)=>{
      const r=indexedDB.deleteDatabase(name)
      r.onsuccess=()=>resolve();r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Fixture database still open'))
    }),productionCompactDatabase)
    await restored.goto(route('history'))
    await expect(mode(restored)).toHaveAttribute('data-production-storage','recovery')
    await expect(restored.getByRole('button',{name:'IndexedDBの試用を準備'})).toHaveCount(0)
    const file=restored.getByLabel('IndexedDB完全バックアップを選択')
    const bad=JSON.parse(bytes.toString('utf8'));bad.digest='0'.repeat(64)
    await file.setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))})
    await restored.getByRole('checkbox',{name:'保存領域の消失とバックアップの作成時点を確認しました'}).check()
    await restored.getByRole('button',{name:'空のIndexedDBに復元',exact:true}).click()
    await expect(restored.getByRole('alert').filter({hasText:'checksum mismatch'})).toBeVisible()
    expect(await legacy(restored)).toEqual(original)
    await file.setInputFiles({name:'verified.json',mimeType:'application/json',buffer:bytes})
    await restored.getByRole('checkbox',{name:'保存領域の消失とバックアップの作成時点を確認しました'}).check()
    await restored.getByRole('button',{name:'空のIndexedDBに復元',exact:true}).click()
    await ready(restored)
    const backup=parseProgressBackup((await fileBytes(restored,'学習記録をエクスポート')).toString('utf8'))
    expect(backup.records['n1-progress'].vocab[id]).toBe('mastered')
    expect(backup.records['n1-progress'].readingAttempts.legacy).toHaveLength(2)
    expect(archiveData(await fileBytes(restored,'IndexedDB完全バックアップ')).pending).toEqual([])
    expect(await legacy(restored)).toEqual(original)
  }finally{await restored.close()}
})
test('production pilot refuses a stale backup before recording activation intent',async({page})=>{
  await fixture(page)
  await page.goto(route('history')+'&storage-upgrade=1')
  await expect(mode(page)).toHaveAttribute('data-production-storage','migration')
  await fileBytes(page,'移行前の完全バックアップを作成')
  await page.evaluate(()=>localStorage.setItem('n1-theme','"light"'))
  await page.getByRole('checkbox',{name:'バックアップを確認し、他の学習タブを閉じました'}).check()
  await page.getByRole('button',{name:'IndexedDBの実記録試用を開始'}).click()
  await expect(page.getByRole('alert')).toContainText('バックアップ作成後に記録が更新されました')
  expect(await page.evaluate(key=>localStorage.getItem(key),learningAuthorityKey)).toBeNull()
  await page.getByRole('button',{name:'試用せず通常の学習に戻る'}).click()
  await expect(page.getByRole('button',{name:'IndexedDBの試用を準備'})).toBeVisible()
})
