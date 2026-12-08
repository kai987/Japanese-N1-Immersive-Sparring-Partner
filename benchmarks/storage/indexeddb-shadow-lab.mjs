// EXPERIMENT ONLY. A one-way, append-only shadow of the legacy source.
// localStorage remains authoritative. There is deliberately NO activation,
// writer routing, dual-write acknowledgement or legacy deletion API here.
import { captureStableLegacy, sameLegacySource } from './migration.mjs'

const name='n1-indexeddb-shadow-lab-v1'
const prefix='n1-record-journal-v1:n1-progress:'
const lockName='n1-legacy-lab-writer-v1'
const scopeCheck=scope=>{
  if(typeof scope!=='string'||!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid shadow scope')
}
const integer=value=>Number.isSafeInteger(value)&&value>=0
const same=(a,b)=>a.projection===b.projection&&a.rows.length===b.rows.length&&
  a.rows.every((row,i)=>row.name===b.rows[i].name&&row.raw===b.rows[i].raw)
const empty=()=>({projection:null,rows:[]})

/** The lab copies exactly the raw source; this is envelope/identity
 * validation, NOT full schema validation or semantic migration approval.
 * A malformed row or conflicting/aliased ID blocks the shadow. The
 * original bytes remain untouched in the source. */
function validate(source){
  if(!source||(source.projection!==null&&typeof source.projection!=='string')||
    !Array.isArray(source.rows)||source.rows.length>100000)throw Error('Invalid shadow snapshot')
  const names=new Set(),ids=new Set()
  let units=source.projection?.length??0
  for(const row of source.rows){
    if(!row||typeof row.name!=='string'||!row.name.startsWith(prefix)||
      names.has(row.name)||typeof row.raw!=='string')throw Error('Invalid shadow row identity')
    let value
    try{value=JSON.parse(row.raw)}catch{throw Error('Malformed legacy journal; preserve source for review')}
    if(!value||value.version!==1||typeof value.id!=='string'||!value.id||
       !Number.isSafeInteger(value.clock)||!Array.isArray(value.changes))
      throw Error('Malformed legacy journal envelope')
    if(ids.has(value.id)||row.name!==prefix+value.id)throw Error('Conflicting or aliased legacy ID; preserve source for review')
    names.add(row.name);ids.add(value.id)
    units+=row.name.length+row.raw.length
    if(units>32*1024*1024)throw Error('Shadow snapshot exceeds lab budget')
  }
  return units
}
async function fingerprint(source){
  validate(source)
  const serialized=JSON.stringify({projection:source.projection,rows:source.rows.map(({name,raw})=>({name,raw}))})
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized))),
    v=>v.toString(16).padStart(2,'0')).join('')
}

/** Source enumeration order is not specified across engines. Preserve
 * the observed order explicitly, even when newly appended names cause
 * the browser to enumerate existing keys differently. Existing names
 * and exact bytes must survive unchanged; missing/rewritten rows block. */
function additions(previous,next){
  const current=new Map(next.rows.map(row=>[row.name,row.raw]))
  const seen=new Set()
  for(const row of previous.rows){
    if(!current.has(row.name))throw Error('Legacy journal deletion requires recovery review')
    if(current.get(row.name)!==row.raw)throw Error('Legacy journal rewrite requires recovery review')
    seen.add(row.name)
  }
  return next.rows.filter(row=>!seen.has(row.name))
}
function writeTransaction(db){
  try{return db.transaction(['heads','rows'],'readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&error?.name!=='NotSupportedError')throw error
    return db.transaction(['heads','rows'],'readwrite')
  }
}
function transact(tx,work){
  return new Promise((resolve,reject)=>{
    let result,failure
    const done=value=>{result=value}
    const fail=error=>{failure=error;try{tx.abort()}catch{}}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing shadow transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Shadow transaction aborted'))
    try{work(done,fail)}catch(error){fail(error)}
  })
}
export function openShadowLab(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1)
    let blocked=false
    request.onupgradeneeded=()=>{
      const db=request.result
      db.createObjectStore('heads',{keyPath:'scope'})
      db.createObjectStore('rows',{keyPath:['scope','name']})
    }
    request.onerror=()=>reject(request.error??Error('Shadow lab open failed'))
    request.onblocked=()=>{blocked=true;reject(Error('Shadow lab open blocked'))}
    request.onsuccess=()=>{
      const db=request.result
      if(blocked){db.close();return}
      db.onversionchange=()=>db.close()
      resolve({close:()=>db.close(),prepare:scope=>prepare(db,scope),
        commit:(plan,options)=>commit(db,plan,options),
        inspect:scope=>inspect(db,scope),
        audit:scope=>audit(db,scope),
        catchUpCooperatively:scope=>withLegacyWriteLock(async()=>commit(db,await prepare(db,scope)))})
    }
  })
}
const bounds=scope=>IDBKeyRange.bound([scope],[scope,[]],false,true)
async function inspect(db,scope){
  scopeCheck(scope)
  const tx=db.transaction(['heads','rows'],'readonly')
  const captured=await transact(tx,(done,fail)=>{
    const h=tx.objectStore('heads').get(scope),r=tx.objectStore('rows').getAll(bounds(scope))
    let pending=2
    const finish=()=>{if(--pending===0)done({head:h.result??null,rows:r.result})}
    h.onsuccess=finish;r.onsuccess=finish
  })
  const head=captured.head
  if(head===null){
    if(captured.rows.length)throw Error('Shadow rows exist without a head')
    return {head:null,source:empty()}
  }
  if(head.scope!==scope||head.state!=='shadow'||!integer(head.revision)||head.revision===0||
    !integer(head.count)||!Array.isArray(head.order)||head.order.length!==head.count||
    captured.rows.length!==head.count||typeof head.digest!=='string')throw Error('Invalid shadow head')
  const byName=new Map(captured.rows.map(row=>[row.name,row]))
  if(byName.size!==head.count)throw Error('Duplicate shadow rows')
  const source={projection:head.projection,rows:head.order.map(name=>{
    const row=byName.get(name)
    if(!row||row.scope!==scope||typeof row.raw!=='string')throw Error('Missing shadow row')
    return {name,raw:row.raw}
  })}
  if(await fingerprint(source)!==head.digest)throw Error('Shadow snapshot checksum mismatch')
  return {head,source}
}
async function prepare(db,scope){
  scopeCheck(scope)
  const source=captureStableLegacy()
  validate(source)
  const previous=await inspect(db,scope)
  additions(previous.source,source)
  return {scope,source,expectedRevision:previous.head?.revision??0,expectedDigest:previous.head?.digest??null}
}
async function commit(db,plan,{abortBeforeCommit=false}={}){
  const frozen=structuredClone(plan),{scope,source}=frozen
  scopeCheck(scope)
  const previous=await inspect(db,scope)
  if((previous.head?.revision??0)!==frozen.expectedRevision||
    (previous.head?.digest??null)!==frozen.expectedDigest)throw Error('Stale shadow plan')
  const digest=await fingerprint(source)
  const added=additions(previous.source,source)
  if(!sameLegacySource(captureStableLegacy(),source))throw Error('Legacy source changed before shadow commit')
  const changed=!previous.head||!sameLegacySource(previous.source,source)
  const revision=(previous.head?.revision??0)+(changed?1:0)
  if(!integer(revision))throw Error('Shadow revision exhausted')
  const head={scope,state:'shadow',revision,count:source.rows.length,digest,projection:source.projection,order:source.rows.map(row=>row.name)}
  const tx=writeTransaction(db)
  const result=await transact(tx,(done,fail)=>{
    const heads=tx.objectStore('heads'),rows=tx.objectStore('rows')
    const get=heads.get(scope)
    get.onsuccess=()=>{
      try{
        // Compare the full previously verified head inside the write
        // transaction, not a timestamp or a last-writer-wins flag.
        if(JSON.stringify(get.result??null)!==JSON.stringify(previous.head))throw Error('Stale shadow plan')
        if(changed){
          for(const row of added)rows.add({scope,...row})
          heads.put(head)
        }
        if(abortBeforeCommit){fail(Error('Injected shadow abort'));return}
        done({revision,count:source.rows.length,added:added.length,changed,
          projectionChanged:previous.source.projection!==source.projection,
          orderChanged:previous.source.rows.some((row,i)=>source.rows[i]?.name!==row.name)})
      }catch(error){fail(error)}
    }
  })
  // A legacy writer can ignore our lock. Even the post-commit comparison
  // is only a sampled observation, NEVER a cutover authorization.
  let matches=false
  try{matches=sameLegacySource(captureStableLegacy(),source)}catch{}
  return {...result,status:matches?'mirrored-snapshot':'source-advanced',authority:'legacy'}
}
async function audit(db,scope){
  const previous=await inspect(db,scope)
  let matches=false
  try{matches=!!previous.head&&sameLegacySource(captureStableLegacy(),previous.source)}catch{}
  return {revision:previous.head?.revision??0,count:previous.head?.count??0,
    status:matches?'mirrored-snapshot':'source-advanced',authority:'legacy'}
}

/** A cooperative writer and a shadow sync can share a real origin lock.
 * Unsupported locks fail closed. Unmodified legacy writers will ignore
 * this lock, so it cannot authorize a live migration. */
export function withLegacyWriteLock(action){
  if(typeof navigator.locks?.request!=='function')return Promise.reject(Error('Cooperative Web Locks unavailable'))
  return navigator.locks.request(lockName,{mode:'exclusive'},action)
}
