// EXPERIMENT ONLY. An answer-only learning session on the disposable
// prefix DB. Never imported by the production React app.
import { openPrefixLab } from './indexeddb-prefix-transactions.mjs'
import { PrefixReader } from './prefix-reader.ts'
import { initialProgress } from '../../src/lib/progress.ts'

const validQuestion=q=>typeof q==='string'&&!!q&&q.length<=512&&!Object.hasOwn(Object.prototype,q)&&q!=='prototype'
const validAnswer=a=>Number.isInteger(a)&&a>=0&&a<4
const validTime=t=>t===null||typeof t==='string'&&Number.isFinite(Date.parse(t))
const message=error=>error instanceof Error?error.message:String(error)

export async function createPrefixSession(scope,{onState=()=>{},autoRefresh=true,coldBudget=2048,durable=false}={}){
  let reader=new PrefixReader(scope),coldLoaded=false
  const db=await openPrefixLab()
  let outbox=null
  try{
    if(durable){const module=await import('./indexeddb-prefix-outbox.mjs');outbox=await module.openPrefixOutbox()}
  }catch(error){db.close();throw error}
  let staged=false,recoverable=[],abortStage=false,abortCleanup=false
  let queue=Promise.resolve(),closed=false,reserved=false,pending=null,maximum=0,refreshQueued=false
  let abortAppend=false,loseAck=false,failRead=false,channel=null
  const active=new Map(),candidates=new Map()
  let state={phase:'loading',revision:0,count:0,nodeCount:0,pending:0,error:'',
    mode:'loading',progress:structuredClone(initialProgress),metrics:null,recoverable:[],durability:'none'}
  const summary=()=>{const {progress,...rest}=state;return structuredClone(rest)}
  const publish=patch=>{
    if(closed)return
    active.clear()
    state={...state,...patch,pending:pending?1:0,recoverable:recoverable.filter(item=>item.id!==pending?.answer.id),
      durability:pending?(staged?'staged':'memory'):'none'}
    onState(summary())
  }
  const protect=event=>{if(pending){event.preventDefault();event.returnValue=true}}
  const setPending=next=>{
    const old=!!pending;pending=next
    staged=false
    if(old!==!!next){
      if(next)window.addEventListener('beforeunload',protect)
      else window.removeEventListener('beforeunload',protect)
    }
  }
  const serial=work=>{
    const task=queue.then(()=>{if(closed)throw Error('Prefix session closed');return work()})
    queue=task.catch(()=>{})
    return task
  }
  const emit=()=>{try{channel?.postMessage({scope})}catch{}}
  async function reconcile(){
    if(failRead){failRead=false;throw Error('Injected prefix read failure')}
    const start=performance.now()
    let readRows=0,readNodes=0,readPages=0,largestPageRecords=0,oversizedPages=0,maxValidationMs=0
    if(!coldLoaded){
      const pinned=await db.readHead(scope),staged=new PrefixReader(scope)
      let stagedMaximum=0
      while(staged.stats().revision<pinned.revision){
        if(closed)throw Error('Prefix session closed during recovery')
        const prior=staged.stats(),page=await db.readWindow(scope,prior.revision,pinned,coldBudget)
        if(!Number.isSafeInteger(page.through)||page.through<=prior.revision||page.through>pinned.revision)
          throw Error('Invalid pinned prefix window boundary')
        const count=prior.count+page.rows.length,nodeCount=prior.nodeCount+page.nodes.length
        if(count>pinned.count||nodeCount>pinned.nodeCount)throw Error('Prefix window exceeds pinned head')
        const t=performance.now()
        staged.accept({scope,revision:page.through,count,nodeCount,nodes:page.nodes,rows:page.rows})
        for(const row of page.rows)stagedMaximum=Math.max(stagedMaximum,row.clock)
        maxValidationMs=Math.max(maxValidationMs,performance.now()-t)
        readRows+=page.rows.length;readNodes+=page.nodes.length;readPages++
        largestPageRecords=Math.max(largestPageRecords,page.rows.length+page.nodes.length)
        if(page.oversized)oversizedPages++
        // Yield OUTSIDE the completed readonly transaction. No partial
        // projection is published, even if a peer appends during recovery.
        if(page.through<pinned.revision)await new Promise(resolve=>setTimeout(resolve,0))
      }
      const verified=staged.stats()
      if(closed||verified.revision!==pinned.revision||verified.count!==pinned.count||verified.nodeCount!==pinned.nodeCount)
        throw Error('Incomplete pinned prefix recovery')
      reader=staged;maximum=stagedMaximum;coldLoaded=true
    }else{
      const delta=await db.readSince(scope,reader.stats().revision),t=performance.now()
      reader.accept(delta)
      for(const row of delta.rows)maximum=Math.max(maximum,row.clock)
      maxValidationMs=performance.now()-t
      readRows=delta.rows.length;readNodes=delta.nodes.length;readPages=readRows||readNodes?1:0
      largestPageRecords=readRows+readNodes
    }
    const accepted=performance.now()
    const head=reader.stats()
    // The reader owns a frozen projection. Only a proven safe
    // single-row append uses the warm tail path; everything else
    // reconstructs via the authoritative direct replay.
    const {progress,mode}=reader.replayAdaptive()
    return {...head,progress,mode,
      metrics:{readRows,readNodes,readPages,largestPageRecords,oversizedPages,maxValidationMs,
        transportAndAcceptMs:accepted-start,replayMs:performance.now()-accepted}}
  }
  async function refreshRecovery(){if(outbox)recoverable=await outbox.list(scope)}
  async function refreshNow(){
    try{
      const next=await reconcile()
      await refreshRecovery()
      publish({...next,phase:pending?'write-failed':'ready',error:pending?state.error:''})
    }catch(error){publish({phase:pending?'write-failed':'read-failed',error:message(error)})}
    return summary()
  }
  const refresh=()=>serial(refreshNow)
  const hint=()=>{
    if(closed||refreshQueued)return
    refreshQueued=true
    void serial(async()=>{refreshQueued=false;await refreshNow()}).catch(()=>{})
  }
  // A view is an opaque, session-owned identity tied to a rendered
  // committed projection. Only metadata is public, never its before list
  // or the authority to select an arbitrary persistent prefix reference.
  function viewFor(question){
    if(closed||state.phase!=='ready'||pending||!validQuestion(question))throw Error('No ready question view')
    const history=state.progress.readingAttempts[question]??[]
    let before=history,beforeMode='explicit'
    // Reuse a committed receipt after reload when its exact ancestry
    // matches the merged view. Never assume a receipt is authoritative.
    // Durable mode stores the explicit observed sequence, so avoid a
    // redundant token scan and report the actual submission path.
    const local=outbox?undefined:candidates.get(question)
    const recent=outbox?undefined:reader.recentToken(question)
    for(const candidate of [local,local?.ref===recent?.ref?undefined:recent]){
      if(!candidate)continue
      try{
        if(reader.matchesHistory(candidate,history)){
          before=candidate;beforeMode='verified-token';break
        }
      }catch{}
    }
    if(beforeMode==='explicit')candidates.delete(question)
    const view=Object.freeze({scope,question,revision:state.revision,count:state.count,nodeCount:state.nodeCount,
      attemptCount:history.length,answer:state.progress.readingAnswers[question]??null,beforeMode})
    active.set(question,{view,before,history})
    return view
  }
  async function flush(){
    if(!pending)return refreshNow()
    const input=pending,started=performance.now()
    publish({phase:'saving',error:''})
    let commit,appendMs,cleanupPending=false
    try{
      const t=performance.now()
      if(outbox){
        const abort=abortStage;abortStage=false
        await outbox.stage(scope,input,{abortBeforeCommit:abort})
        staged=true
        publish({phase:'saving'})
        const options={abortAppend,loseAck,abortCleanup}
        abortAppend=false;loseAck=false;abortCleanup=false
        const result=await outbox.deliver(scope,input.answer.id,options)
        if(result.status!=='committed')throw Error('Durable intent not found; retry original ID')
        commit=result.commit;cleanupPending=result.cleanupPending
      }else{
        const abort=abortAppend;abortAppend=false
        commit=await db.appendSequence(scope,input.question,input.before,[input.answer],{abortBeforeCommit:abort})
        if(loseAck){loseAck=false;emit();throw Error('Injected acknowledgement loss after commit')}
      }
      appendMs=performance.now()-t
      emit()
    }catch(error){
      // Retry retains the exact original question, before view, ID,
      // clock and answer. Never recapture a newer displayed history.
      publish({phase:'write-failed',error:message(error),metrics:{elapsedMs:performance.now()-started}})
      return summary()
    }
    setPending(null)
    candidates.set(input.question,commit.view)
    try{
      const next=await reconcile()
      await refreshRecovery()
      if(next.revision<commit.revision||next.count<commit.count||next.nodeCount<commit.nodeCount)
        throw Error('Committed answer not visible yet')
      publish({...next,phase:'ready',error:cleanupPending?'Answer committed; durable cleanup pending':'',metrics:{...next.metrics,appendMs,cleanupPending,
        elapsedMs:performance.now()-started,added:commit.added,beforeMode:input.beforeMode,
        observedRevision:input.observedRevision}})
    }catch(error){
      // Acknowledged commit is durable; do not offer an answer retry
      // merely because projection refresh failed.
      publish({phase:'read-failed',error:'Answer committed; refresh required: '+message(error),
        metrics:{appendMs,elapsedMs:performance.now()-started}})
    }
    return summary()
  }
  function submit(view,answer,at=new Date().toISOString()){
    const registered=active.get(view?.question)
    if(closed||reserved||pending||state.phase!=='ready'||!registered||registered.view!==view||
      !validAnswer(answer)||!validTime(at))return Promise.reject(Error('Invalid or stale rendered question view'))
    // Capture synchronously at the user event, BEFORE entering the async
    // queue. A refresh already queued may update the UI before the write;
    // that must not rewrite this answer's observed before history.
    const captured={question:view.question,before:structuredClone(outbox?registered.history:registered.before),
      beforeMode:outbox?'explicit':view.beforeMode,observedRevision:view.revision,answer,at}
    reserved=true
    return serial(async()=>{
      if(state.phase!=='ready'||pending)throw Error('Refresh or retry before editing')
      const clock=Math.max(Date.now()*1000,maximum+1)
      if(!Number.isSafeInteger(clock))throw Error('Answer clock exhausted')
      const input={question:captured.question,before:captured.before,beforeMode:captured.beforeMode,
        observedRevision:captured.observedRevision,
        answer:{id:'prefix-ui-'+crypto.randomUUID(),clock,answer:captured.answer,at:captured.at}}
      setPending(input)
      return flush()
    }).finally(()=>{reserved=false})
  }
  function retry(){
    if(closed||reserved||!pending)return Promise.reject(Error('No pending answer to retry'))
    reserved=true
    return serial(flush).finally(()=>{reserved=false})
  }
  function recover(id){
    if(!outbox||closed||reserved||pending||state.phase!=='ready'||!recoverable.some(item=>item.id===id))
      return Promise.reject(Error('No selected durable answer to recover'))
    reserved=true
    return serial(async()=>{
      if(pending||state.phase!=='ready')throw Error('Refresh before recovering')
      const input=await outbox.read(scope,id)
      if(!input)return refreshNow() // another tab completed it; verify journal
      setPending(input);staged=true
      return flush()
    }).finally(()=>{reserved=false})
  }
  try{
    channel=new BroadcastChannel('n1-prefix-view-lab-v1')
    if(autoRefresh)channel.onmessage=event=>{if(event.data?.scope===scope)hint()}
  }catch{}
  const visibleHint=()=>{if(document.visibilityState==='visible')hint()}
  if(autoRefresh){
    window.addEventListener('focus',hint)
    document.addEventListener('visibilitychange',visibleHint)
  }
  return {summary,getState:()=>structuredClone(state),viewFor,submit,refresh,retry,recover,
    // Only available in the isolated test module.
    failNextAppend:()=>{abortAppend=true},loseNextAcknowledgement:()=>{loseAck=true},
    failNextRead:()=>{failRead=true},
    failNextStage:()=>{abortStage=true},failNextCleanup:()=>{abortCleanup=true},
    pendingReceipt:()=>pending?structuredClone(pending):null,
    close(){
      if(closed)return
      closed=true;active.clear();candidates.clear();channel?.close()
      window.removeEventListener('focus',hint);document.removeEventListener('visibilitychange',visibleHint)
      window.removeEventListener('beforeunload',protect);outbox?.close();db.close()
    }}
}
