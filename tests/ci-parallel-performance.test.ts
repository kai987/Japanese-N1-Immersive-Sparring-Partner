import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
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
    assert.match(part,/needs: \[build, unit, browser, deploy\]/)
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

const pagesWorkflow=readFileSync(new URL('../.github/workflows/deploy-pages.yml',import.meta.url),'utf8')
const job=(name:string)=>{
  const block=pagesWorkflow.split(`\n  ${name}:\n`)[1]?.split(/\n  [a-z_]+:\n/)[0]
  assert.ok(block,`Missing job ${name}`)
  return block
}
const expression=(text:string,context:Record<string,unknown>)=>{
  // These checked-in release conditions deliberately use the common boolean
  // subset of GitHub expressions and JavaScript. Evaluate the actual workflow
  // text, so a changed failure/skip branch changes the truth-table results.
  const source=text.trim().replace(/^\$\{\{\s*/, '').replace(/\s*\}\}$/, '')
  return runInNewContext(source,context,{timeout:100}) as boolean
}
const jobCondition=(name:string)=>{
  const condition=job(name).match(/^    if: (.+)$/m)?.[1]
  assert.ok(condition,`Missing condition for ${name}`)
  return condition
}

test('full unit and browser gates overlap on the exact commit without treating the archive as proof',()=>{
  const unit=job('unit'),browser=job('browser'),build=job('build')
  for(const block of [unit,browser]){
    assert.match(block,/^    needs: build$/m)
    assert.match(block,/ref: \$\{\{ github\.sha \}\}/)
    assert.match(block,/run: npm ci --no-audit --no-fund/)
  }
  assert.match(unit,/^        run: npm test$/m)
  assert.doesNotMatch(unit,/continue-on-error|--test-name-pattern|--test-skip-pattern/)
  assert.doesNotMatch(build,/^        run: npm test$/m)
  for(const gate of ['npm run typecheck','npm run import:study -- /tmp/study-index.json',
    'npm run validate:content','npm run audio:validate -- --snapshot','npm run build:ci'])assert.ok(build.includes(gate),gate)
  assert.match(job('deploy'),/needs: \[build, unit, browser\]/)
  assert.match(browser,/sha256sum --check --strict/)
})

test('only exact validated reuse or unchanged-release proof skips the independent unit gate',()=>{
  const output=(name:string)=>{
    const value=job('build').match(new RegExp(`^      ${name}: (.+)$`,'m'))?.[1]
    assert.ok(value,`Missing build output ${name}`)
    return value
  }
  const cases=[
    {name:'ordinary build',unchanged:'false',reused:'false',browser:'false',unitPass:false,browserPass:false},
    {name:'missing proof',unchanged:undefined,reused:undefined,browser:undefined,unitPass:false,browserPass:false},
    {name:'invalid proof flag',unchanged:'1',reused:'success',browser:'success',unitPass:false,browserPass:false},
    {name:'unchanged verified release',unchanged:'true',reused:undefined,browser:undefined,unitPass:true,browserPass:true},
    {name:'trusted daily reuse',unchanged:'false',reused:'true',browser:'true',unitPass:true,browserPass:true},
    {name:'trusted audio reuse',unchanged:'false',reused:'true',browser:'false',unitPass:true,browserPass:false},
  ]
  for(const item of cases){
    const steps={unchanged:{outputs:{unchanged:item.unchanged}},reuse:{outputs:{reused:item.reused,browser_validated:item.browser}}}
    const unitPass=expression(output('unit_validated'),{steps})
    const browserPass=expression(output('browser_validated'),{steps})
    assert.equal(unitPass,item.unitPass,item.name)
    assert.equal(browserPass,item.browserPass,item.name)
    const needs={build:{outputs:{unit_validated:String(unitPass),browser_validated:String(browserPass)}}}
    assert.equal(expression(jobCondition('unit'),{needs}),!item.unitPass,item.name)
    assert.equal(expression(jobCondition('browser'),{needs}),!item.browserPass,item.name)
  }
})

test('release and performance conditions reject every unproved skip, failed gate and cancellation',()=>{
  const states=['success','failure','cancelled','skipped']
  const deployCondition=jobCondition('deploy'),siteCondition=jobCondition('performance'),storageCondition=jobCondition('performance_storage')
  assert.equal(siteCondition,storageCondition)
  for(const build of states)for(const unit of states)for(const browser of states){
    for(const proof of [{unit:false,browser:false},{unit:true,browser:false},{unit:true,browser:true}]){
      const needs={
        build:{result:build,outputs:{unit_validated:String(proof.unit),browser_validated:String(proof.browser)}},
        unit:{result:unit},browser:{result:browser},deploy:{result:'success'},
      }
      const gatePassed=build==='success'&&(unit==='success'||unit==='skipped'&&proof.unit)
      const browserPassed=browser==='success'||browser==='skipped'&&proof.browser
      const label=JSON.stringify({build,unit,browser,proof})
      const main={needs,github:{ref:'refs/heads/main',event_name:'push'},inputs:{performance_report:true},cancelled:()=>false}
      assert.equal(expression(deployCondition,main),gatePassed&&browserPassed,label)
      assert.equal(expression(siteCondition,main),gatePassed&&browser==='success',label)
      assert.equal(expression(storageCondition,main),gatePassed&&browser==='success',label)
      assert.equal(expression(deployCondition,{...main,cancelled:()=>true}),false,label)
      assert.equal(expression(siteCondition,{...main,cancelled:()=>true}),false,label)
      const pr={...main,github:{ref:'refs/pull/123/merge',event_name:'pull_request'},needs:{...needs,deploy:{result:'skipped'}}}
      assert.equal(expression(deployCondition,pr),false,label)
      assert.equal(expression(siteCondition,pr),gatePassed&&browser==='success',label)
    }
  }
})
