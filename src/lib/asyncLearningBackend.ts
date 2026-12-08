// Opt-in isolated real-UI adapter. The same learning actions exercise
// the asynchronous compact journal, with durable pending batches.
// Production authority selection is a separate migration protocol.
import {openCompactMixedSession,openProductionCompactSession,type CompactPending} from './compactMixedEngine.ts'
import {CompactMixedJournal,type MixedOperation,type EventReplayStrategy} from './compactMixedJournal.ts'
import {initialProgress} from './progress.ts'
import {initialLiveProgress} from './liveReactions.ts'
import {learningRecordKeys,mergeLearningRecords,validateLearningRecords,type LearningRecords,type ProgressBackup} from './progressBackup.ts'
import {applyStorageMutations,decodeStorageMutation,storageChanges,type StorageMutation} from './storageMerge.ts'
import {eventStorageChanges} from './eventLearningChanges.ts'
import {applyEventOrdinary} from './eventLearningReducer.ts'
import type {LearningBackend,LearningKey,LearningSnapshot,LearningStoreAdapter,LearningUpdate} from '../hooks/learningBackend'
import {captureLearningSource,supportsLearningChange} from '../../benchmarks/storage/learning-cutover-admission.ts'
import {learningAuthorityKey,readAuthorityMarker,writeAuthorityMarker,withAuthorityLock} from './learningAuthority.ts'
import type {ReadingAttempt} from '../types.ts'

type Session=Awaited<ReturnType<typeof openCompactMixedSession>>
type Committed=NonNullable<Awaited<ReturnType<Session['refresh']>>>
type Work={id:string;intents:MixedOperation[];staged:boolean;complete?:()=>void;reject?:(error:unknown)=>void}
type Status={pending:number;memoryOnly:number;phase:'ready'|'saving'|'failed';error:string}
const labScope='lab-real-ui'
const emptyRecords=():LearningRecords=>({'n1-progress':structuredClone(initialProgress),'n1-completed-lessons':{},
  'n1-theme':'light','n1-live-reactions-progress-v1':structuredClone(initialLiveProgress)})
const conflict=(e:unknown)=>e instanceof Error&&/Stale compact engine revision|Compact pending record changed|Stale legacy reconciliation frontier/.test(e.message)
const message=(e:unknown)=>e instanceof Error?e.message:String(e)

export class AsyncLearningBackend implements LearningBackend{
  private committed:LearningRecords
  private visible:LearningRecords
  private queue:Work[]=[]
  private snapshots=new Map<LearningKey,LearningSnapshot<unknown>>()
  private adapters=new Map<LearningKey,LearningStoreAdapter<unknown>>()
  private listeners=new Set<()=>void>()
  private status:Status={pending:0,memoryOnly:0,phase:'ready',error:''}
  private clock:number
  private revision:number
  private running=false
  private closed=false
  private refreshRequested=false
  private channel:BroadcastChannel|null=null
  private productionGeneration:string|null=null
  private replayStrategy:EventReplayStrategy='incremental'
  private protect=(event:BeforeUnloadEvent)=>{
    if(this.queue.some(item=>!item.staged)){event.preventDefault();event.returnValue=true}
  }
  private hint=()=>{
    if(this.closed)return
    this.refreshRequested=true
    if(!this.status.error)void this.flush()
  }
  private onVisible=()=>{if(document.visibilityState==='visible')this.hint()}
  private onLegacyStorage=(event:StorageEvent)=>{
    if(this.productionGeneration&&(event.key===null||event.key===learningAuthorityKey||learningRecordKeys.includes(event.key as LearningKey)||event.key.startsWith('n1-record-journal-v1:')))this.hint()
  }
  private constructor(private session:Session,initial:Committed,productionGeneration:string|null=null,strategy:EventReplayStrategy='incremental'){
    this.productionGeneration=productionGeneration;this.replayStrategy=strategy
    this.committed=initial.records;this.visible=initial.records;this.clock=initial.maxClock;this.revision=initial.head.revision
    for(const key of learningRecordKeys)this.snapshots.set(key,{value:this.visible[key],failed:false,recovered:false})
    try{
      this.channel=new BroadcastChannel(productionGeneration?'n1-compact-production-v1':'n1-compact-real-ui-lab-v1')
      this.channel.onmessage=()=>this.hint()
    }catch{}
    window.addEventListener('focus',this.hint)
    if(productionGeneration)window.addEventListener('storage',this.onLegacyStorage)
    document.addEventListener('visibilitychange',this.onVisible)
    window.addEventListener('beforeunload',this.protect)
  }
  static async openLab(){
    const session=await openCompactMixedSession(labScope)
    let backend:AsyncLearningBackend|undefined
    try{
      let initial=await session.refresh()
      if(!initial){
        const seed=new CompactMixedJournal(emptyRecords(),crypto.randomUUID())
        try{await session.seed(seed.snapshotBase(),seed.snapshot())}
        catch(e){if(!message(e).includes('destination is not empty'))throw e}
        initial=await session.refresh()
      }
      if(!initial)throw Error('Compact learning journal unavailable')
      backend=new AsyncLearningBackend(session,initial)
      const saved=await session.pending()
      backend.recover(saved)
      if(backend.queue.length)void backend.flush()
      return backend
    }catch(e){if(backend)backend.close();else session.close();throw e}
  }
  static async openProduction(generation:string,strategy:EventReplayStrategy='incremental'){
    const session=await openProductionCompactSession(strategy)
    let backend:AsyncLearningBackend|undefined
    try{
      // Do not seed or silently fall back at normal production startup.
      const initial=await withAuthorityLock(async()=>{
        const current=await session.refresh()
        if(!current||current.head.generation!==generation||current.head.mode!=='event-v2')throw Error('Production generation is unavailable')
        const marker=readAuthorityMarker()
        if(marker&&marker.generation!==generation)throw Error('Production marker generation mismatch')
        const verified=await session.reconcileLegacy(captureLearningSource(localStorage),current.head.revision)
        writeAuthorityMarker({version:1,generation,state:'active'})
        return verified
      },true)
      backend=new AsyncLearningBackend(session,initial,generation,strategy)
      const saved=await session.pending()
      backend.recover(saved)
      if(backend.queue.length)void backend.flush()
      return backend
    }catch(e){if(backend)backend.close();else session.close();throw e}
  }
  get isProduction(){return this.productionGeneration!==null}
  get isConservative(){return this.replayStrategy==='reference'}
  exportFullArchive=()=>this.session.exportArchive(this.queue.map(work=>({id:work.id,intents:work.intents})))
  private async verifiedRefresh(reconcile=true){
    const current=await this.session.refresh()
    if(!current)throw Error('Compact learning journal disappeared')
    if(!this.productionGeneration)return current
    if(current.head.generation!==this.productionGeneration)throw Error('Production generation changed')
    const marker=readAuthorityMarker()
    if(!marker||marker.state!=='active'||marker.generation!==this.productionGeneration)
      throw Error('Production authority marker changed; reload and recover before writing')
    return reconcile?this.session.reconcileLegacy(captureLearningSource(localStorage),current.head.revision):current
  }
  private recover(saved:CompactPending[]){
    const recovered=saved.map(row=>({id:row.id,intents:JSON.parse(row.raw) as MixedOperation[],staged:true}))
    const minClock=(item:Work)=>Math.min(...item.intents.map(i=>i.mutation.clock))
    recovered.sort((a,b)=>minClock(a)-minClock(b)||a.id.localeCompare(b.id))
    for(const work of recovered)for(const op of work.intents)this.clock=Math.max(this.clock,op.mutation.clock)
    this.queue.push(...recovered)
    this.reproject();this.publish(this.queue.length?'saving':'ready')
  }
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return ()=>{this.listeners.delete(listener)}}
  getStatus=()=>this.status
  readRecords=()=>validateLearningRecords(structuredClone(this.visible))
  private publish(phase:Status['phase'],error=''){
    if(this.closed)return
    this.status={pending:this.queue.length,memoryOnly:this.queue.filter(item=>!item.staged).length,phase,error}
    for(const key of learningRecordKeys){
      const prior=this.snapshots.get(key),value=this.visible[key],failed=phase==='failed'
      if(!prior||prior.value!==value||prior.failed!==failed)this.snapshots.set(key,{value,failed,recovered:false})
    }
    for(const listener of this.listeners)listener()
  }
  private reproject(){
    // Optimistic pending state is only UI evidence; a save is acknowledged
    // exclusively by the compact engine's committed transaction result.
    if(!this.queue.length){this.visible=this.committed;return}
    const pending=this.queue.flatMap(work=>work.intents)
    if(!this.isProduction){
      this.visible=validateLearningRecords(Object.fromEntries(learningRecordKeys.map(key=>[key,
        applyStorageMutations(this.committed[key],pending.filter(op=>op.store===key).map(op=>op.mutation))])))
      return
    }
    // Validate the detached pending changes before using the structural
    // sharing reducer. Never clone an unchanged acknowledged history.
    for(const op of pending)if(!learningRecordKeys.includes(op.store)||!decodeStorageMutation(op.mutation)||
      !op.mutation.changes.every(c=>supportsLearningChange(op.store,c)))throw Error('Invalid pending event operation')
    const projected={...this.committed},ordered=[...pending].sort((a,b)=>a.mutation.clock-b.mutation.clock||a.mutation.id.localeCompare(b.mutation.id))
    for(const key of learningRecordKeys){
      const rows=ordered.filter(op=>op.store===key).map(op=>({...op.mutation,changes:op.mutation.changes.filter(c=>c.kind!=='attempts')}))
        .filter(row=>row.changes.length)
      if(rows.length)Object.defineProperty(projected,key,{value:this.isConservative?applyStorageMutations(this.committed[key],rows):applyEventOrdinary(key,this.committed[key],rows),enumerable:true,configurable:true,writable:true})
    }
    const changed=new Map<string,ReadingAttempt[]>()
    for(const op of ordered)if(op.store==='n1-progress')for(const c of op.mutation.changes)if(c.kind==='attempts'){
      const q=c.path[1],add=changed.get(q)??[]
      for(const attempt of c.add??[])add.push(structuredClone(attempt) as ReadingAttempt)
      changed.set(q,add)
    }
    if(changed.size){
      const attempts={...projected['n1-progress'].readingAttempts}
      for(const [q,add] of changed){
        const history=[...(attempts[q]??[]),...add]
        history.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
        Object.defineProperty(attempts,q,{value:history,enumerable:true,writable:true,configurable:true})
      }
      projected['n1-progress']={...projected['n1-progress'],readingAttempts:attempts}
    }
    const progress=projected['n1-progress']
    if(Object.keys(progress.readingAnswers).some(q=>!Object.hasOwn(progress.readingAttempts,q)||!progress.readingAttempts[q].length))
      throw Error('Pending event requires explicit answer history')
    if(Object.values(progress.readingAttempts).reduce((n,h)=>n+h.length,0)>100000)
      throw Error('Pending event history capacity exceeded')
    this.visible=projected
  }
  private operation<K extends LearningKey>(key:K,observed:LearningRecords[K],desired:LearningRecords[K]):MixedOperation|null{
    const changes=this.isProduction?eventStorageChanges(key,observed,desired):storageChanges(observed,desired)
    if(!changes.length)return null
    const clock=Math.max(Date.now()*1000,this.clock+1)
    if(!Number.isSafeInteger(clock))throw Error('Learning operation clock exhausted')
    this.clock=clock
    const mutation:StorageMutation={version:1,id:'ui-'+crypto.randomUUID(),clock,changes:structuredClone(changes)}
    return {store:key,mutation}
  }
  private enqueue(intents:MixedOperation[],complete?:()=>void,reject?:(error:unknown)=>void){
    if(!intents.length){complete?.();return}
    if(this.closed||this.queue.length>=128)throw Error('未保存の操作が多すぎます。保存を再試行してください。')
    const work={id:'batch-'+crypto.randomUUID(),intents:structuredClone(intents),staged:false,complete,reject}
    this.queue.push(work)
    try{this.reproject()}catch(e){this.queue.pop();throw e}
    // A previous failure remains visible until an explicit retry.
    if(this.status.error)this.publish('failed',this.status.error)
    else{this.publish('saving');void this.flush()}
  }
  private update<K extends LearningKey>(key:K,observed:LearningRecords[K],next:LearningUpdate<LearningRecords[K]>){
    try{
      if(this.isProduction&&this.status.error)throw Error('保存エラーを解決してから操作してください。')
      const desired=typeof next==='function'?(next as (value:LearningRecords[K])=>LearningRecords[K])(observed):next
      const op=this.operation(key,observed,desired)
      if(op)this.enqueue([op])
    }catch(e){this.publish('failed',message(e))}
  }
  store=<K extends LearningKey>(key:K):LearningStoreAdapter<LearningRecords[K]>=>{
    let adapter=this.adapters.get(key)
    if(!adapter){
      adapter={getSnapshot:()=>this.snapshots.get(key)!,subscribe:this.subscribe,connect:()=>()=>{},
        updateFrom:(observed,next)=>this.update(key,observed as LearningRecords[K],next as LearningUpdate<LearningRecords[K]>),
        retry:this.retry,dismiss:()=>{}}
      this.adapters.set(key,adapter)
    }
    return adapter as LearningStoreAdapter<LearningRecords[K]>
  }
  importRecords=(backup:ProgressBackup)=>new Promise<void>((resolve,reject)=>{
    try{
      if(this.queue.length||this.status.error)throw Error('保存待ちの操作を先に確定してください。')
      const before=this.readRecords(),after=mergeLearningRecords(before,backup.records),intents:MixedOperation[]=[]
      for(const key of learningRecordKeys){
        const op=this.operation(key,before[key],after[key]);if(op)intents.push(op)
      }
      this.enqueue(intents,resolve,reject)
    }catch(e){reject(e)}
  })
  retry=()=>{if(!this.closed){this.publish(this.queue.length?'saving':'ready');this.refreshRequested=true;void this.flush()}}
  private async flush(){
    if(this.running||this.closed||this.status.error)return
    this.running=true
    try{
      while(!this.closed){
        const work=this.queue[0]
        if(!work){
          if(!this.refreshRequested)break
          this.refreshRequested=false
          const current=await this.verifiedRefresh()
          this.committed=current.records;this.clock=Math.max(this.clock,current.maxClock);this.revision=current.head.revision
          this.reproject();this.publish('ready')
          continue
        }
        this.publish('saving')
        let saved=false
        for(let retry=0;retry<4&&!saved;retry++){
          try{
            const current=await this.verifiedRefresh(false)
            this.revision=current.head.revision;this.clock=Math.max(this.clock,current.maxClock)
            // Restage exact bytes if another tab delivered this batch.
            // A same-ID retry never creates a second logical edit.
            await this.session.stage(work.id,work.intents);work.staged=true;this.publish('saving')
            if(this.isProduction){
              const synchronized=await this.verifiedRefresh()
              this.revision=synchronized.head.revision;this.clock=Math.max(this.clock,synchronized.maxClock)
            }
            const result=await this.session.deliver(work.id,this.revision)
            if(!result){if(retry===3)throw Error('Compact pending acknowledgement unavailable');continue}
            this.committed=result.records;this.revision=result.head.revision;this.clock=Math.max(this.clock,result.maxClock)
            this.queue.shift();saved=true;work.complete?.()
            this.reproject();this.publish(this.queue.length?'saving':'ready')
            try{this.channel?.postMessage({revision:this.revision})}catch{}
          }catch(e){
            if(!conflict(e)||retry===3)throw e
          }
        }
      }
    }catch(e){
      // Retain the original queued IDs and detached before arrays. A
      // failed storage operation remains visible and explicitly retryable.
      this.queue[0]?.reject?.(e);this.publish('failed',message(e))
    }finally{this.running=false}
  }
  close(){
    if(this.closed)return
    this.closed=true;this.channel?.close();this.session.close()
    window.removeEventListener('focus',this.hint);window.removeEventListener('storage',this.onLegacyStorage);document.removeEventListener('visibilitychange',this.onVisible)
    window.removeEventListener('beforeunload',this.protect);this.listeners.clear()
  }
}
