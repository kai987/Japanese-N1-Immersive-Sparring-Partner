import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {decodeFullLearningArchive,admitFullLearningArchive} from '../src/lib/learningArchive.ts'
import {initialProgress} from '../src/lib/progress.ts'

const base='/?date=2026-09-18&section=history'
const raw=(page:Page)=>page.evaluate(()=>Object.keys(localStorage).sort().map(key=>[key,localStorage.getItem(key)]))
test('complete archive UI exports exact evidence, stages separately and restores portable file without replacing legacy',async({page})=>{
  test.setTimeout(90000)
  await page.goto(base)
  const panel=page.getByRole('region',{name:'学習記録の完全バックアップ・移行準備'})
  await expect(panel).toBeVisible()
  await page.evaluate(initial=>{
    localStorage.setItem('n1-progress',JSON.stringify({...initial,vocab:{old:'mastered'},readingAnswers:{q:2},
      readingAttempts:{q:[{answer:2,at:null},{answer:2,at:null}]},studyDates:['2026-12-08']}))
    localStorage.setItem('n1-theme',JSON.stringify('dark'))
    localStorage.setItem('n1-completed-lessons',JSON.stringify({'2026-12-08':true}))
    localStorage.setItem('n1-live-reactions-progress-v1',JSON.stringify({version:1,groups:{old:'review'}}))
    localStorage.setItem('unrelated-archive-fixture','preserve')
  },initialProgress)
  await page.reload();await expect(panel).toBeVisible()
  const original=await raw(page)
  const [download]=await Promise.all([page.waitForEvent('download'),
    panel.getByRole('button',{name:'完全バックアップをエクスポート',exact:true}).click()])
  const path=await download.path()
  if(!path)throw Error('Missing complete backup file')
  const bytes=await readFile(path),archive=await decodeFullLearningArchive(bytes.toString('utf8'))
  const records=admitFullLearningArchive(archive).report.records
  expect(records['n1-progress'].readingAttempts.q).toHaveLength(2)
  expect(records['n1-theme']).toBe('dark')
  expect(records['n1-live-reactions-progress-v1'].groups.old).toBe('review')
  expect(await raw(page)).toEqual(original)
  const file=panel.getByLabel('完全バックアップを選択')
  const upload=()=>file.setInputFiles({name:'archive.json',mimeType:'application/json',buffer:bytes})
  await upload()
  await expect(panel.getByRole('heading',{name:'完全バックアップの検証結果'})).toBeVisible()
  await panel.getByRole('button',{name:'検証済みの移行候補を保存'}).click()
  await expect(panel).toContainText('移行候補を検証して保存しました')
  expect(await raw(page)).toEqual(original)
  await page.reload();await expect(panel).toBeVisible()
  const [again]=await Promise.all([page.waitForEvent('download'),
    panel.getByRole('button',{name:'移行候補を再検証・エクスポート'}).click()])
  const againPath=await again.path()
  if(!againPath)throw Error('Missing retained evidence')
  expect(await readFile(againPath)).toEqual(bytes)
  await upload()
  await panel.getByRole('button',{name:'検証済みの移行候補を保存'}).click()
  await expect(panel.getByRole('alert')).toContainText('scope already exists')
  await panel.getByRole('button',{name:'選択を取り消す'}).click()
  await panel.getByRole('button',{name:'独立した移行候補を削除'}).click()
  await panel.getByRole('button',{name:'移行候補の削除を確定'}).click()
  await expect(panel).toContainText('独立した移行候補だけを削除しました')
  expect(await raw(page)).toEqual(original)
})
