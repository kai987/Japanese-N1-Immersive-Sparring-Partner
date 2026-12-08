import test from 'node:test'
import assert from 'node:assert/strict'
import { PrefixReader } from '../benchmarks/storage/prefix-reader.ts'
import { PrefixFixture, concentratedPrefix } from '../benchmarks/storage/prefix-fixture.ts'
import { initialProgress, decodeProgress } from '../src/lib/progress.ts'
import { applyStorageMutations, type StorageMutation } from '../src/lib/storageMerge.ts'
import type { ReadingAttempt, StoredProgress } from '../src/types.ts'
const operation=(id:string,clock:number,question:string,before:ReadingAttempt[],add:ReadingAttempt):StorageMutation=>({
  version:1,id,clock,changes:[{kind:'set',path:['readingAnswers',question],value:add.answer},
    {kind:'attempts',path:['readingAttempts',question],before,add:[add]}],
})
const full=(base:StoredProgress,rows:StorageMutation[])=>decodeProgress(applyStorageMutations(base,rows)).value
test('direct prefix replay uses minimum multiplicity across reordered paths, not their common prefix',()=>{
  const a={answer:0,at:null},b={answer:1,at:null},c={answer:2,at:null},d={answer:3,at:null}
  const f=new PrefixFixture(),base=structuredClone(initialProgress)
  base.vocab.legacy='mastered';base.readingAnswers.legacy=1
  base.readingAttempts.q=[b,b]
  const originals=[
    operation('a',2,'q',[a,b,a],c),
    operation('b',3,'q',[b,a,a],c),
    operation('late',1,'q',[a,a,b],d),
    operation('other',3,'other',[],a),
  ]
  for(const row of originals)f.append(row.changes[0].path[1],row.changes[1].before!,row.changes[1].add![0] as ReadingAttempt,row.clock,row.id)
  const reader=new PrefixReader(f.scope);reader.accept(f.delta())
  const actual=reader.replayDirect(base)
  assert.deepEqual(actual.progress,full(base,originals))
  assert.deepEqual(actual.progress.readingAttempts.q,[b,b,a,a,d,c,c])
  assert.deepEqual(actual.progress.readingAttempts.legacy,[{answer:1,at:null}])
  assert.ok(actual.stats.firstEncounterVisits<=actual.stats.nodes)
  assert.ok(actual.stats.coverageVisits<=actual.stats.nodes)
  assert.equal(actual.stats.referencedBeforeEntries,9)
})
test('direct compact replay agrees with independent v1 histories across 3600 branching, repeated, late and multi-question operations',()=>{
  let seed=81729
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>8}
  const samples:ReadingAttempt[]=[{answer:0,at:null},{answer:1,at:null},
    {answer:2,at:'2026-12-08T00:00:00Z'},{answer:3,at:'2026-12-08T00:00:00Z'}]
  for(let trial=0;trial<60;trial++){
    const f=new PrefixFixture(),reader=new PrefixReader(f.scope),originals:StorageMutation[]=[]
    const base=structuredClone(initialProgress)
    base.readingAttempts.q0=[samples[0],samples[0],samples[1]]
    base.readingAnswers.legacy=3;base.studyDates=['2026-12-08']
    const views=new Map<string,ReadingAttempt[][]>()
    for(let i=0;i<60;i++){
      const q='q'+random()%3,prior=views.get(q)??[[],[samples[0],samples[0]],[samples[1],samples[0]]]
      let before=structuredClone(prior[random()%prior.length])
      if(i%9===0)before.reverse()
      const add=structuredClone(samples[random()%samples.length]),clock=random()%27,id='trial-'+i
      f.append(q,before,add,clock,id)
      originals.push(operation(id,clock,q,before,add))
      prior.push([...before,add]);views.set(q,prior)
      reader.accept(f.delta(i))
      if(i%5===4||i===59){
        const direct=reader.replayDirect(base)
        assert.deepEqual(direct.progress,full(base,originals))
        assert.ok(direct.stats.coverageVisits<=direct.stats.nodes)
        assert.ok(direct.stats.firstEncounterVisits<=direct.stats.nodes)
      }
    }
    // Input data cannot mutate an accepted reader.
    const received=structuredClone(f.delta())
    const fresh=new PrefixReader(f.scope);fresh.accept(received)
    received.rows[0].clock=99999;received.nodes[0].attempt.answer=3
    assert.deepEqual(fresh.replayDirect(base).progress,full(base,originals))
    assert.throws(()=>fresh.expand(received.rows[0]),/changed committed row/)
  }
})
test('concentrated unique and duplicate signatures replay 10000 answers without expanding any prefix',()=>{
  for(const repeat of [false,true]){
    const {fixture,history}=concentratedPrefix(10000,repeat)
    const reader=new PrefixReader(fixture.scope);reader.accept(fixture.delta())
    const actual=reader.replayDirect(initialProgress)
    // For a purely sequential fixture, every before list includes the
    // empty first history, so the baseline is zero; v1 groups identical
    // signatures before stable timestamp sort. Compute independently.
    const expected=repeat?[0,1,2,3].flatMap(answer=>history.filter(value=>value.answer===answer)):history
    assert.deepEqual(actual.progress.readingAttempts.q,expected)
    assert.equal(actual.progress.readingAnswers.q,history.at(-1)!.answer)
    assert.equal(actual.stats.referencedBeforeEntries,49_995_000)
    assert.equal(actual.stats.outputAttempts,10000)
    assert.equal(actual.stats.firstEncounterVisits,9999)
    assert.equal(actual.stats.coverageVisits,9999)
    assert.throws(()=>reader.checkpointDelta(fixture.delta()),/Expanded checkpoint batch/)
  }
})
test('direct replay rejects collation-ambiguous order, damaged delta and unsupported base metadata',()=>{
  const f=new PrefixFixture(),a={answer:1,at:null}
  f.append('q',0,a,1,'é');f.append('q',0,a,1,'e\u0301')
  const reader=new PrefixReader(f.scope);reader.accept(f.delta())
  assert.throws(()=>reader.replayDirect(initialProgress),/Ambiguous compact replay order/)
  const {fixture}=concentratedPrefix(20)
  const good=new PrefixReader(fixture.scope);good.accept(fixture.delta())
  const original=good.replayDirect(initialProgress)
  const base=structuredClone(initialProgress)
  base.readingAttempts.q=[{answer:0,at:null,extra:true} as ReadingAttempt]
  assert.throws(()=>good.replayDirect(base),/Unsupported base attempt metadata/)
  const late=fixture.append('q',0,a,0,'late')
  assert.ok(late>0)
  const delta=fixture.delta(20),bad=structuredClone(delta)
  bad.rows[0].afterRef=999999
  assert.throws(()=>good.accept(bad),/Invalid observed history reference/)
  assert.deepEqual(good.replayDirect(initialProgress),original)
  good.accept(delta)
  assert.deepEqual(good.replayDirect(initialProgress).progress,
    full(initialProgress,fixture.rows.map(row=>good.expand(row))))
})
