import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { AttemptArchiveBuilder,AttemptArchiveReader } from './attempt-prefix-codec.ts'

const results=[]
for(const count of [100,1000,5000,10000]){
  const builder=new AttemptArchiveBuilder(),history=[]
  let ref=0,legacyBytes=0,priorValueBytes=0,lastLegacyBytes=0
  const samples=new Set([0,1,Math.floor(count/2),count-1])
  const expected=new Map()
  const start=performance.now()
  for(let index=0;index<count;index++){
    const attempt={answer:index%4,at:new Date(Date.UTC(2026,11,8)+index*1000).toISOString()}
    const input={id:'answer-'+index,clock:index+1,question:'q',...attempt}
    const legacy={version:1,id:input.id,clock:input.clock,changes:[
      {kind:'set',path:['readingAnswers','q'],value:input.answer},
      {kind:'attempts',path:['readingAttempts','q'],before:[],add:[attempt]},
    ]}
    // Exact compact-JSON byte count of every legacy row, without allocating
    // the quadratic repeated before arrays. The empty [] is already present;
    // add the UTF-8 element bytes and commas. Verify against direct JSON
    // serialization for every small fixture row and sampled large rows.
    const bytes=Buffer.byteLength(JSON.stringify(legacy))+priorValueBytes+Math.max(0,index-1)
    if(count<=100||samples.has(index)){
      legacy.changes[1].before=history.slice()
      assert.equal(Buffer.byteLength(JSON.stringify(legacy)),bytes)
      if(samples.has(index))expected.set(index,legacy)
    }
    legacyBytes+=bytes;lastLegacyBytes=bytes
    priorValueBytes+=Buffer.byteLength(JSON.stringify(attempt))
    ref=builder.appendAnswer(input,ref)
    history.push(attempt)
  }
  const buildMs=performance.now()-start
  const sealStart=performance.now(),text=builder.serialize(),serializeMs=performance.now()-sealStart
  const openStart=performance.now(),reader=new AttemptArchiveReader(text),openMs=performance.now()-openStart
  assert.deepEqual(builder.stats(),{nodes:count,rows:count})
  const sampled=[]
  for(const [index,row] of expected){
    const started=performance.now(),actual=reader.at(index),elapsedMs=performance.now()-started
    assert.deepEqual(actual,row)
    sampled.push({index,elapsedMs})
  }
  assert.deepEqual(reader.history(ref),history)
  const result={count,legacyRawJsonBytes:legacyBytes,lastLegacyRowBytes:lastLegacyBytes,
    compactArchiveBytes:Buffer.byteLength(text),nodes:builder.stats().nodes,buildMs,serializeMs,openMs,sampled}
  results.push(result)
  console.log('N1 concentrated attempts: '+JSON.stringify(result))
}
const report={schema:1,node:process.version,results,scope:'Sequential unique timestamps and one question, exact v1 raw JSON byte accounting verified by direct samples versus full compact archive JSON including nodes. In-memory lab; no IDB, durable transaction, full replay, production save latency, or gzip comparison. Direct-reference writer assumes exact observed before-view ref.'}
if(process.env.N1_ATTEMPT_REPORT){
  mkdirSync(dirname(process.env.N1_ATTEMPT_REPORT),{recursive:true})
  writeFileSync(process.env.N1_ATTEMPT_REPORT,JSON.stringify(report,null,2)+'\n')
}
