// Actual production IDB pipeline, synthetic data in a disposable origin.
// Never reads or writes a user's browser or the deployed website.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
import {createServer} from 'node:http'
import {stripTypeScriptTypes} from 'node:module'
import {chromium,firefox,webkit} from '@playwright/test'

const [engineName,scale,reportPath]=process.argv.slice(2)
const engines={chromium,firefox,webkit},count=Number(scale)
if(!Object.hasOwn(engines,engineName)||![50000,100000].includes(count)||!reportPath)
  throw Error('Usage: node production-capacity.mjs chromium|firefox|webkit 50000|100000 REPORT')
const root=new URL('../../',import.meta.url)
const allowed=[
  'src/lib/progress.ts','src/lib/liveReactions.ts','src/lib/liveSourcePresentation.ts','src/lib/searchHighlight.ts',
  'src/lib/storageMerge.ts','src/lib/sharedStorage.ts','src/lib/journalValidationCache.ts','src/lib/progressBackup.ts',
  'src/lib/compactMixedJournal.ts','src/lib/compactMixedEngine.ts','src/lib/legacyReconciliation.ts',
  'src/lib/learningAuthority.ts','src/lib/eventLearningReducer.ts','benchmarks/storage/learning-cutover-admission.ts',
]
const modules=new Map()
for(const path of allowed)modules.set('/'+path,stripTypeScriptTypes(await readFile(new URL(path,root),'utf8'),{mode:'strip'}))
const server=createServer((req,res)=>{
  if(req.method!=='GET'){res.writeHead(405).end();return}
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><title>N1 synthetic production capacity</title>');return}
  if(modules.has(req.url)){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(modules.get(req.url));return}
  res.writeHead(404).end()
})
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
const url='http://127.0.0.1:'+server.address().port+'/'
let browser
try{
  browser=await engines[engineName].launch({headless:true})
  const context=await browser.newContext(),page=await context.newPage()
  await page.goto(url)
  const result=await page.evaluate(async count=>{
    const {openProductionCompactSession}=await import('/src/lib/compactMixedEngine.ts')
    const {captureLearningSource,validateLearningSource}=await import('/benchmarks/storage/learning-cutover-admission.ts')
    const {initialProgress}=await import('/src/lib/progress.ts')
    const {stableValue}=await import('/src/lib/storageMerge.ts')
    const assert=(ok,message)=>{if(!ok)throw Error(message)}
    const baseHistory=Array.from({length:2000},()=>({answer:1,at:null}))
    localStorage.setItem('n1-progress',JSON.stringify({...initialProgress,readingAnswers:{hot:1},readingAttempts:{hot:baseHistory}}))
    localStorage.setItem('n1-theme','"light"')
    const source=captureLearningSource(localStorage)
    const expected=structuredClone(validateLearningSource(source).records)
    const generation='f8ff4500-9eb0-4ddd-8ac8-000000000001'
    const logicalDate=i=>new Date(Date.UTC(2026,0,1)+(i%365)*86400000).toISOString().slice(0,10)
    const operation=i=>{
      const kind=i%10,block=Math.floor(i/10),id='event-'+String(i).padStart(6,'0'),clock=i+1
      let store='n1-progress',changes
      if(kind<5){
        const q=kind<3?'hot':'q-'+(block%64),answer=Math.floor(i/2)%4
        const item={answer,at:new Date(Date.UTC(2026,11,9)+Math.floor(i/2)*1000).toISOString()}
        changes=[{kind:'set',path:['readingAnswers',q],value:answer},
          {kind:'attempts',path:['readingAttempts',q],before:[],add:[item]}]
        if(kind===0&&block%50===0)changes.push({kind:'members',path:['studyDates'],add:[logicalDate(block)],remove:[]})
      }else if(kind===5||kind===6){
        const field=kind===5?'vocab':'grammar',key=field+'-'+block%4096
        changes=[{kind:'set',path:[field,key],value:['new','review','mastered'][block%3]}]
      }else if(kind===7){
        store='n1-completed-lessons';changes=[{kind:'set',path:[logicalDate(block)],value:block%2===0}]
      }else if(kind===8){
        store='n1-live-reactions-progress-v1';changes=[{kind:'set',path:['groups','g-'+block%1024],value:block%2?'review':'mastered'}]
      }else{
        store='n1-theme';changes=[{kind:'set',path:[],value:block%2?'light':'dark'}]
      }
      return {store,mutation:{version:1,id,clock,changes}}
    }
    // Independent small event oracle. No compact reducer or journal replay
    // is used to compute the post-anchor expected learning records.
    function reference(ops){
      for(const {store,mutation} of ops)for(const c of mutation.changes){
        if(c.kind==='attempts'){
          const q=c.path[1],progress=expected['n1-progress']
          ;(progress.readingAttempts[q]??=[]).push(...structuredClone(c.add))
        }else if(c.kind==='members'){
          const days=new Set(expected['n1-progress'].studyDates)
          for(const day of c.remove)days.delete(day)
          for(const day of c.add)days.add(day)
          expected['n1-progress'].studyDates=[...days].sort()
        }else if(c.path.length===0)expected[store]=c.value
        else{
          let target=expected[store]
          for(const field of c.path.slice(0,-1))target=target[field]
          if(c.kind==='remove')delete target[c.path.at(-1)]
          else target[c.path.at(-1)]=c.value
        }
      }
    }
    const verify=actual=>{
      for(const h of Object.values(expected['n1-progress'].readingAttempts))
        h.sort((a,b)=>(a.at??'').localeCompare(b.at??''))
      assert(stableValue(actual)===stableValue(expected),'Independent mixed event oracle mismatch')
    }
    const times={stage:[],deliver:[]},checkpoints=[]
    let db=await openProductionCompactSession(),start=performance.now()
    const seed=await db.seedLegacy(source,generation),migrationMs=performance.now()-start
    let head=seed.head,committed=0,abortRecoveryMs=0,aborted=false
    const batchSize=128,writeStart=performance.now()
    for(let offset=0;offset<count-2;offset+=batchSize){
      const end=Math.min(offset+batchSize,count-2),ops=Array.from({length:end-offset},(_,j)=>operation(offset+j))
      const id='batch-'+offset
      start=performance.now();await db.stage(id,ops);times.stage.push(performance.now()-start)
      if(!aborted&&offset>=count/2){
        start=performance.now()
        try{await db.deliver(id,head.revision,true);throw Error('Expected injected abort')}
        catch(e){assert(String(e).includes('Injected compact append abort'),'Unexpected abort outcome')}
        db.close();db=await openProductionCompactSession()
        const reopened=await db.refresh(),pending=await db.pending()
        assert(reopened.head.count===committed&&pending.some(r=>r.id===id),'Abort or cold reopen lost pending evidence')
        abortRecoveryMs=performance.now()-start;aborted=true
      }
      start=performance.now();const result=await db.deliver(id,head.revision);times.deliver.push(performance.now()-start)
      assert(result?.added===ops.length,'Batch commit count mismatch')
      head=result.head;committed+=ops.length;reference(ops)
      if(end===count-2||Math.floor(offset/10000)!==Math.floor(end/10000)){
        verify(result.records);checkpoints.push({committed,elapsedMs:performance.now()-writeStart,revision:head.revision})
      }
    }
    assert(aborted,'Required interrupted batch was not exercised')
    // One unaware old tab appends an event; the production bridge must
    // keep the anchored duplicates and all newer IDB-only operations.
    const legacy={store:'n1-progress',mutation:{version:1,id:'old-writer-final',clock:count+100,
      changes:[{kind:'set',path:['readingAnswers','hot'],value:2},
        {kind:'attempts',path:['readingAttempts','hot'],before:[],add:[{answer:2,at:null}]}]}}
    localStorage.setItem('n1-record-journal-v1:n1-progress:'+legacy.mutation.id,JSON.stringify(legacy.mutation))
    start=performance.now()
    const caught=await db.reconcileLegacy(captureLearningSource(localStorage),head.revision)
    const reconcileMs=performance.now()-start
    assert(caught.added===1,'Old writer not reconciled');head=caught.head;reference([legacy]);committed++
    const final={store:'n1-progress',mutation:{version:1,id:'final',clock:count+101,changes:[
      {kind:'set',path:['readingAnswers','hot'],value:3},
      {kind:'attempts',path:['readingAttempts','hot'],before:[],add:[{answer:3,at:'2027-01-01T00:00:00Z'}]},
    ]}}
    await db.stage('final',[final])
    const saved=await db.deliver('final',head.revision)
    head=saved.head;reference([final]);committed++
    assert(head.count===count&&committed===count,'Incorrect final capacity count');verify(saved.records)
    await db.stage('exact-retry',[final])
    const retry=await db.deliver('exact-retry',head.revision)
    assert(retry.added===0&&retry.head.count===count,'Exact retry duplicated a capacity-bound event')
    let rejected=false
    if(count===100000){
      try{await db.stage('over-limit',[{...final,mutation:{...final.mutation,id:'over-limit',clock:count+102}}])}
      catch(e){rejected=String(e).includes('row budget')}
      assert(rejected,'Global row capacity not enforced')
    }
    const writeMs=performance.now()-writeStart
    assert((await db.pending()).length===0,'Pending queue not empty')
    db.close();db=await openProductionCompactSession()
    start=performance.now();const cold=await db.refresh(),coldMs=performance.now()-start
    verify(cold.records)
    const warm=[]
    for(let i=0;i<5;i++){
      start=performance.now();const same=await db.refresh();warm.push(performance.now()-start)
      assert(same.mode==='unchanged'&&same.records===cold.records,'Warm replay did not reuse verified state')
    }
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stableValue(expected)))),
      v=>v.toString(16).padStart(2,'0')).join('')
    start=performance.now();const archive=await db.exportArchive(),archiveMs=performance.now()-start
    const archiveBytes=new TextEncoder().encode(archive).byteLength
    const attempts=Object.values(cold.records['n1-progress'].readingAttempts).reduce((n,h)=>n+h.length,0)
    db.close()
    // Roll back the projection implementation, not storage authority.
    // Reopen the same generation with the full generic replay and compare
    // every field to the independent oracle at real committed capacity.
    db=await openProductionCompactSession('reference')
    start=performance.now();const conservative=await db.refresh(),referenceMs=performance.now()-start
    verify(conservative.records)
    assert(conservative.head.digest===head.digest&&conservative.head.generation===head.generation,'Conservative replay changed authority')
    await db.stage('conservative-retry',[final])
    const safeRetry=await db.deliver('conservative-retry',head.revision)
    assert(safeRetry.added===0&&safeRetry.head.digest===head.digest,'Conservative capacity retry duplicated an event')
    verify(safeRetry.records);db.close()
    const stats=values=>{const sorted=[...values].sort((a,b)=>a-b);return {samples:values.length,p50:sorted[Math.floor(sorted.length/2)],p95:sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*.95)-1)],max:sorted.at(-1)}}
    return {archive,digest,report:{count,head:{revision:head.revision,count:head.count,nodeCount:head.nodeCount},attempts,
      migrationMs,writeMs,batchSize,stage:stats(times.stage),deliver:stats(times.deliver),abortRecoveryMs,reconcileMs,
      coldMs,coldPages:cold.pages,warm:stats(warm),referenceMs,referenceParity:true,archiveMs,archiveBytes,checkpoints,
      capRejected:count===100000?rejected:null,exactRetry:true,oracleParity:true}}
  },count)
  await context.close()
  const restored=await browser.newContext(),restorePage=await restored.newPage()
  await restorePage.goto(url)
  const restoredReport=await restorePage.evaluate(async({archive,digest,count})=>{
    const {openProductionCompactSession}=await import('/src/lib/compactMixedEngine.ts')
    const {stableValue}=await import('/src/lib/storageMerge.ts')
    const db=await openProductionCompactSession(),start=performance.now()
    const restored=await db.restoreArchive(archive,false,'f8ff4500-9eb0-4ddd-8ac8-000000000001')
    const restoreMs=performance.now()-start,readStart=performance.now(),current=await db.refresh(),readMs=performance.now()-readStart
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(stableValue(current.records)))),
      v=>v.toString(16).padStart(2,'0')).join('')
    if(actual!==digest||current.head.count!==count||restored.pending!==0||(await db.pending()).length)throw Error('Full archive restore parity failed')
    db.close()
    return {restoreMs,readMs,parity:true}
  },{archive:result.archive,digest:result.digest,count})
  await restored.close()
  const report={schema:1,engine:engineName,browserVersion:browser.version(),...result.report,restore:restoredReport,
    scope:'Hosted browser, actual production IndexedDB stage/deliver/restore in isolated synthetic origin. No physical-device or UI event latency claim.'}
  await mkdir(dirname(reportPath),{recursive:true});await writeFile(reportPath,JSON.stringify(report,null,2)+'\n')
  console.log('N1 production mixed capacity: '+JSON.stringify(report))
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
