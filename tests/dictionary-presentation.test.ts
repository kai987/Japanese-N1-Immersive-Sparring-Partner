import test from 'node:test'
import assert from 'node:assert/strict'
import {dictionarySenseGroups,japaneseLearningForSense,japaneseReferences,sensePresentation} from '../src/lib/dictionaryPresentation.ts'
import {japaneseCatalog} from './japanese-dictionary-fixture.ts'

test('dictionary language fallback and exact scope never promote source candidates into aligned senses',async()=>{
 const {entry,pair,other}=await japaneseCatalog(),sense=entry.senses[0]
 const ja=sensePresentation(entry,sense,pair,'ja')
 assert.equal(ja.language,'ja');if(ja.language==='ja')assert.deepEqual(ja.definitions.map(d=>d.status),['supplement'])
 assert.equal(sensePresentation(entry,sense,pair,'zh').language,'zh')
 assert.equal(sensePresentation(entry,sense,pair,'en').language,'en')
 const noAligned={...entry,japaneseDefinitions:entry.japaneseDefinitions!.filter(d=>d.status!=='supplement')}
 assert.equal(sensePresentation(noAligned,sense,pair,'ja').language,'zh')
 assert.equal(sensePresentation({...noAligned,translations:[]},sense,pair,'ja').language,'en')
 assert.equal(sensePresentation(entry,entry.senses[1],pair,'ja').language,'missing')
 assert.equal(sensePresentation(entry,sense,other,'ja').language,'missing')
 assert.equal(sensePresentation(entry,sense,{form:pair.form,reading:'wrong'},'ja').language,'missing')
 assert.deepEqual(japaneseReferences(entry,pair).map(d=>d.status),['candidate','reference'])
 assert.deepEqual(japaneseReferences(entry,pair,[1]),[])
 assert.deepEqual(japaneseReferences(entry,pair,[]),[])
 assert.deepEqual(japaneseReferences(entry,{form:pair.form,reading:'wrong'}),[])
})

test('readable dictionary senses retain original IDs and independent examples as the chosen language changes',async()=>{
 const {entry,pair}=await japaneseCatalog('甲','こう',false,{mode:'reading'})
 const original=JSON.stringify(entry)
 const cases=[
  ['ja',[1,4,5,6,7,8,9,10,11,12,13,14,15],[3,16]],
  ['zh',[1,4,5,7,8,9,10,11,12,13,14,15],[3,6,16]],
  ['en',[1,4,7,8,9,10,11,12,13,14,15],[3,5,6,16]],
 ] as const
 for(const [language,readableIds,emptyIds] of cases){
  const {readable,empty}=dictionarySenseGroups(entry,pair,language)
  assert.deepEqual(readable.map(row=>row.sense.id),readableIds)
  assert.deepEqual(empty.map(sense=>sense.id),emptyIds)
  const exampleOnly=readable.find(row=>row.sense.id===4)!
  assert.equal(exampleOnly.presentation.language,'missing')
  assert.equal(exampleOnly.examples.length,1)
  assert.ok(exampleOnly.examples[0].ja.trim())
 }
 assert.equal(JSON.stringify(entry),original)
})

test('readability never widens pair, reading or explicit supported-sense restrictions',async()=>{
 const {entry,pair,other}=await japaneseCatalog('甲','こう',false,{mode:'reading'})
 assert.deepEqual(dictionarySenseGroups(entry,pair,'ja',[]),{readable:[],empty:[]})
 const limited=dictionarySenseGroups(entry,pair,'ja',[2,3,4,6])
 assert.deepEqual(limited.readable.map(row=>row.sense.id),[4,6])
 assert.deepEqual(limited.empty.map(sense=>sense.id),[3])
 assert.deepEqual(dictionarySenseGroups(entry,{form:pair.form,reading:'wrong'},'ja'),{readable:[],empty:[]})
 assert.deepEqual(dictionarySenseGroups(entry,other,'ja').readable.map(row=>row.sense.id),[2])
 const restricted={...entry,senses:entry.senses.map(sense=>sense.id===4?{...sense,restrictions:[{type:'stagr',value:'another-reading'}]}:sense)}
 const noExampleEscape=dictionarySenseGroups(restricted,pair,'ja',[3,4])
 assert.deepEqual(noExampleEscape.readable,[])
 assert.deepEqual(noExampleEscape.empty.map(sense=>sense.id),[3])
})

test('empty text, example provenance and unaligned source references cannot create a readable definition',async()=>{
 const {entry,pair}=await japaneseCatalog('甲','こう',false,{mode:'reading'})
 const emptyOnly={...entry,
  senses:entry.senses.filter(sense=>sense.id===3||sense.id===16).map(sense=>({...sense,glosses:[{lang:'eng',text:'  '}]})),
  translations:[{master_sense:3,glosses:[{text:'\t'}],review_status:'unreviewed'}],
  examples:[{sense:3,source_type:'fixture',source_id:'empty',ja:' ',en:'\n',target:'甲'}],
  japaneseDefinitions:entry.japaneseDefinitions!.map(definition=>definition.status==='supplement'?{...definition,sense:3,text:'\t'}:definition),
 }
 assert.ok(japaneseReferences(emptyOnly,pair).length>0)
 for(const language of ['ja','zh','en'] as const){
  const groups=dictionarySenseGroups(emptyOnly,pair,language)
  assert.deepEqual(groups.readable,[])
  assert.deepEqual(groups.empty.map(sense=>sense.id),[3,16])
 }
})

test('bound learning notes retain exact pair and supported-sense scope in Chinese mode',async()=>{
 const {entry,pair,other}=await japaneseCatalog('甲','こう',false,{mode:'reading',learning:true})
 const before=JSON.stringify(entry)
 assert.deepEqual(dictionarySenseGroups(entry,pair,'zh').readable.filter(row=>row.learningNotes.length).map(row=>row.sense.id),[1,6])
 assert.deepEqual(dictionarySenseGroups(entry,pair,'zh',[6]).readable.map(row=>row.sense.id),[6])
 assert.deepEqual(dictionarySenseGroups(entry,pair,'zh',[]),{readable:[],empty:[]})
 assert.deepEqual(dictionarySenseGroups(entry,other,'zh').readable.map(row=>row.sense.id),[2])
 assert.ok(dictionarySenseGroups(entry,pair,'en').readable.every(row=>row.learningNotes.length===0))
 assert.deepEqual(japaneseLearningForSense(entry,entry.senses[0],other),[])
 assert.deepEqual(japaneseLearningForSense(entry,entry.senses[0],{form:pair.form,reading:'wrong'}),[])
 assert.equal(JSON.stringify(entry),before)
})

test('learning presentation cannot reuse a stale parent definition or an error layer',async()=>{
 const {entry,pair}=await japaneseCatalog('甲','こう',false,{learning:true})
 const sense=entry.senses[0]
 assert.equal(japaneseLearningForSense(entry,sense,pair).length,1)
 assert.deepEqual(japaneseLearningForSense({...entry,japaneseLearningStatus:'error'},sense,pair),[])
 assert.deepEqual(japaneseLearningForSense({...entry,japaneseDefinitions:[]},sense,pair),[])
 for(const field of ['definitionHash','targetHash'] as const){
  const changed={...entry,japaneseLearningNotes:entry.japaneseLearningNotes!.map(note=>({...note,[field]:'f'.repeat(64)}))}
  assert.deepEqual(japaneseLearningForSense(changed,sense,pair),[])
 }
})
