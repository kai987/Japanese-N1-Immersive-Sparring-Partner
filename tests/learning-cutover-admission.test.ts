import test from 'node:test'
import assert from 'node:assert/strict'
import { captureLearningSource,validateLearningSource,learningSourceDigest,type LearningSource } from '../benchmarks/storage/learning-cutover-admission.ts'
import { SharedStorage,type StorageLike } from '../src/lib/sharedStorage.ts'
import { initialProgress,decodeProgress,decodeTheme,decodeCompleted } from '../src/lib/progress.ts'
import { initialLiveProgress,decodeLiveProgress,liveProgressKey } from '../src/lib/liveReactions.ts'
import { storageJournalPrefix } from '../src/lib/storageMerge.ts'

function fixture(){
  const values=new Map<string,string>()
  const storage:StorageLike={get length(){return values.size},key:i=>[...values.keys()][i]??null,
    getItem:key=>values.get(key)??null,setItem:(key,value)=>{values.set(key,value)}}
  const progress=new SharedStorage('n1-progress',initialProgress,decodeProgress,()=>storage)
  const completed=new SharedStorage('n1-completed-lessons',{} as Record<string,boolean>,decodeCompleted,()=>storage)
  const theme=new SharedStorage('n1-theme','light' as 'light'|'dark',decodeTheme,()=>storage)
  const live=new SharedStorage(liveProgressKey,initialLiveProgress,decodeLiveProgress,()=>storage)
  progress.update(prev=>({...prev,vocab:{...prev.vocab,unknown:'mastered'},
    grammar:{...prev.grammar,old:'review'},studyDates:['2026-12-08']}))
  const attempt={answer:2,at:'2026-12-08T01:00:00Z'}
  for(let i=0;i<2;i++)progress.update(prev=>({...prev,readingAnswers:{...prev.readingAnswers,q:2},
    readingAttempts:{...prev.readingAttempts,q:[...(prev.readingAttempts.q??[]),attempt]}}))
  completed.update({'2026-12-08':true})
  theme.update('dark')
  live.update({version:1,groups:{old:'review'}})
  storage.setItem('unrelated-private-key','do-not-copy')
  return {values,storage,progress,completed,theme,live}
}
test('all four stores preserve real mixed SharedStorage operations and repeated attempts',async()=>{
  const f=fixture(),before=[...f.values]
  const source=captureLearningSource(f.storage),result=validateLearningSource(source)
  assert.equal(result.activationAllowed,false)
  assert.equal(result.authority,'legacy')
  assert.equal(result.backupImportable,true)
  assert.deepEqual(result.records['n1-progress'],f.progress.getSnapshot().value)
  assert.deepEqual(result.records['n1-completed-lessons'],f.completed.getSnapshot().value)
  assert.deepEqual(result.records['n1-theme'],f.theme.getSnapshot().value)
  assert.deepEqual(result.records[liveProgressKey],f.live.getSnapshot().value)
  assert.equal(result.records['n1-progress'].readingAttempts.q.length,2)
  assert.deepEqual(result.records['n1-progress'].studyDates,['2026-12-08'])
  assert.equal(JSON.stringify(source).includes('unrelated-private-key'),false)
  assert.deepEqual([...f.values],before)
  const digest=await learningSourceDigest(source)
  assert.match(digest,/^[a-f0-9]{64}$/)
  f.theme.update('light')
  const later=captureLearningSource(f.storage)
  assert.notEqual(await learningSourceDigest(later),digest)
  assert.equal(validateLearningSource(later).records['n1-theme'],'light')
})
function withRow(source:LearningSource,id:string,raw:string){
  const copy=structuredClone(source)
  copy.stores[0].rows.push({name:storageJournalPrefix('n1-progress')+id,raw})
  copy.stores[0].rows.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
  return copy
}
test('malformed, aliased, ambiguous and unsupported rows fail closed without writing the source',()=>{
  const f=fixture(),source=captureLearningSource(f.storage),before=[...f.values]
  assert.throws(()=>validateLearningSource(withRow(source,'bad','{broken')),/Malformed learning journal/)
  assert.throws(()=>validateLearningSource(withRow(source,'alias',JSON.stringify({
    version:1,id:'different',clock:1,changes:[],
  }))),/Malformed or aliased/)
  assert.throws(()=>validateLearningSource(withRow(source,'bad-op',JSON.stringify({
    version:1,id:'bad-op',clock:1,changes:[{path:['readingAttempts','q'],kind:'set',value:[]}],
  }))),/Unsupported mixed learning operation/)
  const tied=(id:string)=>JSON.stringify({version:1,id,clock:1,changes:[{path:['vocab','old'],kind:'set',value:'review'}]})
  if('é'.localeCompare('e\u0301')===0)
    assert.throws(()=>validateLearningSource(withRow(withRow(source,'é',tied('é')),'e\u0301',tied('e\u0301'))),/Ambiguous/)
  const badProjection=structuredClone(source);badProjection.stores[0].projection='{"vocab":{"word":"invalid"}}'
  assert.throws(()=>validateLearningSource(badProjection),/Legacy projection requires recovery review/)
  assert.deepEqual([...f.values],before)
})
