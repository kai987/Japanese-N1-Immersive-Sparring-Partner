// Explicit opt-in shadow verification only. Never route production writes
// or use the shadow as the authoritative learning state.
import { captureLearningSource,validateLearningSource } from '../../benchmarks/storage/learning-cutover-admission.ts'
import { openMixedLearningPreview } from '../../benchmarks/storage/indexeddb-mixed-learning.ts'
import { stableValue } from './storageMerge.ts'

const lockName='n1-learning-shadow-preview-v1'
const budget={rows:12000,textUnits:4*1024*1024}
export type StoragePreviewResult={
  status:'matching-snapshot'|'source-advanced';rows:number;attempts:number;
  backupImportable:boolean;elapsedMs:number;authority:'legacy';activationAllowed:false
}
async function withPreviewLock<T>(work:()=>Promise<T>):Promise<T>{
  if(typeof navigator.locks?.request!=='function')
    throw Error('このブラウザーでは安全な試用ロックを利用できません。')
  return navigator.locks.request(lockName,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)throw Error('別のタブで試用を実行中です。')
    return work()
  })
}
export async function runStoragePreview():Promise<StoragePreviewResult>{
  return withPreviewLock(async()=>{
    const start=performance.now(),source=captureLearningSource(window.localStorage)
    let rows=0,units=0
    for(const store of source.stores){
      rows+=store.rows.length;units+=store.projection?.length??0
      for(const row of store.rows)units+=row.name.length+row.raw.length
    }
    if(rows>budget.rows||units>budget.textUnits)
      throw Error('試用の記録容量上限を超えています。現在の記録は変更しません。')
    const expected=validateLearningSource(source)
    const engine=await openMixedLearningPreview()
    try{
      // A previous interrupted preview may have left only a duplicate
      // snapshot. Clear the dedicated shadow database, never legacy keys.
      await engine.clear()
      await engine.seed(source)
      const restored=await engine.read()
      if(!restored||JSON.stringify(restored.source)!==JSON.stringify(source)||
        stableValue(restored.report.records)!==stableValue(expected.records))
        throw Error('試用データの一致を確認できませんでした。')
      const current=captureLearningSource(window.localStorage)
      const status=JSON.stringify(current)===JSON.stringify(source)?'matching-snapshot':'source-advanced'
      return {status,rows:expected.count,
        attempts:Object.values(expected.records['n1-progress'].readingAttempts).reduce((n,h)=>n+h.length,0),
        backupImportable:expected.backupImportable,elapsedMs:performance.now()-start,
        authority:'legacy',activationAllowed:false}
    }finally{
      // A successful check includes successful cleanup. If cleanup fails,
      // report failure and leave only the separately named shadow copy.
      try{await engine.clear()}finally{engine.close()}
    }
  })
}
export async function clearStoragePreview(){
  return withPreviewLock(async()=>{
    const engine=await openMixedLearningPreview()
    try{await engine.clear()}finally{engine.close()}
  })
}
