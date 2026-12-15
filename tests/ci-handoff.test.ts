import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync,mkdirSync,rmSync,writeFileSync,appendFileSync,readFileSync } from 'node:fs'
import { join,dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { releaseAudioSource } from '../scripts/lib/combinedAudio.ts'
import { manifestBlobs } from '../scripts/sync-audio.ts'
import { captureBuildSource } from '../scripts/lib/validatedBuild.mjs'
import { pack,restore } from '../scripts/ci-daily-candidate.mjs'

const day='2026-12-15', commit='f'.repeat(40), request={targetDate:day,sourceCommit:commit}
const trailer='N1-Worker-Audio: '+day+' '+commit, title='content: sync N1 daily '+day
test('only a pinned same-day release can opt into the combined worker', () => {
  assert.equal(releaseAudioSource(title,day,request),undefined)
  const message=title+'\n\n'+trailer
  assert.equal(releaseAudioSource(message,day,request),commit)
  assert.throws(()=>releaseAudioSource(message,day,{...request,sourceCommit:'b'.repeat(40)}))
  assert.throws(()=>releaseAudioSource(message,'2026-12-16',request))
  assert.throws(()=>releaseAudioSource('other\n'+trailer,day,request))
  assert.throws(()=>releaseAudioSource(message+'\n'+trailer,day,request))
})

const git=(cwd:string,...args:string[])=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
const write=(root:string,path:string,content:string)=>{
  const file=join(root,path)
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,content)
}

for (const refresh of [false,true]) test('candidate archive and Git tree binding, refresh='+refresh, () => {
  const tmp=mkdtempSync(join(tmpdir(),'daily-ci-'))
  try {
    const root=join(tmp,'source'),lesson='src/data/daily/'+day+'.json',study='src/data/it-study-snapshot.json'
    const files=['manifest','interview-manifest'].map(k=>'public/audio/japanese/'+day+'/'+k+'.json')
    git(tmp,'init','-q',root)
    write(root,'.gitignore','/dist/\n')
    write(root,study,'{}')
    write(root,'src/data/audio-pending.json','{}')
    write(root,'public/audio/manifest.json','{}')
    if(refresh)write(root,lesson,'{}')
    files.forEach((path,i)=>write(root,path,JSON.stringify({i})))
    git(root,'add','.')
    git(root,'-c','user.name=test','-c','user.email=test@example.com','commit','-qm','request')
    const sha=git(root,'rev-parse','HEAD')
    assert.deepEqual(manifestBlobs(root,sha,files).map(([,v])=>v.i),[0,1])
    assert.throws(()=>manifestBlobs(root,sha,['.git/config']))
    assert.throws(()=>manifestBlobs(root,sha,[files[0].replace(day,'2026-12-16')]))
    write(root,study,'{"updated":true}')
    if(!refresh)write(root,lesson,'{"day":7}')
    else write(root,'src/data/audio-pending.json','{"pending":0}')
    const capture=join(tmp,'capture.json'), archive=join(tmp,'test.tar')
    const prior=captureBuildSource(root,day,refresh)
    writeFileSync(capture,JSON.stringify(prior))
    write(root,'dist/n1-release.json','{}')
    const supplied=pack({root,date:day,refresh,capture,archive})
    const restored=join(tmp,'restored')
    git(tmp,'clone','-q',root,restored)
    const params={root:restored,date:day,refresh,capture,archive,commit:sha,...supplied}
    restore(params)
    assert.deepEqual(captureBuildSource(restored,day,refresh),prior)
    assert.equal(readFileSync(join(restored,study),'utf8'),'{"updated":true}')
    const wrong=join(tmp,'wrong')
    git(tmp,'clone','-q',root,wrong)
    assert.throws(()=>restore({...params,root:wrong,tree:'a'.repeat(40)}),/tree/)
    appendFileSync(archive,'corrupt')
    assert.throws(()=>restore(params),/SHA-256/)
    write(root,study,'{"changedAgain":true}')
    assert.throws(()=>pack({root,date:day,refresh,capture,archive}),/Source changed/)
  } finally { rmSync(tmp,{recursive:true,force:true}) }
})
