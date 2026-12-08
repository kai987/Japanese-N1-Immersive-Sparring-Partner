// EXPERIMENT ONLY. Lossless backup of the answer-only prefix journal.
// Derived checkpoints, pending in-memory intents and other stores are NOT
// authoritative archive content. The lab always replays from initialProgress.
import { PrefixReader,type PrefixDelta } from './prefix-reader.ts'
import { initialProgress } from '../../src/lib/progress.ts'

const format='n1-prefix-journal-backup'
const base='initial-progress-v2'
export const prefixBackupLimits={payloadBytes:48*1024*1024,archiveBytes:64*1024*1024,rows:100000,nodes:100000,batch:1000} as const
const utf8=new TextEncoder()
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0
const scopeValid=(v:unknown):v is string=>typeof v==='string'&&/^lab-[a-z0-9-]{1,64}$/.test(v)
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>
  !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
const textOrder=(a:string,b:string)=>a<b?-1:a>b?1:0
// Count exactly the UTF-8 bytes TextEncoder would emit, including lone
// surrogate replacement, without allocating another archive-sized buffer.
export function boundedUtf8Length(text:unknown,limit:number,label='Prefix backup archive'){
  if(typeof text!=='string'||text.length>limit)throw Error(label+' size budget exceeded')
  let size=0
  for(let i=0;i<text.length;i++){
    const ch=text.charCodeAt(i)
    if(ch<0x80)size++
    else if(ch<0x800)size+=2
    else if(ch>=0xd800&&ch<=0xdbff&&i+1<text.length&&
      text.charCodeAt(i+1)>=0xdc00&&text.charCodeAt(i+1)<=0xdfff){size+=4;i++}
    else size+=3
    if(size>limit)throw Error(label+' size budget exceeded')
  }
  return size
}
function bytes(text:unknown,limit:number,label:string){
  boundedUtf8Length(text,limit,label)
  return utf8.encode(text as string)
}
async function digest(data:Uint8Array<ArrayBuffer>){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
}

/** Validate the actual persistent format, not merely the rendered answer
 * projection. A checksum detects accidental corruption, not authenticity.
 * Recompute replay and reject ambiguous ordering or invalid history. */
function validatedOrderedSnapshot(input:unknown):PrefixDelta{
  if(!exact(input,['scope','revision','count','nodeCount','nodes','rows'])||!scopeValid(input.scope)||
    !integer(input.revision)||!integer(input.count)||!integer(input.nodeCount)||
    input.revision>input.count||input.count>prefixBackupLimits.rows||input.nodeCount>prefixBackupLimits.nodes||
    (input.revision===0)!==(input.count===0)||(!input.count&&input.nodeCount!==0)||
    !Array.isArray(input.nodes)||!Array.isArray(input.rows)||
    input.nodes.length!==input.nodeCount||input.rows.length!==input.count)
    throw Error('Invalid prefix backup head')
  for(const node of input.nodes){
    if(!exact(node,['scope','question','ref','parent','depth','attempt','signature','revision'])||
      !exact(node.attempt,['answer','at']))throw Error('Invalid prefix backup node shape')
  }
  for(const row of input.rows){
    if(!exact(row,['scope','id','clock','question','answer','at','beforeRef','afterRef','revision'])||
      typeof row.id!=='string'||!row.id||row.id.length>512)throw Error('Invalid prefix backup row shape')
  }
  const snapshot=input as unknown as PrefixDelta
  const reader=new PrefixReader(snapshot.scope)
  reader.accept(snapshot)
  const nodes=[...snapshot.nodes].sort((a,b)=>a.ref-b.ref)
  const rows=[...snapshot.rows].sort((a,b)=>a.revision-b.revision||textOrder(a.id,b.id))
  const transitions=new Set<string>(),revisionSizes=new Map<number,number>()
  for(const node of nodes){
    const key=JSON.stringify([node.question,node.parent,node.signature])
    if(transitions.has(key))throw Error('Duplicate prefix transition in backup')
    transitions.add(key)
  }
  // Every newly allocated node must be part of a row's observed/extended
  // history in the SAME transaction. Otherwise an orphan could silently
  // change future token allocation even though replay appears identical.
  const reached=new Uint8Array(nodes.length+1)
  for(const row of rows){
    const n=(revisionSizes.get(row.revision)??0)+1
    if(n>prefixBackupLimits.batch)throw Error('Prefix backup transaction batch exceeds budget')
    revisionSizes.set(row.revision,n)
    if(nodes[row.afterRef-1].revision===row.revision)reached[row.afterRef]=1
  }
  for(let ref=nodes.length;ref>0;ref--){
    if(!reached[ref])throw Error('Orphan prefix node in backup')
    const node=nodes[ref-1]
    if(node.parent&&nodes[node.parent-1].revision===node.revision)reached[node.parent]=1
  }
  reader.replayDirect(initialProgress)
  return {scope:snapshot.scope,revision:snapshot.revision,count:snapshot.count,
    nodeCount:snapshot.nodeCount,nodes,rows}
}

// Public callers receive a defensive copy. Encoding serializes validated
// input synchronously before its first await; decoding owns the JSON parse.
export function validatePrefixBackupSnapshot(input:unknown):PrefixDelta{
  return structuredClone(validatedOrderedSnapshot(input))
}

export async function encodePrefixBackup(input:unknown):Promise<string>{
  const snapshot=validatedOrderedSnapshot(input)
  const payload=JSON.stringify({base,snapshot})
  const sha256=await digest(bytes(payload,prefixBackupLimits.payloadBytes,'Prefix backup payload'))
  const archive=JSON.stringify({format,version:1,payload,sha256})
  boundedUtf8Length(archive,prefixBackupLimits.archiveBytes,'Prefix backup archive')
  return archive
}
export async function decodePrefixBackup(archive:unknown):Promise<PrefixDelta>{
  boundedUtf8Length(archive,prefixBackupLimits.archiveBytes,'Prefix backup archive')
  const envelope:unknown=JSON.parse(archive as string)
  if(!exact(envelope,['format','version','payload','sha256'])||envelope.format!==format||envelope.version!==1||
    typeof envelope.payload!=='string'||typeof envelope.sha256!=='string'||!/^[a-f0-9]{64}$/.test(envelope.sha256))
    throw Error('Invalid prefix backup format or version')
  if(await digest(bytes(envelope.payload,prefixBackupLimits.payloadBytes,'Prefix backup payload'))!==envelope.sha256)
    throw Error('Invalid prefix backup checksum')
  const input:unknown=JSON.parse(envelope.payload)
  if(!exact(input,['base','snapshot'])||input.base!==base)throw Error('Unsupported prefix backup base')
  return validatedOrderedSnapshot(input.snapshot)
}
