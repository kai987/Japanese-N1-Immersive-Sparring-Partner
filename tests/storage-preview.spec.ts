import {test,expect,type Page} from '@playwright/test'
import {initialProgress} from '../src/lib/progress.ts'
const previewDb='n1-learning-shadow-preview-v1'
const base='/?date=2026-09-18&section=history'
const capture=(page:Page)=>page.evaluate(()=>Object.keys(localStorage).sort().map(key=>[key,localStorage.getItem(key)]))
async function countPreview(page:Page){
  return page.evaluate(async name=>{
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const request=indexedDB.open(name,1)
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
    try{
      return await new Promise<number[]>((resolve,reject)=>{
        const tx=db.transaction(['heads','rows','pending'],'readonly')
        const requests=['heads','rows','pending'].map(name=>tx.objectStore(name).count())
        tx.oncomplete=()=>resolve(requests.map(r=>r.result))
        tx.onabort=()=>reject(tx.error)
      })
    }finally{db.close()}
  },previewDb)
}
test('storage preview is default-off, verifies saved four-store data, cleans the shadow and never switches authority',async({page})=>{
  test.setTimeout(90000)
  await page.goto(base)
  await expect(page.getByRole('heading',{name:'学習記録のバックアップ'})).toBeVisible()
  await expect(page.getByRole('heading',{name:'新しい保存方式の試用（読取検証のみ）'})).toHaveCount(0)
  await page.evaluate(initial=>{
    localStorage.setItem('n1-progress',JSON.stringify({...initial,vocab:{old:'mastered'},
      readingAnswers:{q:1},readingAttempts:{q:[{answer:1,at:null},{answer:1,at:null}]},studyDates:['2026-12-08']}))
    localStorage.setItem('n1-completed-lessons',JSON.stringify({'2026-12-08':true}))
    localStorage.setItem('n1-theme',JSON.stringify('dark'))
    localStorage.setItem('n1-live-reactions-progress-v1',JSON.stringify({version:1,groups:{old:'review'}}))
    localStorage.setItem('n1-unrelated-preview-test','preserve')
  },initialProgress)
  await page.goto(base+'&storage-preview=1')
  const panel=page.getByRole('region',{name:'新しい保存方式の試用（読取検証のみ）'})
  await expect(panel).toBeVisible()
  const original=await capture(page)
  await panel.getByRole('button',{name:'保存方式を検証する'}).click()
  await expect(panel.locator('[data-preview-result="matching-snapshot"]')).toBeVisible()
  await expect(panel).toContainText('回答履歴 2 件')
  await expect(panel).toContainText('試用データは削除済み')
  expect(await countPreview(page)).toEqual([0,0,0])
  expect(await capture(page)).toEqual(original)
  await panel.getByRole('button',{name:'試験用データを削除'}).click()
  await expect(panel).toContainText('試験用データを削除しました')
  expect(await capture(page)).toEqual(original)
  await panel.getByRole('button',{name:'試用を終了'}).click()
  await expect(panel).toHaveCount(0)
  expect(new URL(page.url()).searchParams.has('storage-preview')).toBe(false)
  await page.reload()
  await expect(panel).toHaveCount(0)
  expect(await capture(page)).toEqual(original)
})
test('preview database failure leaves the current learning records and UI unchanged',async({page})=>{
  await page.addInitScript(name=>{
    const open=indexedDB.open.bind(indexedDB)
    indexedDB.open=function(database,version){
      if(database===name)throw new DOMException('Injected preview quota failure','QuotaExceededError')
      return open(database,version)
    }
  },previewDb)
  await page.goto(base+'&storage-preview=1')
  const panel=page.getByRole('region',{name:'新しい保存方式の試用（読取検証のみ）'})
  await expect(panel).toBeVisible()
  const before=await capture(page)
  await panel.getByRole('button',{name:'保存方式を検証する'}).click()
  await expect(panel.getByRole('alert')).toContainText('Injected preview quota failure')
  await expect(panel.getByRole('alert')).toContainText('現在の学習記録は切り替えていません')
  expect(await capture(page)).toEqual(before)
  await panel.getByRole('button',{name:'試用を終了'}).click()
  await expect(panel).toHaveCount(0)
})
