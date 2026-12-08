// EXPERIMENT ONLY. Clean daily-progress snapshots, immutable committed lab
// journal rows. Never imported by App or used to activate a migration.
import { decodeProgress, isDate, isRecord } from '../../src/lib/progress.ts'
import { applyOrderedStorageMutations, decodeStorageMutation, stableValue, type StorageMutation, type StorageChange } from '../../src/lib/storageMerge.ts'
import type { ReadingAttempt, StoredProgress } from '../../src/types.ts'

export type JournalRow = { scope: string; id: string; clock: number; raw: string; revision: number }
export type JournalSnapshot = { revision: number; count: number; rows: JournalRow[] }
type Boundary = Pick<StorageMutation,'clock'|'id'>
type Signature = { value: ReadingAttempt; minimumBefore: number | null; beforeChanges: number; additions: number }
type Question = { changes: number; signatures: Map<string, Signature> }
export type Checkpoint = { version: 1; scope: string; baseText: string; revision: number; count: number; last: Boundary | null;
  ordinary: StoredProgress; questions: Map<string, Question> }
export type CheckpointEnvelope = { scope: string; revision: number; count: number; payload: string; sha256: string }
export const checkpointMaxBytes = 4 * 1024 * 1024
const maxAttempts = 100_000
const own = (value: object, key: string) => Object.hasOwn(value,key)
const safeKey = (key: unknown): key is string => typeof key==='string' && !!key && !own(Object.prototype,key) && key!=='prototype'
const scopeValid = (scope: unknown): scope is string => typeof scope==='string' && /^lab-[a-z0-9-]{1,64}$/.test(scope)
const integer = (n: unknown): n is number => typeof n==='number' && Number.isSafeInteger(n) && n>=0
const compare = (a: Boundary,b: Boundary) => a.clock-b.clock || a.id.localeCompare(b.id)
const status = (v:unknown) => v==='new'||v==='review'||v==='mastered'
const answer = (v:unknown) => typeof v==='number' && Number.isInteger(v) && v>=0 && v<4
function cleanAttempt(v:unknown): v is ReadingAttempt {
  return isRecord(v) && Object.keys(v).length===2 && own(v,'answer') && own(v,'at') && answer(v.answer) &&
    (v.at===null||(typeof v.at==='string'&&Number.isFinite(Date.parse(v.at))))
}
function cleanOrdinary(value:unknown): value is StoredProgress {
  if(!isRecord(value)||value.version!==2||Object.keys(value).length!==6||
    !Array.isArray(value.studyDates)||!value.studyDates.every(isDate))return false
  for(const field of ['vocab','grammar','readingAnswers','readingAttempts'] as const){
    const map=value[field]
    if(!isRecord(map)||!Object.keys(map).every(safeKey))return false
    if(!Object.values(map).every(v=>field==='readingAnswers'?answer(v):field==='readingAttempts'?
      Array.isArray(v)&&v.length<=maxAttempts&&v.every(cleanAttempt):status(v)))return false
  }
  return true
}
/** The restricted domain is intentional. Unknown or damaged legacy changes,
 * whole-map replacements and explicit attempt resets require full replay.
 * The immutable base is already the clean decoded legacy projection. */
function supported(change: StorageChange): boolean {
  const [field,key]=change.path
  if(change.path.length===2 && safeKey(key)){
    if(field==='vocab'||field==='grammar')return change.kind==='remove'||change.kind==='set'&&status(change.value)
    if(field==='readingAnswers')return change.kind==='remove'||change.kind==='set'&&answer(change.value)
    if(field==='readingAttempts'&&change.kind==='attempts')return !!change.before&&!!change.add&&
      change.before.every(cleanAttempt)&&change.add.every(cleanAttempt)
  }
  return change.path.length===1&&field==='studyDates'&&change.kind==='members'&&
    !!change.add&&!!change.remove&&change.add.every(isDate)&&change.remove.every(isDate)
}
function readRows(scope:string,snapshot:JournalSnapshot,since:number,priorCount:number):StorageMutation[]{
  if(!scopeValid(scope)||!integer(snapshot.revision)||!integer(snapshot.count)||snapshot.revision<since||
     snapshot.count<priorCount||snapshot.revision>snapshot.count||snapshot.rows.length!==snapshot.count-priorCount)
    throw Error('Inconsistent checkpoint journal delta')
  const ids=new Set<string>(),revisions=new Set<number>()
  const rows=snapshot.rows.map(row=>{
    if(row.scope!==scope||!integer(row.revision)||row.revision<=since||row.revision>snapshot.revision||ids.has(row.id))
      throw Error('Invalid checkpoint journal row identity')
    const mutation=decodeStorageMutation(JSON.parse(row.raw))
    if(!mutation||mutation.id!==row.id||mutation.clock!==row.clock||!mutation.id)
      throw Error('Invalid checkpoint mutation envelope')
    if(!mutation.changes.every(supported))throw Error('Unsupported mutation requires full replay')
    ids.add(row.id);revisions.add(row.revision)
    return mutation
  })
  // Every nonempty committed revision has at least one row.
  if(revisions.size!==snapshot.revision-since)throw Error('Missing committed revision')
  rows.sort(compare)
  // localeCompare can consider distinct strings equal. Fail closed rather
  // than assume a tie has the same stable order as an arbitrary delta read.
  if(rows.some((row,i)=>i>0&&compare(rows[i-1],row)>=0))throw Error('Ambiguous journal order requires full replay')
  return rows
}
function attemptCounts(items:readonly ReadingAttempt[]){
  const result=new Map<string,{value:ReadingAttempt;count:number}>()
  for(const value of items){
    const key=stableValue(value),previous=result.get(key)
    result.set(key,{value,count:(previous?.count??0)+1})
  }
  return result
}
function aggregate(question:Question,change:StorageChange){
  question.changes++
  const signature=(key:string,value:ReadingAttempt)=>{
    let entry=question.signatures.get(key)
    if(!entry){entry={value:structuredClone(value),minimumBefore:null,beforeChanges:0,additions:0};question.signatures.set(key,entry)}
    return entry
  }
  for(const [key,item] of attemptCounts(change.before??[])){
    const entry=signature(key,item.value)
    entry.minimumBefore=entry.minimumBefore===null?item.count:Math.min(entry.minimumBefore,item.count)
    entry.beforeChanges++
  }
  for(const [key,item] of attemptCounts((change.add??[]) as ReadingAttempt[])){
    const entry=signature(key,item.value)
    entry.additions+=item.count
  }
}
function consume(checkpoint:Checkpoint,rows:StorageMutation[]){
  // Ordinary state excludes all deferred attempt changes. Production
  // replay applies non-attempt operations first, and materializes attempt
  // histories only at the end. Do not feed its decoded view back as base.
  const ordinary=rows.map(row=>({...row,changes:row.changes.filter(change=>change.kind!=='attempts')}))
  checkpoint.ordinary=applyOrderedStorageMutations(checkpoint.ordinary,ordinary)
  for(const row of rows)for(const change of row.changes)if(change.kind==='attempts'){
    const key=change.path[1]
    let question=checkpoint.questions.get(key)
    if(!question){question={changes:0,signatures:new Map()};checkpoint.questions.set(key,question)}
    aggregate(question,change)
  }
  if(rows.length){
    const last=rows[rows.length-1]
    checkpoint.last={clock:last.clock,id:last.id}
  }
}
/** Require actual committed immutable IDB data, unique mutation IDs across
 * revisions (guaranteed by the experimental DB key and byte conflict check).
 * The checkpoint deliberately does not retain every historic mutation ID.
 * This function is not a safe API for arbitrary network deltas. */
export function buildCheckpoint(scope:string,base:StoredProgress,snapshot:JournalSnapshot):Checkpoint{
  if(!cleanOrdinary(base)||decodeProgress(base).recovered)throw Error('Unsupported legacy base requires full replay')
  const rows=readRows(scope,snapshot,0,0)
  const checkpoint:Checkpoint={version:1,scope,baseText:JSON.stringify(base),revision:snapshot.revision,count:snapshot.count,
    last:null,ordinary:structuredClone(base),questions:new Map()}
  consume(checkpoint,rows)
  renderCheckpoint(checkpoint)
  return checkpoint
}
export function advanceCheckpoint(previous:Checkpoint,delta:JournalSnapshot):Checkpoint{
  const rows=readRows(previous.scope,delta,previous.revision,previous.count)
  if(!rows.length)return previous
  if(previous.last&&compare(previous.last,rows[0])>=0)throw Error('Late operation requires full replay')
  // The old checkpoint is still usable after a failed advance.
  const next=structuredClone(previous)
  consume(next,rows)
  next.revision=delta.revision;next.count=delta.count
  return next
}
export function renderCheckpoint(checkpoint:Checkpoint):StoredProgress{
  const value=structuredClone(checkpoint.ordinary)
  let total=0
  for(const [key,question] of checkpoint.questions){
    const current=attemptCounts(value.readingAttempts[key]??[])
    // The insertion order matches production: original base signatures,
    // then first encounter in before/add arrays in canonical row order.
    for(const [signature,entry] of question.signatures){
      const baseline=entry.beforeChanges===question.changes?(entry.minimumBefore??0):0
      const target=Math.max(current.get(signature)?.count??0,baseline+entry.additions)
      current.set(signature,{value:current.get(signature)?.value??entry.value,count:target})
    }
    const history:ReadingAttempt[]=[]
    for(const entry of current.values()){
      if(!integer(entry.count)||entry.count>maxAttempts-total)throw Error('Checkpoint attempt budget exceeded')
      total+=entry.count
      for(let i=0;i<entry.count;i++)history.push(structuredClone(entry.value))
    }
    history.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
    Object.defineProperty(value.readingAttempts,key,{value:history,enumerable:true,writable:true,configurable:true})
  }
  const parsed=decodeProgress(value)
  if(parsed.recovered)throw Error('Checkpoint projection requires full replay')
  return parsed.value
}
const utf8=new TextEncoder()
async function digest(payload:string){
  const bytes=utf8.encode(payload)
  if(bytes.byteLength>checkpointMaxBytes)throw Error('Checkpoint size budget exceeded')
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function sealCheckpoint(checkpoint:Checkpoint):Promise<CheckpointEnvelope>{
  const payload=JSON.stringify({...checkpoint,questions:[...checkpoint.questions].map(([key,q])=>
    [key,{changes:q.changes,signatures:[...q.signatures]}])})
  return {scope:checkpoint.scope,revision:checkpoint.revision,count:checkpoint.count,payload,sha256:await digest(payload)}
}
export async function openCheckpoint(envelope:CheckpointEnvelope,scope:string,base:StoredProgress):Promise<Checkpoint>{
  if(!envelope||!scopeValid(scope)||envelope.scope!==scope||typeof envelope.payload!=='string'||
    typeof envelope.sha256!=='string'||!/^[a-f0-9]{64}$/.test(envelope.sha256)||
    await digest(envelope.payload)!==envelope.sha256)throw Error('Invalid checkpoint checksum or scope')
  const input:unknown=JSON.parse(envelope.payload)
  if(!isRecord(input)||input.version!==1||input.scope!==scope||input.baseText!==JSON.stringify(base)||
    !cleanOrdinary(base)||!integer(input.revision)||!integer(input.count)||input.revision>input.count||
    input.revision!==envelope.revision||input.count!==envelope.count||(input.revision===0)!==(input.count===0)||
    !cleanOrdinary(input.ordinary)||!Array.isArray(input.questions))throw Error('Invalid checkpoint version, base or metadata')
  const last=input.last
  if((input.count===0&&last!==null)||(input.count>0&&(!isRecord(last)||typeof last.id!=='string'||!last.id||!Number.isSafeInteger(last.clock))))
    throw Error('Invalid checkpoint boundary')
  const questions=new Map<string,Question>()
  for(const pair of input.questions){
    if(!Array.isArray(pair)||pair.length!==2||!safeKey(pair[0])||questions.has(pair[0])||
      !isRecord(pair[1])||!integer(pair[1].changes)||pair[1].changes===0||!Array.isArray(pair[1].signatures))
      throw Error('Invalid checkpoint question')
    const q:Question={changes:pair[1].changes,signatures:new Map()}
    for(const item of pair[1].signatures){
      if(!Array.isArray(item)||item.length!==2||typeof item[0]!=='string'||q.signatures.has(item[0])||!isRecord(item[1]))
        throw Error('Invalid checkpoint signature')
      const s=item[1]
      if(!cleanAttempt(s.value)||stableValue(s.value)!==item[0]||!integer(s.beforeChanges)||s.beforeChanges>q.changes||
         !integer(s.additions)||s.additions>maxAttempts||
         (s.beforeChanges===0?s.minimumBefore!==null:!integer(s.minimumBefore)||s.minimumBefore===0||s.minimumBefore>maxAttempts))
        throw Error('Invalid checkpoint attempt summary')
      q.signatures.set(item[0],{value:s.value,minimumBefore:s.minimumBefore as number|null,beforeChanges:s.beforeChanges,additions:s.additions})
    }
    questions.set(pair[0],q)
  }
  const checkpoint:Checkpoint={version:1,scope,baseText:input.baseText,revision:input.revision,count:input.count,
    last:last as Boundary|null,ordinary:input.ordinary,questions}
  renderCheckpoint(checkpoint)
  return checkpoint
}
