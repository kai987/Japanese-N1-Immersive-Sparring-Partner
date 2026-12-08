import test from 'node:test'
import assert from 'node:assert/strict'
import {japaneseReferences,sensePresentation} from '../src/lib/dictionaryPresentation.ts'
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
