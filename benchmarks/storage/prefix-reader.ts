// EXPERIMENT ONLY. Validate committed compact transport and reconstruct
// v1 operations lazily. The reader retains nodes and row IDs, not expanded
// historic before lists. Direct full replay works on accepted compact rows.
import type { ReadingAttempt, StoredProgress } from '../../src/types.ts'
import { initialProgress } from '../../src/lib/progress.ts'
import { replayValidatedPrefixes } from './prefix-direct-replay.ts'
import { advanceValidatedCompact, type CompactCheckpoint } from './compact-prefix-checkpoint.ts'
import { decodeStorageMutation, type StorageMutation } from '../../src/lib/storageMerge.ts'
import type { JournalSnapshot } from './incremental-checkpoint.ts'
export type PrefixToken={scope:string;question:string;ref:number;depth:number}
export type PrefixNode={scope:string;question:string;ref:number;parent:number;depth:number;attempt:ReadingAttempt;signature:string;revision:number}
export type PrefixRow={scope:string;id:string;clock:number;question:string;answer:number;at:string|null;beforeRef:number;afterRef:number;revision:number}
export type PrefixDelta={scope:string;revision:number;count:number;nodeCount:number;nodes:PrefixNode[];rows:PrefixRow[]}
const integer=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0
const question=(x:unknown):x is string=>typeof x==='string'&&!!x&&x.length<=512&&!Object.hasOwn(Object.prototype,x)&&x!=='prototype'
const attempt=(x:ReadingAttempt)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===2&&Object.hasOwn(x,'answer')&&Object.hasOwn(x,'at')&&
  Number.isInteger(x.answer)&&x.answer>=0&&x.answer<4&&(x.at===null||typeof x.at==='string'&&Number.isFinite(Date.parse(x.at)))
const sig=(a:ReadingAttempt)=>JSON.stringify([a.answer,a.at])
type AdaptiveCache={count:number;revision:number;nodeCount:number;progress:StoredProgress;
  zeroMinimum:Set<string>;last:PrefixRow|undefined;attemptCount:number}
const compareRows=(a:PrefixRow,b:PrefixRow)=>a.clock-b.clock||a.id.localeCompare(b.id)
function freezeProjection(progress:StoredProgress){
  for(const history of Object.values(progress.readingAttempts)){
    for(const attempt of history)Object.freeze(attempt)
    Object.freeze(history)
  }
  for(const value of [progress.vocab,progress.grammar,progress.readingAnswers,progress.readingAttempts,progress.studyDates])Object.freeze(value)
  return Object.freeze(progress)
}
export class PrefixReader{
  private adaptive:AdaptiveCache|undefined
  private nodes:PrefixNode[]=[]
  private committed=new Map<string,PrefixRow>()
  private recentAfter=new Map<string,number>()
  // Append-only revision order, separate from canonical replay order.
  private committedOrder:PrefixRow[]=[]
  private revision=0
  private count=0
  readonly scope:string
  constructor(scope:string){
    if(!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid reader scope')
    this.scope=scope
  }
  stats(){return {revision:this.revision,count:this.count,nodeCount:this.nodes.length}}
  accept(delta:PrefixDelta){
    if(delta.scope!==this.scope||!integer(delta.revision)||!integer(delta.count)||!integer(delta.nodeCount)||
      delta.revision<this.revision||delta.revision>delta.count||delta.count>100000||delta.nodeCount>100000||
      !Array.isArray(delta.nodes)||!Array.isArray(delta.rows)||
      delta.nodes.length!==delta.nodeCount-this.nodes.length||delta.rows.length!==delta.count-this.count)
      throw Error('Inconsistent prefix delta')
    const rev=(x:number)=>integer(x)&&x>this.revision&&x<=delta.revision
    const ordered=[...delta.nodes].sort((a,b)=>a.ref-b.ref),incoming:PrefixNode[]=[]
    const get=(ref:number)=>ref<=this.nodes.length?this.nodes[ref-1]:incoming[ref-this.nodes.length-1]
    for(const node of ordered){
      const expected=this.nodes.length+incoming.length+1
      if(!node||node.scope!==this.scope||node.ref!==expected||!integer(node.parent)||node.parent>=node.ref||
        !question(node.question)||!rev(node.revision)||node.revision<(get(expected-1)?.revision??0)||!integer(node.depth)||node.depth<1||node.depth>100000||
        !attempt(node.attempt)||node.signature!==sig(node.attempt))throw Error('Invalid prefix node')
      const parent=node.parent?get(node.parent):undefined
      if(node.parent&&(!parent||parent.question!==node.question||parent.revision>node.revision)||
        node.depth!==(parent?.depth??0)+1)throw Error('Broken prefix ancestry')
      incoming.push(structuredClone(node))
    }
    const ids=new Set<string>(),revisions=new Set<number>(),acceptedRows:PrefixRow[]=[]
    for(const row of delta.rows){
      if(!row||row.scope!==this.scope||typeof row.id!=='string'||!row.id||this.committed.has(row.id)||ids.has(row.id)||
        !Number.isSafeInteger(row.clock)||!question(row.question)||!rev(row.revision)||
        !integer(row.beforeRef)||!integer(row.afterRef)||row.afterRef<1||
        !attempt({answer:row.answer,at:row.at}))throw Error('Invalid prefix row')
      const before=row.beforeRef?get(row.beforeRef):undefined,after=get(row.afterRef)
      if((row.beforeRef&&(!before||before.question!==row.question||before.revision>row.revision))||
        !after||after.question!==row.question||after.parent!==row.beforeRef||
        after.revision>row.revision||after.signature!==sig({answer:row.answer,at:row.at}))throw Error('Invalid observed history reference')
      ids.add(row.id);revisions.add(row.revision)
      acceptedRows.push({scope:row.scope,id:row.id,clock:row.clock,question:row.question,answer:row.answer,at:row.at,
        beforeRef:row.beforeRef,afterRef:row.afterRef,revision:row.revision})
    }
    if(revisions.size!==delta.revision-this.revision||incoming.some(node=>!revisions.has(node.revision)))
      throw Error('Missing committed prefix revision')
    // All checks precede installation. Failed delta leaves old state intact.
    for(const node of incoming)this.nodes.push(node)
    for(const row of acceptedRows)this.committed.set(row.id,row)
    for(const row of acceptedRows.sort((a,b)=>a.revision-b.revision)){
      this.committedOrder.push(row)
      this.recentAfter.set(row.question,row.afterRef)
    }
    this.revision=delta.revision;this.count=delta.count
  }
  history(token:PrefixToken):ReadingAttempt[]{
    if(token.scope!==this.scope||!question(token.question)||!integer(token.ref)||!integer(token.depth))throw Error('Invalid history token')
    const node=token.ref?this.nodes[token.ref-1]:undefined
    if(token.ref&&(!node||node.question!==token.question||node.depth!==token.depth)||
      !token.ref&&token.depth!==0)throw Error('Unknown history token')
    const items=new Array<ReadingAttempt>(token.depth)
    let ref=token.ref
    for(let i=items.length-1;i>=0;i--){
      const n=this.nodes[ref-1]
      items[i]=structuredClone(n.attempt);ref=n.parent
    }
    return items
  }
  /** A recent accepted receipt is only a candidate, not authority for
   * the displayed merged view. The caller must compare exact ancestry.
   * This bounded one-candidate index is reconstructed on cold reopen. */
  recentToken(key:string):PrefixToken|undefined{
    const ref=this.recentAfter.get(key)
    if(ref===undefined)return undefined
    const node=this.nodes[ref-1]
    return {scope:this.scope,question:key,ref,depth:node.depth}
  }
  /** Exact token comparison without allocating an expanded history or
   * cloning every attempt. Walk backwards through the validated ancestry. */
  matchesHistory(token:PrefixToken,history:readonly ReadingAttempt[]):boolean{
    if(token.scope!==this.scope||!question(token.question)||!integer(token.ref)||!integer(token.depth)||
      token.depth!==history.length)return false
    const node=token.ref?this.nodes[token.ref-1]:undefined
    if(token.ref?(!node||node.question!==token.question||node.depth!==token.depth):token.depth!==0)return false
    let ref=token.ref
    for(let i=history.length-1;i>=0;i--){
      const n=this.nodes[ref-1],a=history[i]
      if(!n||!a||n.attempt.answer!==a.answer||n.attempt.at!==a.at)return false
      ref=n.parent
    }
    return ref===0
  }
  /** Warm answer-only projection for the lab's fixed empty base.
   * Once a question has an empty before-list witness, its canonical
   * multiset minimum is zero forever. With a single canonically newer
   * row and a strictly later time (or the same exact final signature),
   * only one sorted output attempt and latest answer change. Share
   * frozen old entries, never clone the full checkpoint. All other
   * cases use the original full direct replay. No persisted cache. */
  replayAdaptive():{progress:StoredProgress;mode:'direct'|'tail'|'unchanged'}{
    const cached=this.adaptive,head=this.stats()
    if(cached&&cached.count===head.count&&cached.revision===head.revision&&cached.nodeCount===head.nodeCount)
      return {progress:cached.progress,mode:'unchanged'}
    if(cached&&head.count===cached.count+1){
      const row=this.committedOrder[cached.count]
      const old=cached.progress.readingAttempts[row.question],last=old?.at(-1)
      const timeOrder=last?(last.at??'').localeCompare(row.at??''):-1
      const orderedTime=timeOrder<0||timeOrder===0&&last?.answer===row.answer&&last.at===row.at
      const zero=cached.zeroMinimum.has(row.question)||(!old&&row.beforeRef===0)
      if(zero&&orderedTime&&cached.attemptCount<100000&&(!cached.last||compareRows(cached.last,row)<0)){
        const attempt=Object.freeze({answer:row.answer,at:row.at})
        const history=[...(old??[]),attempt];Object.freeze(history)
        const readingAttempts={...cached.progress.readingAttempts,[row.question]:history}
        const readingAnswers={...cached.progress.readingAnswers,[row.question]:row.answer}
        Object.freeze(readingAttempts);Object.freeze(readingAnswers)
        const progress=Object.freeze({...cached.progress,readingAttempts,readingAnswers})
        // The witness set is private, not part of any returned projection.
        if(row.beforeRef===0)cached.zeroMinimum.add(row.question)
        this.adaptive={...head,progress,zeroMinimum:cached.zeroMinimum,last:row,attemptCount:cached.attemptCount+1}
        return {progress,mode:'tail'}
      }
    }
    const full=this.replayDirect(initialProgress),zeroMinimum=new Set<string>()
    let last:PrefixRow|undefined
    for(const row of this.committed.values()){
      if(row.beforeRef===0)zeroMinimum.add(row.question)
      if(!last||compareRows(last,row)<0)last=row
    }
    const progress=freezeProjection(full.progress)
    this.adaptive={...head,progress,zeroMinimum,last,attemptCount:full.stats.outputAttempts}
    return {progress,mode:'direct'}
  }
  /** Full direct replay uses only the reader's validated immutable rows,
   * never caller-supplied mutable delta objects. */
  replayDirect(base:StoredProgress){
    return replayValidatedPrefixes(base,this.nodes,[...this.committed.values()])
  }
  /** A reopened reader still validates the complete compact journal before
   * accepting a saved cache. Never treat the cache as durable authority.
   * Count/revision/node-count boundaries must identify a complete revision
   * of this same immutable lab database, not an arbitrary partial batch. */
  compactCheckpoint(base:StoredProgress,previous?:CompactCheckpoint){
    if(previous){
      const {revision,count,nodeCount,last}=previous
      const boundary=last?this.committed.get(last.id):undefined
      if(previous.version!==1||previous.scope!==this.scope||!integer(revision)||!integer(count)||!integer(nodeCount)||
        revision>this.revision||count>this.count||nodeCount>this.nodes.length||
        (count===0)!==(revision===0)||(count===0)!==(last===null)||
        (count>0&&this.committedOrder[count-1]?.revision!==revision)||
        (this.committedOrder[count]?.revision??Infinity)<=revision||
        (nodeCount>0&&(this.nodes[nodeCount-1]?.revision??Infinity)>revision)||
        (this.nodes[nodeCount]?.revision??Infinity)<=revision||
        (last&&(!boundary||boundary.clock!==last.clock||boundary.revision>revision)))
        throw Error('Compact checkpoint does not match a committed head')
    }
    return advanceValidatedCompact(this.scope,base,this.nodes,
      this.committedOrder.slice(previous?.count??0),this.stats(),previous)
  }
  expand(row:PrefixRow):StorageMutation{
    const accepted=this.committed.get(row.id)
    if(!accepted||row.scope!==this.scope||Object.keys(accepted).some(key=>accepted[key as keyof PrefixRow]!==row[key as keyof PrefixRow]))
      throw Error('Unknown or changed committed row')
    row=accepted
    const after=this.nodes[row.afterRef-1]
    const before=row.beforeRef?this.nodes[row.beforeRef-1]:undefined
    if(!after||after.parent!==row.beforeRef||after.question!==row.question||
      after.signature!==sig({answer:row.answer,at:row.at})||row.beforeRef&&!before)throw Error('Invalid row reference')
    const history=this.history({scope:this.scope,question:row.question,ref:row.beforeRef,depth:before?.depth??0})
    const mutation:StorageMutation={version:1,id:row.id,clock:row.clock,changes:[
      {kind:'set',path:['readingAnswers',row.question],value:row.answer},
      {kind:'attempts',path:['readingAttempts',row.question],before:history,add:[{answer:row.answer,at:row.at}]},
    ]}
    if(!decodeStorageMutation(mutation))throw Error('Invalid expanded mutation')
    return mutation
  }
  /** Use only bounded expansions with the existing checkpoint API. Large
   * full histories should use replayDirect rather than mass expansion. */
  checkpointDelta(delta:PrefixDelta,limit=200000):JournalSnapshot{
    let total=0
    for(const row of delta.rows){
      total+=(row.beforeRef?this.nodes[row.beforeRef-1]?.depth??Infinity:0)+1
      if(total>limit)throw Error('Expanded checkpoint batch exceeds budget')
    }
    return {revision:delta.revision,count:delta.count,rows:delta.rows.map(row=>({
      scope:this.scope,id:row.id,clock:row.clock,revision:row.revision,raw:JSON.stringify(this.expand(row)),
    }))}
  }
}
