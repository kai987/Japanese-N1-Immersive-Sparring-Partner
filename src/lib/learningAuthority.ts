// Tiny startup authority guard. The durable production head, not a URL
// or a missing localStorage flag, determines whether legacy may mount.
export const productionCompactDatabase='n1-compact-learning-production-v1'
export const productionCompactScope='lab-production-v1'
export const learningAuthorityKey='n1-learning-engine-authority-v1'
export const authorityLockName='n1-learning-production-authority-v1'
export type AuthorityMarker={version:1;generation:string;state:'migrating'|'active'}
export type StartupAuthority={mode:'legacy'}|{mode:'migration';marker:AuthorityMarker|null}|
  {mode:'production';generation:string}|{mode:'recovery';generation:string|null;reason:string}

const generationValid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value)
export function readAuthorityMarker():AuthorityMarker|null{
  const raw=window.localStorage.getItem(learningAuthorityKey)
  if(raw===null)return null
  const value=JSON.parse(raw)
  if(!value||value.version!==1||!generationValid(value.generation)||
    !['migrating','active'].includes(value.state))throw Error('Invalid learning storage authority marker')
  return {version:1,generation:value.generation,state:value.state}
}
export function writeAuthorityMarker(value:AuthorityMarker){
  if(!generationValid(value.generation))throw Error('Invalid learning storage generation')
  const raw=JSON.stringify(value)
  window.localStorage.setItem(learningAuthorityKey,raw)
  if(window.localStorage.getItem(learningAuthorityKey)!==raw)throw Error('Learning authority marker readback failed')
}
export async function withAuthorityLock<T>(action:()=>Promise<T>,wait=false):Promise<T>{
  if(!navigator.locks?.request)throw Error('このブラウザーは安全な保存方式の切り替えに対応していません。')
  return navigator.locks.request(authorityLockName,{mode:'exclusive',...(!wait?{ifAvailable:true}:{})},async lock=>{
    if(!lock)throw Error('別のタブで保存方式を確認中です。もう一度お試しください。')
    return action()
  })
}
// Probe an existing DB without creating an empty production journal on
// every normal visit. Abort the new database version transaction.
export async function probeProductionHead():Promise<{generation:string}|null>{
  if(typeof indexedDB==='undefined')return null
  if(typeof indexedDB.databases==='function'){
    const databases=await indexedDB.databases()
    if(!databases.some(db=>db.name===productionCompactDatabase))return null
  }
  return new Promise((resolve,reject)=>{
    let absent=false,blocked=false
    const r=indexedDB.open(productionCompactDatabase)
    r.onupgradeneeded=e=>{
      if(e.oldVersion===0){absent=true;r.transaction!.abort()}
    }
    r.onblocked=()=>{blocked=true;reject(Error('Production storage open blocked'))}
    r.onerror=()=>absent?resolve(null):reject(r.error??Error('Production storage unavailable'))
    r.onsuccess=()=>{
      const db=r.result
      if(blocked||absent){db.close();if(absent)resolve(null);return}
      try{
        if(!['heads','commits','pending','legacy'].every(name=>db.objectStoreNames.contains(name)))
          throw Error('Incomplete production journal schema')
        const tx=db.transaction(['heads','commits','pending','legacy'],'readonly')
        const head=tx.objectStore('heads').get(productionCompactScope)
        const counts=['heads','commits','pending','legacy'].map(name=>tx.objectStore(name).count())
        tx.onabort=()=>{db.close();reject(tx.error??Error('Production authority probe aborted'))}
        tx.oncomplete=()=>{
          db.close()
          try{
            if(!head.result){
              if(counts.some(r=>r.result!==0))throw Error('Orphan production journal evidence')
              resolve(null);return
            }
            if(counts[0].result!==1||counts[3].result!==1||
              !generationValid(head.result.generation)||head.result.mode!=='event-v2')
              throw Error('Invalid production journal authority')
            resolve({generation:head.result.generation})
          }catch(error){reject(error)}
        }
      }catch(error){db.close();reject(error)}
    }
  })
}
export async function resolveStartupAuthority(requestMigration=false):Promise<StartupAuthority>{
  let marker:AuthorityMarker|null=null
  let markerUnreadable=false
  try{marker=readAuthorityMarker()}catch{markerUnreadable=true}
  try{
    const head=await probeProductionHead()
    if(head){
      if(markerUnreadable||marker&&marker.generation!==head.generation)
        return {mode:'recovery',generation:head.generation,reason:'保存方式の世代情報が一致しません。旧方式には戻しません。'}
      return {mode:'production',generation:head.generation}
    }
    if(markerUnreadable)return {mode:'recovery',generation:null,reason:'保存方式の設定を読み込めません。'}
    if(marker?.state==='active')return {mode:'recovery',generation:marker.generation,reason:'保存済みIndexedDBが見つかりません。完全バックアップからの復元が必要です。'}
    if(marker||requestMigration)return {mode:'migration',marker}
    return {mode:'legacy'}
  }catch(error){
    // No inaccessible or missing active DB may be mistaken for permission
    // to mount the stale legacy writer.
    return {mode:'recovery',generation:marker?.generation??null,reason:error instanceof Error?error.message:String(error)}
  }
}
