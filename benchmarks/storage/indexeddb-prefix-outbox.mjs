// EXPERIMENT ONLY. Durable outbox for the answer-only prefix lab.
// Separate database: staging and prefix append are distinct transactions.
// The immutable operation ID bridges the gap; never delete before the
// append has acknowledged the exact operation. Not a production outbox.
import { openPrefixLab } from './indexeddb-prefix-transactions.mjs'
const name='n1-prefix-outbox-lab-v1',maxItems=8,maxBytes=8*1024*1024,maxTotal=16*1024*1024
const integer=v=>Number.isSafeInteger(v)&&v>=0
const scopeCheck=scope=>{
  if(typeof scope!=='string'||!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid outbox scope')
}
const safeKey=v=>typeof v==='string'&&!!v&&v.length<=512&&!Object.hasOwn(Object.prototype,v)&&v!=='prototype'
const validId=v=>typeof v==='string'&&!!v&&v.length<=512
const shape=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const attempt=v=>shape(v,['answer','at'])&&Number.isInteger(v.answer)&&v.answer>=0&&v.answer<4&&
  (v.at===null||typeof v.at==='string'&&Number.isFinite(Date.parse(v.at)))
function normalized(scope,input){
  scopeCheck(scope)
  if(!shape(input,['question','before','beforeMode','observedRevision','answer'])||!safeKey(input.question)||
    !integer(input.observedRevision)||input.observedRevision>100000||input.beforeMode!=='explicit'||
    !Array.isArray(input.before)||input.before.length>=100000||!input.before.every(attempt)||
    !shape(input.answer,['id','clock','answer','at'])||!validId(input.answer.id)||!Number.isSafeInteger(input.answer.clock)||
    !attempt({answer:input.answer.answer,at:input.answer.at}))throw Error('Invalid durable answer intent')
  // Store exact observed sequence rather than an unverified numeric ref.
  return {question:input.question,before:input.before.map(a=>({answer:a.answer,at:a.at})),
    beforeMode:'explicit',observedRevision:input.observedRevision,
    answer:{id:input.answer.id,clock:input.answer.clock,answer:input.answer.answer,at:input.answer.at}}
}
async function seal(scope,input){
  const value=normalized(scope,input),id=value.answer.id
  const raw=JSON.stringify({version:1,scope,input:value})
  const bytes=new TextEncoder().encode(raw)
  if(bytes.byteLength>maxBytes)throw Error('Durable answer exceeds outbox budget')
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  return {scope,id,raw,digest,bytes:bytes.byteLength}
}
async function verify(row,scope){
  if(!shape(row,['scope','id','raw','digest','bytes'])||row.scope!==scope||!validId(row.id)||
    typeof row.raw!=='string'||row.raw.length>maxBytes||!integer(row.bytes)||row.bytes>maxBytes||
    typeof row.digest!=='string'||!/^[a-f0-9]{64}$/.test(row.digest))throw Error('Invalid durable outbox record')
  let value
  try{value=JSON.parse(row.raw)}catch{throw Error('Corrupt durable outbox payload')}
  if(!shape(value,['version','scope','input'])||value.version!==1||value.scope!==scope)
    throw Error('Unsupported durable outbox payload')
  const sealed=await seal(scope,value.input)
  if(sealed.id!==row.id||sealed.raw!==row.raw||sealed.digest!==row.digest||sealed.bytes!==row.bytes)
    throw Error('Durable outbox checksum or identity mismatch')
  return value.input
}
const range=scope=>IDBKeyRange.bound([scope],[scope,[]],false,true)
const equal=(a,b)=>!!a&&a.scope===b.scope&&a.id===b.id&&a.raw===b.raw&&a.digest===b.digest&&a.bytes===b.bytes
function rw(db){
  try{return db.transaction('pending','readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&error?.name!=='NotSupportedError')throw error
    return db.transaction('pending','readwrite')
  }
}
function transaction(tx,work){
  return new Promise((resolve,reject)=>{
    let result,failure,stopping=false
    const done=value=>{result=value}
    const fail=error=>{if(stopping)return;stopping=true;failure=error;try{tx.abort()}catch{}}
    const request=(req,success)=>{req.onsuccess=()=>{if(!stopping)try{success(req.result)}catch(error){fail(error)}}}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing outbox transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Outbox transaction aborted'))
    try{work(tx.objectStore('pending'),request,done,fail)}catch(error){fail(error)}
  })
}
async function stage(db,scope,input,{abortBeforeCommit=false}={}){
  const sealed=await seal(scope,structuredClone(input))
  const tx=rw(db)
  return transaction(tx,(store,request,done,fail)=>{
    request(store.get([scope,sealed.id]),old=>{
      if(old!==undefined){
        if(!equal(old,sealed))throw Error('Conflicting durable operation ID')
        done({id:sealed.id,alreadyStaged:true});return
      }
      request(store.getAll(range(scope),maxItems+1),items=>{
        if(items.length>=maxItems||items.some(row=>!integer(row.bytes)||row.bytes>maxBytes)||
          items.reduce((sum,row)=>sum+row.bytes,sealed.bytes)>maxTotal)throw Error('Durable outbox capacity exceeded')
        request(store.add(sealed),()=>{
          if(abortBeforeCommit){fail(Error('Injected outbox staging abort'));return}
          done({id:sealed.id,alreadyStaged:false})
        })
      })
    })
  })
}
async function list(db,scope){
  scopeCheck(scope)
  const rows=await transaction(db.transaction('pending','readonly'),(store,request,done)=>
    request(store.getAll(range(scope),maxItems+1),done))
  if(rows.length>maxItems||rows.some(row=>!integer(row.bytes)||row.bytes>maxBytes)||
    rows.reduce((sum,row)=>sum+row.bytes,0)>maxTotal)throw Error('Invalid durable outbox capacity')
  const result=[]
  for(const row of rows){
    const input=await verify(row,scope)
    result.push({id:row.id,question:input.question,answer:input.answer.answer,clock:input.answer.clock,
      observedRevision:input.observedRevision})
  }
  return result.sort((a,b)=>a.clock-b.clock||a.id.localeCompare(b.id))
}
async function readRecord(db,scope,id){
  scopeCheck(scope)
  if(!validId(id))throw Error('Invalid durable operation ID')
  const row=await transaction(db.transaction('pending','readonly'),(store,request,done)=>
    request(store.get([scope,id]),value=>done(value??null)))
  return row===null?null:{row,input:await verify(row,scope)}
}
async function deliver(db,scope,id,{abortAppend=false,loseAck=false,abortCleanup=false}={}){
  const saved=await readRecord(db,scope,id)
  if(saved===null)return {status:'missing'}
  const {row,input}=saved
  const journal=await openPrefixLab()
  let commit
  try{
    const head=await journal.readHead(scope)
    if(head.revision<input.observedRevision)throw Error('Durable intent source revision is no longer available')
    // Even if another tab delivered this row, the prefix adapter checks
    // the original ID, clock, question and exact before/after transition.
    commit=await journal.appendSequence(scope,input.question,input.before,[input.answer],{abortBeforeCommit:abortAppend})
  }finally{journal.close()}
  if(loseAck)throw Error('Injected acknowledgement loss after durable append')
  // The commit has succeeded. A cleanup failure is distinct from a
  // failed answer write. Retain the durable evidence for an exact retry.
  try{
    await transaction(rw(db),(store,request,done,fail)=>{
      request(store.get([scope,id]),current=>{
        if(current===undefined){done(true);return}
        if(!equal(current,row))throw Error('Durable intent changed before cleanup')
        request(store.delete([scope,id]),()=>{
          if(abortCleanup){fail(Error('Injected outbox cleanup abort'));return}
          done(true)
        })
      })
    })
    return {status:'committed',commit,input,cleanupPending:false}
  }catch(error){
    return {status:'committed',commit,input,cleanupPending:true,cleanupError:String(error)}
  }
}
export async function openPrefixOutbox(){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1)
    let blocked=false
    request.onupgradeneeded=()=>request.result.createObjectStore('pending',{keyPath:['scope','id']})
    request.onblocked=()=>{blocked=true;reject(Error('Prefix outbox open blocked'))}
    request.onerror=()=>reject(request.error??Error('Prefix outbox open failed'))
    request.onsuccess=()=>{
      if(blocked){request.result.close();return}
      request.result.onversionchange=()=>request.result.close()
      resolve(request.result)
    }
  })
  return {close:()=>db.close(),stage:(scope,input,options)=>stage(db,scope,input,options),
    list:scope=>list(db,scope),read:async(scope,id)=>(await readRecord(db,scope,id))?.input??null,deliver:(scope,id,options)=>deliver(db,scope,id,options)}
}
