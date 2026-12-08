import test from 'node:test'
import assert from 'node:assert/strict'
import { stableAttemptValue,stableValue,applyStorageMutations,mergeAttemptHistory,type StorageMutation } from '../src/lib/storageMerge.ts'
import { initialProgress } from '../src/lib/progress.ts'

test('fast attempt signatures are byte-identical to generic canonical JSON',()=>{
  for(const answer of [0,-0,1,2,3])for(const at of [null,'2026-12-08T00:00:00.000Z','日本語😀','"\n\\','\ud800','']){
    for(const attempt of [{answer,at},{at,answer}])assert.equal(stableAttemptValue(attempt),stableValue(attempt))
  }
  for(const value of [null,1,[],{answer:4,at:null},{answer:1,at:null,legacy:{b:1,a:2}},
    {answer:1,at:undefined},{answer:1,at:3},{answer:1},{at:null,answer:1,toJSON(){return 'custom'}},
    Object.assign(Object.create(null),{answer:1,at:null})]){
    assert.equal(stableAttemptValue(value),stableValue(value))
  }
})
test('mixed legacy attempt metadata and reordered fields retain exact multiplicities and stable tie order',()=>{
  const a={answer:1,at:null},b={at:null,answer:1},c={answer:1,at:null,legacy:true},d={answer:2,at:null}
  assert.deepEqual(mergeAttemptHistory([a,c],[b,b,d]),[b,b,c,d])
  const base=structuredClone(initialProgress)
  base.readingAttempts.q=[a,c]
  const op=(id:string,clock:number,before:typeof a[],add:typeof a[]):StorageMutation=>({
    version:1,id,clock,changes:[{kind:'attempts',path:['readingAttempts','q'],before,add}],
  })
  const rows=[op('a',1,[a,c],[d]),op('b',2,[b,c],[d])]
  assert.deepEqual(applyStorageMutations(base,rows).readingAttempts.q,[a,c,d,d])
})

test('attempt signature falls back for getters and preserves generic read order and count',()=>{
  function accessor(){
    const reads:string[]=[]
    const value={
      get at(){reads.push('at');return null},
      get answer(){reads.push('answer');return 2},
    }
    return {value,reads}
  }
  const generic=accessor(),specialized=accessor()
  assert.equal(stableAttemptValue(specialized.value),stableValue(generic.value))
  assert.deepEqual(specialized.reads,generic.reads)
  assert.deepEqual(specialized.reads,['answer','at'])
  const hidden=Object.defineProperty({answer:1,extra:true},'at',{value:null,enumerable:false})
  assert.equal(stableAttemptValue(hidden),stableValue(hidden))
})
