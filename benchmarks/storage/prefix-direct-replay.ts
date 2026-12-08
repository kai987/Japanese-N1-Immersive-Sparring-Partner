// EXPERIMENT ONLY: full canonical replay of validated answer-prefix rows.
// No repeated before arrays are expanded. Only the clean answer-only lab
// domain is supported; other production mutations use their original path.
import { decodeProgress, isRecord, isDate } from '../../src/lib/progress.ts'
import type { ReadingAttempt, StoredProgress } from '../../src/types.ts'
import type { PrefixNode, PrefixRow } from './prefix-reader.ts'

type Entry = { value: ReadingAttempt; additions: number; coverage: number[] }
type Question = { changes: number; signatures: Map<string, Entry> }
export type DirectReplayStats = { rows: number; nodes: number; firstEncounterVisits: number; coverageVisits: number;
  referencedBeforeEntries: number; outputAttempts: number }
export type DirectReplayResult = { progress: StoredProgress; stats: DirectReplayStats }
const maxAttempts = 100_000
const safeKey = (key:string) => !!key && !Object.hasOwn(Object.prototype,key) && key!=='prototype'
const signature = (a:ReadingAttempt) => JSON.stringify([a.answer,a.at])
const cleanAttempt = (a:unknown):a is ReadingAttempt => isRecord(a)&&Object.keys(a).length===2&&
  Object.hasOwn(a,'answer')&&Object.hasOwn(a,'at')&&typeof a.answer==='number'&&Number.isInteger(a.answer)&&
  a.answer>=0&&a.answer<4&&(a.at===null||typeof a.at==='string'&&Number.isFinite(Date.parse(a.at)))
const compare = (a:PrefixRow,b:PrefixRow) => a.clock-b.clock || a.id.localeCompare(b.id)
function validateBase(base:StoredProgress){
  if(!isRecord(base)||base.version!==2||Object.keys(base).length!==6||
    !Array.isArray(base.studyDates)||!base.studyDates.every(isDate)||decodeProgress(base).recovered)
    throw Error('Unsupported direct replay base')
  for(const field of ['vocab','grammar','readingAnswers','readingAttempts'] as const)
    if(!isRecord(base[field])||!Object.keys(base[field]).every(safeKey))throw Error('Unsupported direct replay base keys')
  let total=0
  for(const history of Object.values(base.readingAttempts)){
    if(!Array.isArray(history)||!history.every(cleanAttempt))throw Error('Unsupported base attempt metadata')
    total+=history.length
    if(total>maxAttempts)throw Error('Direct replay output budget exceeded')
  }
}

/** Internal fast path. Call only with the immutable, fully validated nodes
 * and rows retained by PrefixReader.accept. A canonical order tie is
 * rejected, rather than inventing a stable order across transports.
 *
 * For signature s, the original algorithm emits max(base count,
 * min_over_before_lists(count(s)) + total additions(s)).
 * A beforeRef endpoint contributes weight to every ancestor. The nodes
 * representing the kth occurrence of s on their paths partition the
 * endpoints containing at least k copies. Sum their subtree weights.
 * The largest k whose coverage equals the question's total row count
 * is exactly the original minimum. Empty beforeRefs count as rows but
 * contribute no signature coverage. This is a multiset intersection,
 * NOT a common sequence prefix. Each node is visited a bounded number
 * of times, even for an arbitrarily deep or branching history.
 */
export function replayValidatedPrefixes(base:StoredProgress,nodes:readonly PrefixNode[],rows:readonly PrefixRow[]):DirectReplayResult{
  validateBase(base)
  const value=structuredClone(base)
  const stats:DirectReplayStats={rows:rows.length,nodes:nodes.length,firstEncounterVisits:0,coverageVisits:0,
    referencedBeforeEntries:0,outputAttempts:0}
  const ordered=[...rows].sort(compare)
  if(ordered.some((row,i)=>i>0&&compare(ordered[i-1],row)>=0))throw Error('Ambiguous compact replay order')
  const questions=new Map<string,Question>(),seen=new Uint8Array(nodes.length+1)
  const weights=new Uint32Array(nodes.length+1)
  const firstChild=new Uint32Array(nodes.length+1),nextSibling=new Uint32Array(nodes.length+1)
  const entry=(q:Question,key:string,a:ReadingAttempt)=>{
    let found=q.signatures.get(key)
    if(!found){found={value:a,additions:0,coverage:[]};q.signatures.set(key,found)}
    return found
  }
  for(const row of ordered){
    let q=questions.get(row.question)
    if(!q){q={changes:0,signatures:new Map()};questions.set(row.question,q)}
    q.changes++
    value.readingAnswers[row.question]=row.answer
    if(row.beforeRef){
      weights[row.beforeRef]++
      stats.referencedBeforeEntries+=nodes[row.beforeRef-1].depth
    }
    // Match v1's first encounter order: each before list root-to-leaf,
    // then its addition, in canonical row order. A previously visited
    // ancestor's signatures are already in the ordered map. No path is
    // revisited beyond its first previously seen ancestor.
    const path:number[]=[]
    let ref=row.beforeRef
    while(ref&&!seen[ref]){
      seen[ref]=1;path.push(ref)
      ref=nodes[ref-1].parent
    }
    for(let i=path.length-1;i>=0;i--){
      const node=nodes[path[i]-1]
      entry(q,node.signature,node.attempt)
      stats.firstEncounterVisits++
    }
    const attempt={answer:row.answer,at:row.at}
    entry(q,signature(attempt),attempt).additions++
  }
  // Parent references are strictly smaller than children. Postorder
  // subtree weights require one reverse scan, including stale branches.
  for(let ref=nodes.length;ref>0;ref--){
    const parent=nodes[ref-1].parent
    weights[parent]+=weights[ref]
    nextSibling[ref]=firstChild[parent]
    firstChild[parent]=ref
  }
  // Iterative DFS avoids recursive stack overflow on a 100k-node chain.
  // Track the signature occurrence rank along the current root path.
  const active=new Map<string,number>(),stack:number[]=[]
  if(firstChild[0])stack.push(firstChild[0])
  while(stack.length){
    const item=stack.pop()!
    const ref=Math.abs(item),node=nodes[ref-1],key=node.signature
    if(item<0){
      const rank=active.get(key)!
      if(rank===1)active.delete(key);else active.set(key,rank-1)
      continue
    }
    if(nextSibling[ref])stack.push(nextSibling[ref])
    if(!weights[ref])continue
    const q=questions.get(node.question),summary=q?.signatures.get(key)
    if(!q||!summary)throw Error('Incomplete compact replay summary')
    const rank=(active.get(key)??0)+1
    active.set(key,rank)
    summary.coverage[rank-1]=(summary.coverage[rank-1]??0)+weights[ref]
    stats.coverageVisits++
    stack.push(-ref)
    if(firstChild[ref])stack.push(firstChild[ref])
  }
  let total=0
  for(const [key,history] of Object.entries(value.readingAttempts))if(!questions.has(key))total+=history.length
  for(const [key,q] of questions){
    const current=new Map<string,{value:ReadingAttempt;count:number}>()
    for(const attempt of value.readingAttempts[key]??[]){
      const sig=signature(attempt)
      current.set(sig,{value:attempt,count:(current.get(sig)?.count??0)+1})
    }
    for(const [sig,summary] of q.signatures){
      let minimum=0
      while(minimum<summary.coverage.length&&summary.coverage[minimum]===q.changes)minimum++
      const count=Math.max(current.get(sig)?.count??0,minimum+summary.additions)
      current.set(sig,{value:current.get(sig)?.value??summary.value,count})
    }
    const history:ReadingAttempt[]=[]
    for(const item of current.values()){
      if(!Number.isSafeInteger(item.count)||item.count<0||item.count>maxAttempts-total)
        throw Error('Direct replay output budget exceeded')
      total+=item.count
      for(let i=0;i<item.count;i++)history.push(structuredClone(item.value))
    }
    // Stable sort matches the original tie order, based on the base
    // signature map followed by first canonical encounter.
    history.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
    Object.defineProperty(value.readingAttempts,key,{value:history,writable:true,enumerable:true,configurable:true})
  }
  const decoded=decodeProgress(value)
  if(decoded.recovered)throw Error('Direct replay requires recovery review')
  // decodeProgress can also synthesize an attempt for a legacy answer-only
  // record. Charge those generated entries to the output budget too.
  stats.outputAttempts=Object.values(decoded.value.readingAttempts).reduce((sum,history)=>sum+history.length,0)
  if(stats.outputAttempts>maxAttempts)throw Error('Direct replay output budget exceeded')
  return {progress:decoded.value,stats}
}
