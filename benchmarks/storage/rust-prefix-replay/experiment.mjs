// Shared Node / browser experiment. Uses the same validated DTOs,
// original v1 replay and comparison code in each JS engine.
import { PrefixReader } from '../prefix-reader.ts'
import { PrefixFixture,concentratedPrefix } from '../prefix-fixture.ts'
import { initialProgress,decodeProgress } from '../../../src/lib/progress.ts'
import { applyStorageMutations } from '../../../src/lib/storageMerge.ts'
import { packValidatedPrefix,numericJs,loadNumericWasm,materializeNumeric } from './adapter.mjs'
const assert=(condition,label)=>{if(!condition)throw Error(label)}
function same(a,b){
  if(Object.is(a,b))return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  if(Array.isArray(a))return a.length===b.length&&a.every((value,i)=>same(value,b[i]))
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&same(a[key],b[key]))
}
const equal=(a,b,label)=>assert(same(a,b),label)
const rejects=(fn,pattern,label)=>{
  try{fn()}catch(e){if(pattern.test(String(e)))return;throw e}
  throw Error(label)
}
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
function fixtureOperation(id,clock,question,before,add){
  return {version:1,id,clock,changes:[
    {kind:'set',path:['readingAnswers',question],value:add.answer},
    {kind:'attempts',path:['readingAttempts',question],before,add:[add]},
  ]}
}
function compareFixture(runtime,f,original,label){
  const snapshot=f.delta(),reader=new PrefixReader(f.scope)
  reader.accept(snapshot)
  const reference=reader.replayDirect(initialProgress)
  const packed=packValidatedPrefix(snapshot),js=numericJs(packed.words),wasm=runtime.run(packed.words).result
  equal(Array.from(wasm),Array.from(js),label+' packed words')
  equal(materializeNumeric(packed,js),reference,label+' numeric JS')
  equal(materializeNumeric(packed,wasm),reference,label+' Rust WASM')
  if(original){
    const full=decodeProgress(applyStorageMutations(initialProgress,original))
    assert(!full.recovered,label+' independent decoder')
    equal(reference.progress,full.value,label+' independent v1')
  }
}
function differential(runtime,trials){
  const a={answer:0,at:null},b={answer:1,at:null},c={answer:2,at:'2026-12-08T00:00:00Z'},d={answer:3,at:c.at}
  const samples=[a,b,c,d]
  compareFixture(runtime,new PrefixFixture(),[],'empty')
  const fixed=new PrefixFixture(),fixedRows=[]
  for(const [id,clock,q,before,add] of [
    ['first',10,'q1',[a,b,a],c],['stale',11,'q1',[b,a,a],c],['late',1,'q1',[a,a,b],d],
    ['second',4,'q2',[],a],['repeat',5,'q2',[a],a],['same-time',6,'q2',[a,a],b],
  ]){
    fixed.append(q,before,add,clock,id);fixedRows.push(fixtureOperation(id,clock,q,before,add))
  }
  compareFixture(runtime,fixed,fixedRows,'non-prefix minima and equal-time order')
  let seed=0x49
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>8}
  for(let trial=0;trial<trials;trial++){
    const f=new PrefixFixture(),original=[],views=new Map()
    for(let i=0;i<60;i++){
      const q='q'+random()%4,prior=views.get(q)??[[],[a,b,a],[b,a,a]]
      const before=structuredClone(prior[random()%prior.length])
      if(i%11===0)before.reverse()
      if(i%17===0)before.splice(0,1)
      const add=samples[random()%4],clock=i%7===0?random()%19:i+1,id='row-'+i
      f.append(q,before,add,clock,id);original.push(fixtureOperation(id,clock,q,before,add))
      prior.push([...before,add]);views.set(q,prior)
    }
    compareFixture(runtime,f,original,'branching trial '+trial)
  }
  const ambiguous=new PrefixFixture()
  ambiguous.append('q',[],a,1,'é');ambiguous.append('q',[],a,1,'e\u0301')
  const reader=new PrefixReader(ambiguous.scope);reader.accept(ambiguous.delta())
  if('é'.localeCompare('e\u0301')===0){
    rejects(()=>packValidatedPrefix(ambiguous.delta()),/Ambiguous/,'canonical tie was accepted')
    rejects(()=>reader.replayDirect(initialProgress),/Ambiguous/,'reference tie was accepted')
  }
  rejects(()=>runtime.run(new Uint32Array([1,1,1,1,1,0,0,0,0])),/rejected input/,'bad parent accepted')
  rejects(()=>runtime.run(new Uint32Array([1,1,1,1,0,0,1,0,0])),/rejected input/,'bad question accepted')
  // Verify WASM still works after a rejected invocation, including a
  // deep iterative chain and a highly repeated signature.
  compareFixture(runtime,concentratedPrefix(10000,true).fixture,null,'10k repeated chain')
  return {branchingOperations:trials*60,fixedOperations:fixedRows.length,repeatedChain:10000,malformedRejected:true}
}

function benchmark(runtime,count,repeated,rounds){
  const {fixture,history}=concentratedPrefix(count,repeated),snapshot=fixture.delta()
  const reader=new PrefixReader(fixture.scope)
  const start=performance.now();reader.accept(snapshot);const acceptMs=performance.now()-start
  const expected=repeated?[0,1,2,3].flatMap(answer=>history.filter(a=>a.answer===answer)):history
  const check=result=>{
    equal(result.progress.readingAttempts.q,expected,'large fixture output '+count)
    assert(result.progress.readingAnswers.q===history.at(-1).answer,'latest answer mismatch')
    assert(result.stats.referencedBeforeEntries===count*(count-1)/2,'before-list accounting mismatch')
    assert(result.stats.firstEncounterVisits===count-1&&result.stats.coverageVisits===count-1,'work counters mismatch')
  }
  const timings={direct:[],numericJs:[],wasm:[]}
  let packedBytes=0,outputBytes=0
  const run=mode=>{
    const t=performance.now()
    if(mode==='direct'){
      const result=reader.replayDirect(initialProgress),end=performance.now()
      check(result)
      return {totalMs:end-t}
    }
    const packed=packValidatedPrefix(snapshot),packedAt=performance.now()
    let out,kernelMs,inputCopyMs=0,outputCopyMs=0,linearMemoryBytes=null
    if(mode==='numericJs'){
      const k=performance.now();out=numericJs(packed.words);kernelMs=performance.now()-k
    }else{
      const result=runtime.run(packed.words)
      out=result.result;({kernelMs,inputCopyMs,outputCopyMs,linearMemoryBytes}=result)
    }
    const computed=performance.now(),result=materializeNumeric(packed,out),end=performance.now()
    packedBytes=packed.words.byteLength;outputBytes=out.byteLength
    check(result)
    return {totalMs:end-t,packMs:packedAt-t,kernelMs,inputCopyMs,outputCopyMs,
      materializeMs:end-computed,linearMemoryBytes}
  }
  const modes=['direct','numericJs','wasm']
  for(const mode of modes)run(mode) // one warmup per mode
  for(let round=0;round<rounds;round++){
    const order=modes.map((_,i)=>modes[(i+round)%modes.length])
    for(const mode of order)timings[mode].push(run(mode))
  }
  const medians=Object.fromEntries(Object.entries(timings).map(([mode,values])=>[
    mode,Object.fromEntries(Object.keys(values[0]).filter(k=>typeof values[0][k]==='number').map(k=>[k,median(values.map(v=>v[k]))])),
  ]))
  return {count,repeated,acceptMs,packedBytes,outputBytes,rounds,timings,medians}
}

export async function runExperiment(bytes,{trials=60,cases=[[10000,false],[50000,false],[100000,false],[100000,true]],rounds=5}={}){
  const start=performance.now(),runtime=await loadNumericWasm(bytes),loadMs=performance.now()-start
  const gates=differential(runtime,trials)
  const results=cases.map(([count,repeated])=>benchmark(runtime,count,repeated,rounds))
  return {wasmBytes:bytes.byteLength,loadMs,gates,results,
    scope:'Validated answer-only DTOs, fixed empty base. JS sort/intern and materialization included in numeric total; input/output copies measured separately. Validation, IndexedDB, storage restore and actual UI excluded. Linear memory high-water allocation is not total process/browser heap.'}
}
