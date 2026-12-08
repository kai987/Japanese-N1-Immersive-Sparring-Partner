// Mixed learning operation codec and incremental projection. All original
// legacy bytes remain in the portable archive. The compact representation
// is semantic, not a replacement for original evidence. No writer routing.
import { supportsLearningChange,type LearningSource,type StoreKey,validateLearningSource } from '../../benchmarks/storage/learning-cutover-admission.ts'
import { learningRecordKeys,validateLearningRecords,type LearningRecords } from './progressBackup.ts'
import { applyOrderedStorageMutations,decodeStorageMutation,stableAttemptValue,stableValue,type StorageMutation,type StorageChange } from './storageMerge.ts'
import type { ReadingAttempt } from '../types.ts'
import {applyEventOrdinary} from './eventLearningReducer.ts'

export const compactLearningLimits={rows:100000,nodes:200000,attempts:100000,changes:256,history:100000} as const
export type CompactReplayMode='legacy-v1'|'event-v2'
export type EventReplayStrategy='incremental'|'reference'
export type MixedOperation={store:StoreKey;mutation:StorageMutation}
type RefChange={kind:'attempt-ref';path:string[];beforeRef:number;add:ReadingAttempt[]}
type PackedChange=StorageChange|RefChange
export type CompactNode={ref:number;parent:number;question:string;depth:number;revision:number;attempt:ReadingAttempt}
export type CompactRow={store:StoreKey;id:string;clock:number;revision:number;changes:PackedChange[]}
export type CompactDelta={generation:string;fromRevision:number;revision:number;count:number;nodeCount:number;nodes:CompactNode[];rows:CompactRow[]}
type Group={row:CompactRow;index:number;change:RefChange}
type Summary={value:ReadingAttempt;additions:number;coverage:number[]}
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>
  !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const idValid=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=512
const keyValid=(v:unknown):v is string=>idValid(v)&&!Object.hasOwn(Object.prototype,v)&&v!=='prototype'
const attempt=(v:unknown):v is ReadingAttempt=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.hasOwn(v,'answer')&&Object.hasOwn(v,'at')&&
  Number.isInteger((v as ReadingAttempt).answer)&&(v as ReadingAttempt).answer>=0&&(v as ReadingAttempt).answer<4&&
  ((v as ReadingAttempt).at===null||typeof (v as ReadingAttempt).at==='string'&&Number.isFinite(Date.parse((v as ReadingAttempt).at!)))
const compare=(a:Pick<CompactRow,'clock'|'id'>,b:Pick<CompactRow,'clock'|'id'>)=>a.clock-b.clock||a.id.localeCompare(b.id)
const compareGroup=(a:Group,b:Group)=>compare(a.row,b.row)||a.index-b.index
const rowKey=(store:StoreKey,id:string)=>JSON.stringify([store,id])
const transition=(q:string,parent:number,a:ReadingAttempt)=>JSON.stringify([q,parent,a])
function freeze<T>(value:T):T{
  const stack:unknown[]=[value],seen=new Set<object>()
  while(stack.length){
    const item=stack.pop()
    if(!item||typeof item!=='object'||Object.isFrozen(item)||seen.has(item))continue
    seen.add(item);Object.freeze(item)
    for(const child of Object.values(item))stack.push(child)
  }
  return value
}
function normalize(input:MixedOperation):MixedOperation{
  const value=JSON.parse(JSON.stringify(input)) as MixedOperation
  if(!value||!learningRecordKeys.includes(value.store)||!exact(value.mutation,['version','id','clock','changes']))
    throw Error('Invalid compact learning operation')
  const mutation=decodeStorageMutation(value.mutation)
  if(!mutation||!idValid(mutation.id)||!mutation.changes.length||mutation.changes.length>compactLearningLimits.changes)
    throw Error('Invalid compact mutation envelope')
  const changes=mutation.changes.map(c=>{
    if(!c.path.every(keyValid)||!supportsLearningChange(value.store,c))throw Error('Unsupported compact learning change')
    if(c.kind==='attempts'){
      if(!exact(c,['kind','path','before','add'])||!c.before||!c.add||
        c.before.length>compactLearningLimits.history||c.add.length>compactLearningLimits.history||
        !c.before.every(attempt)||!c.add.every(attempt))throw Error('Unsupported compact attempt history')
      return {kind:'attempts' as const,path:c.path,before:c.before,add:c.add}
    }
    if(c.kind==='set'){
      if(!exact(c,['kind','path','value']))throw Error('Unsupported compact set metadata')
      return {kind:'set' as const,path:c.path,value:c.value}
    }
    if(c.kind==='remove'){
      if(!exact(c,['kind','path']))throw Error('Unsupported compact remove metadata')
      return {kind:'remove' as const,path:c.path}
    }
    if(!exact(c,['kind','path','add','remove']))throw Error('Unsupported compact membership metadata')
    return {kind:'members' as const,path:c.path,add:c.add,remove:c.remove}
  })
  return {store:value.store,mutation:{version:1,id:mutation.id,clock:mutation.clock,changes}}
}
function lowerBound(rows:readonly CompactRow[],target:CompactRow){
  let lo=0,hi=rows.length
  while(lo<hi){const mid=(lo+hi)>>>1;if(compare(rows[mid],target)<0)lo=mid+1;else hi=mid}
  return lo
}
function mapStores<T>(fn:(key:StoreKey)=>T):Record<StoreKey,T>{
  return Object.fromEntries(learningRecordKeys.map(key=>[key,fn(key)])) as Record<StoreKey,T>
}

export class CompactMixedJournal{
  private readonly base:LearningRecords
  readonly generation:string
  readonly replayMode:CompactReplayMode
  private nodes:CompactNode[]=[]
  private rows:CompactRow[]=[]
  private transitions=new Map<string,number>()
  private ids=new Map<string,CompactRow>()
  private ordered=mapStores<CompactRow[]>(()=>[])
  private questionNodes=new Map<string,number[]>()
  private groups=new Map<string,Group[]>()
  private firstGroups=new Map<string,Group>()
  private eventBoundaries=new Map<string,{count:number;last:Group}>()
  private dirty=new Set<string>()
  private changed=new Set<StoreKey>(learningRecordKeys)
  private ordinary:LearningRecords
  private ordinaryLast=mapStores<CompactRow|undefined>(()=>undefined)
  private ordinaryLate=new Set<StoreKey>()
  private histories=new Map<string,ReadingAttempt[]>()
  private projection:LearningRecords|undefined
  private referenceProjection:LearningRecords|undefined
  private referenceRevision=-1
  private revision=0
  private maximumClock=0
  constructor(base:LearningRecords,generation:string,replayMode:CompactReplayMode='legacy-v1'){
    if(!idValid(generation)||!['legacy-v1','event-v2'].includes(replayMode))throw Error('Invalid compact journal generation or replay mode')
    this.base=freeze(validateLearningRecords(structuredClone(base)))
    this.ordinary=replayMode==='event-v2'?{...this.base,'n1-progress':{...this.base['n1-progress'],readingAttempts:{}}}:this.base
    this.generation=generation
    this.replayMode=replayMode
  }
  stats(){return {generation:this.generation,revision:this.revision,count:this.rows.length,nodeCount:this.nodes.length}}
  maxClock(){return this.maximumClock}
  snapshotBase(){return structuredClone(this.base)}
  snapshot():CompactDelta{return {generation:this.generation,fromRevision:0,revision:this.revision,count:this.rows.length,
    nodeCount:this.nodes.length,nodes:structuredClone(this.nodes),rows:structuredClone(this.rows)}}
  private expand(row:CompactRow):MixedOperation{
    const changes:StorageChange[]=row.changes.map(c=>{
      if(c.kind!=='attempt-ref')return structuredClone(c)
      let ref=c.beforeRef
      const before=new Array<ReadingAttempt>(ref?this.nodes[ref-1].depth:0)
      for(let i=before.length-1;i>=0;i--){const n=this.nodes[ref-1];before[i]=structuredClone(n.attempt);ref=n.parent}
      return {kind:'attempts',path:[...c.path],before,add:structuredClone(c.add)}
    })
    return {store:row.store,mutation:{version:1,id:row.id,clock:row.clock,changes}}
  }
  /** Prepare without mutating the committed reader. Normalized identity
   * preserves all admitted operation semantics and exact attempt objects. */
  prepare(input:readonly MixedOperation[]):CompactDelta{
    if(!Array.isArray(input)||input.length>compactLearningLimits.rows)throw Error('Invalid compact batch')
    const nodes:CompactNode[]=[],rows:CompactRow[]=[],transitions=new Map<string,number>(),seen=new Map<string,string>()
    const revision=this.revision+1
    const nodeAt=(ref:number)=>ref<=this.nodes.length?this.nodes[ref-1]:nodes[ref-this.nodes.length-1]
    const intern=(question:string,history:ReadingAttempt[])=>{
      let parent=0
      for(const a of history){
        const key=transition(question,parent,a),prior=transitions.get(key)??this.transitions.get(key)
        if(prior!==undefined){parent=prior;continue}
        const ref=this.nodes.length+nodes.length+1
        if(ref>compactLearningLimits.nodes)throw Error('Compact node budget exceeded')
        nodes.push({ref,parent,question,depth:parent?nodeAt(parent).depth+1:1,revision,attempt:a})
        transitions.set(key,ref);parent=ref
      }
      return parent
    }
    for(const item of input){
      const {store,mutation}=normalize(item),key=rowKey(store,mutation.id)
      const raw=JSON.stringify({store,mutation})
      const old=this.ids.get(key)
      if(old){
        if(JSON.stringify(this.expand(old))!==raw)throw Error('Conflicting compact operation ID')
        continue
      }
      const prior=seen.get(key)
      if(prior!==undefined){if(prior!==raw)throw Error('Conflicting compact operation ID');continue}
      seen.set(key,raw)
      if(this.rows.length+rows.length>=compactLearningLimits.rows)throw Error('Compact row budget exceeded')
      const changes:PackedChange[]=mutation.changes.map(c=>c.kind==='attempts'?
        {kind:'attempt-ref',path:c.path,beforeRef:intern(c.path[1],c.before!),add:c.add as ReadingAttempt[]}:c)
      rows.push({store,id:mutation.id,clock:mutation.clock,revision,changes})
    }
    return {generation:this.generation,fromRevision:this.revision,revision:rows.length?revision:this.revision,
      count:this.rows.length+rows.length,nodeCount:this.nodes.length+nodes.length,nodes,rows}
  }
  /** Accept only a contiguous immutable delta. All checks precede install.
   * A persistence adapter must additionally bind the delta to a durable
   * generation/revision CAS and validate its prospective output budget. */
  accept(input:CompactDelta){
    const d=structuredClone(input)
    if(!exact(d,['generation','fromRevision','revision','count','nodeCount','nodes','rows'])||
      d.generation!==this.generation||d.fromRevision!==this.revision||!integer(d.revision)||d.revision<this.revision||
      !integer(d.count)||!integer(d.nodeCount)||!Array.isArray(d.nodes)||!Array.isArray(d.rows)||
      d.count!==this.rows.length+d.rows.length||d.nodeCount!==this.nodes.length+d.nodes.length||
      d.count>compactLearningLimits.rows||d.nodeCount>compactLearningLimits.nodes||
      d.revision-this.revision>d.rows.length)throw Error('Invalid compact delta boundary')
    if(!d.rows.length){
      if(d.nodes.length||d.revision!==this.revision)throw Error('Empty compact delta changed head')
      return
    }
    const nodeAt=(ref:number)=>ref<=this.nodes.length?this.nodes[ref-1]:d.nodes[ref-this.nodes.length-1]
    const revisionValid=(rev:unknown):rev is number=>integer(rev)&&rev>this.revision&&rev<=d.revision
    const transitions=new Map<string,number>(),reached=new Set<number>(),ids=new Set<string>(),revisions=new Set<number>()
    for(const [i,node] of d.nodes.entries()){
      if(!exact(node,['ref','parent','question','depth','revision','attempt'])||node.ref!==this.nodes.length+i+1||
        !integer(node.parent)||node.parent>=node.ref||!integer(node.depth)||!keyValid(node.question)||
        !revisionValid(node.revision)||!attempt(node.attempt))throw Error('Invalid compact history node')
      const parent=node.parent?nodeAt(node.parent):undefined
      if(node.depth!==(parent?parent.depth+1:1)||node.depth>compactLearningLimits.history||
        parent&&(parent.question!==node.question||parent.revision>node.revision))throw Error('Invalid compact ancestry')
      const key=transition(node.question,node.parent,node.attempt)
      if(this.transitions.has(key)||transitions.has(key))throw Error('Duplicate compact transition')
      transitions.set(key,node.ref)
    }
    const byStore=mapStores<CompactRow[]>(()=>[])
    for(const row of d.rows){
      if(!exact(row,['store','id','clock','revision','changes'])||!learningRecordKeys.includes(row.store)||
        !idValid(row.id)||!Number.isSafeInteger(row.clock)||!revisionValid(row.revision)||!Array.isArray(row.changes)||
        !row.changes.length||row.changes.length>compactLearningLimits.changes)throw Error('Invalid compact row')
      const key=rowKey(row.store,row.id)
      if(ids.has(key)||this.ids.has(key))throw Error('Duplicate compact operation ID')
      ids.add(key);revisions.add(row.revision)
      const skeleton:StorageChange[]=row.changes.map(c=>{
        if(c.kind!=='attempt-ref'){
          if(c.kind==='attempts')throw Error('Uncompressed attempt change')
          return c
        }
        if(!exact(c,['kind','path','beforeRef','add'])||row.store!=='n1-progress'||!Array.isArray(c.path)||
          c.path.length!==2||c.path[0]!=='readingAttempts'||!keyValid(c.path[1])||
          !integer(c.beforeRef)||c.beforeRef>d.nodeCount||!Array.isArray(c.add)||!c.add.every(attempt)||
          c.add.length>compactLearningLimits.history)throw Error('Invalid compact reference change')
        let ref=c.beforeRef
        if(ref&&(nodeAt(ref).question!==c.path[1]||nodeAt(ref).revision>row.revision))throw Error('Foreign compact history')
        while(ref>this.nodes.length&&nodeAt(ref).revision===row.revision&&!reached.has(ref)){
          reached.add(ref);ref=nodeAt(ref).parent
        }
        return {kind:'attempts',path:c.path,before:[],add:c.add}
      })
      // A fully expanded before-list is unnecessary: nodes have already
      // been checked and the same admitted mixed-operation contract applies.
      normalize({store:row.store,mutation:{version:1,id:row.id,clock:row.clock,changes:skeleton}})
      byStore[row.store].push(row)
    }
    if(revisions.size!==d.revision-this.revision||reached.size!==d.nodes.length)throw Error('Missing revision or orphan compact node')
    for(const key of learningRecordKeys){
      const incoming=byStore[key].sort(compare),old=this.ordered[key]
      if(incoming.some((row,i)=>i>0&&compare(incoming[i-1],row)>=0))throw Error('Ambiguous compact order')
      for(const row of incoming){
        const index=lowerBound(old,row)
        if(index<old.length&&compare(old[index],row)===0)throw Error('Ambiguous compact order')
      }
    }
    for(const node of d.nodes){
      this.nodes.push(freeze(node))
      const refs=this.questionNodes.get(node.question)??[]
      refs.push(node.ref);this.questionNodes.set(node.question,refs)
    }
    for(const [key,ref] of transitions)this.transitions.set(key,ref)
    for(const row of d.rows){
      freeze(row);this.rows.push(row);this.ids.set(rowKey(row.store,row.id),row)
      this.maximumClock=Math.max(this.maximumClock,row.clock)
      this.changed.add(row.store)
      if(this.ordinaryLast[row.store]&&compare(this.ordinaryLast[row.store]!,row)>=0)this.ordinaryLate.add(row.store)
      for(const [index,change] of row.changes.entries())if(change.kind==='attempt-ref'){
        const q=change.path[1],groups=this.groups.get(q)??[]
        const group={row,index,change},first=this.firstGroups.get(q)
        groups.push(group);this.groups.set(q,groups);this.dirty.add(q)
        if(!first||compareGroup(group,first)<0)this.firstGroups.set(q,group)
      }
    }
    for(const key of learningRecordKeys){
      const old=this.ordered[key]
      for(const row of byStore[key]){
        if(!old.length||compare(old[old.length-1],row)<0)old.push(row)
        else old.splice(lowerBound(old,row),0,row)
      }
    }
    this.revision=d.revision
  }
  private eventHistory(q:string,limit:number){
    const groups=this.groups.get(q)!,boundary=this.eventBoundaries.get(q),previous=this.histories.get(q)
    const ordered=boundary&&previous?[...groups.slice(boundary.count)].sort(compareGroup):[]
    const monotone=!!boundary&&!!previous&&ordered.length>0&&compareGroup(boundary.last,ordered[0])<0
    let result:ReadingAttempt[],last:Group,tail:boolean
    if(monotone){
      result=[...previous!]
      last=ordered.at(-1)!
      tail=true
      for(const {change} of ordered){
        if(change.add.length>limit-result.length)throw Error('Compact replay output budget exceeded')
        for(const a of change.add){
          if((result.at(-1)?.at??'').localeCompare(a.at??'')>0)tail=false
          result.push(a)
        }
      }
    }else{
      const all=[...groups].sort(compareGroup)
      result=[...(this.base['n1-progress'].readingAttempts[q]??[])]
      last=all.at(-1)!;tail=false
      if(result.length>limit)throw Error('Compact replay output budget exceeded')
      for(const {change} of all){
        if(change.add.length>limit-result.length)throw Error('Compact replay output budget exceeded')
        // accept() detached and recursively froze the complete row.
        for(const a of change.add)result.push(a)
      }
    }
    if(result.length>limit)throw Error('Compact replay output budget exceeded')
    if(!tail)result.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
    Object.freeze(result) // every retained attempt is already detached and frozen
    return {history:result,boundary:{count:groups.length,last}}
  }
  private history(q:string,limit:number){
    const groups=[...this.groups.get(q)!].sort(compareGroup)
    const signatures=new Map<string,Summary>()
    const weights=new Map<number,number>(),children=new Map<number,number[]>(),seen=new Set<number>()
    const entry=(key:string,value:ReadingAttempt)=>{
      let e=signatures.get(key);if(!e){e={value,additions:0,coverage:[]};signatures.set(key,e)}return e
    }
    for(const {change} of groups){
      if(change.beforeRef)weights.set(change.beforeRef,(weights.get(change.beforeRef)??0)+1)
      const path:number[]=[],last=new Map<string,ReadingAttempt>()
      let ref=change.beforeRef
      while(ref&&!seen.has(ref)){
        seen.add(ref);path.push(ref)
        const node=this.nodes[ref-1],key=stableAttemptValue(node.attempt)
        if(!last.has(key))last.set(key,node.attempt)
        ref=node.parent
      }
      // Last representative in the first encounter group matches the
      // original Map counting, including equivalent legacy metadata.
      for(let i=path.length-1;i>=0;i--){
        const node=this.nodes[path[i]-1],key=stableAttemptValue(node.attempt)
        entry(key,last.get(key)!)
      }
      const adds=new Map<string,{value:ReadingAttempt;count:number}>()
      for(const value of change.add){const key=stableAttemptValue(value);adds.set(key,{value,count:(adds.get(key)?.count??0)+1})}
      for(const [key,item] of adds)entry(key,item.value).additions+=item.count
    }
    const refs=this.questionNodes.get(q)??[]
    for(let i=refs.length-1;i>=0;i--){
      const ref=refs[i],node=this.nodes[ref-1],weight=weights.get(ref)??0
      if(!weight)continue
      weights.set(node.parent,(weights.get(node.parent)??0)+weight)
      const list=children.get(node.parent)??[];list.push(ref);children.set(node.parent,list)
    }
    const active=new Map<string,number>(),stack=[...(children.get(0)??[])]
    while(stack.length){
      const signed=stack.pop()!,ref=Math.abs(signed),node=this.nodes[ref-1],key=stableAttemptValue(node.attempt)
      if(signed<0){const rank=active.get(key)!;if(rank===1)active.delete(key);else active.set(key,rank-1);continue}
      const rank=(active.get(key)??0)+1;active.set(key,rank)
      const e=signatures.get(key)!
      e.coverage[rank-1]=(e.coverage[rank-1]??0)+(weights.get(ref)??0)
      stack.push(-ref)
      for(const child of children.get(ref)??[])stack.push(child)
    }
    const current=new Map<string,{value:ReadingAttempt;count:number}>()
    for(const value of this.base['n1-progress'].readingAttempts[q]??[]){
      const key=stableAttemptValue(value);current.set(key,{value,count:(current.get(key)?.count??0)+1})
    }
    for(const [key,e] of signatures){
      let minimum=0
      while(e.coverage[minimum]===groups.length)minimum++
      current.set(key,{value:current.get(key)?.value??e.value,count:Math.max(current.get(key)?.count??0,minimum+e.additions)})
    }
    const result:ReadingAttempt[]=[]
    for(const item of current.values()){
      if(item.count>limit-result.length)throw Error('Compact replay output budget exceeded')
      for(let i=0;i<item.count;i++)result.push(structuredClone(item.value))
    }
    result.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
    return result
  }
  /** Conservative event-v2 replay uses the full committed row sequence and
   * the original generic reducer. No incremental projection, ordinary
   * sharing reducer, event boundaries or question-history cache. Same
   * durable generation and exact operation IDs; no storage conversion.
   */
  replayReference(){
    if(this.replayMode!=='event-v2')return this.replay()
    if(this.referenceProjection&&this.referenceRevision===this.revision)
      return {records:this.referenceProjection,mode:'unchanged' as const,stores:0,questions:0}
    const raw:Record<string,unknown>={}
    for(const key of learningRecordKeys){
      const rows=this.ordered[key].map<StorageMutation>(row=>({version:1,id:row.id,clock:row.clock,
        changes:row.changes.filter((change):change is StorageChange=>change.kind!=='attempt-ref')}))
      raw[key]=applyOrderedStorageMutations(this.base[key],rows,'reference')
    }
    const progress=raw['n1-progress'] as LearningRecords['n1-progress']
    let count=Object.values(progress.readingAttempts).reduce((n,h)=>n+h.length,0)
    if(count>compactLearningLimits.attempts)throw Error('Compact replay output budget exceeded')
    const touched=new Set<string>()
    for(const row of this.ordered['n1-progress'])for(const change of row.changes)if(change.kind==='attempt-ref'){
      const q=change.path[1]
      if(!Object.hasOwn(progress.readingAttempts,q))
        Object.defineProperty(progress.readingAttempts,q,{value:[],enumerable:true,configurable:true,writable:true})
      const history=progress.readingAttempts[q]
      if(change.add.length>compactLearningLimits.attempts-count)throw Error('Compact replay output budget exceeded')
      for(const attempt of change.add)history.push(structuredClone(attempt))
      count+=change.add.length;touched.add(q)
    }
    for(const q of touched)progress.readingAttempts[q].sort((a,b)=>(a.at??'').localeCompare(b.at??''))
    for(const q of Object.keys(progress.readingAnswers))
      if(!Object.hasOwn(progress.readingAttempts,q)||!progress.readingAttempts[q].length)throw Error('Event replay requires explicit answer history')
    const records=freeze(validateLearningRecords(raw))
    const mode=this.referenceProjection?'incremental' as const:'cold' as const
    this.referenceProjection=records;this.referenceRevision=this.revision
    return {records,mode,stores:learningRecordKeys.length,questions:touched.size}
  }

  /** Only changed stores and questions are replayed. Monotone ordinary
   * deltas extend the previous undecoded ordinary projection; late rows
   * rebuild that store. Attempt groups never expand historic before lists. */
  replay(){
    if(this.projection&&!this.changed.size)return {records:this.projection,mode:'unchanged' as const,stores:0,questions:0}
    const ordinary={...this.ordinary},last={...this.ordinaryLast},histories=new Map(this.histories),boundaries=new Map(this.eventBoundaries)
    const stores=this.changed.size,questions=this.dirty.size
    for(const key of this.changed){
      const all=this.ordered[key],prior=last[key]
      const rebuild=this.ordinaryLate.has(key)||!prior
      const start=rebuild?0:lowerBound(all,prior)+1
      const rows:StorageMutation[]=all.slice(start).map<StorageMutation>(row=>({version:1,id:row.id,clock:row.clock,
        changes:row.changes.filter((c):c is StorageChange=>c.kind!=='attempt-ref')})).filter(row=>row.changes.length)
      if(rows.length||rebuild){
        const from=rebuild?this.base[key]:ordinary[key]
        const value=this.replayMode==='event-v2'?applyEventOrdinary(key,key==='n1-progress'?
          {...from as LearningRecords['n1-progress'],readingAttempts:{}}:from,rows):applyOrderedStorageMutations(from,rows)
        Object.defineProperty(ordinary,key,{value,enumerable:true,configurable:true,writable:true})
      }
      last[key]=all.at(-1)
    }
    const base=this.base['n1-progress'].readingAttempts
    let total=0
    for(const [q,h] of Object.entries(base))if(!this.groups.has(q))total+=h.length
    for(const [q,h] of histories)if(!this.dirty.has(q))total+=h.length
    if(total>compactLearningLimits.attempts)throw Error('Compact replay output budget exceeded')
    for(const q of this.dirty){
      const event=this.replayMode==='event-v2'?this.eventHistory(q,compactLearningLimits.attempts-total):null
      const history=event?event.history:this.history(q,compactLearningLimits.attempts-total)
      if(event)boundaries.set(q,event.boundary)
      total+=history.length;histories.set(q,history)
    }
    const reuse=this.replayMode==='event-v2'&&this.projection&&!questions
    const attempts=reuse?this.projection!['n1-progress'].readingAttempts:{...base}
    if(!reuse){
      // First canonical question encounter, including late operations.
      const keys=[...this.firstGroups].sort((a,b)=>compareGroup(a[1],b[1]))
      for(const [q] of keys)Object.defineProperty(attempts,q,{value:histories.get(q)!,enumerable:true,writable:true,configurable:true})
    }
    // A new answer-only operation must not synthesize an undurable
    // attempt that disappears when a later event is appended.
    if(this.replayMode==='event-v2')for(const q of Object.keys(ordinary['n1-progress'].readingAnswers))
      if(!Object.hasOwn(attempts,q)||!attempts[q].length)throw Error('Event replay requires explicit answer history')
    const combined:LearningRecords={...ordinary,'n1-progress':{...ordinary['n1-progress'],readingAttempts:attempts}}
    // Event-v2 has a validated immutable base and only admitted primitive
    // ordinary edits plus validated frozen attempt additions. The explicit
    // history and total-cap gates above prevent decoder synthesis. Reuse
    // untouched validated subtrees rather than rescan 100k attempts.
    const records=freeze(this.replayMode==='event-v2'?combined:validateLearningRecords(combined))
    if(Object.values(records['n1-progress'].readingAttempts).reduce((n,h)=>n+h.length,0)>compactLearningLimits.attempts)
      throw Error('Compact replay output budget exceeded')
    const mode=this.projection?'incremental' as const:'cold' as const
    this.ordinary=ordinary;this.ordinaryLast=last;this.histories=histories;this.eventBoundaries=boundaries;this.projection=records
    this.changed.clear();this.dirty.clear();this.ordinaryLate.clear()
    return {records,mode,stores,questions}
  }
}
export function compactAdmittedSource(source:LearningSource,generation:string){
  const admitted=validateLearningSource(source)
  const base=validateLearningSource({version:1,stores:source.stores.map(s=>({key:s.key,projection:s.projection,rows:[]}))}).records
  const journal=new CompactMixedJournal(base,generation)
  const operations:MixedOperation[]=source.stores.flatMap(store=>store.rows.map(row=>({store:store.key,mutation:JSON.parse(row.raw)})))
  journal.accept(journal.prepare(operations))
  if(stableValue(journal.replay().records)!==stableValue(admitted.records))throw Error('Compact migration parity failed')
  return journal
}
