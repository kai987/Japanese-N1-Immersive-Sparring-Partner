// EXPERIMENT ONLY: lossless semantic encoding of clean v1 answer histories.
// No production store imports this codec. References are local to one
// archive and are not a cross-tab synchronization or migration protocol.
import type { ReadingAttempt } from '../../src/types.ts'
import { decodeStorageMutation, type StorageChange, type StorageMutation } from '../../src/lib/storageMerge.ts'
import { isRecord } from '../../src/lib/progress.ts'

export const attemptArchiveBudget = { rows: 100_000, nodes: 100_000, historyLength: 100_000,
  changesPerRow: 256, serializedBytes: 32 * 1024 * 1024 } as const
type HistoryNode = [parent: number, attempt: ReadingAttempt]
type RefChange = { kind: 'attempt-ref'; path: string[]; beforeRef: number; add: ReadingAttempt[] }
type PackedChange = StorageChange | RefChange
type PackedMutation = Omit<StorageMutation,'changes'> & { changes: PackedChange[] }
type Archive = { format: 'n1-attempt-prefix-lab'; version: 1; nodes: HistoryNode[]; rows: PackedMutation[] }
type Answer = { id: string; clock: number; question: string; answer: number; at: string | null }
const utf8 = new TextEncoder()
const own = (object:object,key:string) => Object.hasOwn(object,key)
const exactKeys = (object:object,keys:string[]) => Object.keys(object).length===keys.length&&keys.every(key=>own(object,key))
const integer = (value:unknown):value is number => typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
function cleanAttempt(value:unknown):value is ReadingAttempt {
  return isRecord(value)&&exactKeys(value,['answer','at'])&&typeof value.answer==='number'&&
    Number.isInteger(value.answer)&&value.answer>=0&&value.answer<4&&
    (value.at===null||typeof value.at==='string'&&Number.isFinite(Date.parse(value.at)))
}
function checkedAttempts(value:unknown):asserts value is ReadingAttempt[]{
  if(!Array.isArray(value)||value.length>attemptArchiveBudget.historyLength||!value.every(cleanAttempt))
    throw Error('Unsupported or invalid attempt history')
}
function checkedRef(value:unknown,depths:readonly number[]):number{
  if(!integer(value)||value>=depths.length)throw Error('Invalid history reference')
  return value
}
function checkedRow(value:unknown,depths:readonly number[]):asserts value is PackedMutation{
  if(!isRecord(value)||!exactKeys(value,['version','id','clock','changes'])||value.version!==1||
    typeof value.id!=='string'||!value.id||!Number.isSafeInteger(value.clock)||
    !Array.isArray(value.changes)||value.changes.length>attemptArchiveBudget.changesPerRow)
    throw Error('Invalid compact journal envelope')
  let expansion=0
  const changes=value.changes.map(change=>{
    if(!isRecord(change))throw Error('Invalid compact change')
    if(change.kind==='attempt-ref'){
      if(!exactKeys(change,['kind','path','beforeRef','add'])||!Array.isArray(change.path)||
         change.path.length!==2||change.path[0]!=='readingAttempts'||typeof change.path[1]!=='string')
        throw Error('Invalid reference change')
      const ref=checkedRef(change.beforeRef,depths)
      checkedAttempts(change.add)
      expansion+=depths[ref]+change.add.length
      if(expansion>attemptArchiveBudget.historyLength)throw Error('Expanded row exceeds history budget')
      // Validate the original v1 shape without materializing its repeated
      // before array. All referenced nodes have already been checked.
      return {kind:'attempts',path:change.path,before:[],add:change.add}
    }
    if(change.kind==='attempts')throw Error('Inline attempt histories are not compact records')
    return change
  })
  if(!decodeStorageMutation({...value,changes}))throw Error('Invalid decoded mutation shape')
}

/** An immutable sequence is identified by its final node. Ref 0 is empty.
 * Interning by parent plus exact answer/time preserves duplicate occurrences
 * and different orders; a stale or branching before view is not collapsed
 * into a newer view. Only clean attempt objects are admitted. */
export class AttemptArchiveBuilder {
  private nodes:HistoryNode[]=[]
  private rows:PackedMutation[]=[]
  private depths:number[]=[0]
  private transitions=new Map<string,number>()

  private appendNode(parent:number,attempt:ReadingAttempt){
    const key=JSON.stringify([parent,attempt.answer,attempt.at])
    const prior=this.transitions.get(key)
    if(prior!==undefined)return prior
    if(this.nodes.length>=attemptArchiveBudget.nodes||this.depths[parent]>=attemptArchiveBudget.historyLength)
      throw Error('Attempt archive node budget exceeded')
    const index=this.nodes.length+1
    this.nodes.push([parent,structuredClone(attempt)])
    this.depths.push(this.depths[parent]+1)
    this.transitions.set(key,index)
    return index
  }
  private rollbackNodes(length:number){
    while(this.nodes.length>length){
      const [parent,attempt]=this.nodes.pop()!
      this.depths.pop()
      this.transitions.delete(JSON.stringify([parent,attempt.answer,attempt.at]))
    }
  }
  extendHistory(ref:number,additions:readonly ReadingAttempt[]):number{
    checkedRef(ref,this.depths)
    checkedAttempts(additions)
    if(this.depths[ref]+additions.length>attemptArchiveBudget.historyLength)throw Error('History length budget exceeded')
    const length=this.nodes.length
    try{
      let next=ref
      for(const attempt of additions)next=this.appendNode(next,attempt)
      return next
    }catch(error){this.rollbackNodes(length);throw error}
  }
  referenceHistory(history:readonly ReadingAttempt[]):number{
    return this.extendHistory(0,history)
  }
  private push(row:PackedMutation){
    if(this.rows.length>=attemptArchiveBudget.rows)throw Error('Attempt archive row budget exceeded')
    checkedRow(row,this.depths)
    this.rows.push(structuredClone(row))
  }
  /** Convert clean existing v1 mutations for a semantic roundtrip. Unknown
   * attempt metadata is rejected, never silently erased. Raw source bytes
   * must remain available separately; this is not a byte-exact migration. */
  appendLegacy(input:StorageMutation){
    const mutation=decodeStorageMutation(input)
    if(!mutation||!exactKeys(mutation,['version','id','clock','changes'])||!mutation.id||
       mutation.changes.length>attemptArchiveBudget.changesPerRow)throw Error('Unsupported legacy mutation')
    for(const change of mutation.changes)if(change.kind==='attempts'){
      if(!exactKeys(change,['kind','path','before','add']))throw Error('Unsupported legacy attempt metadata')
      checkedAttempts(change.before);checkedAttempts(change.add)
    }
    const length=this.nodes.length
    try{
      const changes:PackedChange[]=mutation.changes.map(change=>{
        if(change.kind!=='attempts')return structuredClone(change)
        return {kind:'attempt-ref',path:[...change.path],beforeRef:this.referenceHistory(change.before!),
          add:structuredClone(change.add!) as ReadingAttempt[]}
      })
      this.push({...mutation,changes})
    }catch(error){this.rollbackNodes(length);throw error}
  }
  /** Fast write for a new answer with an already known exact view reference.
   * The returned ref is the old sequence plus this answer, NOT necessarily
   * the merged visible state after a concurrent or out-of-order commit.
   * Callers must capture the actual displayed history in those cases.
   * Production use requires atomic durable reference/row writes. */
  appendAnswer(input:Answer,beforeRef:number):number{
    checkedRef(beforeRef,this.depths)
    const attempt={answer:input.answer,at:input.at}
    if(typeof input.id!=='string'||!input.id||!Number.isSafeInteger(input.clock)||
       typeof input.question!=='string'||!input.question||!cleanAttempt(attempt))
      throw Error('Invalid new answer')
    const length=this.nodes.length
    try{
      const afterRef=this.extendHistory(beforeRef,[attempt])
      this.push({version:1,id:input.id,clock:input.clock,changes:[
        {kind:'set',path:['readingAnswers',input.question],value:input.answer},
        {kind:'attempt-ref',path:['readingAttempts',input.question],beforeRef,add:[attempt]},
      ]})
      return afterRef
    }catch(error){this.rollbackNodes(length);throw error}
  }
  stats(){return {nodes:this.nodes.length,rows:this.rows.length}}
  serialize(){
    const archive:Archive={format:'n1-attempt-prefix-lab',version:1,nodes:this.nodes,rows:this.rows}
    const text=JSON.stringify(archive)
    if(utf8.encode(text).byteLength>attemptArchiveBudget.serializedBytes)throw Error('Serialized attempt archive exceeds budget')
    return text
  }
}

export class AttemptArchiveReader {
  private archive:Archive
  private depths:number[]=[0]
  constructor(text:string){
    if(typeof text!=='string'||text.length>attemptArchiveBudget.serializedBytes||
       utf8.encode(text).byteLength>attemptArchiveBudget.serializedBytes)throw Error('Attempt archive exceeds byte budget')
    const parsed:unknown=JSON.parse(text)
    if(!isRecord(parsed)||!exactKeys(parsed,['format','version','nodes','rows'])||
      parsed.format!=='n1-attempt-prefix-lab'||parsed.version!==1||
      !Array.isArray(parsed.nodes)||parsed.nodes.length>attemptArchiveBudget.nodes||
      !Array.isArray(parsed.rows)||parsed.rows.length>attemptArchiveBudget.rows)throw Error('Invalid attempt archive')
    for(const node of parsed.nodes){
      if(!Array.isArray(node)||node.length!==2||!cleanAttempt(node[1]))throw Error('Invalid history node')
      // Parent must already exist. Reject cycles, forward and missing
      // refs even if a particular corrupt node is not used by a row.
      const parent=checkedRef(node[0],this.depths),depth=this.depths[parent]+1
      if(depth>attemptArchiveBudget.historyLength)throw Error('History depth exceeds budget')
      this.depths.push(depth)
    }
    for(const row of parsed.rows)checkedRow(row,this.depths)
    this.archive=parsed as unknown as Archive
  }
  get length(){return this.archive.rows.length}
  history(ref:number):ReadingAttempt[]{
    checkedRef(ref,this.depths)
    const items=new Array<ReadingAttempt>(this.depths[ref])
    for(let index=items.length-1;index>=0;index--){
      const [parent,attempt]=this.archive.nodes[ref-1]
      items[index]=structuredClone(attempt)
      ref=parent
    }
    return items
  }
  at(index:number):StorageMutation{
    if(!integer(index)||index>=this.length)throw Error('Invalid archive row index')
    const row=this.archive.rows[index]
    const changes:StorageChange[]=row.changes.map(change=>change.kind==='attempt-ref'?
      {kind:'attempts',path:[...change.path],before:this.history(change.beforeRef),add:structuredClone(change.add)}:
      structuredClone(change))
    const decoded=decodeStorageMutation({...row,changes})
    if(!decoded)throw Error('Decoded compact mutation is invalid')
    return decoded
  }
  // Intentionally lazy: expanding every before list and retaining it at
  // once reintroduces quadratic memory use. Consumers own that tradeoff.
  *rows():IterableIterator<StorageMutation>{
    for(let index=0;index<this.length;index++)yield this.at(index)
  }
}
