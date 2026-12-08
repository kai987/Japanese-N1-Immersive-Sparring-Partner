// Explicit, backup-first migration. No default cutover in this release.
// Never delete legacy evidence or overwrite a production generation.
import {captureLearningSource} from '../../benchmarks/storage/learning-cutover-admission.ts'
import {captureBrowserFullLearningArchive,encodeFullLearningArchive,admitFullLearningArchive,decodeFullLearningArchive} from './learningArchive.ts'
import {pendingStoragePayloads} from './sharedStorage.ts'
import {learningRecordKeys} from './progressBackup.ts'
import {openProductionCompactSession} from './compactMixedEngine.ts'
import {readAuthorityMarker,writeAuthorityMarker,withAuthorityLock,probeProductionHead} from './learningAuthority.ts'
import {stableValue} from './storageMerge.ts'

export function assertNoLegacyMemoryWork(){
  if(learningRecordKeys.some(key=>pendingStoragePayloads(key).length))
    throw Error('未保存の操作があります。通常の学習画面で保存を再試行してください。')
}
export async function createPilotBackup(){
  assertNoLegacyMemoryWork()
  const evidence=captureBrowserFullLearningArchive()
  if(evidence.stores.some(s=>s.pending.length))throw Error('Legacy pending operations must be saved first')
  admitFullLearningArchive(evidence)
  return encodeFullLearningArchive(evidence)
}
export async function activateProductionPilot(archive:string){
  return withAuthorityLock(async()=>{
    assertNoLegacyMemoryWork()
    const evidence=await decodeFullLearningArchive(archive)
    if(evidence.stores.some(s=>s.pending.length))throw Error('Legacy pending operations must be saved first')
    const admitted=admitFullLearningArchive(evidence)
    if(JSON.stringify(admitted.source)!==JSON.stringify(captureLearningSource(localStorage)))
      throw Error('バックアップ作成後に記録が更新されました。完全バックアップを作り直してください。')
    let marker=readAuthorityMarker()
    if(await probeProductionHead())throw Error('IndexedDBはすでに有効です。ページを再読み込みしてください。')
    if(marker?.state==='active')throw Error('Production generation is missing; use recovery')
    const generation=marker?.generation??crypto.randomUUID()
    // Persist intent first. A crash between this marker and the atomic
    // seed produces a resumable migration screen, not a stale writer.
    marker={version:1,generation,state:'migrating'}
    writeAuthorityMarker(marker)
    const db=await openProductionCompactSession()
    try{
      const seeded=await db.seedLegacy(admitted.source,generation)
      if(stableValue(seeded.records)!==stableValue(admitted.report.records))
        throw Error('Production migration projection mismatch')
      // Capture an old tab's post-anchor write, if any, before first use.
      const verified=await db.reconcileLegacy(captureLearningSource(localStorage),seeded.head.revision)
      writeAuthorityMarker({version:1,generation,state:'active'})
      return {generation,revision:verified.head.revision}
    }finally{db.close()}
  })
}
export async function restoreProductionPilot(text:string,generation:string){
  return withAuthorityLock(async()=>{
    const marker=readAuthorityMarker()
    if(!marker||marker.generation!==generation||marker.state!=='active')
      throw Error('Recovery requires the matching active generation')
    if(await probeProductionHead())throw Error('Existing production evidence cannot be overwritten')
    const db=await openProductionCompactSession()
    try{
      // An occupied or invalid destination is never reset.
      return await db.restoreArchive(text,false,generation)
    }finally{db.close()}
  })
}
export function downloadArchiveFile(text:string,name:string){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  try{const link=document.createElement('a');link.href=url;link.download=name;link.click()}
  finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

/** A legacy reconciliation error must not trap a valid production journal
 * without a backup path. Export never changes the authority or old data. */
export async function exportProductionPilotEvidence(generation:string|null){
  const head=await probeProductionHead()
  if(!head||generation&&head.generation!==generation)throw Error('Matching production journal unavailable')
  const db=await openProductionCompactSession()
  try{return await db.exportArchive()}finally{db.close()}
}
