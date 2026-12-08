// Default adoption is limited to genuinely new profiles. Existing
// legacy records (including corrupt data and empty saved projections)
// are never silently migrated. Existing IndexedDB authority always wins.
import {resolveStartupAuthority,readAuthorityMarker,withAuthorityLock,type StartupAuthority} from './learningAuthority.ts'
export const legacyPreferenceCookie='n1-learning-prefer-legacy-v1'
const recordKeys=['n1-progress','n1-completed-lessons','n1-theme','n1-live-reactions-progress-v1']
export function isPristineLearningStorage(storage:Pick<Storage,'length'|'key'|'getItem'>){
  if(recordKeys.some(key=>storage.getItem(key)!==null))return false
  const prefixes=recordKeys.map(key=>'n1-record-journal-v1:'+encodeURIComponent(key)+':')
  for(let i=0,n=storage.length;i<n;i++){
    const key=storage.key(i)
    if(key===null||prefixes.some(prefix=>key.startsWith(prefix)))return false
  }
  return true
}
export function legacyPreferred(cookie:string){return cookie.split(';').some(part=>part.trim()===legacyPreferenceCookie+'=1')}
export function rememberLegacyPreference(){
  // Preference only, no learning data. Scope to this app's directory.
  const path=new URL('.',location.href).pathname
  document.cookie=legacyPreferenceCookie+'=1; Path='+path+'; Max-Age=31536000; SameSite=Strict'+(location.protocol==='https:'?'; Secure':'')
}
export async function selectLearningStartup(params:URLSearchParams):Promise<StartupAuthority>{
  const requested=params.get('storage-upgrade')==='1'
  try{
    let authority=await resolveStartupAuthority(requested)
    // A second newly opened tab might see the first one's migrating marker
    // before its seed commits. Reprobe under the same lock rather than
    // prematurely presenting a migration screen or initializing again.
    if(authority.mode==='migration'&&authority.marker&&typeof navigator.locks?.request==='function')
      authority=await withAuthorityLock(()=>resolveStartupAuthority(requested),true)
    if(authority.mode!=='legacy')return authority
    if(params.get('storage-lab')==='1')return authority
    if(params.get('storage-legacy')==='1'){
      rememberLegacyPreference();return authority
    }
    if(legacyPreferred(document.cookie))return authority
    if(typeof navigator.locks?.request!=='function'||typeof indexedDB==='undefined'||!crypto?.subtle||typeof crypto.randomUUID!=='function'||
      !isPristineLearningStorage(localStorage))return authority
    const {initializePristineProduction}=await import('./productionMigration.ts')
    return await withAuthorityLock(async()=>{
      const current=await resolveStartupAuthority(false)
      if(current.mode!=='legacy')return current
      if(!isPristineLearningStorage(localStorage)||legacyPreferred(document.cookie))return current
      return initializePristineProduction()
    },true)
  }catch(error){
    // Reprobe after an interrupted bootstrap; never mount a stale writer
    // merely because seeding or its acknowledgement threw.
    const current=await resolveStartupAuthority(false)
    if(current.mode!=='legacy')return current
    let generation:string|null=null
    try{generation=readAuthorityMarker()?.generation??null}catch{}
    return {mode:'recovery',generation,reason:error instanceof Error?error.message:String(error)}
  }
}
