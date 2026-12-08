import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { learningHistory } from './fixture.ts'
import { initialProgress,decodeProgress } from '../../src/lib/progress.ts'
import { applyStorageMutations } from '../../src/lib/storageMerge.ts'
import { buildCheckpoint,advanceCheckpoint,renderCheckpoint,sealCheckpoint,openCheckpoint } from './incremental-checkpoint.ts'
const scope='lab-benchmark',results=[]
const median=rows=>[...rows].sort((a,b)=>a-b)[Math.floor(rows.length/2)]
const measure=fn=>{const start=performance.now(),value=fn();return {value,ms:performance.now()-start}}
const timed=async fn=>{const start=performance.now(),value=await fn();return {value,ms:performance.now()-start}}
for(const count of [10000,50000]){
  const fixture=learningHistory(count),raws=fixture.entries.map(([,raw])=>raw)
  const rows=raws.map((raw,i)=>{const {id,clock}=JSON.parse(raw);return {scope,id,clock,raw,revision:Math.floor(i/1000)+1}})
  const revision=Math.ceil(count/1000),snapshot={rows,revision,count}
  const built=measure(()=>buildCheckpoint(scope,initialProgress,snapshot))
  const sealed=await timed(()=>sealCheckpoint(built.value))
  assert.deepEqual(renderCheckpoint(built.value),fixture.expected)
  const reopened=await timed(()=>openCheckpoint(sealed.value,scope,initialProgress))
  const attempt={answer:3,at:'2026-12-08T00:00:00Z'}
  const changes=[
    [{path:['vocab','checkpoint-new'],kind:'set',value:'mastered'}],
    [{path:['readingAnswers','stress-q-0'],kind:'set',value:3},{path:['readingAttempts','stress-q-0'],kind:'attempts',before:fixture.expected.readingAttempts['stress-q-0']??[],add:[attempt]}],
    [{path:['studyDates'],kind:'members',add:['2026-12-08'],remove:[]}],
  ]
  const mutations=raws.map(raw=>JSON.parse(raw)),samples=[]
  // Preparsed full replay is a conservative baseline: no transport or
  // historical JSON parsing cost is charged to the reference.
  for(let round=0;round<5;round++){
    let cp=reopened.value
    const history=[...mutations]
    const observations=[]
    for(let i=0;i<changes.length;i++){
      const mutation={version:1,id:'extra-'+i,clock:count+i+1,changes:changes[i]}
      const delta={revision:revision+i+1,count:count+i+1,rows:[{scope,id:mutation.id,clock:mutation.clock,raw:JSON.stringify(mutation),revision:revision+i+1}]}
      history.push(mutation)
      const full=()=>measure(()=>decodeProgress(applyStorageMutations(initialProgress,history)).value)
      const fast=()=>measure(()=>{const next=advanceCheckpoint(cp,delta);return {next,value:renderCheckpoint(next)}})
      let a,b
      if(round%2){b=fast();a=full()}else{a=full();b=fast()}
      assert.deepEqual(b.value.value,a.value)
      cp=b.value.next
      observations.push({kind:['mark','attempt','date'][i],fullMs:a.ms,incrementalMs:b.ms})
    }
    samples.push(observations)
  }
  const medians=Object.fromEntries(['mark','attempt','date'].map(kind=>[kind,{
    fullMs:median(samples.map(s=>s.find(x=>x.kind===kind).fullMs)),
    incrementalMs:median(samples.map(s=>s.find(x=>x.kind===kind).incrementalMs))}]))
  const late={scope,id:'late',clock:1,raw:JSON.stringify({version:1,id:'late',clock:1,changes:[{path:['vocab','late'],kind:'set',value:'review'}]}),revision:revision+1}
  assert.throws(()=>advanceCheckpoint(reopened.value,{revision:revision+1,count:count+1,rows:[late]}),/Late operation/)
  const rebuilt=measure(()=>buildCheckpoint(scope,initialProgress,{revision:revision+1,count:count+1,rows:[...rows,late]}))
  assert.deepEqual(renderCheckpoint(rebuilt.value),decodeProgress(applyStorageMutations(initialProgress,[...mutations,JSON.parse(late.raw)])).value)
  const item={count,attempts:fixture.attemptCount,checkpointBytes:Buffer.byteLength(sealed.value.payload),journalRawBytes:raws.reduce((sum,raw)=>sum+Buffer.byteLength(raw),0),
    buildMs:built.ms,sealMs:sealed.ms,openMs:reopened.ms,lateRebuildMs:rebuilt.ms,samples,medians}
  results.push(item)
  console.log('N1 checkpoint compute: '+JSON.stringify({...item,samples:undefined}))
}
const report={schema:1,node:process.version,results,scope:'Isolated Node compute: predecoded full canonical replay versus cloned checkpoint advance+render; no IDB I/O, React, migration, checkpoint persistence or mobile CPU.'}
if(process.env.N1_CHECKPOINT_REPORT){
  mkdirSync(dirname(process.env.N1_CHECKPOINT_REPORT),{recursive:true})
  writeFileSync(process.env.N1_CHECKPOINT_REPORT,JSON.stringify(report,null,2)+'\n')
}
