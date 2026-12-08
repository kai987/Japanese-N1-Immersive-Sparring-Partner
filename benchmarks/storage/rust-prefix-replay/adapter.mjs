// EXPERIMENT ONLY. JS preserves canonical locale-sensitive ordering,
// exact signature identity and final v1-compatible progress decoding.
// Only the integer multiset kernel crosses the WASM boundary.
import { initialProgress,decodeProgress } from '../../../src/lib/progress.ts'

const LIMIT=100000
const compare=(a,b)=>a.clock-b.clock||a.id.localeCompare(b.id)
const int=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max

// Internal experiment: callers must first accept this exact immutable
// snapshot through PrefixReader. No storage mutation or production import.
export function packValidatedPrefix(snapshot){
  const {nodes,rows}=snapshot
  if(nodes.length>LIMIT||rows.length>LIMIT)throw Error('Numeric prefix size budget exceeded')
  const ordered=[...rows].sort(compare)
  if(ordered.some((row,i)=>i>0&&compare(ordered[i-1],row)>=0))throw Error('Ambiguous compact replay order')
  const sortedNodes=[...nodes].sort((a,b)=>a.ref-b.ref)
  const questions=[],questionIds=new Map(),keyMaps=[],metadata=[],keyQuestions=[]
  const parents=new Uint32Array(nodes.length),nodeKeys=new Uint32Array(nodes.length)
  const before=new Uint32Array(rows.length),rowKeys=new Uint32Array(rows.length)
  function intern(node){
    let q=questionIds.get(node.question)
    if(q===undefined){q=questions.length;questionIds.set(node.question,q);questions.push(node.question);keyMaps.push(new Map())}
    let key=keyMaps[q].get(node.signature)
    if(key===undefined){
      key=metadata.length;keyMaps[q].set(node.signature,key)
      metadata.push({question:q,answer:node.attempt.answer,at:node.attempt.at})
      keyQuestions.push(q)
    }
    return key
  }
  for(let i=0;i<sortedNodes.length;i++){
    const node=sortedNodes[i]
    if(node.ref!==i+1||!int(node.parent,i))throw Error('Invalid numeric prefix ancestry')
    parents[i]=node.parent;nodeKeys[i]=intern(node)
  }
  const latest=new Map()
  let referencedBeforeEntries=0
  for(let i=0;i<ordered.length;i++){
    const row=ordered[i],after=sortedNodes[row.afterRef-1]
    if(!after||after.parent!==row.beforeRef||after.question!==row.question||
      after.attempt.answer!==row.answer||after.attempt.at!==row.at||
      !int(row.beforeRef,nodes.length))throw Error('Invalid numeric prefix row')
    before[i]=row.beforeRef;rowKeys[i]=nodeKeys[row.afterRef-1]
    if(row.beforeRef)referencedBeforeEntries+=sortedNodes[row.beforeRef-1].depth
    latest.set(row.question,row.answer)
  }
  const words=new Uint32Array(4+parents.length+nodeKeys.length+keyQuestions.length+before.length+rowKeys.length)
  words.set([nodes.length,rows.length,metadata.length,questions.length])
  let offset=4
  for(const part of [parents,nodeKeys,keyQuestions,before,rowKeys]){words.set(part,offset);offset+=part.length}
  return {words,metadata,questions,latest,referencedBeforeEntries}
}

// Matched numeric JS control: same flat arrays and algorithm as Rust.
// This separates representation changes from language/runtime effects.
export function numericJs(words){
  const [n,r,k,q]=words
  const parents=words.subarray(4,4+n),keys=words.subarray(4+n,4+2*n)
  const keyQuestions=words.subarray(4+2*n,4+2*n+k)
  const before=words.subarray(4+2*n+k,4+2*n+k+r),rowKeys=words.subarray(4+2*n+k+r)
  const offsets=new Uint32Array(k+1)
  for(const key of keys)offsets[key+1]++
  for(let i=1;i<=k;i++)offsets[i]+=offsets[i-1]
  const weights=new Uint32Array(n+1),seen=new Uint8Array(n+1),encountered=new Uint8Array(k)
  const order=new Uint32Array(k),additions=new Uint32Array(k),changes=new Uint32Array(q)
  const path=[]
  let size=0,firstVisits=0,coverageVisits=0
  const encounter=key=>{if(!encountered[key]){encountered[key]=1;order[size++]=key}}
  for(let i=0;i<r;i++){
    const key=rowKeys[i];let ref=before[i]
    changes[keyQuestions[key]]++
    if(ref)weights[ref]++
    path.length=0
    while(ref&&!seen[ref]){seen[ref]=1;path.push(ref);ref=parents[ref-1]}
    for(let j=path.length-1;j>=0;j--){encounter(keys[path[j]-1]);firstVisits++}
    encounter(key);additions[key]++
  }
  const firstChild=new Uint32Array(n+1),nextSibling=new Uint32Array(n+1)
  for(let ref=n;ref>0;ref--){
    const p=parents[ref-1];weights[p]+=weights[ref];nextSibling[ref]=firstChild[p];firstChild[p]=ref
  }
  const coverage=new Uint32Array(n),active=new Uint32Array(k),stack=[]
  if(firstChild[0])stack.push(firstChild[0])
  while(stack.length){
    const item=stack.pop(),ref=Math.abs(item),key=keys[ref-1]
    if(item<0){active[key]--;continue}
    if(nextSibling[ref])stack.push(nextSibling[ref])
    if(!weights[ref])continue
    const index=offsets[key]+active[key]++
    coverage[index]+=weights[ref];coverageVisits++
    stack.push(-ref)
    if(firstChild[ref])stack.push(firstChild[ref])
  }
  const out=new Uint32Array(4+2*k)
  let total=0
  for(let i=0;i<size;i++){
    const key=order[i],required=changes[keyQuestions[key]]
    let minimum=0
    for(let p=offsets[key];p<offsets[key+1]&&coverage[p]===required;p++)minimum++
    const count=minimum+additions[key]
    total+=count
    if(total>LIMIT)throw Error('Numeric output budget exceeded')
    out[4+2*i]=key;out[5+2*i]=count
  }
  out.set([size,total,firstVisits,coverageVisits])
  return out
}

export async function loadNumericWasm(bytes){
  const compiled=await WebAssembly.compile(bytes)
  const instance=await WebAssembly.instantiate(compiled,{})
  const {memory,alloc_words,free_words,replay_words}=instance.exports
  if(!(memory instanceof WebAssembly.Memory)||[alloc_words,free_words,replay_words].some(f=>typeof f!=='function'))
    throw Error('Invalid numeric WASM exports')
  return {run(words){
    if(!(words instanceof Uint32Array)||words.length<4||words.length>4+5*LIMIT||words[2]>LIMIT)
      throw Error('Invalid numeric WASM input length')
    const outLen=4+2*words[2]
    let input=0,output=0
    const start=performance.now()
    try{
      input=alloc_words(words.length);output=alloc_words(outLen)
      if(!input||!output)throw Error('Numeric WASM allocation failed')
      // Reacquire views after all allocations and after kernel execution:
      // a Rust allocation can grow linear memory, detaching old views.
      new Uint32Array(memory.buffer,input,words.length).set(words)
      const copied=performance.now(),status=replay_words(input,words.length,output,outLen)
      const executed=performance.now()
      if(status!==0)throw Error('Numeric WASM rejected input: '+status)
      const result=new Uint32Array(memory.buffer,output,outLen).slice()
      const outputCopied=performance.now()
      return {result,inputCopyMs:copied-start,kernelMs:executed-copied,outputCopyMs:outputCopied-executed,
        linearMemoryBytes:memory.buffer.byteLength}
    }finally{
      if(output)free_words(output,outLen)
      if(input)free_words(input,words.length)
    }
  }}
}

export function materializeNumeric(packed,out){
  const {words,metadata,questions,latest,referencedBeforeEntries}=packed
  const [n,r,k]=words
  if(out.length!==4+2*k||!int(out[0],k)||!int(out[1],LIMIT)||!int(out[2],n)||!int(out[3],n))
    throw Error('Invalid numeric output header')
  const progress=structuredClone(initialProgress),seen=new Set(),histories=new Map()
  for(const [q,answer] of latest){progress.readingAnswers[q]=answer;histories.set(q,[])}
  let total=0
  for(let i=0;i<out[0];i++){
    const key=out[4+2*i],count=out[5+2*i],item=metadata[key]
    if(!item||seen.has(key)||!int(count,LIMIT-total))throw Error('Invalid numeric output entry')
    const history=histories.get(questions[item.question])
    if(!history)throw Error('Unknown numeric output question')
    seen.add(key);total+=count
    for(let j=0;j<count;j++)history.push({answer:item.answer,at:item.at})
  }
  if(total!==out[1])throw Error('Numeric output count mismatch')
  for(const [q,history] of histories){
    if(!history.length)throw Error('Missing numeric output answer history')
    history.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
    Object.defineProperty(progress.readingAttempts,q,{value:history,writable:true,enumerable:true,configurable:true})
  }
  const decoded=decodeProgress(progress)
  if(decoded.recovered)throw Error('Numeric output requires recovery review')
  return {progress:decoded.value,stats:{rows:r,nodes:n,firstEncounterVisits:out[2],coverageVisits:out[3],
    referencedBeforeEntries,outputAttempts:total}}
}
