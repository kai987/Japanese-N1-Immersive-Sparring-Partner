// Test-only migration staging. No production imports, activation, source
// deletion or migration flag in localStorage. A verified marker certifies
// exactly one captured legacy snapshot, not a safe live cutover.
const dbName = 'n1-indexeddb-migration-lab-v1'
const key = 'n1-progress'
const prefix = 'n1-record-journal-v1:n1-progress:'
const scopeCheck = scope => {
  if (typeof scope !== 'string' || !/^lab-[a-z0-9-]{1,64}$/.test(scope)) throw Error('Invalid migration lab scope')
}
export function captureLegacy() {
  const projection = localStorage.getItem(key), names=[]
  for (let i=0,n=localStorage.length;i<n;i++) {
    const name=localStorage.key(i)
    if (name?.startsWith(prefix)) names.push(name)
  }
  const rows=names.map(name=>{
    const raw=localStorage.getItem(name)
    if (raw===null) throw Error('Legacy source changed while capturing')
    return {name,raw}
  })
  return {projection,rows}
}
const same = (left,right) => left.projection===right.projection && left.rows.length===right.rows.length &&
  left.rows.every((row,i)=>row.name===right.rows[i].name && row.raw===right.rows[i].raw)
/** localStorage key enumeration can change after reopening a document.
 * Exact source order remains evidence in the frozen snapshot. Accept a
 * reordered observation ONLY if all names/raw bytes match and every row
 * has a unique matching ID, safe integer clock, and a strict canonical
 * (clock, localeCompare ID) order. Equal clocks with distinguishable IDs
 * are fine; collation-equal ties, aliases, duplicates and malformed
 * envelopes retain exact observed-order matching. Not a cutover lock. */
export function sameLegacySource(left,right) {
  if(same(left,right))return true
  if(left.projection!==right.projection||left.rows.length!==right.rows.length)return false
  const current=new Map(right.rows.map(row=>[row.name,row.raw]))
  if(current.size!==right.rows.length)return false
  const names=new Set(),ids=new Set(),ordered=[]
  for(const row of left.rows){
    if(names.has(row.name)||!current.has(row.name)||current.get(row.name)!==row.raw)return false
    let mutation
    try{mutation=JSON.parse(row.raw)}catch{return false}
    if(!mutation||mutation.version!==1||typeof mutation.id!=='string'||!mutation.id||
      row.name!==prefix+mutation.id||!Number.isSafeInteger(mutation.clock)||
      !Array.isArray(mutation.changes)||ids.has(mutation.id))return false
    // Invalid change shapes are evidence-only; do not infer order independence.
    for(const change of mutation.changes){
      if(!change||!Array.isArray(change.path)||!change.path.every(key=>typeof key==='string')||
        !['set','remove','members','attempts'].includes(change.kind))return false
      if(change.kind==='set'&&!Object.hasOwn(change,'value'))return false
      if(change.kind==='remove'&&!change.path.length)return false
      if(change.kind==='members'&&(!Array.isArray(change.add)||!Array.isArray(change.remove)))return false
      if(change.kind==='attempts'){
        if(change.path[0]!=='readingAttempts'||change.path.length!==2||
          !Array.isArray(change.before)||!Array.isArray(change.add))return false
        for(const item of [...change.before,...change.add])if(!item||typeof item!=='object'||Array.isArray(item)||
          !Number.isInteger(item.answer)||item.answer<0||item.answer>3||
          !(item.at===null||typeof item.at==='string'&&Number.isFinite(Date.parse(item.at))))return false
      }
    }
    names.add(row.name);ids.add(mutation.id);ordered.push({id:mutation.id,clock:mutation.clock})
  }
  ordered.sort((a,b)=>a.clock-b.clock||a.id.localeCompare(b.id))
  return ordered.every((row,i)=>i===0||(ordered[i-1].clock-row.clock||ordered[i-1].id.localeCompare(row.id))<0)
}
export function captureStableLegacy() {
  const first=captureLegacy(), second=captureLegacy()
  if(!sameLegacySource(first,second)) throw Error('Legacy source changed while capturing')
  return second
}
async function describe(snapshot) {
  if(!snapshot || (snapshot.projection!==null && typeof snapshot.projection!=='string') ||
     !Array.isArray(snapshot.rows) || snapshot.rows.length>100000) throw Error('Invalid frozen legacy snapshot')
  const names=new Set()
  let units=snapshot.projection?.length??0
  for(const row of snapshot.rows) {
    if(!row || typeof row.name!=='string' || !row.name.startsWith(prefix) || names.has(row.name) || typeof row.raw!=='string')
      throw Error('Invalid legacy row identity')
    names.add(row.name);units+=row.name.length+row.raw.length
    if(units>32*1024*1024) throw Error('Lab snapshot exceeds safety budget')
  }
  // Length-delimited JSON preserves the exact raw projection, row names,
  // payload bytes (UTF-16 strings), and order including malformed rows.
  // Hash JSON serialization; lone surrogates are escaped by JSON.stringify.
  const serialized=JSON.stringify({projection:snapshot.projection,rows:snapshot.rows.map(({name,raw})=>({name,raw}))})
  const bytes=new TextEncoder().encode(serialized)
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
  return {digest,count:snapshot.rows.length,projection:snapshot.projection}
}
export function openMigrationLab() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(dbName,1)
    let blocked=false
    request.onupgradeneeded=()=>{
      const db=request.result
      db.createObjectStore('manifests',{keyPath:'scope'})
      db.createObjectStore('rows',{keyPath:['scope','index']})
    }
    request.onerror=()=>reject(request.error??Error('Migration lab open failed'))
    request.onblocked=()=>{blocked=true;reject(Error('Migration lab open blocked'))}
    request.onsuccess=()=>{
      const db=request.result
      if(blocked){db.close();return}
      db.onversionchange=()=>db.close()
      resolve({close:()=>db.close(),start:(scope,snapshot)=>start(db,scope,snapshot),
        copyNext:(scope,snapshot,limit,options)=>copyNext(db,scope,snapshot,limit,options),
        verify:(scope,snapshot)=>verify(db,scope,snapshot),
        inspect:scope=>inspect(db,scope)})
    }
  })
}
function writeTransaction(db) {
  try { return db.transaction(['manifests','rows'],'readwrite',{durability:'strict'}) }
  catch(error) {
    if(!(error instanceof TypeError)&&error?.name!=='NotSupportedError')throw error
    return db.transaction(['manifests','rows'],'readwrite')
  }
}
function transact(tx, work) {
  return new Promise((resolve,reject)=>{
    let result, failure
    const done=value=>{result=value}
    const fail=error=>{failure=error;try{tx.abort()}catch{}}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing migration transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Migration transaction aborted'))
    try{work(done,fail)}catch(error){fail(error)}
  })
}
function check(manifest, descriptor) {
  if(!manifest || manifest.digest!==descriptor.digest || manifest.count!==descriptor.count ||
     manifest.projection!==descriptor.projection || !Number.isSafeInteger(manifest.next) ||
     manifest.next<0 || manifest.next>manifest.count || !['copying','verified'].includes(manifest.state) ||
     (manifest.state==='verified'&&manifest.next!==manifest.count))throw Error('Frozen source or staged manifest mismatch')
}
async function start(db,scope,snapshot) {
  scopeCheck(scope)
  const descriptor=await describe(snapshot)
  const tx=writeTransaction(db), manifests=tx.objectStore('manifests')
  return transact(tx,(done,fail)=>{
    const get=manifests.get(scope)
    get.onsuccess=()=>{
      try{
        if(get.result){check(get.result,descriptor);done(get.result);return}
        const manifest={scope,...descriptor,next:0,state:'copying'}
        manifests.add(manifest);done(manifest)
      }catch(error){fail(error)}
    }
  })
}
async function copyNext(db,scope,snapshot,limit=250,{abortBeforeCommit=false}={}) {
  scopeCheck(scope)
  if(!Number.isSafeInteger(limit)||limit<1||limit>1000)throw Error('Invalid migration batch limit')
  // Copy a detached snapshot before awaiting digest computation. A caller
  // cannot mutate bytes between validation and the transaction.
  const frozen=structuredClone(snapshot)
  const descriptor=await describe(frozen)
  const tx=writeTransaction(db), manifests=tx.objectStore('manifests'), rows=tx.objectStore('rows')
  return transact(tx,(done,fail)=>{
    const get=manifests.get(scope)
    get.onsuccess=()=>{
      try{
        const manifest=get.result
        check(manifest,descriptor)
        if(manifest.state==='verified'||manifest.next===manifest.count){done(manifest);return}
        const end=Math.min(manifest.count,manifest.next+limit)
        for(let index=manifest.next;index<end;index++){
          const {name,raw}=frozen.rows[index]
          rows.add({scope,index,name,raw})
        }
        const next={...manifest,next:end}
        manifests.put(next)
        if(abortBeforeCommit){fail(Error('Injected migration abort'));return}
        done(next)
      }catch(error){fail(error)}
    }
  })
}
async function verify(db,scope,snapshot) {
  scopeCheck(scope)
  const frozen=structuredClone(snapshot), descriptor=await describe(frozen)
  if(!sameLegacySource(captureStableLegacy(),frozen))throw Error('Legacy source changed before verification')
  const tx=writeTransaction(db), manifests=tx.objectStore('manifests'), rows=tx.objectStore('rows')
  return transact(tx,(done,fail)=>{
    const get=manifests.get(scope)
    get.onsuccess=()=>{
      try{
        const manifest=get.result
        check(manifest,descriptor)
        if(manifest.next!==manifest.count)throw Error('Staging incomplete')
        const fetched=rows.getAll(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]))
        fetched.onsuccess=()=>{
          try{
            const staged=fetched.result
            if(staged.length!==manifest.count || staged.some((row,i)=>row.scope!==scope||row.index!==i||
              row.name!==frozen.rows[i].name||row.raw!==frozen.rows[i].raw))throw Error('Staged bytes differ from frozen snapshot')
            if(!sameLegacySource(captureStableLegacy(),frozen))throw Error('Legacy source changed during verification')
            const verified={...manifest,state:'verified'}
            manifests.put(verified);done(verified)
          }catch(error){fail(error)}
        }
      }catch(error){fail(error)}
    }
  })
}
function inspect(db,scope) {
  scopeCheck(scope)
  const tx=db.transaction(['manifests','rows'],'readonly')
  return transact(tx,(done,fail)=>{
    const get=tx.objectStore('manifests').get(scope)
    get.onsuccess=()=>{
      try{
        const fetched=tx.objectStore('rows').getAll(IDBKeyRange.bound([scope,0],[scope,Number.MAX_SAFE_INTEGER]))
        fetched.onsuccess=()=>done({manifest:get.result??null,rows:fetched.result})
      }catch(error){fail(error)}
    }
  })
}
