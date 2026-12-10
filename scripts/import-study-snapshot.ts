import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {validateStudySnapshot,type StudySnapshot} from '../src/lib/itStudy.ts'
const [path, mode, ...extra] = process.argv.slice(2)
if (!path || extra.length || (mode !== undefined && mode !== '--reconcile-lesson-audio'))
  throw new Error('Usage: npm run import:study -- /path/to/study-index.json [--reconcile-lesson-audio]')
const snapshot=validateStudySnapshot(JSON.parse(readFileSync(path,'utf8')) as StudySnapshot)
const root = new URL('../', import.meta.url)
const read = (name: string) => JSON.parse(readFileSync(new URL(name, root), 'utf8'))
const write = (name: string, text: string) => {
  const temporary = new URL(name + '.tmp', root)
  writeFileSync(temporary, text + '\n')
  renameSync(temporary, new URL(name, root))
}
if (mode === '--reconcile-lesson-audio') {
  const [{ collectAudio }, { validateAudio }, { mergeSharedAudio }, { validateAudioCoverage }] = await Promise.all([
    import('./collect-audio.ts'), import('./validate-audio.ts'), import('./sync-audio.ts'), import('./lib/audioSnapshot.ts'),
  ])
  // Check the existing publication before calculating coverage for the new cards.
  validateAudio()
  const catalog = collectAudio(snapshot)
  const sources = read('src/data/audio-sources.json')
  const { manifest, pending } = mergeSharedAudio(catalog, read('public/audio/manifest.json'),
    read('src/data/audio-index.json'), sources, {}, sources.sharedSource.commit, new Date().toISOString())
  validateAudioCoverage(manifest, catalog, pending)
  write('public/audio/manifest.json', JSON.stringify(manifest, null, 2))
  write('src/data/audio-pending.json', JSON.stringify(pending, null, 2))
  console.log(`Reconciled study audio: ${pending.pendingClips} clips awaiting the existing audio follow-up`)
}
write('src/data/it-study-snapshot.json', JSON.stringify(snapshot))
console.log(`Imported source ${snapshot.sourceCommit}: ${snapshot.totalDays} reports through ${snapshot.lastDate}`)
