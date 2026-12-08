import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PrefixReader } from './prefix-reader.ts'
import { concentratedPrefix } from './prefix-fixture.ts'
import { initialProgress,decodeProgress } from '../../src/lib/progress.ts'
import { applyStorageMutations } from '../../src/lib/storageMerge.ts'
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
const results=[]
for(const count of [100,500,1000,5000,10000,50000]){
  const {fixture,history}=concentratedPrefix(count)
  const delta=fixture.delta()
  const reader=new PrefixReader(fixture.scope)
  const start=performance.now();reader.accept(delta);const acceptMs=performance.now()-start
  const samples={direct:[],expanded:[]}
  const check=result=>{
    assert.deepEqual(result.progress.readingAttempts.q,history)
    assert.equal(result.progress.readingAnswers.q,history.at(-1).answer)
    assert.equal(result.stats.referencedBeforeEntries,count*(count-1)/2)
    assert.ok(result.stats.firstEncounterVisits<=count&&result.stats.coverageVisits<=count)
  }
  const direct=()=>{
    const t=performance.now(),result=reader.replayDirect(initialProgress),elapsed=performance.now()-t
    check(result);return {elapsed,stats:result.stats}
  }
  const expanded=()=>{
    const t=performance.now()
    const decoded=decodeProgress(applyStorageMutations(initialProgress,delta.rows.map(row=>reader.expand(row))))
    const elapsed=performance.now()-t
    assert.equal(decoded.recovered,false);assert.deepEqual(decoded.value.readingAttempts.q,history)
    return elapsed
  }
  const warm=direct()
  // Exact expansion plus replay is measured only at bounded sizes. Do
  // not allocate 12.5m/50m/1.25bn expanded before entries for larger rows.
  if(count<=1000)expanded()
  for(let round=0;round<5;round++){
    if(round%2&&count<=1000)samples.expanded.push(expanded())
    samples.direct.push(direct().elapsed)
    if(!(round%2)&&count<=1000)samples.expanded.push(expanded())
  }
  const item={count,acceptMs,stats:warm.stats,samples,medianMs:{direct:median(samples.direct),
    expanded:samples.expanded.length?median(samples.expanded):null}}
  results.push(item)
  console.log('N1 compact direct replay: '+JSON.stringify(item))
}
if(process.env.N1_PREFIX_REPLAY_REPORT){
  mkdirSync(dirname(process.env.N1_PREFIX_REPLAY_REPORT),{recursive:true})
  writeFileSync(process.env.N1_PREFIX_REPLAY_REPORT,JSON.stringify({schema:1,node:process.version,results,
    scope:'Isolated Node compact DTO reader validation and direct answer-only full replay; bounded reference includes lazy expansion + canonical v1 replay. 5k/10k/50k direct only. No browser transaction/UI or memory measurement; counts are exact work counters.'},null,2)+'\n')
}
