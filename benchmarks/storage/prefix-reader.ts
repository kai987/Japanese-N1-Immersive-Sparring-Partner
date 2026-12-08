// EXPERIMENT ONLY. Validate committed compact transport and reconstruct
// v1 operations lazily. The reader retains nodes and row IDs, not expanded
// historic before lists. Direct full replay works on accepted compact rows.
import type { ReadingAttempt, StoredProgress } from '../../src/types.ts'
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
export class PrefixReader{
  private nodes:PrefixNode[]=[]
  private committed=new Map<string,PrefixRow>()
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
    for(const row of acceptedRows.sort((a,b)=>a.revision-b.revision))this.committedOrder.push(row)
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
