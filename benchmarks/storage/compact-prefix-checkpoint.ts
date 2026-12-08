// EXPERIMENT ONLY. Derived checkpoint of immutable, validated answer-prefix
// rows. No production imports, migration, deletion or journal replacement.
import { buildCheckpoint, renderCheckpoint, checkpointMaxBytes, type Checkpoint, type CheckpointEnvelope } from './incremental-checkpoint.ts'
import type { PrefixNode, PrefixRow } from './prefix-reader.ts'
import type { ReadingAttempt, StoredProgress } from '../../src/types.ts'
import { stableValue } from '../../src/lib/storageMerge.ts'
import { isRecord } from '../../src/lib/progress.ts'

type Head = { revision:number; count:number; nodeCount:number }
type Boundary = { id:string; clock:number }
type Entry = { value:ReadingAttempt; minimum:number; additions:number }
type Question = { changes:number; answer:number; entries:Map<string,Entry> }
export type CompactCheckpoint = Head & { version:1; scope:string; baseText:string; last:Boundary|null;
  questions:Map<string,Question>; seenBefore:Set<number>; endpoints:Set<number> }
export type CompactEnvelope = CheckpointEnvelope & { nodeCount:number }
export type CompactWork = { rows:number; encounterVisits:number; minimumVisits:number }
const cap=100000, visitCap=2000000
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const safeKey=(v:unknown):v is string=>typeof v==='string'&&!!v&&v.length<=512&&!Object.hasOwn(Object.prototype,v)&&v!=='prototype'
const scopeValid=(v:unknown):v is string=>typeof v==='string'&&/^lab-[a-z0-9-]{1,64}$/.test(v)
const answer=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<4
const cleanAttempt=(v:unknown):v is ReadingAttempt=>isRecord(v)&&Object.keys(v).length===2&&
  Object.hasOwn(v,'answer')&&Object.hasOwn(v,'at')&&answer(v.answer)&&
  (v.at===null||typeof v.at==='string'&&Number.isFinite(Date.parse(v.at)))
const compare=(a:Boundary,b:Boundary)=>a.clock-b.clock||a.id.localeCompare(b.id)
const validHead=(h:Head)=>integer(h.revision)&&integer(h.count)&&integer(h.nodeCount)&&
  h.revision<=h.count&&h.count<=cap&&h.nodeCount<=cap&&(h.revision===0)===(h.count===0)&&(!h.count?h.nodeCount===0:true)
const baseCheck=(scope:string,base:StoredProgress)=>buildCheckpoint(scope,base,{revision:0,count:0,rows:[]})

/** Only called by PrefixReader with its accepted rows and immutable nodes.
 * Full compact rebuild remains the fallback for late/collation-ambiguous
 * operations or a deliberately bounded expensive branch intersection.
 * The old checkpoint is never mutated, including on failed advance. */
export function advanceValidatedCompact(scope:string,base:StoredProgress,nodes:readonly PrefixNode[],
  rows:readonly PrefixRow[],head:Head,previous?:CompactCheckpoint){
  const baseText=JSON.stringify(base)
  if(!validHead(head)||!scopeValid(scope)||head.nodeCount!==nodes.length||
    rows.length!==head.count-(previous?.count??0)||
    previous&&(previous.scope!==scope||previous.baseText!==baseText||
      previous.revision>head.revision||previous.nodeCount>head.nodeCount))
    throw Error('Inconsistent compact checkpoint head or base')
  const ordered=[...rows].sort(compare)
  if(ordered.some((row,i)=>i>0&&compare(ordered[i-1],row)>=0)||
    previous?.last&&ordered.length&&compare(previous.last,ordered[0])>=0)
    throw Error('Late or ambiguous compact operation requires full replay')
  const work:CompactWork={rows:ordered.length,encounterVisits:0,minimumVisits:0}
  if(previous&&!ordered.length)return {checkpoint:previous,work}
  if(!previous)baseCheck(scope,base)
  const cp:CompactCheckpoint=previous?structuredClone(previous):{version:1,scope,baseText,
    revision:0,count:0,nodeCount:0,last:null,questions:new Map(),seenBefore:new Set(),endpoints:new Set()}
  const positive=new Map<string,Set<string>>()
  const visit=()=>{
    if(++work.minimumVisits>visitCap)throw Error('Compact minimum work budget exceeded; use full replay')
  }
  const nodeAt=(ref:number)=>nodes[ref-1]!
  for(const row of ordered){
    let q=cp.questions.get(row.question)
    const first=!q
    if(!q){q={changes:0,answer:row.answer,entries:new Map()};cp.questions.set(row.question,q)}
    let candidates=positive.get(row.question)
    if(!candidates){
      candidates=new Set([...q.entries].filter(([,e])=>e.minimum>0).map(([key])=>key))
      positive.set(row.question,candidates)
    }
    const entry=(a:ReadingAttempt)=>{
      const key=stableValue(a)
      let e=q!.entries.get(key)
      if(!e){e={value:structuredClone(a),minimum:0,additions:0};q!.entries.set(key,e)}
      return {key,e}
    }
    // Match v1 first encounter order. Once a prefix has been seen in an
    // earlier before-list, its entire ancestry has been seen too.
    const unseen:number[]=[]
    let ref=row.beforeRef
    while(ref&&!cp.seenBefore.has(ref)){
      unseen.push(ref);cp.seenBefore.add(ref);ref=nodeAt(ref).parent
    }
    for(let i=unseen.length-1;i>=0;i--){
      const {key,e}=entry(nodeAt(unseen[i]).attempt)
      work.encounterVisits++
      if(first){e.minimum++;candidates.add(key)}
    }
    // A new signature cannot acquire a positive minimum after an earlier
    // row omitted it. Only previously positive minima need to be checked.
    // Reaching ANY previous before endpoint proves every existing minimum
    // is already covered by that ancestor, regardless of added suffix.
    if(!first&&candidates.size){
      const counts=new Map<string,number>()
      let remaining=candidates.size
      let covered=false
      for(let r=row.beforeRef;r;r=nodeAt(r).parent){
        visit()
        if(cp.endpoints.has(r)){covered=true;break}
        const key=stableValue(nodeAt(r).attempt)
        if(!candidates.has(key))continue
        const n=(counts.get(key)??0)+1
        counts.set(key,n)
        if(n===q.entries.get(key)!.minimum&&--remaining===0){covered=true;break}
      }
      if(!covered)for(const key of candidates){
        const e=q.entries.get(key)!
        e.minimum=Math.min(e.minimum,counts.get(key)??0)
        if(!e.minimum)candidates.delete(key)
      }
    }
    if(row.beforeRef)cp.endpoints.add(row.beforeRef)
    entry({answer:row.answer,at:row.at}).e.additions++
    q.answer=row.answer;q.changes++
    cp.last={id:row.id,clock:row.clock}
  }
  cp.revision=head.revision;cp.count=head.count;cp.nodeCount=head.nodeCount
  return {checkpoint:cp,work}
}

/** Rendering is still O(summary + output), and cloning/sealing the summary
 * is not O(delta). No claim of constant-time complete UI restoration. */
export function renderCompactCheckpoint(cp:CompactCheckpoint,base:StoredProgress):StoredProgress{
  if(cp.baseText!==JSON.stringify(base))throw Error('Compact checkpoint base changed')
  const ordinary=structuredClone(base)
  const questions:Checkpoint['questions']=new Map()
  for(const [key,q] of cp.questions){
    ordinary.readingAnswers[key]=q.answer
    questions.set(key,{changes:q.changes,signatures:new Map([...q.entries].map(([sig,e])=>[sig,{
      value:e.value,minimumBefore:e.minimum||null,beforeChanges:e.minimum?q.changes:0,additions:e.additions,
    }]))})
  }
  const value=renderCheckpoint({version:1,scope:cp.scope,baseText:cp.baseText,
    revision:cp.revision,count:cp.count,last:cp.last,ordinary,questions})
  if(Object.values(value.readingAttempts).reduce((n,h)=>n+h.length,0)>cap)
    throw Error('Compact checkpoint output budget exceeded')
  return value
}
async function digest(payload:string){
  const bytes=new TextEncoder().encode(payload)
  if(bytes.length>checkpointMaxBytes)throw Error('Compact checkpoint size budget exceeded')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function sealCompactCheckpoint(cp:CompactCheckpoint):Promise<CompactEnvelope>{
  const payload=JSON.stringify({...cp,questions:[...cp.questions].map(([key,q])=>[key,{...q,entries:[...q.entries]}]),
    seenBefore:[...cp.seenBefore],endpoints:[...cp.endpoints]})
  return {scope:cp.scope,revision:cp.revision,count:cp.count,nodeCount:cp.nodeCount,payload,sha256:await digest(payload)}
}
export async function openCompactCheckpoint(envelope:CompactEnvelope,scope:string,base:StoredProgress):Promise<CompactCheckpoint>{
  if(!envelope||!scopeValid(scope)||envelope.scope!==scope||typeof envelope.payload!=='string'||
    !/^[a-f0-9]{64}$/.test(envelope.sha256)||await digest(envelope.payload)!==envelope.sha256)
    throw Error('Invalid compact checkpoint checksum or scope')
  const input=JSON.parse(envelope.payload)
  if(!isRecord(input)||input.version!==1||input.scope!==scope||input.baseText!==JSON.stringify(base)||
    !validHead(input as Head)||input.revision!==envelope.revision||input.count!==envelope.count||
    input.nodeCount!==envelope.nodeCount||!Array.isArray(input.questions)||
    !Array.isArray(input.seenBefore)||!Array.isArray(input.endpoints))
    throw Error('Invalid compact checkpoint metadata')
  baseCheck(scope,base)
  const head=input as unknown as Head
  const last=input.last
  if(head.count===0?last!==null:!isRecord(last)||typeof last.id!=='string'||!last.id||!Number.isSafeInteger(last.clock))
    throw Error('Invalid compact checkpoint boundary')
  const refs=(items:unknown[])=>{
    const set=new Set<number>()
    if(items.length>head.nodeCount)throw Error('Invalid compact checkpoint refs')
    for(const ref of items){
      if(!integer(ref)||ref===0||ref>head.nodeCount||set.has(ref))throw Error('Invalid compact checkpoint refs')
      set.add(ref)
    }
    return set
  }
  const seenBefore=refs(input.seenBefore),endpoints=refs(input.endpoints)
  if([...endpoints].some(ref=>!seenBefore.has(ref)))throw Error('Invalid compact checkpoint endpoint')
  const questions=new Map<string,Question>()
  let total=0,entries=0
  for(const pair of input.questions){
    if(!Array.isArray(pair)||pair.length!==2||!safeKey(pair[0])||questions.has(pair[0])||
      !isRecord(pair[1])||!integer(pair[1].changes)||pair[1].changes===0||!answer(pair[1].answer)||
      !Array.isArray(pair[1].entries))throw Error('Invalid compact checkpoint question')
    const q:Question={changes:pair[1].changes,answer:pair[1].answer,entries:new Map()}
    let additions=0
    for(const item of pair[1].entries){
      if(!Array.isArray(item)||item.length!==2||typeof item[0]!=='string'||q.entries.has(item[0])||
        !isRecord(item[1]))throw Error('Invalid compact checkpoint signature')
      const e=item[1]
      if(!cleanAttempt(e.value)||stableValue(e.value)!==item[0]||!integer(e.minimum)||!integer(e.additions)||
        e.minimum+e.additions>cap||++entries>cap)throw Error('Invalid compact checkpoint summary')
      additions+=e.additions
      q.entries.set(item[0],{value:e.value,minimum:e.minimum,additions:e.additions})
    }
    if(additions!==q.changes)throw Error('Invalid compact checkpoint addition count')
    total+=q.changes;questions.set(pair[0],q)
  }
  if(total!==head.count)throw Error('Invalid compact checkpoint row count')
  const cp:CompactCheckpoint={version:1,scope,baseText:input.baseText as string,revision:head.revision,
    count:head.count,nodeCount:head.nodeCount,last:last as Boundary|null,questions,seenBefore,endpoints}
  renderCompactCheckpoint(cp,base)
  return cp
}
