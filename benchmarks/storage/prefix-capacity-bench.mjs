// Isolated Node processes: identical input histories for direct and
// guarded warm projection; a separate process measures archive roundtrip.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync,writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PrefixReader } from './prefix-reader.ts'
import { concentratedPrefix } from './prefix-fixture.ts'
import { encodePrefixBackup,decodePrefixBackup } from './prefix-backup.ts'
import { initialProgress } from '../../src/lib/progress.ts'
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)]
const memory=()=>{
  global.gc()
  const {rss,heapUsed,heapTotal,external,arrayBuffers}=process.memoryUsage()
  return {rssBytes:rss,heapUsedBytes:heapUsed,heapTotalBytes:heapTotal,externalBytes:external,
    arrayBuffersBytes:arrayBuffers,processPeakRSSKiB:process.resourceUsage().maxRSS}
}
async function child(count,mode){
  if(!global.gc)throw Error('Run isolated case with --expose-gc')
  const memorySamples={initial:memory()}
  if(mode==='archive'){
    const {fixture,history}=concentratedPrefix(count)
    const snapshot=fixture.delta()
    memorySamples.fixture=memory()
    const t=performance.now(),archive=await encodePrefixBackup(snapshot),exportMs=performance.now()-t
    memorySamples.encoded=memory()
    const readStart=performance.now(),decoded=await decodePrefixBackup(archive),decodeMs=performance.now()-readStart
    memorySamples.decoded=memory()
    assert.deepEqual(decoded,snapshot)
    const reader=new PrefixReader(decoded.scope);reader.accept(decoded)
    assert.deepEqual(reader.replayDirect(initialProgress).progress.readingAttempts.q,history)
    memorySamples.verified=memory()
    return {count,mode,archiveBytes:Buffer.byteLength(archive),exportMs,decodeMs,memorySamples}
  }
  const {fixture,history}=concentratedPrefix(count-6)
  memorySamples.fixture=memory()
  const reader=new PrefixReader(fixture.scope)
  let start=performance.now();reader.accept(fixture.delta());const acceptMs=performance.now()-start
  memorySamples.accepted=memory()
  const project=()=>mode==='adaptive'?reader.replayAdaptive():reader.replayDirect(initialProgress)
  start=performance.now();let previous=project().progress;const coldProjectionMs=performance.now()-start
  assert.deepEqual(previous.readingAttempts.q,history)
  memorySamples.cold=memory()
  let ref=fixture.rows.at(-1).afterRef
  const samples=[]
  for(let i=0;i<6;i++){
    const priorCount=history.length,attempt={answer:2,at:new Date(Date.UTC(2026,11,12)+i*1000).toISOString()}
    ref=fixture.append('q',ref,attempt,priorCount+1,'tail-'+i)
    reader.accept(fixture.delta(priorCount))
    history.push(attempt)
    const t=performance.now(),next=project(),projected=performance.now()
    if(mode==='adaptive'){
      assert.equal(next.mode,'tail')
      assert.equal(next.progress.readingAttempts.q[0],previous.readingAttempts.q[0])
    }
    const token={scope:fixture.scope,question:'q',ref,depth:history.length}
    const tokenStart=performance.now()
    const matched=mode==='adaptive'?reader.matchesHistory(token,next.progress.readingAttempts.q):
      (()=>{const old=reader.history(token),current=next.progress.readingAttempts.q
        return old.length===current.length&&old.every((a,j)=>a.answer===current[j].answer&&a.at===current[j].at)})()
    const tokenEnd=performance.now()
    assert.ok(matched)
    assert.equal(previous.readingAttempts.q.length,priorCount)
    assert.deepEqual(next.progress.readingAttempts.q,history)
    assert.equal(next.progress.readingAnswers.q,attempt.answer)
    previous=next.progress
    if(i) samples.push({count:history.length,projectionMs:projected-t,tokenCheckMs:tokenEnd-tokenStart,
      combinedMs:projected-t+tokenEnd-tokenStart})
  }
  assert.equal(previous.readingAttempts.q.length,count)
  memorySamples.final=memory()
  return {count,mode,acceptMs,coldProjectionMs,samples,medianMs:Object.fromEntries(
    ['projectionMs','tokenCheckMs','combinedMs'].map(key=>[key,median(samples.map(s=>s[key]))])),memorySamples}
}
if(process.argv[2]==='--case'){
  const count=Number(process.argv[3]),mode=process.argv[4]
  if(![50000,75000,100000].includes(count)||!['direct','adaptive','archive'].includes(mode))throw Error('Unknown scale case')
  console.log(JSON.stringify(await child(count,mode)))
}else{
  const results=[]
  for(const count of [50000,75000,100000]){
    const modes=count===75000?['adaptive','direct','archive']:['direct','adaptive','archive']
    for(const mode of modes){
      const run=spawnSync(process.execPath,['--expose-gc',import.meta.filename,'--case',String(count),mode],
        {encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024})
      if(run.status!==0||run.error)throw Error('Prefix scale '+count+' '+mode+' failed: '+(run.error??run.stderr))
      const result=JSON.parse(run.stdout)
      results.push(result)
      console.log('N1 prefix capacity: '+JSON.stringify(result))
    }
  }
  if(process.env.N1_PREFIX_CAPACITY_REPORT){
    const path=process.env.N1_PREFIX_CAPACITY_REPORT
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,JSON.stringify({schema:1,node:process.version,platform:process.platform,results,
      scope:'Independent Node processes per count/mode, same deterministic history, one warm-up and five sequential tail samples. Projection and exact token comparison timed separately; fixture, IDB and UI excluded. GC-normalized memory snapshots and process-wide high-water RSS include fixture, assertions and runtime; not isolated allocation peak, not browser memory. Archive roundtrip measures validated JSON codec, not real database restore.'},null,2)+'\n')
  }
}
