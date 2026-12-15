// Only move the two allowed lesson paths (or explicit snapshot repair paths)
// and dist between jobs. The candidate tree is pinned before any checks run.
import { appendFileSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { captureBuildSource } from './lib/validatedBuild.mjs'

function requireMatch(ok, message) { if (!ok) throw new Error(message) }
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
function files(date, refresh) {
  requireMatch(/^\d{4}-\d{2}-\d{2}$/.test(date), 'Invalid date')
  return ['src/data/it-study-snapshot.json', ...(refresh
    ? ['public/audio/manifest.json', 'src/data/audio-pending.json'] : ['src/data/daily/' + date + '.json'])]
}
export function pack({ root, date, refresh, capture, archive }) {
  const proof = JSON.parse(readFileSync(capture))
  requireMatch(isDeepStrictEqual(proof, captureBuildSource(root, date, refresh)), 'Source changed during validation')
  requireMatch(lstatSync(join(root,'dist/n1-release.json')).isFile(), 'Missing build manifest')
  execFileSync('tar', ['-cf',archive,'dist',...files(date,refresh)], { cwd:root })
  return { digest:sha(archive), tree:proof.tree }
}
export function restore({ root, date, refresh, capture, archive, digest, tree, commit }) {
  requireMatch(/^[a-f0-9]{64}$/.test(digest) && sha(archive) === digest, 'Candidate SHA-256 mismatch')
  const directory = mkdtempSync(join(resolve(archive, '..'), 'restore-'))
  execFileSync('tar',['-xf',archive,'-C',directory])
  for (const path of files(date,refresh)) {
    const dest=join(root,path)
    requireMatch(lstatSync(join(directory,path)).isFile() && (!existsSync(dest) || lstatSync(dest).isFile()), 'Unexpected candidate path')
    mkdirSync(dirname(dest), {recursive:true})
    copyFileSync(join(directory,path), dest)
  }
  requireMatch(!existsSync(join(root,'dist')) && lstatSync(join(directory,'dist/n1-release.json')).isFile(), 'Unexpected build')
  cpSync(join(directory,'dist'),join(root,'dist'),{recursive:true})
  const proof = captureBuildSource(root, date, refresh)
  requireMatch(proof.tree===tree && proof.sourceCommit===commit, 'Restored source differs from verified tree')
  writeFileSync(capture,JSON.stringify(proof)+'\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const e=process.env
  const args={root:process.cwd(),date:e.TARGET_DATE,refresh:e.REFRESH_STUDY_SNAPSHOT==='true',
    capture:join(e.RUNNER_TEMP,'n1-validated-source.json'),archive:join(e.RUNNER_TEMP,'n1-candidate.tar')}
  if (process.argv[2]==='pack') {
    const {digest,tree}=pack(args)
    appendFileSync(e.GITHUB_OUTPUT,'digest='+digest+'\ntree='+tree+'\n')
  } else if (process.argv[2]==='restore') {
    restore({...args,digest:e.EXPECTED_SHA256,tree:e.EXPECTED_TREE,commit:e.GITHUB_SHA})
  } else throw new Error('Expected pack or restore')
}
