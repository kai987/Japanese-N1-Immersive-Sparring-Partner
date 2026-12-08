import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepareLabBrowsers } from '../scripts/ci-install-lab-browsers.mjs'

const quiet=()=>{}
test('lab browser preparation probes every engine even on the fast path',async()=>{
  const calls:unknown[]=[]
  const result=await prepareLabBrowsers(['chromium','firefox','webkit'],{
    install:(names:string[],deps:boolean)=>{calls.push(['install',names,deps])},
    probe:(name:string)=>{calls.push(['probe',name])},warn:quiet,
  })
  assert.deepEqual(calls,[
    ['install',['chromium','firefox','webkit'],false],['probe','chromium'],['probe','firefox'],['probe','webkit'],
  ])
  assert.equal(result.mode,'fast')
})
test('only a failed engine needs dependency fallback and must pass a second probe',async()=>{
  const calls:unknown[]=[]
  let repaired=false
  const result=await prepareLabBrowsers(['chromium','firefox','webkit'],{
    install:(names:string[],deps:boolean)=>{calls.push(['install',names,deps]);if(deps)repaired=true},
    probe:(name:string)=>{calls.push(['probe',name]);if(name==='webkit'&&!repaired)throw Error('missing libraries')},
    warn:quiet,
  })
  assert.deepEqual(result.fallback,['webkit'])
  assert.deepEqual(calls,[
    ['install',['chromium','firefox','webkit'],false],['probe','chromium'],['probe','firefox'],['probe','webkit'],
    ['install',['webkit'],true],['probe','webkit'],
  ])
})
test('failed fast installation falls back to full installation; failure is never ignored',async()=>{
  const calls:unknown[]=[]
  await assert.rejects(prepareLabBrowsers(['firefox'],{
    install:(names:string[],deps:boolean)=>{calls.push(['install',names,deps]);if(!deps)throw Error('download failed')},
    probe:()=>{throw Error('browser unavailable')},warn:quiet,
  }),/browser unavailable/)
  assert.deepEqual(calls,[['install',['firefox'],false],['install',['firefox'],true]])
  await assert.rejects(prepareLabBrowsers(['webkit'],{
    install:(_names:string[],deps:boolean)=>{throw Error(deps?'fallback failed':'fast failed')},
    probe:()=>{throw Error('unexpected probe')},warn:quiet,
  }),/fallback failed/)
})
test('invalid engine requests do not invoke the installer',async()=>{
  for(const selection of [[],['chrome'],['webkit','webkit']]){
    await assert.rejects(prepareLabBrowsers(selection,{
      install:()=>assert.fail('unexpected install'),probe:()=>assert.fail('unexpected probe'),
    }),/Invalid lab browser selection/)
  }
})
// Deliberately check the workflow contract without adding a YAML dependency.
// Full GitHub CI still executes the YAML and every existing assertion.
test('independent performance jobs retain all reports and the same validation dependencies',()=>{
  const text=readFileSync(new URL('../.github/workflows/deploy-pages.yml',import.meta.url),'utf8')
  const site=text.split('\n  performance:\n')[1]?.split('\n  performance_storage:\n')[0]
  const storage=text.split('\n  performance_storage:\n')[1]
  assert.ok(site&&storage)
  assert.equal(site.match(/^    if:.*$/m)?.[0],storage.match(/^    if:.*$/m)?.[0])
  for(const part of [site,storage]){
    assert.match(part,/needs: \[build, browser, deploy\]/)
    assert.doesNotMatch(part,/continue-on-error: true\n\s+run:/)
    assert.match(part,/ref: \$\{\{ github\.sha \}\}/)
  }
  for(const command of ['npm run bench:site','npm run bench:search:snippets'])assert.ok(site.includes(command))
  for(const command of ['npm run bench:storage','npm run bench:storage:checkpoint','npm run bench:storage:attempts',
    'npm run bench:storage:prefix-replay','node benchmarks/storage/prefix-capacity-bench.mjs']){
    assert.ok(storage.split('\n').some(line=>line.trim()==='run: '+command),command)
    assert.ok(!site.split('\n').some(line=>line.trim()==='run: '+command),command)
  }
  assert.match(site,/sha256sum --check --strict/)
  assert.match(site,/n1-site-performance-/)
  for(const name of ['n1-prefix-capacity','n1-prefix-replay-performance','n1-attempt-performance','n1-checkpoint-performance','n1-storage-performance'])
    assert.ok(storage.includes('name: '+name+'-'),name)
  assert.doesNotMatch(storage,/npm ci|download-artifact|ci-install-browser|tar -xf/)
  assert.match(text,/matrix:\n\s+shard: \[1, 2, 3, 4, 5, 6\]/)
  assert.match(text,/npm run test:e2e -- --shard=\$\{\{ matrix.shard \}\}\/6 --workers=2/)
})
