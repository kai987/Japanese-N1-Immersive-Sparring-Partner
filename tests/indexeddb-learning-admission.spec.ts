import { test,expect,type BrowserContext,type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import assert from 'node:assert/strict'
import type { LearningSource } from '../benchmarks/storage/learning-cutover-admission.ts'
import type { LearningRecords } from '../src/lib/progressBackup.ts'
import { validateLearningSource } from '../benchmarks/storage/learning-cutover-admission.ts'
const root='/__n1_idb_lab__/',route=root+'admission.html'
const admission=root+'benchmarks/storage/learning-cutover-admission.ts'
const adapter=root+'benchmarks/storage/indexeddb-learning-admission.ts'
const files=[
  'benchmarks/storage/learning-cutover-admission.ts','benchmarks/storage/indexeddb-learning-admission.ts',
  'benchmarks/storage/learning-writer-coordination.ts','benchmarks/storage/indexeddb-mixed-learning.ts',
  'src/lib/learningArchive.ts','src/lib/learningArchiveMigration.ts',
  'src/lib/compactMixedJournal.ts','src/lib/compactMixedEngine.ts','src/lib/legacyReconciliation.ts','src/lib/learningAuthority.ts',
  'src/lib/eventLearningReducer.ts',
  'src/lib/defaultLearningAuthority.ts','src/lib/productionMigration.ts',
  'src/lib/progress.ts','src/lib/liveReactions.ts','src/lib/liveSourcePresentation.ts','src/lib/searchHighlight.ts',
  'src/lib/storageMerge.ts','src/lib/sharedStorage.ts','src/lib/journalValidationCache.ts','src/lib/progressBackup.ts',
]
async function install(context:BrowserContext){
  const modules=new Map(await Promise.all(files.map(async file=>[
    root+file,stripTypeScriptTypes(await readFile(new URL('../'+file,import.meta.url),'utf8'),{mode:'strip'}),
  ] as const)))
  await context.route('**/__n1_idb_lab__/**',request=>{
    const path=new URL(request.request().url()).pathname
    if(path===route)return request.fulfill({contentType:'text/html',body:'<!doctype html><title>Disposable four-store admission lab</title>'})
    const body=modules.get(path)
    return body===undefined?request.fulfill({status:404,body:'Not found'}):request.fulfill({contentType:'text/javascript',body})
  })
}
const capture=(page:Page):Promise<LearningSource>=>page.evaluate(async admission=>{
  const lab=await import(new URL(admission,location.href).href)
  return lab.captureLearningSource(localStorage)
},admission)
const stage=(page:Page,scope:string,source:LearningSource,abortBeforeCommit=false)=>page.evaluate(async({adapter,scope,source,abortBeforeCommit})=>{
  const lab=await import(new URL(adapter,location.href).href),db=await lab.openLearningAdmissionLab()
  try{return await db.stage(scope,source,{abortBeforeCommit})}finally{db.close()}
},{adapter,scope,source,abortBeforeCommit})
type Inspection={source:LearningSource;report:{records:LearningRecords;activationAllowed:false;authority:'legacy';backupImportable:boolean}}
const inspect=(page:Page,scope:string):Promise<Inspection|null>=>page.evaluate(async({adapter,scope})=>{
  const lab=await import(new URL(adapter,location.href).href),db=await lab.openLearningAdmissionLab()
  try{return await db.inspect(scope)}finally{db.close()}
},{adapter,scope})
const audit=(page:Page,scope:string)=>page.evaluate(async({adapter,scope})=>{
  const lab=await import(new URL(adapter,location.href).href),db=await lab.openLearningAdmissionLab()
  try{return await db.audit(scope)}finally{db.close()}
},{adapter,scope})
async function seed(page:Page){
  await page.evaluate(async root=>{
    const {SharedStorage}=await import(root+'src/lib/sharedStorage.ts')
    const {initialProgress,decodeProgress,decodeCompleted,decodeTheme}=await import(root+'src/lib/progress.ts')
    const {initialLiveProgress,decodeLiveProgress,liveProgressKey}=await import(root+'src/lib/liveReactions.ts')
    const progress=new SharedStorage('n1-progress',initialProgress,decodeProgress)
    const completed=new SharedStorage('n1-completed-lessons',{},decodeCompleted)
    const theme=new SharedStorage('n1-theme','light',decodeTheme)
    const live=new SharedStorage(liveProgressKey,initialLiveProgress,decodeLiveProgress)
    progress.update({...initialProgress,vocab:{'old-card':'mastered'},grammar:{'old-grammar':'review'},studyDates:['2026-12-08']})
    const attempt={answer:1,at:'2026-12-08T00:00:00Z'}
    for(let i=0;i<2;i++)progress.update((prev:any)=>({...prev,readingAnswers:{q:1},
      readingAttempts:{q:[...(prev.readingAttempts.q??[]),attempt]}}))
    completed.update({'2026-12-08':true});theme.update('dark')
    live.update({version:1,groups:{'old-group':'review'}})
    localStorage.setItem('unrelated-admission-lab','preserve')
  },root)
}
test('IndexedDB learning admission: four-store atomic snapshot, abort, stale legacy writer and portable restore',async({page,context,browser})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const source=await capture(page),expected=validateLearningSource(source)
  expect(expected.records['n1-progress'].readingAttempts.q).toHaveLength(2)
  expect(expected.records['n1-theme']).toBe('dark')
  await assert.rejects(stage(page,'lab-four',source,true),/Injected learning admission abort/)
  expect(await inspect(page,'lab-four')).toBeNull()
  expect(await capture(page)).toEqual(source)
  await stage(page,'lab-four',source)
  const saved=await inspect(page,'lab-four')
  expect(saved?.source).toEqual(source)
  expect(saved?.report.records).toEqual(expected.records)
  expect(saved?.report.activationAllowed).toBe(false)
  expect(saved?.report.backupImportable).toBe(true)
  expect(await audit(page,'lab-four')).toEqual({status:'matching-snapshot',activationAllowed:false,authority:'legacy'})
  await assert.rejects(stage(page,'lab-four',source),/destination is not empty/)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const raced=await Promise.allSettled([stage(page,'lab-race',source),stage(peer,'lab-race',source)])
    expect(raced.filter(r=>r.status==='fulfilled')).toHaveLength(1)
    expect(raced.filter(r=>r.status==='rejected')).toHaveLength(1)
    // An old writer can change a different store without knowing the lab.
    await peer.evaluate(()=>localStorage.setItem('n1-theme',JSON.stringify('dark')))
    await peer.evaluate(()=>{
      const id='old-writer-after-stage'
      localStorage.setItem('n1-record-journal-v1:n1-theme:'+id,JSON.stringify({version:1,id,
        clock:Date.now()*1000+100000,changes:[{path:[],kind:'set',value:'light'}]}))
      localStorage.setItem('n1-theme',JSON.stringify('light'))
    })
    expect(await audit(page,'lab-four')).toMatchObject({status:'source-advanced',activationAllowed:false})
    expect((await inspect(page,'lab-four'))?.source).toEqual(source)
    const latest=await capture(page)
    expect(validateLearningSource(latest).records['n1-theme']).toBe('light')
    await stage(page,'lab-latest',latest)
    expect((await inspect(page,'lab-latest'))?.report.records['n1-theme']).toBe('light')
    // Malformed row evidence blocks staging and leaves the prior snapshot.
    await peer.evaluate(()=>localStorage.setItem('n1-record-journal-v1:n1-progress:broken','{broken'))
    const damaged=await capture(page)
    await assert.rejects(stage(page,'lab-damaged',damaged),/Malformed learning journal/)
    expect(await inspect(page,'lab-damaged')).toBeNull()
    expect((await inspect(page,'lab-four'))?.source).toEqual(source)
    expect(await page.evaluate(()=>localStorage.getItem('unrelated-admission-lab'))).toBe('preserve')
  }finally{await peer.close()}
  // A new context can inspect the original four-store raw archive
  // without touching localStorage or depending on any derived cache.
  const fresh=await browser.newContext()
  try{
    await install(fresh);const restored=await fresh.newPage()
    await restored.goto(page.url())
    await stage(restored,'lab-portable',source)
    expect((await inspect(restored,'lab-portable'))?.report.records).toEqual(expected.records)
    expect(await restored.evaluate(()=>localStorage.length)).toBe(0)
  }finally{await fresh.close()}
  console.log('N1 four-store admission: '+JSON.stringify({browser:context.browser()?.browserType().name(),stores:4,
    count:expected.count,rollback:true,concurrentCAS:true,oldWriterDetected:true,portable:true,activationAllowed:false}))
})

test('production learning UI generates mixed journals admitted without changing current authority',async({page,context})=>{
  test.setTimeout(120000)
  await install(context)
  const lesson='2026-09-18'
  await page.goto('/?date='+lesson+'&section=vocabulary')
  const vocab=page.locator('[data-vocabulary-id]').first()
  await expect(vocab).toBeVisible()
  const vocabId=await vocab.getAttribute('data-vocabulary-id')
  await vocab.getByRole('button',{name:'習得済み',exact:true}).click()
  await expect(vocab.getByRole('button',{name:'習得済み',exact:true})).toHaveClass(/active/)
  await page.getByRole('button',{name:'表示テーマを切り替える'}).click()
  await expect(page.locator('.app')).toHaveAttribute('data-theme','dark')
  await page.goto('/?date='+lesson+'&section=grammar')
  const grammar=page.locator('[data-grammar-id]').first()
  await expect(grammar).toBeVisible()
  const grammarId=await grammar.getAttribute('data-grammar-id')
  await grammar.getByRole('button',{name:'習得済み',exact:true}).click()
  await page.goto('/?date='+lesson+'&section=reading')
  const question=page.locator('.question-block:visible').first()
  await expect(question).toBeVisible()
  await question.locator('.answer-option').first().click()
  await question.getByRole('button',{name:'回答する',exact:true}).click()
  await question.getByRole('button',{name:'もう一度挑戦する',exact:true}).click()
  await question.locator('.answer-option').first().click()
  await question.getByRole('button',{name:'回答する',exact:true}).click()
  await expect(question.locator('.attempt-history summary')).toHaveText('回答履歴（2回）')
  await page.goto('/?date='+lesson+'&section=immersion')
  await page.getByRole('button',{name:'読了にする',exact:true}).click()
  await expect(page.getByRole('button',{name:'読了済み',exact:true})).toBeVisible()
  await page.goto('/#live-reactions')
  const group=page.locator('[data-live-group]').first()
  await expect(group).toBeVisible()
  const groupId=await group.getAttribute('data-live-group')
  await group.getByRole('button',{name:'習得済み',exact:true}).click()
  await expect(group.getByRole('button',{name:'習得済み',exact:true})).toHaveAttribute('aria-pressed','true')
  assert.ok(vocabId&&grammarId&&groupId)
  await page.goto(route)
  const source=await capture(page),result=validateLearningSource(source)
  expect(result.records['n1-progress'].vocab[vocabId]).toBe('mastered')
  expect(result.records['n1-progress'].grammar[grammarId]).toBe('mastered')
  expect(Object.values(result.records['n1-progress'].readingAttempts).some(history=>history.length===2)).toBe(true)
  expect(result.records['n1-progress'].studyDates.length).toBeGreaterThan(0)
  expect(result.records['n1-completed-lessons'][lesson]).toBe(true)
  expect(result.records['n1-theme']).toBe('dark')
  expect(result.records['n1-live-reactions-progress-v1'].groups[groupId]).toBe('mastered')
  await stage(page,'lab-production-ui',source)
  expect((await inspect(page,'lab-production-ui'))?.report.records).toEqual(result.records)
  expect(await capture(page)).toEqual(source)
  // Returning to the original production UI must still read legacy.
  await page.goto('/?date='+lesson+'&section=vocabulary')
  await expect(page.locator('[data-vocabulary-id]').first().getByRole('button',{name:'習得済み',exact:true})).toHaveClass(/active/)
  await expect(page.locator('.app')).toHaveAttribute('data-theme','dark')
  console.log('N1 production UI admission: '+JSON.stringify({stores:4,rows:result.count,legacyAuthority:true,activationAllowed:false}))
})


test('IndexedDB learning admission: cooperating writer plans reject old-tab changes and preserve exact retry',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const peer=await context.newPage()
  const writer=root+'benchmarks/storage/learning-writer-coordination.ts'
  try{
    await peer.goto(route)
    const intent={store:'n1-progress',mutation:{version:1,id:'coordinated',clock:Date.now()*1000+1000000,
      changes:[{path:['vocab','coordinated'],kind:'set',value:'mastered'}]}}
    const plan=await page.evaluate(async({writer,intent})=>{
      const module=await import(writer)
      return module.prepareWriter(localStorage,intent)
    },{writer,intent})
    const execute=(target:Page,value:typeof plan)=>target.evaluate(async({writer,value})=>{
      const module=await import(writer)
      return module.commitWriter(localStorage,value,navigator.locks)
    },{writer,value})
    const supported=await page.evaluate(()=>typeof navigator.locks?.request==='function')
    if(!supported){
      await assert.rejects(execute(page,plan),/lock unavailable/)
      expect(await capture(page)).toEqual(plan.source)
      return
    }
    await peer.evaluate(()=>{
      const id='unaware-writer'
      localStorage.setItem('n1-record-journal-v1:n1-theme:'+id,JSON.stringify({
        version:1,id,clock:Date.now()*1000+2000000,changes:[{path:[],kind:'set',value:'light'}],
      }))
    })
    await assert.rejects(execute(page,plan),/Stale writer plan/)
    const fresh=await peer.evaluate(async({writer,intent})=>{
      const module=await import(writer)
      return module.prepareWriter(localStorage,intent)
    },{writer,intent})
    const outcomes=await Promise.allSettled([execute(page,fresh),execute(peer,fresh)])
    const accepted=outcomes.flatMap(r=>r.status==='fulfilled'?[r.value]:[])
    expect(accepted.filter(r=>r.status==='committed'||r.status==='committed-source-advanced')).toHaveLength(1)
    expect(accepted.every(r=>r.activationAllowed===false&&r.authority==='legacy')).toBe(true)
    for(const result of outcomes)if(result.status==='rejected')
      expect(String(result.reason)).toContain('Acknowledged writer row not visible')
    const key='n1-record-journal-v1:n1-progress:coordinated'
    const raw=JSON.stringify(intent.mutation)
    for(const target of [page,peer]){
      await expect.poll(()=>target.evaluate(key=>localStorage.getItem(key),key)).toBe(raw)
      expect((await execute(target,fresh)).status).toBe('already-committed')
    }
    const actual=validateLearningSource(await capture(page))
    expect(actual.records['n1-progress'].vocab.coordinated).toBe('mastered')
    expect(actual.records['n1-theme']).toBe('light')
    expect(await page.evaluate(()=>localStorage.getItem('unrelated-admission-lab'))).toBe('preserve')
    const conflict={...intent,mutation:{...intent.mutation,changes:[{path:['vocab','coordinated'],kind:'set',value:'review'}]}}
    await assert.rejects(page.evaluate(async({writer,conflict})=>{
      const module=await import(writer)
      return module.prepareWriter(localStorage,conflict)
    },{writer,conflict}),/Conflicting legacy operation ID/)
  }finally{await peer.close()}
})

test('IndexedDB learning admission: atomic mixed engine batches, exact retries, peer CAS and reload',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const source=await capture(page),scope='lab-mixed',modulePath=root+'benchmarks/storage/indexeddb-mixed-learning.ts'
  const seedMixed=(target:Page,abort=false)=>target.evaluate(async({modulePath,scope,source,abort})=>{
    const module=await import(modulePath),db=await module.openMixedLearningEngine()
    try{return await db.seed(scope,source,abort)}finally{db.close()}
  },{modulePath,scope,source,abort})
  const readMixed=(target:Page)=>target.evaluate(async({modulePath,scope})=>{
    const module=await import(modulePath),db=await module.openMixedLearningEngine()
    try{return await db.read(scope)}finally{db.close()}
  },{modulePath,scope})
  type Intent={store:string;mutation:{version:number;id:string;clock:number;changes:object[]}}
  const append=(target:Page,revision:number,intents:Intent[],abort=false)=>target.evaluate(async({modulePath,scope,revision,intents,abort})=>{
    const module=await import(modulePath),db=await module.openMixedLearningEngine()
    try{return await db.append(scope,revision,intents,abort)}finally{db.close()}
  },{modulePath,scope,revision,intents,abort})
  const initial=validateLearningSource(source),clock=Date.now()*1000+10000000
  const intent=(store:string,id:string,changes:object[],offset=0):Intent=>({store,mutation:{version:1,id,clock:clock+offset,changes}})
  const before=initial.records['n1-progress'].readingAttempts.q
  const batch=[
    intent('n1-progress','mixed-answer',[
      {path:['readingAnswers','q'],kind:'set',value:3},
      {path:['readingAttempts','q'],kind:'attempts',before,add:[{answer:3,at:'2026-12-09T01:00:00Z'}]},
      {path:['studyDates'],kind:'members',add:['2026-12-09'],remove:[]},
    ]),
    intent('n1-progress','mixed-marks',[{path:['vocab','old-card'],kind:'set',value:'review'},
      {path:['grammar','old-grammar'],kind:'set',value:'mastered'}],1),
    intent('n1-completed-lessons','mixed-done',[{path:['2026-12-09'],kind:'set',value:true}],2),
    intent('n1-theme','mixed-theme',[{path:[],kind:'set',value:'light'}],3),
    intent('n1-live-reactions-progress-v1','mixed-live',[{path:['groups','old-group'],kind:'set',value:'mastered'}],4),
  ]
  await assert.rejects(seedMixed(page,true),/Injected mixed seed abort/)
  expect(await readMixed(page)).toBeNull()
  expect((await seedMixed(page)).revision).toBe(0)
  const prior=await readMixed(page)
  expect(prior.report.records).toEqual(initial.records)
  await assert.rejects(seedMixed(page),/scope already exists/)
  await assert.rejects(append(page,0,batch,true),/Injected mixed append abort/)
  expect(await readMixed(page)).toEqual(prior)
  const result=await append(page,0,batch)
  expect(result.added).toBe(5)
  expect(result.head.revision).toBe(1)
  expect(result.records['n1-progress'].readingAttempts.q).toHaveLength(3)
  expect(result.records['n1-progress'].readingAnswers.q).toBe(3)
  expect(result.records['n1-progress'].studyDates).toContain('2026-12-09')
  expect(result.records['n1-progress'].vocab['old-card']).toBe('review')
  expect(result.records['n1-progress'].grammar['old-grammar']).toBe('mastered')
  expect(result.records['n1-completed-lessons']['2026-12-09']).toBe(true)
  expect(result.records['n1-theme']).toBe('light')
  expect(result.records['n1-live-reactions-progress-v1'].groups['old-group']).toBe('mastered')
  expect((await append(page,0,batch)).added).toBe(0)
  await assert.rejects(append(page,1,[intent('n1-theme','mixed-theme',[{path:[],kind:'set',value:'dark'}],3)]),/Conflicting mixed operation ID/)
  await assert.rejects(append(page,1,[intent('n1-progress','bad',[{path:['readingAttempts','q'],kind:'set',value:[]}])]),/Unsupported mixed learning operation/)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const a=[intent('n1-progress','peer-a',[{path:['vocab','a'],kind:'set',value:'review'}],10)]
    const b=[intent('n1-progress','peer-b',[{path:['grammar','b'],kind:'set',value:'mastered'}],11)]
    const raced=await Promise.allSettled([append(page,1,a),append(peer,1,b)])
    expect(raced.filter(r=>r.status==='fulfilled')).toHaveLength(1)
    expect(raced.filter(r=>r.status==='rejected')).toHaveLength(1)
    const missing=raced[0].status==='rejected'?a:b
    expect((await append(peer,2,missing)).head.revision).toBe(3)
    const final=await readMixed(peer)
    expect(final.report.records['n1-progress'].vocab.a).toBe('review')
    expect(final.report.records['n1-progress'].grammar.b).toBe('mastered')
    expect(final.head.count).toBe(initial.count+7)
    await page.reload()
    expect(await readMixed(page)).toEqual(final)

    const staged=[intent('n1-theme','durable-theme',[{path:[],kind:'set',value:'dark'}],20),
      intent('n1-progress','durable-date',[{path:['studyDates'],kind:'members',add:['2026-12-10'],remove:[]}],21)]
    const stageBatch=(target:Page,id:string,intents:Intent[],abort=false)=>target.evaluate(async({modulePath,scope,id,intents,abort})=>{
      const module=await import(modulePath),db=await module.openMixedLearningEngine()
      try{return await db.stage(scope,id,intents,abort)}finally{db.close()}
    },{modulePath,scope,id,intents,abort})
    const list=(target:Page)=>target.evaluate(async({modulePath,scope})=>{
      const module=await import(modulePath),db=await module.openMixedLearningEngine()
      try{return await db.pending(scope)}finally{db.close()}
    },{modulePath,scope})
    const deliver=(target:Page,id:string,revision:number,abort=false)=>target.evaluate(async({modulePath,scope,id,revision,abort})=>{
      const module=await import(modulePath),db=await module.openMixedLearningEngine()
      try{return await db.deliver(scope,id,revision,abort)}finally{db.close()}
    },{modulePath,scope,id,revision,abort})
    await assert.rejects(stageBatch(page,'durable',staged,true),/Injected mixed stage abort/)
    expect(await list(page)).toEqual([])
    expect(await stageBatch(page,'durable',staged)).toEqual({alreadyStaged:false})
    expect(await stageBatch(page,'durable',staged)).toEqual({alreadyStaged:true})
    const evidence=await list(page)
    expect(evidence).toHaveLength(1)
    expect(evidence[0].raw).toBe(JSON.stringify(staged))
    expect(evidence[0].generation).toBe(final.head.generation)
    await assert.rejects(stageBatch(page,'durable',[...staged,a[0]]),/Conflicting pending batch ID/)
    await assert.rejects(deliver(page,'durable',3,true),/Injected mixed append abort/)
    expect(await readMixed(page)).toEqual(final)
    expect(await list(page)).toEqual(evidence)
    await page.reload()
    expect(await list(page)).toEqual(evidence)
    const advance=[intent('n1-live-reactions-progress-v1','advance',[{path:['groups','peer'],kind:'set',value:'review'}],22)]
    expect((await append(peer,3,advance)).head.revision).toBe(4)
    await assert.rejects(deliver(page,'durable',3),/Stale mixed engine revision/)
    expect(await list(page)).toEqual(evidence)
    const recovered=await deliver(page,'durable',4)
    expect(recovered.added).toBe(2)
    expect(recovered.head.revision).toBe(5)
    expect(recovered.records['n1-theme']).toBe('dark')
    expect(recovered.records['n1-progress'].studyDates).toContain('2026-12-10')
    expect(recovered.records['n1-live-reactions-progress-v1'].groups.peer).toBe('review')
    expect(await list(page)).toEqual([])
    expect(await deliver(peer,'durable',5)).toBeNull()
    expect((await append(peer,3,staged)).added).toBe(0)
    expect((await readMixed(page)).head.count).toBe(initial.count+10)
    expect(await capture(page)).toEqual(source)
    expect(await page.evaluate(()=>localStorage.getItem('unrelated-admission-lab'))).toBe('preserve')
  }finally{await peer.close()}
})


test('IndexedDB learning admission: full portable archive seeds immutable candidate with original evidence',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const original=await capture(page)
  const archivePath=root+'src/lib/learningArchive.ts',migrationPath=root+'src/lib/learningArchiveMigration.ts',
    mixedPath=root+'benchmarks/storage/indexeddb-mixed-learning.ts'
  const archive=await page.evaluate(async({archivePath})=>{
    const module=await import(archivePath)
    const source=module.captureBrowserFullLearningArchive()
    return module.encodeFullLearningArchive(source)
  },{archivePath})
  // Inject a transaction abort in the dedicated candidate (not legacy).
  await assert.rejects(page.evaluate(async({archivePath,mixedPath,archive})=>{
    const codec=await import(archivePath),engine=await import(mixedPath)
    const source=codec.admitFullLearningArchive(await codec.decodeFullLearningArchive(archive)).source
    const db=await engine.openMixedLearningMigration()
    try{return await db.seed(source,archive,true)}finally{db.close()}
  },{archivePath,mixedPath,archive}),/Injected mixed seed abort/)
  const inspectCandidate=(target:Page)=>target.evaluate(async migrationPath=>{
    const module=await import(migrationPath)
    return module.inspectLearningArchiveCandidate()
  },migrationPath)
  const stageCandidate=(target:Page)=>target.evaluate(async({migrationPath,archive})=>{
    const module=await import(migrationPath)
    return module.stageLearningArchive(archive)
  },{migrationPath,archive})
  expect(await inspectCandidate(page)).toBeNull()
  const accepted=await stageCandidate(page)
  expect(accepted.activationAllowed).toBe(false)
  expect(accepted.authority).toBe('legacy')
  await assert.rejects(stageCandidate(page),/scope already exists/)
  await page.reload()
  const inspected=await inspectCandidate(page)
  expect(inspected.archive).toBe(archive)
  expect(inspected.generation).toBe(accepted.generation)
  expect(await capture(page)).toEqual(original)
  await page.evaluate(async migrationPath=>{
    const module=await import(migrationPath)
    await module.clearLearningArchiveCandidate()
  },migrationPath)
  expect(await inspectCandidate(page)).toBeNull()
  expect(await capture(page)).toEqual(original)
  expect(await page.evaluate(()=>localStorage.getItem('unrelated-admission-lab'))).toBe('preserve')
})


test('IndexedDB learning admission: compact mixed engine persists atomic deltas and catches up incrementally',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const source=await capture(page),scope='lab-compact-mixed',enginePath=root+'src/lib/compactMixedEngine.ts',codecPath=root+'src/lib/compactMixedJournal.ts'
  const seedCompact=(target:Page,abort=false)=>target.evaluate(async({source,scope,enginePath,codecPath,abort})=>{
    const engine=await import(enginePath),codec=await import(codecPath)
    const reader=codec.compactAdmittedSource(source,'generation-one')
    const db=await engine.openCompactMixedSession(scope)
    try{return await db.seed(reader.snapshotBase(),reader.snapshot(),abort)}finally{db.close()}
  },{source,scope,enginePath,codecPath,abort})
  const readCompact=(target:Page)=>target.evaluate(async({enginePath,scope})=>{
    const engine=await import(enginePath),db=await engine.openCompactMixedSession(scope)
    try{return await db.refresh()}finally{db.close()}
  },{enginePath,scope})
  await assert.rejects(seedCompact(page,true),/Injected compact seed abort/)
  expect(await readCompact(page)).toBeNull()
  const seeded=await seedCompact(page)
  expect(seeded.records).toEqual(validateLearningSource(source).records)
  await assert.rejects(seedCompact(page),/destination is not empty/)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    await page.evaluate(async({enginePath,scope})=>{
      const engine=await import(enginePath)
      ;(window as any).compactSession=await engine.openCompactMixedSession(scope)
    },{enginePath,scope})
    const refresh=()=>page.evaluate(()=> (window as any).compactSession.refresh())
    const first=await refresh()
    const clock=Date.now()*1000+10000000
    const intent={store:'n1-progress',mutation:{version:1,id:'compact-answer',clock,changes:[
      {kind:'set',path:['readingAnswers','q'],value:3},
      {kind:'attempts',path:['readingAttempts','q'],before:first.records['n1-progress'].readingAttempts.q,add:[{answer:3,at:'2026-12-09T01:00:00Z'}]},
      {kind:'members',path:['studyDates'],add:['2026-12-09'],remove:[]},
    ]}}
    const append=(revision:number,intents:unknown[],abort=false)=>page.evaluate(async({revision,intents,abort})=>
      (window as any).compactSession.append(revision,intents,abort),{revision,intents,abort})
    await assert.rejects(append(first.head.revision,[intent],true),/Injected compact append abort/)
    expect((await refresh()).records).toEqual(first.records)
    const result=await append(first.head.revision,[intent])
    expect(result.added).toBe(1)
    expect(result.head.revision).toBe(first.head.revision+1)
    expect(result.records['n1-progress'].readingAttempts.q).toHaveLength(3)
    expect((await append(first.head.revision,[intent])).added).toBe(0)
    const theme={store:'n1-theme',mutation:{version:1,id:'compact-theme',clock:clock+1,
      changes:[{kind:'set',path:[],value:'light'}]}}
    const advanced=await peer.evaluate(async({enginePath,scope,revision,theme})=>{
      const module=await import(enginePath),db=await module.openCompactMixedSession(scope)
      try{return await db.append(revision,[theme])}finally{db.close()}
    },{enginePath,scope,revision:result.head.revision,theme})
    const caught=await refresh()
    expect(caught.head).toEqual(advanced.head)
    expect(caught.records['n1-theme']).toBe('light')
    expect(caught.mode).toBe('incremental')
    expect(caught.pages).toBe(1)
    expect(caught.stores).toBe(1);expect(caught.questions).toBe(0)
    expect((await refresh()).mode).toBe('unchanged')
    expect((await readCompact(peer)).records).toEqual(caught.records)
    expect(await capture(page)).toEqual(source)
    await page.evaluate(()=> (window as any).compactSession.close())
  }finally{await peer.close()}
})

test('IndexedDB learning admission: anchored event journal reconciles unaware legacy tabs atomically',async({page,context})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const scope='lab-anchor-reconcile',engine=root+'src/lib/compactMixedEngine.ts',source=await capture(page)
  const initial=validateLearningSource(source).records
  const initialCount=initial['n1-progress'].readingAttempts.q.length
  const open=async(target:Page)=>target.evaluate(async({engine,scope})=>{
    const mod=await import(engine)
    ;(window as any).anchorSession=await mod.openCompactMixedSession(scope)
  },{engine,scope})
  await open(page)
  const seedAnchor=(abort=false)=>page.evaluate(async({source,abort})=>
    (window as any).anchorSession.seedLegacy(source,'anchored-event-generation',abort),{source,abort})
  const refresh=(target:Page)=>target.evaluate(()=> (window as any).anchorSession.refresh())
  await assert.rejects(seedAnchor(true),/Injected compact seed abort/)
  expect(await refresh(page)).toBeNull()
  const seeded=await seedAnchor()
  expect(seeded.records).toEqual(initial)
  expect(seeded.head.mode).toBe('event-v2')
  const clock=seeded.maxClock+10
  const attempt=initial['n1-progress'].readingAttempts.q[0]
  const op={store:'n1-progress',mutation:{version:1,id:'idb-only',clock,changes:[
    {kind:'set',path:['readingAnswers','q'],value:attempt.answer},
    {kind:'attempts',path:['readingAttempts','q'],before:[],add:[attempt]},
  ]}}
  const local=await page.evaluate(async op=>(window as any).anchorSession.append(0,[op]),op)
  expect(local.records['n1-progress'].readingAttempts.q).toHaveLength(initialCount+1)
  expect(await capture(page)).toEqual(source)
  const peer=await context.newPage()
  try{
    await peer.goto(route)
    const mutation={...op.mutation,id:'old-tab-added',clock:clock+1}
    const name='n1-record-journal-v1:n1-progress:'+mutation.id,raw=JSON.stringify(mutation)
    await peer.evaluate(({name,raw})=>localStorage.setItem(name,raw),{name,raw})
    await expect.poll(()=>page.evaluate(name=>localStorage.getItem(name),name)).toBe(raw)
    const advanced=await capture(page)
    const reconcile=(target:Page,revision:number,abort=false)=>target.evaluate(async({advanced,revision,abort})=>
      (window as any).anchorSession.reconcileLegacy(advanced,revision,abort),{advanced,revision,abort})
    await assert.rejects(reconcile(page,local.head.revision,true),/Injected compact append abort/)
    expect((await refresh(page)).head.revision).toBe(local.head.revision)
    await open(peer)
    const accepted=await reconcile(peer,local.head.revision)
    expect(accepted.records['n1-progress'].readingAttempts.q).toHaveLength(initialCount+2)
    expect((await reconcile(page,accepted.head.revision)).added).toBe(0)
    expect((await refresh(page)).records).toEqual(accepted.records)
    const historic=JSON.parse(source.stores[0].rows[0].raw)
    await assert.rejects(page.evaluate(async({historic,revision})=>(window as any).anchorSession.append(revision,[{store:'n1-progress',mutation:historic}]),
      {historic,revision:accepted.head.revision}),/already included/)
    const divergent=structuredClone(advanced);divergent.stores[2].projection=JSON.stringify('light')
    await assert.rejects(page.evaluate(async({divergent,revision})=>(window as any).anchorSession.reconcileLegacy(divergent,revision),
      {divergent,revision:accepted.head.revision}),/projection diverged/)
    expect((await refresh(page)).records).toEqual(accepted.records)
    expect(await capture(page)).toEqual(advanced)
    expect(await peer.evaluate(()=>localStorage.getItem('unrelated-admission-lab'))).toBe('preserve')
  }finally{
    await page.evaluate(()=>(window as any).anchorSession.close())
    await peer.evaluate(()=>(window as any).anchorSession?.close())
    await peer.close()
  }
})


test('IndexedDB learning admission: production archive preserves anchored events and pending evidence across empty restore',async({page,context,browser})=>{
  test.setTimeout(120000)
  await install(context);await page.goto(route);await seed(page)
  const source=await capture(page),engine=root+'src/lib/compactMixedEngine.ts',authority=root+'src/lib/learningAuthority.ts'
  const generation='c71a3d50-98a9-41b2-a53a-000000000001'
  const initial=await page.evaluate(async({engine,authority,source,generation})=>{
    const e=await import(engine),a=await import(authority)
    if(await a.probeProductionHead())throw Error('Unexpected production head')
    const db=await e.openProductionCompactSession()
    try{
      const seeded=await db.seedLegacy(source,generation)
      a.writeAuthorityMarker({version:1,generation,state:'active'})
      const op={store:'n1-progress',mutation:{version:1,id:'new-answer',clock:seeded.maxClock+1,changes:[
        {kind:'set',path:['readingAnswers','q'],value:1},
        {kind:'attempts',path:['readingAttempts','q'],before:[],add:[{answer:1,at:'2026-12-08T00:00:00Z'}]},
      ]}}
      await db.stage('committed-batch',[op])
      const saved=await db.deliver('committed-batch',0)
      const pending={store:'n1-theme',mutation:{version:1,id:'pending-theme',clock:op.mutation.clock+1,changes:[{kind:'set',path:[],value:'light'}]}}
      await db.stage('pending-batch',[pending])
      const memory={store:'n1-progress',mutation:{version:1,id:'memory-word',clock:op.mutation.clock+2,
        changes:[{kind:'set',path:['vocab','memory'],value:'mastered'}]}}
      const text=await db.exportArchive([{id:'memory-batch',intents:[memory]}])
      return {saved,text,mode:await a.resolveStartupAuthority(false)}
    }finally{db.close()}
  },{engine,authority,source,generation})
  expect(initial.mode).toEqual({mode:'production',generation})
  expect(initial.saved.records['n1-progress'].readingAttempts.q).toHaveLength(3)
  const peer=await browser.newContext()
  try{
    await install(peer)
    const restored=await peer.newPage();await restored.goto(page.url())
    const result=await restored.evaluate(async({engine,authority,text,generation})=>{
      const e=await import(engine),a=await import(authority),db=await e.openProductionCompactSession()
      const rejects=async(action:()=>Promise<unknown>,pattern:RegExp)=>{
        try{await action()}catch(error){if(pattern.test(String(error)))return true;throw error}
        return false
      }
      try{
        const bad=JSON.parse(text);bad.digest='0'.repeat(64)
        const badChecksum=await rejects(()=>db.restoreArchive(JSON.stringify(bad),false,generation),/checksum mismatch/)
        const wrongGeneration=await rejects(()=>db.restoreArchive(text,false,'different'),/generation mismatch/)
        const aborted=await rejects(()=>db.restoreArchive(text,true,generation),/Injected compact restore abort/)
        if(await db.refresh())throw Error('Aborted restore installed head')
        const imported=await db.restoreArchive(text,false,generation)
        const occupied=await rejects(()=>db.restoreArchive(text,false,generation),/not empty/)
        const mode=await a.resolveStartupAuthority(false)
        const pending=await db.pending()
        let current=await db.refresh()
        for(const row of pending)current=await db.deliver(row.id,current.head.revision)
        return {badChecksum,wrongGeneration,aborted,occupied,mode,imported,current,pending:await db.pending()}
      }finally{db.close()}
    },{engine,authority,text:initial.text,generation})
    expect(result.badChecksum&&result.wrongGeneration&&result.aborted&&result.occupied).toBe(true)
    expect(result.mode).toEqual({mode:'production',generation})
    expect(result.imported.records).toEqual(initial.saved.records)
    expect(result.imported.pending).toBe(2)
    expect(result.current.records['n1-progress'].vocab.memory).toBe('mastered')
    expect(result.current.records['n1-theme']).toBe('light')
    expect(result.current.records['n1-progress'].readingAttempts.q).toHaveLength(3)
    expect(result.pending).toEqual([])
  }finally{await peer.close()}
})


test('IndexedDB learning admission: pristine default selects one authority across tabs and existing legacy stays unmigrated',async({page,context,browser})=>{
  test.setTimeout(120000)
  // The main regression config explicitly prefers legacy storage; this
  // one test must instead exercise a genuinely unconfigured profile.
  await context.clearCookies({name:'n1-learning-prefer-legacy-v1'})
  await install(context);await page.goto(route)
  expect((await context.cookies()).some(cookie=>cookie.name==='n1-learning-prefer-legacy-v1')).toBe(false)
  const other=await context.newPage()
  const selector=root+'src/lib/defaultLearningAuthority.ts',engine=root+'src/lib/compactMixedEngine.ts',
    authority=root+'src/lib/learningAuthority.ts'
  try{
    await other.goto(route)
    const select=(target:Page,query='')=>target.evaluate(async({selector,query})=>{
      const module=await import(selector)
      return module.selectLearningStartup(new URLSearchParams(query))
    },{selector,query})
    const hasLocks=await page.evaluate(()=>typeof navigator.locks?.request==='function')
    const outcomes=await Promise.all([select(page),select(other)])
    if(!hasLocks){
      expect(outcomes).toEqual([{mode:'legacy'},{mode:'legacy'}])
      return
    }
    expect(outcomes[0].mode).toBe('production')
    expect(outcomes[1]).toEqual(outcomes[0])
    expect(await select(page,'storage-legacy=1')).toEqual(outcomes[0])
    const written=await page.evaluate(async engine=>{
      const module=await import(engine),session=await module.openProductionCompactSession()
      try{
        const current=await session.refresh()
        const op={store:'n1-progress',mutation:{version:1,id:'default-answer',clock:current.maxClock+1,changes:[
          {kind:'set',path:['readingAnswers','q'],value:1},
          {kind:'attempts',path:['readingAttempts','q'],before:[],add:[{answer:1,at:null},{answer:1,at:null}]},
        ]}}
        await session.stage('default-batch',[op])
        return await session.deliver('default-batch',current.head.revision)
      }finally{session.close()}
    },engine)
    const checked=await other.evaluate(async engine=>{
      const module=await import(engine),session=await module.openProductionCompactSession('reference')
      try{return await session.refresh()}finally{session.close()}
    },engine)
    expect(checked.records).toEqual(written.records)
    expect(checked.head).toEqual(written.head)
    expect(checked.records['n1-progress'].readingAttempts.q).toHaveLength(2)
    const fresh=await browser.newContext()
    try{
      await install(fresh)
      const legacy=await fresh.newPage();await legacy.goto(page.url());await seed(legacy)
      const original=await capture(legacy)
      expect(await select(legacy)).toEqual({mode:'legacy'})
      expect(await select(legacy,'storage-upgrade=1')).toEqual({mode:'migration',marker:null})
      expect(await capture(legacy)).toEqual(original)
      expect(await legacy.evaluate(async authority=>(await import(authority)).probeProductionHead(),authority)).toBeNull()
    }finally{await fresh.close()}
  }finally{await other.close()}
})
