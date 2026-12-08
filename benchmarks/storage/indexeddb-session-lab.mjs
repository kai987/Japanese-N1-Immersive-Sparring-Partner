// EXPERIMENT ONLY. Independent daily-progress UI session on the disposable
// lab DB. No production activation, legacy reads/writes, or migration.
import { openJournalLab, listenForCommit } from './indexeddb-prototype.mjs'
import { buildCheckpoint, advanceCheckpoint, renderCheckpoint, sealCheckpoint, openCheckpoint } from './incremental-checkpoint.ts'
import { initialProgress, decodeProgress, tokyoDate } from '../../src/lib/progress.ts'
import { SharedStorage } from '../../src/lib/sharedStorage.ts'
import { decodeStorageMutation, storageJournalPrefix } from '../../src/lib/storageMerge.ts'

const errorText = error => error instanceof Error ? error.message : String(error)
const safeKey = key => typeof key === 'string' && !!key && !Object.hasOwn(Object.prototype,key) && key !== 'prototype'

/** Preserve the original recovery decoder for unsupported but valid
 * history. This read-only adapter is never connected to browser storage.
 * Damaged/rejected rows do not authorize new edits in the lab. */
function recoverFull(scope,snapshot,base){
  const values=new Map([['n1-progress',JSON.stringify(base)]])
  const ids=new Set(),revisions=new Set()
  let maximum=0
  if(snapshot.rows.length!==snapshot.count||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0)
    throw Error('Inconsistent complete journal')
  for(const row of snapshot.rows){
    const mutation=decodeStorageMutation(JSON.parse(row.raw))
    if(!mutation||row.scope!==scope||mutation.id!==row.id||mutation.clock!==row.clock||ids.has(row.id)||
       !Number.isSafeInteger(row.revision)||row.revision<1||row.revision>snapshot.revision)
      throw Error('Invalid immutable journal row')
    ids.add(row.id);revisions.add(row.revision)
    maximum=Math.max(maximum,mutation.clock)
    values.set(storageJournalPrefix('n1-progress')+row.id,row.raw)
  }
  if(revisions.size!==snapshot.revision)throw Error('Missing committed revision')
  const keys=[...values.keys()]
  const storage={get length(){return keys.length},key:index=>keys[index]??null,getItem:key=>values.get(key)??null,
    setItem(){throw Error('Read-only full recovery adapter')}}
  const recovered=new SharedStorage('n1-progress',base,decodeProgress,()=>storage).getSnapshot()
  if(recovered.failed||recovered.recovered)throw Error('Journal requires manual recovery review')
  return {progress:recovered.value,maximum}
}

export async function createLabSession(scope,{onState=()=>{},autoRefresh=true}={}){
  const base=structuredClone(initialProgress),db=await openJournalLab()
  let checkpoint=null,initialized=false,closed=false,queue=Promise.resolve(),pending=null,maximum=0,refreshQueued=false
  let stopHints=()=>{},abortNextAppend=false,abortNextCheckpoint=false
  let state={phase:'loading',revision:0,count:0,progress:structuredClone(base),mode:'loading',cache:'none',
    pending:0,error:'',recovery:'',metrics:null}
  const publish=patch=>{
    if(closed)return
    state={...state,...patch,pending:pending?1:0}
    onState(state)
  }
  const protect=event=>{if(pending){event.preventDefault();event.returnValue=true}}
  const setPending=raw=>{
    const prior=!!pending
    pending=raw
    if(prior!==!!raw){
      if(raw)window.addEventListener('beforeunload',protect)
      else window.removeEventListener('beforeunload',protect)
    }
  }
  const serial=action=>{
    const task=queue.then(async()=>{if(!closed)return action()})
    queue=task.catch(()=>{})
    return task
  }
  async function reconcile(){
    let recovery='',mode='unchanged',cache='none',progress,revision,count,readRows=0
    if(!initialized){
      initialized=true
      try{
        const saved=await db.loadCheckpoint(scope)
        if(saved.checkpoint){
          const opened=await openCheckpoint(saved.checkpoint,scope,base)
          if(opened.revision>saved.head.revision||opened.count>saved.head.count)throw Error('Checkpoint ahead of journal')
          checkpoint=opened
          mode='checkpoint'
        }
      }catch(error){checkpoint=null;recovery='checkpoint: '+errorText(error)}
    }
    // On CAS competition retry from the just verified state; never install a
    // stale checkpoint. A bounded retry is enough for this interactive lab.
    for(let pass=0;pass<3;pass++){
      let changed=false
      if(checkpoint){
        try{
          const delta=await db.readSince(scope,checkpoint.revision)
          readRows+=delta.rows.length
          if(delta.rows.length){
            checkpoint=advanceCheckpoint(checkpoint,delta)
            mode=mode==='checkpoint'?'checkpoint-tail':'incremental'
            changed=true
          }else if(delta.count!==checkpoint.count)throw Error('Checkpoint count mismatch')
          progress=renderCheckpoint(checkpoint)
          revision=checkpoint.revision;count=checkpoint.count
          maximum=Math.max(maximum,checkpoint.last?.clock??0)
          cache='valid'
        }catch(error){
          recovery='incremental: '+errorText(error)
          checkpoint=null
        }
      }
      if(!checkpoint){
        const all=await db.readSince(scope,0)
        readRows+=all.rows.length
        // Full canonical recovery verifies row envelopes and actual schema.
        // Even a structurally valid checkpoint builder is not the sole
        // authority on cold/rebuild; compare to production recovery below.
        const full=recoverFull(scope,all,base)
        maximum=Math.max(maximum,full.maximum)
        revision=all.revision;count=all.count;progress=full.progress
        try{
          const built=buildCheckpoint(scope,base,all)
          const rendered=renderCheckpoint(built)
          // Compare stable semantics, including array order. The ordinary
          // projection's object property order is not meaningful.
          const canonical=object=>JSON.stringify(object,(_key,value)=>
            value&&typeof value==='object'&&!Array.isArray(value)
              ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value)
          if(canonical(rendered)!==canonical(progress))throw Error('Checkpoint/full recovery mismatch')
          checkpoint=built
          changed=true
          mode=recovery?'full-rebuild':'full'
        }catch(error){
          // Unsupported operations remain fully recoverable but do not
          // produce a new incremental checkpoint.
          checkpoint=null
          mode='full-fallback';cache='unsupported'
          recovery=errorText(error)
        }
      }
      if(changed&&checkpoint){
        try{
          const envelope=await sealCheckpoint(checkpoint)
          const abort=abortNextCheckpoint;abortNextCheckpoint=false
          const saved=await db.saveCheckpoint(envelope,{abortBeforeCommit:abort})
          cache=saved?'saved':'stale'
          if(!saved&&pass<2)continue
        }catch(error){cache='write-failed';recovery='checkpoint write: '+errorText(error)}
      }
      break
    }
    return {revision,count,progress,mode,cache,recovery,readRows}
  }
  async function refreshNow(){
    const start=performance.now()
    try{
      const result=await reconcile()
      const {readRows,...next}=result
      publish({...next,phase:pending?'write-failed':'ready',error:pending?state.error:'',
        metrics:{kind:'refresh',elapsedMs:performance.now()-start,readRows}})
    }catch(error){
      publish({phase:pending?'write-failed':'read-failed',error:errorText(error)})
    }
    return state
  }
  const refresh=()=>serial(refreshNow)
  const hint=()=>{
    if(closed||refreshQueued)return
    refreshQueued=true
    void serial(async()=>{refreshQueued=false;await refreshNow()}).catch(()=>{})
  }
  async function flush(){
    if(!pending)return refreshNow()
    const start=performance.now(),raw=pending
    publish({phase:'saving',error:''})
    let appendMs
    try{
      const t=performance.now(),abort=abortNextAppend;abortNextAppend=false
      const commit=await db.append(scope,[raw],{abortBeforeCommit:abort})
      appendMs=performance.now()-t
      maximum=Math.max(maximum,JSON.parse(raw).clock)
      setPending(null)
      // The transaction has committed even if reading or saving the
      // derived checkpoint fails afterward. Never retry under a new ID.
      try{
        const result=await reconcile(),{readRows,...next}=result
        if(result.revision<commit.revision||result.count<commit.count)throw Error('Committed operation not visible yet')
        publish({...next,phase:'ready',error:'',metrics:{kind:'write',appendMs,elapsedMs:performance.now()-start,readRows}})
      }catch(error){
        publish({phase:'read-failed',error:'Write committed; refresh required: '+errorText(error),
          metrics:{kind:'committed-refresh-failed',appendMs,elapsedMs:performance.now()-start}})
      }
    }catch(error){
      // The identical raw payload remains retryable, including ambiguous
      // acknowledgement failure. The adapter deduplicates it by ID.
      publish({phase:'write-failed',error:errorText(error),
        metrics:{kind:'write-failed',elapsedMs:performance.now()-start}})
    }
    return state
  }
  function submit(intent){
    return serial(async()=>{
      if(state.phase!=='ready'||pending)throw Error('Refresh or retry before editing')
      let changes
      if(intent.kind==='mark'&&safeKey(intent.key)&&['new','review','mastered'].includes(intent.value)){
        changes=[{path:['vocab',intent.key],kind:'set',value:intent.value}]
      }else if(intent.kind==='answer'&&safeKey(intent.key)&&Number.isInteger(intent.answer)&&intent.answer>=0&&intent.answer<4){
        const at=intent.at??new Date().toISOString()
        if(typeof at!=='string'||!Number.isFinite(Date.parse(at)))throw Error('Invalid answer timestamp')
        changes=[{path:['readingAnswers',intent.key],kind:'set',value:intent.answer},
          {path:['readingAttempts',intent.key],kind:'attempts',before:structuredClone(state.progress.readingAttempts[intent.key]??[]),add:[{answer:intent.answer,at}]}]
      }else if(intent.kind==='date'){
        changes=[{path:['studyDates'],kind:'members',add:[tokyoDate()],remove:[]}]
      }else throw Error('Unsupported lab intent')
      const clock=Math.max(Date.now()*1000,maximum+1)
      if(!Number.isSafeInteger(clock))throw Error('Journal clock exhausted')
      const mutation={version:1,id:'ui-'+crypto.randomUUID(),clock,changes}
      setPending(JSON.stringify(mutation))
      return flush()
    })
  }
  if(autoRefresh){
    try{stopHints=listenForCommit(scope,hint)}catch{}
    window.addEventListener('focus',hint)
    document.addEventListener('visibilitychange',hint)
  }
  await refresh()
  return {getState:()=>state,submit,refresh,retry:()=>serial(flush),
    // Test-only fault injection. The real adapter aborts the transactions.
    failNextAppend:()=>{abortNextAppend=true},failNextCheckpoint:()=>{abortNextCheckpoint=true},
    close(){
      if(closed)return
      closed=true;stopHints()
      window.removeEventListener('focus',hint);document.removeEventListener('visibilitychange',hint)
      window.removeEventListener('beforeunload',protect)
      db.close()
    }}
}
