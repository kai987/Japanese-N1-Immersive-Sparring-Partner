import test from 'node:test'
import assert from 'node:assert/strict'
import { captureFullLearningArchive,encodeFullLearningArchive,decodeFullLearningArchive,admitFullLearningArchive,
  summarizeFullLearningArchive } from '../src/lib/learningArchive.ts'
import { SharedStorage,type StorageLike } from '../src/lib/sharedStorage.ts'
import { initialProgress,decodeProgress } from '../src/lib/progress.ts'
import { storageJournalPrefix,type StorageMutation } from '../src/lib/storageMerge.ts'

class MemoryStorage implements StorageLike{
  values=new Map<string,string>()
  blocked=false
  get length(){return this.values.size}
  key(i:number){return [...this.values.keys()][i]??null}
  getItem(key:string){return this.values.get(key)??null}
  setItem(key:string,value:string){if(this.blocked)throw Error('quota');this.values.set(key,value)}
}
const key='n1-progress',prefix=storageJournalPrefix(key)
const stamp=new Date('2026-12-09T00:00:00Z')
const attempt={answer:2,at:null}
function fixture(){
  const storage=new MemoryStorage()
  storage.setItem(key,JSON.stringify({...initialProgress,vocab:{'未知':'review'},readingAnswers:{q:2},readingAttempts:{q:[attempt,attempt]}}))
  storage.setItem('n1-completed-lessons',JSON.stringify({'2026-12-08':true}))
  storage.setItem('n1-theme',JSON.stringify('dark'))
  storage.setItem('n1-live-reactions-progress-v1',JSON.stringify({version:1,groups:{old:'mastered'}}))
  storage.setItem('unrelated','do-not-export')
  return storage
}
test('full archive preserves four stores, raw journal order, exact pending identities and repeated attempts',async()=>{
  const storage=fixture()
  const op=(id:string,clock:number):StorageMutation=>({version:1,id,clock,changes:[
    {path:['readingAttempts','q'],kind:'attempts',before:[attempt,attempt],add:[attempt]},
  ]})
  storage.setItem(prefix+'z',JSON.stringify(op('z',1)))
  storage.setItem(prefix+'a',JSON.stringify(op('a',2),null,2))
  const store=new SharedStorage(key,initialProgress,decodeProgress,()=>storage)
  storage.blocked=true
  store.update(prev=>({...prev,grammar:{...prev.grammar,'pending':'mastered'}}))
  const pending=store.pendingJournalPayloads()
  assert.equal(pending.length,1)
  const before=[...storage.values]
  const captured=captureFullLearningArchive(storage,k=>k===key?pending:[],stamp)
  assert.deepEqual(captured.stores[0].rows.map(r=>r.name),[prefix+'z',prefix+'a'])
  const text=await encodeFullLearningArchive(captured),restored=await decodeFullLearningArchive(text)
  assert.deepEqual(restored,captured)
  assert.deepEqual(summarizeFullLearningArchive(restored),{rows:2,pending:1,stores:4,capturedAt:stamp.toISOString()})
  assert.equal(text.includes('do-not-export'),false)
  const admitted=admitFullLearningArchive(restored)
  assert.equal(admitted.report.records[key].readingAttempts.q.length,4)
  assert.equal(admitted.report.records[key].grammar.pending,'mastered')
  assert.equal(admitted.report.records['n1-theme'],'dark')
  assert.equal(admitted.report.records['n1-completed-lessons']['2026-12-08'],true)
  assert.equal(admitted.report.records['n1-live-reactions-progress-v1'].groups.old,'mastered')
  assert.equal(admitted.report.count,3)
  assert.equal(admitted.activationAllowed,false)
  assert.deepEqual([...storage.values],before)
  // Detached export cannot modify a still-unsaved operation.
  const exported=store.pendingJournalPayloads();exported[0]='different'
  assert.deepEqual(store.pendingJournalPayloads(),pending)
})
test('identical pending and durable operation deduplicate; conflicting payload blocks migration',()=>{
  const storage=fixture()
  const op:StorageMutation={version:1,id:'same',clock:1,changes:[{path:['vocab','same'],kind:'set',value:'mastered'}]}
  const raw=JSON.stringify(op)
  storage.setItem(prefix+op.id,raw)
  const archive=captureFullLearningArchive(storage,k=>k===key?[raw]:[],stamp)
  assert.equal(admitFullLearningArchive(archive).report.count,1)
  archive.stores[0].pending[0]=JSON.stringify({...op,clock:2})
  assert.throws(()=>admitFullLearningArchive(archive),/Conflicting pending learning operation ID/)
})
test('malformed and ambiguous evidence roundtrips without authorizing replay',async()=>{
  const storage=fixture()
  storage.setItem(prefix+'broken','{broken \ud800')
  storage.setItem('n1-theme','not JSON')
  const archive=captureFullLearningArchive(storage,()=>[],stamp)
  const text=await encodeFullLearningArchive(archive)
  assert.deepEqual(await decodeFullLearningArchive(text),archive)
  assert.throws(()=>admitFullLearningArchive(archive))
  const modified=JSON.parse(text)
  modified.payload=modified.payload.replace('broken','changed')
  await assert.rejects(decodeFullLearningArchive(JSON.stringify(modified)),/checksum mismatch/)
  await assert.rejects(decodeFullLearningArchive(JSON.stringify({...modified,version:2})),/Unsupported/)
})
test('full archive can admit a decoded history beyond the existing 2 MiB import limit',async()=>{
  const storage=fixture()
  const attempts=Array.from({length:60000},(_,i)=>({answer:i%4,at:'2026-12-08T00:00:00.000Z'}))
  storage.setItem(key,JSON.stringify({...initialProgress,readingAnswers:{q:3},readingAttempts:{q:attempts}}))
  const archive=captureFullLearningArchive(storage,()=>[],stamp)
  const restored=await decodeFullLearningArchive(await encodeFullLearningArchive(archive))
  const admitted=admitFullLearningArchive(restored)
  assert.equal(admitted.report.backupImportable,false)
  assert.deepEqual(admitted.report.records[key].readingAttempts.q,attempts)
})
test('full capture rejects observed source changes rather than returning a partial archive',()=>{
  const storage=fixture(),read=storage.getItem.bind(storage)
  let reads=0
  storage.getItem=(key:string)=>key==='n1-theme'&&++reads>1?'"light"':read(key)
  assert.throws(()=>captureFullLearningArchive(storage,()=>[],stamp),/changed during full backup/)
})
test('archive admission does not advance the live mutation clock to imported future values',()=>{
  const storage=fixture()
  storage.setItem(prefix+'future',JSON.stringify({version:1,id:'future',clock:Number.MAX_SAFE_INTEGER,
    changes:[{path:['vocab','future'],kind:'set',value:'review'}]}))
  const archive=captureFullLearningArchive(storage,()=>[],stamp)
  assert.equal(admitFullLearningArchive(archive).report.records[key].vocab.future,'review')
  const current=new MemoryStorage(),store=new SharedStorage(key,initialProgress,decodeProgress,()=>current)
  store.update(prev=>({...prev,vocab:{word:'review'}}))
  const journal=[...current.values].find(([name])=>name.startsWith(prefix))
  assert.ok(journal)
  assert.ok(Number.isSafeInteger(JSON.parse(journal[1]).clock))
  assert.ok(JSON.parse(journal[1]).clock<Number.MAX_SAFE_INTEGER)
})
