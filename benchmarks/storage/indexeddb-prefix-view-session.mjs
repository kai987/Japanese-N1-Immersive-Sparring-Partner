// EXPERIMENT ONLY. An answer-only learning session on the disposable
// prefix DB. Never imported by the production React app.
import { openPrefixLab } from './indexeddb-prefix-transactions.mjs'
import { PrefixReader } from './prefix-reader.ts'
import { initialProgress } from '../../src/lib/progress.ts'

const validQuestion=q=>typeof q==='string'&&!!q&&q.length<=512&&!Object.hasOwn(Object.prototype,q)&&q!=='prototype'
const validAnswer=a=>Number.isInteger(a)&&a>=0&&a<4
const validTime=t=>t===null||typeof t==='string'&&Number.isFinite(Date.parse(t))
const message=error=>error instanceof Error?error.message:String(error)
const exactHistory=(a,b)=>a.length===b.length&&a.every((value,i)=>value.answer===b[i].answer&&value.at===b[i].at)

export async function createPrefixSession(scope,{onState=()=>{},autoRefresh=true}={}){
  const reader=new PrefixReader(scope),db=await openPrefixLab()
  let queue=Promise.resolve(),closed=false,reserved=false,pending=null,maximum=0,refreshQueued=false
  let abortAppend=false,loseAck=false,failRead=false,channel=null
  const active=new Map(),candidates=new Map()
  let state={phase:'loading',revision:0,count:0,nodeCount:0,pending:0,error:'',
    mode:'loading',progress:structuredClone(initialProgress),metrics:null}
  const summary=()=>{const {progress,...rest}=state;return structuredClone(rest)}
  const publish=patch=>{
    if(closed)return
    active.clear()
    state={...state,...patch,pending:pending?1:0}
    onState(summary())
  }
  const protect=event=>{if(pending){event.preventDefault();event.returnValue=true}}
  const setPending=next=>{
    const old=!!pending;pending=next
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
    const start=performance.now(),delta=await db.readSince(scope,reader.stats().revision)
    reader.accept(delta)
    for(const row of delta.rows)maximum=Math.max(maximum,row.clock)
    const accepted=performance.now()
    const head=reader.stats()
    // Full direct replay is the default after the measured checkpoint
    // clone+render regression. A warm unchanged view avoids any replay.
    // A previously failed projection must be reconstructed even with
    // an empty transport delta.
    const changed=state.mode==='loading'||head.revision!==state.revision||
      head.count!==state.count||head.nodeCount!==state.nodeCount
    const progress=changed?reader.replayDirect(initialProgress).progress:state.progress
    return {...head,progress,mode:changed?'direct':'unchanged',
      metrics:{readRows:delta.rows.length,readNodes:delta.nodes.length,
        transportAndAcceptMs:accepted-start,replayMs:performance.now()-accepted}}
  }
  async function refreshNow(){
    try{
      const next=await reconcile()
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
    const candidate=candidates.get(question)
    if(candidate){
      try{
        if(exactHistory(reader.history(candidate),history)){before=candidate;beforeMode='verified-token'}
        else candidates.delete(question)
      }catch{candidates.delete(question)}
    }
    const view=Object.freeze({scope,question,revision:state.revision,count:state.count,nodeCount:state.nodeCount,
      attemptCount:history.length,answer:state.progress.readingAnswers[question]??null,beforeMode})
    active.set(question,{view,before})
    return view
  }
  async function flush(){
    if(!pending)return refreshNow()
    const input=pending,started=performance.now()
    publish({phase:'saving',error:''})
    let commit,appendMs
    try{
      const t=performance.now(),abort=abortAppend;abortAppend=false
      commit=await db.appendSequence(scope,input.question,input.before,[input.answer],{abortBeforeCommit:abort})
      appendMs=performance.now()-t
      emit()
      if(loseAck){loseAck=false;throw Error('Injected acknowledgement loss after commit')}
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
      if(next.revision<commit.revision||next.count<commit.count||next.nodeCount<commit.nodeCount)
        throw Error('Committed answer not visible yet')
      publish({...next,phase:'ready',error:'',metrics:{...next.metrics,appendMs,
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
    const captured={question:view.question,before:structuredClone(registered.before),
      beforeMode:view.beforeMode,observedRevision:view.revision,answer,at}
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
  try{
    channel=new BroadcastChannel('n1-prefix-view-lab-v1')
    if(autoRefresh)channel.onmessage=event=>{if(event.data?.scope===scope)hint()}
  }catch{}
  if(autoRefresh){
    window.addEventListener('focus',hint)
    document.addEventListener('visibilitychange',hint)
  }
  return {summary,getState:()=>structuredClone(state),viewFor,submit,refresh,retry,
    // Only available in the isolated test module.
    failNextAppend:()=>{abortAppend=true},loseNextAcknowledgement:()=>{loseAck=true},
    failNextRead:()=>{failRead=true},
    pendingReceipt:()=>pending?structuredClone(pending):null,
    close(){
      if(closed)return
      closed=true;active.clear();candidates.clear();channel?.close()
      window.removeEventListener('focus',hint);document.removeEventListener('visibilitychange',hint)
      window.removeEventListener('beforeunload',protect);db.close()
    }}
}
