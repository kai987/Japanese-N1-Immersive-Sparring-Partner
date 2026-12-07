import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {compatibleSenses,queryAllowed,noteLines} from '../src/lib/sharedDictionary.ts'
import type {Entry} from '../src/vendor/jlpt-vocab/client.mjs'
test('same pinned SDK and conservative restriction matching',()=>{
 const root=new URL('../src/vendor/jlpt-vocab/',import.meta.url)
 const lock=JSON.parse(readFileSync(new URL('upstream.json',root),'utf8'))
 for(const [path,digest] of Object.entries(lock.gitBlobs)){
  const b=readFileSync(new URL(path,root));assert.equal(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),digest)
 }
 const e:Entry={id:1,forms:['甲','乙'],readings:['こう'],pairs:[{form:'甲',reading:'こう'}],senses:[{id:1,pos:['n'],glosses:[],notes:[],restrictions:[{type:'stagk',value:'甲'},{type:'stagk',value:'乙'},{type:'stagr',value:'こう'}]},{id:2,pos:[],glosses:[],notes:[],restrictions:[{type:'stagr',value:'おつ'}]}]}
 assert.deepEqual(compatibleSenses(e,{form:'甲',reading:'こう'}).map(s=>s.id),[1])
 assert.equal(queryAllowed('あ'.repeat(101)),false);assert.equal(queryAllowed(''),false)
 assert.deepEqual(noteLines({summary:'summary',items:[{ja:'甲',reading:'こう',note:'note'}]}),['summary','甲 · こう','note'])
})
