import { isDeepStrictEqual } from 'node:util'
import type { ReleaseManifest } from './lib/deploymentVerification.mjs'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, existsSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { AUDIO_PUBLIC_BASE, ensureAudioUploaded, verifyExistingUpload } from './lib/audioUpload.ts'
import { matchingUpload, mergeUploadedRecordings, type VerifiedUpload } from './lib/audioWorkerState.ts'
import type { Manifest } from './validate-audio.ts'
import type { AudioSources } from '../src/lib/audioSources.ts'
import type { collectAudio } from './collect-audio.ts'
import { releaseAudioSource } from './lib/combinedAudio.ts'
import { audioLessonScope, fullLessons, inheritedSuites } from './lib/audioLessonScope.ts'
import { runAudioValidation } from './lib/audioValidation.ts'
import { audioSchedule, audioWorkReason, readAudioSchedule, unfinishedAudio } from './audio-worker-schedule.ts'
import { releaseArtifactName, releaseManifestName, verifyPublishedRelease } from './lib/deploymentVerification.mjs'

const repository = 'https://github.com/kai987/Japanese-N1-Immersive-Sparring-Partner.git'
const dailyRepository = 'https://github.com/kai987/japan-it-ai-daily.git'
const githubRepository = 'kai987/Japanese-N1-Immersive-Sparring-Partner'
const metadataPaths = ['public/audio/manifest.json', 'src/data/audio-index.json', 'src/data/audio-sources.json', 'src/data/audio-pending.json']
const sourceRoot = fileURLToPath(new URL('../', import.meta.url))
const abort = new AbortController()
let repairDeadline = Infinity
const deadlineReason = 'audio_repair_timeout'
function checkRunning() {
  if (Date.now() >= repairDeadline) abort.abort(deadlineReason)
  if (abort.signal.aborted) throw new Error('Worker interrupted; verified cache retained')
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => abort.abort())

export function atomicJson(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = `${path}.partial`
  const descriptor = openSync(temporary, 'w', 0o600)
  try { writeFileSync(descriptor, JSON.stringify(value, null, 2) + '\n'); fsyncSync(descriptor) } finally { closeSync(descriptor) }
  renameSync(temporary, path)
}
export function pendingDeploymentForMain(state: Record<string, unknown>, main: string) {
  return state.phase !== 'complete' && typeof state.releaseCommit === 'string'
    && /^[a-f0-9]{40}$/.test(state.releaseCommit) && state.releaseCommit === main ? state.releaseCommit : null
}
async function run(command: string, args: string[], cwd = sourceRoot, environment: NodeJS.ProcessEnv = {}, timeoutMs = 20 * 60_000) {
  checkRunning()
  return await new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', ...environment }, stdio: ['ignore', 'pipe', 'pipe'] })
    let forceStop: ReturnType<typeof setTimeout> | undefined
    const stop = () => { child.kill('SIGTERM'); forceStop ??= setTimeout(() => child.kill('SIGKILL'), 10_000) }
    const timeout = timeoutMs > 0 ? setTimeout(stop, timeoutMs) : undefined
    let stdout = '', stderr = ''
    abort.signal.addEventListener('abort', stop, { once: true })
    child.stdout.on('data', data => { stdout += data; if (stdout.length > 8_000_000) child.kill('SIGTERM') })
    child.stderr.on('data', data => { stderr = (stderr + data).slice(-6000) })
    child.once('error', error => { clearTimeout(timeout); clearTimeout(forceStop); reject(error) })
    child.once('close', code => {
      abort.signal.removeEventListener('abort', stop)
      clearTimeout(timeout)
      clearTimeout(forceStop)
      if (abort.signal.aborted || Date.now() >= repairDeadline) reject(new Error('Worker interrupted; verified cache retained'))
      else if (code === 0) resolve(stdout.trim())
      else reject(new Error(`${basename(command)} failed (${code ?? 'terminated'}): ${stderr.slice(-2000) || stdout.slice(-2000)}`))
    })
  })
}
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const remoteMain = () => run('gh', ['api', `repos/${githubRepository}/git/ref/heads/main`, '--jq', '.object.sha'])
async function atomicClone(remote: string, target: string, options: string[]) {
  const temporary = mkdtempSync(join(dirname(target), '.clone-'))
  try {
    await run('git', ['clone', ...options, remote, temporary], dirname(target))
    renameSync(temporary, target)
  } finally { rmSync(temporary, { recursive: true, force: true }) }
}
/** Only the managed control checkout may advance, and only to exact remote main. */
export async function synchronizeWorkerControl(control: string, git = (args: string[]) => run('git', args, control)) {
  if (await git(['remote', 'get-url', 'origin']) !== repository || await git(['status', '--porcelain'])
    || await git(['symbolic-ref', '--short', 'HEAD']) !== 'main') throw new Error('Worker control checkout changed; preserve it for inspection')
  await git(['fetch', '--no-tags', 'origin', 'main'])
  try { await git(['merge-base', '--is-ancestor', 'HEAD', 'origin/main']) }
  catch { throw new Error('Worker control checkout is ahead of or diverged from remote main; preserve it for inspection') }
  const main = await git(['rev-parse', 'origin/main'])
  if (!/^[a-f0-9]{40}$/.test(main)) throw new Error('Worker remote main has no valid immutable commit')
  await git(['merge', '--ff-only', main])
  if (await git(['rev-parse', 'HEAD']) !== main || await git(['symbolic-ref', '--short', 'HEAD']) !== 'main'
    || await git(['status', '--porcelain'])) throw new Error('Worker control checkout differs from exact remote main; preserve it for inspection')
  return main
}
export function recoverableCheckpoint(path: string, fallback: Record<string, unknown> = {}) {
  if (!existsSync(path)) return fallback
  try {
    const value: unknown = readJson(path)
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyntaxError('Checkpoint must contain an object')
    return value as Record<string, unknown>
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    const prefix = `${path}.invalid-${Date.now()}`
    let preserved = prefix, suffix = 0
    while (existsSync(preserved)) preserved = `${prefix}-${++suffix}`
    renameSync(path, preserved)
    return fallback
  }
}
/** Run under the worker lock after the publishing commit has passed Pages verification. */
export async function cleanupPublishedCache(work: string, manifest: Manifest, sources: AudioSources, options: {
  commit: string; trash: string; receipts: string; signal?: AbortSignal; verify?: typeof verifyExistingUpload
}) {
  const path = join(work, 'morioki-normal')
  const directory = lstatSync(path, { throwIfNoEntry: false })
  if (!directory) return { moved: 0 }
  if (!directory.isDirectory() || !manifest.complete || !sources.complete || sources.providers.r2 !== AUDIO_PUBLIC_BASE
    || !/^[a-f0-9]{40}$/.test(options.commit)) throw new Error('Cache cleanup requires the exact published audio snapshot')
  const items: { id: string; name: string; sha256: string; bytes: number; dev: number; ino: number; mtimeMs: number }[] = []
  for (const name of readdirSync(path)) {
    options.signal?.throwIfAborted()
    const id = /^([a-f0-9]{16})\.mp3$/.exec(name)?.[1]
    if (!id) continue
    const clip = manifest.clips[id], hosted = sources.clips[id]
    if (!clip || hosted?.provider !== 'r2' || hosted.bytes !== clip.bytes || hosted.sha256 !== clip.sha256
      || hosted.path !== `morioki-normal/${id}--${clip.sha256}.mp3`) continue
    const file = join(path, name), stat = lstatSync(file)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size !== clip.bytes
      || createHash('sha256').update(readFileSync(file)).digest('hex') !== clip.sha256) continue
    const remote = await (options.verify ?? verifyExistingUpload)({ id, bytes: clip.bytes, sha256: clip.sha256 }, { signal: options.signal })
    if (!remote?.verified || remote.path !== hosted.path || remote.sha256 !== clip.sha256 || remote.bytes !== clip.bytes) {
      throw new Error(`Verified public audio is unavailable; keep local cache: ${id}`)
    }
    items.push({ id, name, sha256: clip.sha256, bytes: clip.bytes, dev: stat.dev, ino: stat.ino, mtimeMs: stat.mtimeMs })
  }
  if (items.length === 0) return { moved: 0 }
  options.signal?.throwIfAborted()
  const trash = lstatSync(options.trash)
  if (!trash.isDirectory() || trash.dev !== directory.dev) throw new Error('Cache Trash must be a directory on the same volume')
  const batch = mkdtempSync(join(options.trash, `N1-audio-${options.commit.slice(0, 8)}-`))
  const receipt = join(options.receipts, `${basename(batch)}.json`)
  const entries = items.map(item => ({ ...item, from: join(path, item.name), to: join(batch, item.name) }))
  const record = { commit: options.commit, entries }
  atomicJson(receipt, { ...record, status: 'planned', moved: 0 })
  let moved = 0
  try {
    for (const item of entries) {
      options.signal?.throwIfAborted()
      const stat = lstatSync(item.from)
      if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== item.dev || stat.ino !== item.ino
        || stat.size !== item.bytes || stat.mtimeMs !== item.mtimeMs || lstatSync(item.to, { throwIfNoEntry: false })) {
        throw new Error(`Cache changed during cleanup; keep remaining files: ${item.id}`)
      }
      renameSync(item.from, item.to)
      moved++
    }
  } finally {
    atomicJson(receipt, { ...record, status: moved === entries.length ? 'trashed' : 'partial', moved })
  }
  return { moved, receipt }
}
async function freePort() {
  const server = createServer()
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  if (!port) throw new Error('Unable to allocate isolated browser-test port')
  return port
}
async function successfulAudioCommit(expected?: string) {
  const value = JSON.parse(await run('gh', ['api', 'repos/kai987/japan-it-ai-daily/actions/workflows/sync-r2-audio.yml/runs?branch=main&status=success&per_page=100' + (expected ? '&head_sha=' + expected : '')]))
  const found = value.workflow_runs.find((r: { head_sha: string; head_branch: string; status: string; conclusion: string; path: string; head_repository?: { full_name: string } }) =>
    (!expected || expected === r.head_sha) && /^[a-f0-9]{40}$/.test(r.head_sha) && r.head_branch === 'main' && r.status === 'completed' && r.conclusion === 'success'
    && r.path === '.github/workflows/sync-r2-audio.yml' && r.head_repository?.full_name === 'kai987/japan-it-ai-daily')
  if (!found) throw new Error('waiting_daily_audio: no verified upstream R2 commit')
  return found.head_sha as string
}
async function ensureDailyCheckout(root: string, commit: string) {
  const path = join(root, 'daily-manifests')
  if (!existsSync(join(path, '.git'))) {
    await atomicClone(dailyRepository, path, ['--filter=blob:none', '--no-checkout', '--depth=1', '--single-branch'])
  }
  if (await run('git', ['remote', 'get-url', 'origin'], path) !== dailyRepository) throw new Error('Unexpected upstream manifest checkout')
  await run('git', ['sparse-checkout', 'set', '--no-cone', '/public/audio/japanese/**/manifest.json', '/public/audio/japanese/**/interview-manifest.json'], path)
  await run('git', ['fetch', '--depth=1', '--no-tags', 'origin', commit], path)
  await run('git', ['checkout', '--detach', commit], path)
  return path
}
function shutdownEvidence(output: string) {
  const line = output.split('\n').filter(line => line.startsWith('AIVIS_LIFECYCLE_JSON=')).at(-1)
  if (!line) return { status: 'deferred', reason: 'missing_shutdown_evidence' }
  try { return JSON.parse(line.slice('AIVIS_LIFECYCLE_JSON='.length)) as Record<string, unknown> }
  catch { return { status: 'deferred', reason: 'invalid_shutdown_evidence' } }
}
export function retainedWorkerReleasePath(directory: string, commit: string) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Audio verification proof requires an immutable commit')
  return join(directory, commit, releaseManifestName)
}
export function retainWorkerReleaseProof(directory: string, commit: string, expected: Uint8Array) {
  const destination = retainedWorkerReleasePath(directory, commit)
  mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
  if (existsSync(destination)) {
    if (!readFileSync(destination).equals(Buffer.from(expected))) throw new Error('A different verification proof already exists for this audio commit; preserve both for inspection')
    return destination
  }
  const temporary = `${destination}.partial-${randomUUID()}`
  const descriptor = openSync(temporary, 'wx', 0o600)
  try { writeFileSync(descriptor, expected); fsyncSync(descriptor) } finally { closeSync(descriptor) }
  try {
    // Linking never replaces an existing immutable proof, including a race.
    try { linkSync(temporary, destination) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !readFileSync(destination).equals(Buffer.from(expected))) throw error
    }
  } finally { rmSync(temporary, { force: true }) }
  return destination
}
export async function verifyWorkerReleaseAssets(runId: number, localDist?: string, dependencies: {
  download?: (args: string[]) => Promise<string>
  verify?: typeof verifyPublishedRelease
  retainedProof?: string
} = {}) {
  if (!Number.isSafeInteger(runId) || runId < 1) throw new Error('awaiting_live_verification: invalid exact deployment run')
  let temporary: string | undefined
  try {
    let expectedManifest: Buffer
    if (localDist) expectedManifest = readFileSync(join(localDist, releaseManifestName))
    else if (dependencies.retainedProof && existsSync(dependencies.retainedProof)) expectedManifest = readFileSync(dependencies.retainedProof)
    else {
      const directory = temporary = mkdtempSync(join(tmpdir(), 'n1-deployment-proof-'))
      await (dependencies.download ?? (args => run('gh', args)))([
        'run', 'download', String(runId), '--repo', githubRepository, '--name', releaseArtifactName, '--dir', directory,
      ])
      expectedManifest = readFileSync(join(directory, releaseManifestName))
    }
    // Recovery is tied to this exact successful run's retained build artifact.
    // A legacy run without the artifact remains pending instead of trusting
    // whichever HTML or lazy data happens to be publicly available.
    return await (dependencies.verify ?? verifyPublishedRelease)({
      baseUrl: 'https://kai987.github.io/Japanese-N1-Immersive-Sparring-Partner/',
      expectedManifest, signal: abort.signal,
    })
  } finally { if (temporary) rmSync(temporary, { recursive: true, force: true }) }
}
type PagesRun = { id: number; head_sha: string; status: string; conclusion: string | null; run_attempt: number }
type DeploymentCheckpoint = { commit: string; runId?: number; dispatchRequested?: boolean; retryRequestedFor?: number }

// The recording process includes cold startup and graceful app shutdown.
// Keep the operation bounded without applying a small batch's clock to a backlog.
export function generationTimeoutMs(pending: number, remainingMs = Infinity) {
  if (!Number.isSafeInteger(pending) || pending < 1 || !(remainingMs > 0)) throw new Error('Invalid recording budget')
  return Math.min(remainingMs, 100 * 60_000, Math.max(20 * 60_000, 5 * 60_000 + pending * 15_000))
}

export function assertSameAudioRelease(candidate: Uint8Array, deployed: Uint8Array) {
  // Vite hashes and the local thumbnail encoder can differ between Mac and CI.
  // Only these generated paths may vary. The actual public bytes of every
  // file, including these assets, must match the exact successful Pages run.
  function comparable(data: Uint8Array) {
    const { files, entryPoints, ...metadata } = JSON.parse(Buffer.from(data).toString('utf8')) as ReleaseManifest
    // A local build can fall back to full-size covers. CI additionally emits
    // thumbnails. The deployed thumbnails remain in the public byte check.
    const required = Object.keys(files).filter(k => !/^assets\/manga-thumb-[a-z0-9-]+-[\w-]{8}\.webp$/.test(k))
    const logical = (name: string) => name.replace(/^(assets\/[\w-]+)-[\w-]{8}\.js$/, '$1.js')
    const fixed = required.filter(k => k !== 'index.html' && logical(k) === k).map(k => [k, files[k]])
    return { metadata, fixed: Object.fromEntries(fixed), paths: required.map(logical).sort(), entries: entryPoints.map(logical).sort() }
  }
  if (!isDeepStrictEqual(comparable(candidate), comparable(deployed))) {
    throw new Error('Candidate and Pages lesson, search, audio or asset inventory mismatch')
  }
}

type AudioPagesRun = PagesRun & { path: string; head_branch: string }
export function checkAudioPagesRun(row: AudioPagesRun, id: number, commit: string) {
  if (row.id !== id || row.head_sha !== commit || row.head_branch !== 'main' ||
      row.path !== '.github/workflows/deploy-pages.yml' || row.status !== 'completed' ||
      row.conclusion !== 'success' || !Number.isSafeInteger(row.run_attempt) || row.run_attempt < 1) {
    throw new Error('Unverified audio Pages run')
  }
  return row.run_attempt
}

export async function verifyAudioPagesRun(id: number, commit: string, directory: string, localDist?: string) {
  const inspect = async () => checkAudioPagesRun(JSON.parse(await run('gh', ['api',
    `repos/${githubRepository}/actions/runs/${id}`, '--jq',
    '{id,run_attempt,path,head_sha,head_branch,status,conclusion}'])), id, commit)
  const attempt = await inspect()
  const local = retainedWorkerReleasePath(directory, commit)
  const candidate = localDist ? readFileSync(join(localDist, releaseManifestName))
    : existsSync(local) ? readFileSync(local) : undefined
  if (candidate && existsSync(local) && !candidate.equals(readFileSync(local))) throw new Error('Candidate changed since push')
  const archive = join(directory, 'pages', String(id), String(attempt))
  return verifyWorkerReleaseAssets(id, undefined, {
    retainedProof: retainedWorkerReleasePath(archive, commit),
    verify: async options => {
      const bytes = Buffer.from(options.expectedManifest)
      if (candidate) assertSameAudioRelease(candidate, bytes)
      const result = await verifyPublishedRelease(options)
      if (await inspect() !== attempt) throw new Error('Pages attempt changed during verification')
      retainWorkerReleaseProof(archive, commit, bytes)
      return result
    },
  })
}

export async function waitForWorkerDeployment(
  initial: DeploymentCheckpoint,
  operations: {
    listRuns: () => Promise<PagesRun[]>
    save: (checkpoint: DeploymentCheckpoint) => void
    verify: (runId: number) => Promise<unknown>
    dispatch: () => Promise<void>
    rerun: (runId: number) => Promise<void>
    wait: () => Promise<unknown>
  },
  retryRunId?: number,
) {
  let checkpoint = initial
  let retried = false
  const save = (fields: Partial<DeploymentCheckpoint>) => {
    checkpoint = { ...checkpoint, ...fields }
    operations.save(checkpoint)
  }
  for (let attempt = 0; attempt < 18; attempt++) {
    const runs = (await operations.listRuns()).filter(run =>
      run.head_sha === checkpoint.commit && Number.isSafeInteger(run.id) && run.id > 0)
    const successful = runs.find(run => run.status === 'completed' && run.conclusion === 'success')
    const pinned = runs.find(run => run.id === checkpoint.runId)
    const active = pinned && pinned.status !== 'completed' ? pinned : runs.find(run => run.status !== 'completed')
    const selected = successful ?? active ?? pinned ?? runs[0]
    if (selected && selected.id !== checkpoint.runId) save({ runId: selected.id, retryRequestedFor: undefined })

    if (successful) {
      await operations.verify(successful.id)
      return true
    }
    if (selected?.status === 'completed' && checkpoint.retryRequestedFor !== selected.run_attempt) {
      if (retried || selected.id !== retryRunId) {
        throw new Error(`Pages run ${selected.id} finished with ${selected.conclusion ?? 'no conclusion'}`)
      }
      await operations.rerun(selected.id)
      retried = true
      save({ retryRequestedFor: selected.run_attempt })
    }
    // Let the push-triggered workflow become visible before requesting one.
    // A checkpointed run or dispatch may simply be absent from this listing.
    if (!selected && !checkpoint.runId && !checkpoint.dispatchRequested && attempt > 0) {
      await operations.dispatch()
      save({ dispatchRequested: true })
    }
    if (attempt < 17) await operations.wait()
  }
  return false
}

export type AudioRepair = { dates: string[]; liveUnitIds?: string[]; evidenceDirectory: string; entrypoint: string; deadline: number }
export function assertRepairScope(catalog: ReturnType<typeof collectAudio>, sources: AudioSources, dates: string[], liveUnitIds: string[] = []) {
  if (!dates.length || new Set(dates).size !== dates.length || dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date) || !catalog.lessonDates.includes(date))) {
    throw new Error('Repair requires explicit existing lesson dates')
  }
  const knownLiveUnits = new Set(catalog.entries.flatMap(entry => entry.references
    .filter(reference => reference.startsWith('live/')).map(reference => reference.split('/')[1])))
  if (new Set(liveUnitIds).size !== liveUnitIds.length || liveUnitIds.some(id => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || !knownLiveUnits.has(id))) {
    throw new Error('Repair requires explicit existing live unit IDs')
  }
  for (const entry of catalog.entries.filter(entry => !sources.clips[entry.id])) {
    if (!entry.references.length || entry.references.some(reference => {
      const [kind, id] = reference.split('/')
      return !((kind === 'lesson' && dates.includes(id)) || (kind === 'live' && liveUnitIds.includes(id)))
    })) throw new Error(`Repair would include unapproved audio: ${entry.id}`)
  }
}
export async function audioWorker(repair?: AudioRepair) {
  const args = process.argv.slice(2), at = args.indexOf('--state-dir')
  const root = resolve(at >= 0 ? args[at + 1] : join(homedir(), 'Library/Application Support/N1 Audio'))
  const regularSchedule = audioSchedule(new Date(), readAudioSchedule(root))
  // Explicit repair is a bounded foreground transaction, not a new calendar or latch reset.
  const schedule = repair ? { ...regularSchedule, allowed: true } : regularSchedule
  if (!schedule.allowed) {
    console.log(JSON.stringify({ phase: 'scheduled_pause', reason: schedule.reason, nextOpening: schedule.nextOpening.toISOString() }))
    return
  }
  const lockAt = args.indexOf('--lock-fd')
  if (lockAt < 0) {
    const result = await run('python3', [join(sourceRoot, 'scripts/audio-worker-lock.py'), root, process.execPath, repair?.entrypoint ?? fileURLToPath(import.meta.url)], sourceRoot, repair ? { N1_AUDIO_REPAIR_CONFIG: JSON.stringify(repair) } : {}, repair ? Math.max(1, repair.deadline - Date.now() + 30_000) : 0)
    if (result) console.log(result)
    return
  }
  const lock = Number(args[lockAt + 1])
  if (!Number.isInteger(lock) || lock < 3 || process.env.N1_AUDIO_LOCK_OWNER !== String(process.pid)
    || process.env.N1_AUDIO_LOCK_FD !== String(lock)) throw new Error('Worker requires its inherited operating-system lock')
  const held = fstatSync(lock), named = statSync(join(root, 'worker.process.lock'))
  if (!held.isFile() || held.ino !== named.ino || held.dev !== named.dev) throw new Error('Worker lock identity differs')
  delete process.env.N1_AUDIO_LOCK_FD
  delete process.env.N1_AUDIO_LOCK_OWNER
  const release = () => closeSync(lock)
  repairDeadline = repair?.deadline ?? Infinity
  const deadlineTimer = repair ? setTimeout(() => abort.abort(deadlineReason), Math.max(0, repairDeadline - Date.now())) : undefined
  const statePath = join(root, 'progress.json')
  let state: Record<string, unknown> = recoverableCheckpoint(statePath, { version: 1 })
  const phase = (value: string, fields: Record<string, unknown> = {}) => {
    state = { ...state, ...fields, phase: value, updatedAt: new Date().toISOString() }
    atomicJson(statePath, state)
    console.log(JSON.stringify({ phase: value, ...fields }))
  }
  const verifyDeployment = async (commit: string, localDist?: string) => {
    const previous = state.deployment as DeploymentCheckpoint | undefined
    const checkpoint = previous?.commit === commit ? previous : { commit }
    const retryRunId = state.phase === 'retry_pending' && state.failedPhase === 'awaiting_deploy' ? checkpoint.runId : undefined
    const pendingFields = {
      releaseCommit: commit, deployment: checkpoint, jobPending: true, pendingClips: 0,
      nextAttempt: schedule.nextOpening.toISOString(), lastError: null, failedPhase: null,
    }
    phase('awaiting_deploy', pendingFields)
    const path = `repos/${githubRepository}/actions/workflows/deploy-pages.yml/runs?head_sha=${commit}&branch=main&per_page=100`
    const requireCurrentMain = async () => {
      if (await remoteMain() !== commit) throw new Error('awaiting_rebase: main advanced before deployment')
    }
    const verified = await waitForWorkerDeployment(checkpoint, {
      listRuns: async () => JSON.parse(await run('gh', ['api', path, '--jq',
        '[.workflow_runs[] | {id, head_sha, status, conclusion, run_attempt}]'])),
      save: deployment => phase('awaiting_deploy', { deployment }),
      verify: async id => {
        await requireCurrentMain()
        await verifyAudioPagesRun(id, commit, join(root, 'verification'), localDist)
        await requireCurrentMain()
      },
      dispatch: async () => {
        await requireCurrentMain()
        await run('gh', ['workflow', 'run', 'deploy-pages.yml', '--repo', githubRepository, '--ref', 'main'])
      },
      rerun: async id => {
        await requireCurrentMain()
        await run('gh', ['run', 'rerun', String(id), '--repo', githubRepository])
      },
      wait: () => delay(15000, undefined, { signal: abort.signal }),
    }, retryRunId)
    if (verified) return true
    if (repair) process.exitCode = 1
    return false
  }
  let attempt = ''
  let diagnostics = ''
  let usedEngine = false
  let claimed = false
  const workerControl = async () => {
    const control = join(root, 'control')
    if (!existsSync(join(control, '.git'))) await atomicClone(repository, control, ['--single-branch', '--branch', 'main'])
    return control
  }
  const finishPublication = async (commit: string, checkout: string) => {
    phase('cleaning_cache', { releaseCommit: commit, lastVerifiedCommit: commit, pendingClips: 0, jobPending: true })
    checkRunning()
    const cacheCleanup = await cleanupPublishedCache(join(root, 'cache'),
      readJson(join(checkout, 'public/audio/manifest.json')) as Manifest,
      readJson(join(checkout, 'src/data/audio-sources.json')) as AudioSources,
      { commit, trash: join(homedir(), '.Trash'), receipts: join(root, 'verification/cache-cleanup'), signal: abort.signal })
    phase('complete', { jobPending: false, pendingClips: 0, releaseCommit: commit, lastVerifiedCommit: commit, lastError: null, failedPhase: null, cacheCleanup })
  }
  const claim = (reason: string, stage = 'detected') => {
    checkRunning()
    // Called under the OS lock, before waiting for upstream audio or synthesis.
    if (!repair) atomicJson(join(root, 'schedule.json'), { version: 1, claimedDate: schedule.date, reason, startedAt: new Date().toISOString() })
    claimed = true
    phase(stage, { jobPending: true, detectedReason: reason, nextAttempt: schedule.nextOpening.toISOString() })
  }
  try {
    // Recheck under the lock: simultaneous manual/login/calendar triggers share one latch.
    if (!repair && !audioSchedule(new Date(), readAudioSchedule(root)).allowed) return
    if (unfinishedAudio(state)) {
      const deploymentRetry = state.phase === 'retry_pending' && state.releaseCommit
      claim('resume_pending', deploymentRetry ? 'retry_pending' : 'detected')
    }
    if (!repair && state.releaseCommit && state.phase !== 'complete') {
      const pending = pendingDeploymentForMain(state, await remoteMain())
      if (pending) {
        if (state.lastVerifiedCommit !== pending && !await verifyDeployment(pending)) return
        const control = await workerControl()
        if (await synchronizeWorkerControl(control) !== pending) throw new Error('awaiting_rebase: main advanced before cache cleanup')
        await finishPublication(pending, control)
        return
      } else phase('reconciling', { releaseCommit: null, deployment: null })
    }
    phase('fetching', { lastError: null, attempt: Number(state.attempt ?? 0) + 1 })
    const control = await workerControl()
    const base = await synchronizeWorkerControl(control)
    phase('catalog', { baseCommit: base, releaseCommit: null, deployment: null })
    const attempts = join(root, 'attempts')
    mkdirSync(attempts, { recursive: true, mode: 0o700 })
    // Every attempt starts clean. Generated audio is retained separately.
    for (const name of readdirSync(attempts)) if (/^run-\d+-\d+$/.test(name)) rmSync(join(attempts, name), { recursive: true, force: true })
    attempt = join(attempts, `run-${Date.now()}-${process.pid}`)
    diagnostics = repair?.evidenceDirectory ?? join(root, 'logs/validation', basename(attempt))
    await run('git', ['clone', '--shared', '--no-hardlinks', control, attempt], root)
    await run('git', ['remote', 'set-url', 'origin', repository], attempt)
    await run('git', ['checkout', '--detach', base], attempt)
    const work = join(root, 'cache'), planPath = join(work, 'catalog.json')
    mkdirSync(work, { recursive: true, mode: 0o700 })
    await run(process.execPath, ['scripts/collect-audio.ts', planPath], attempt)
    const catalog = readJson(planPath) as ReturnType<typeof collectAudio>
    const previousSources = readJson(join(attempt, 'src/data/audio-sources.json')) as AudioSources
    if (repair) {
      assertRepairScope(catalog, previousSources, repair.dates, repair.liveUnitIds)
      atomicJson(join(repair.evidenceDirectory, 'repair-scope.json'), { dates: repair.dates, liveUnitIds: repair.liveUnitIds ?? [], baseCommit: base, requiredClips: catalog.entries.length, missingIds: catalog.entries.filter(entry => !previousSources.clips[entry.id]).map(entry => entry.id), startedAt: new Date().toISOString() })
    }
    if (!claimed) {
      const reason = audioWorkReason(state, schedule.date, catalog.lessonDates, catalog.entries.filter(entry => !previousSources.clips[entry.id]).length, base)
      if (!reason) { phase('idle', { jobPending: false }); return }
      claim(reason)
    }
    const request = readJson(join(attempt, '.github/n1-sync-request.json')) as { targetDate: string; sourceCommit: string }
    const combined = !repair && request.targetDate === schedule.date
      ? releaseAudioSource(await run('git', ['log', '-1', '--format=%B', base], attempt), schedule.date, request)
      : undefined
    const sourceCommit = await successfulAudioCommit(combined)
    phase('deduplicating', { sourceAudioCommit: sourceCommit, requiredClips: catalog.entries.length })
    const daily = await ensureDailyCheckout(root, sourceCommit)
    await run(process.execPath, ['scripts/sync-audio.ts', '--daily-repo', daily, '--ref', sourceCommit,
      ...(combined ? ['--date', schedule.date, '--bind-request'] : [])], attempt)
    const published = readJson(join(attempt, 'public/audio/manifest.json')) as Manifest
    const sources = readJson(join(attempt, 'src/data/audio-sources.json')) as AudioSources
    const index = readJson(join(attempt, 'src/data/audio-index.json'))
    if (combined && sources.sharedSource.commit !== combined) throw new Error('Shared audio handoff differs from upstream release')
    if (repair) assertRepairScope(catalog, sources, repair.dates, repair.liveUnitIds)
    const missing = catalog.entries.filter(entry => !sources.clips[entry.id])
    if (missing.length) {
      const neededDates = [...new Set(missing.flatMap(entry => entry.references.filter(ref => ref.startsWith('lesson/')).map(ref => ref.split('/')[1])))]
      const waitingDates = neededDates.filter(date => !existsSync(join(daily, 'public/audio/japanese', date, 'manifest.json')))
      if (waitingDates.length) {
        phase('waiting_daily_audio', { pendingClips: missing.length, waitingDates })
        return
      }
      const progressPath = join(root, 'uploads.json')
      const uploads = recoverableCheckpoint(progressPath)
      const candidatePath = join(work, 'manifest.json')
      let candidate = recoverableCheckpoint(candidatePath) as unknown as Manifest
      const verified: Record<string, VerifiedUpload> = {}
      phase('checking_uploads', { pendingClips: missing.length })
      for (const entry of missing) {
        checkRunning()
        const clip = matchingUpload(entry, candidate, published, uploads[entry.id])
        if (!clip) continue
        const proof = await verifyExistingUpload(clip, { signal: abort.signal })
        if (proof) verified[entry.id] = { path: proof.path, sha256: proof.sha256, bytes: proof.bytes, verified: true }
      }
      const remaining = missing.filter(entry => !verified[entry.id])
      atomicJson(join(diagnostics, 'reused-uploads.json'), { checkedAt: new Date().toISOString(), clips: verified })
      if (remaining.length) {
        phase('generating', { pendingClips: remaining.length })
        usedEngine = true
        const reusePath = join(diagnostics, 'generation-reuse.json')
        atomicJson(reusePath, verified)
        await runAudioValidation('python3', [join(sourceRoot, 'scripts/aivis-session.py'), '--', 'python3', 'scripts/generate-audio.py', '--plan', planPath, '--work-dir', work, '--workers', '4', '--verified-uploads', reusePath], { cwd: attempt, directory: join(diagnostics, 'generation'), signal: abort.signal, timeoutMs: generationTimeoutMs(remaining.length, repairDeadline - Date.now()) })
        candidate = readJson(candidatePath) as Manifest
      }
      const helper = join(root, 'bin/n1-r2-keychain')
      let token: string | undefined
      const getToken = async () => token ??= await run(helper, ['get'])
      phase('uploading', { pendingClips: remaining.length })
      for (const entry of remaining) {
        checkRunning()
        const clip = candidate.clips[entry.id]
        if (!clip || clip.text !== entry.text) throw new Error(`Missing generated recording: ${entry.id}`)
        const result = await ensureAudioUploaded(clip, join(work, 'morioki-normal', `${entry.id}.mp3`), { getToken, signal: abort.signal })
        verified[entry.id] = { path: result.path, sha256: result.sha256, bytes: result.bytes, verified: true }
        const prior = uploads[entry.id] as Record<string, unknown> | undefined
        if (result.uploaded || !matchingUpload(entry, candidate, published, prior)) {
          uploads[entry.id] = { ...verified[entry.id], verifiedAt: new Date().toISOString(), uploaded: result.uploaded, uploadAttempts: result.attempts,
            ...(prior ? { previousReceipt: prior } : {}) }
        }
        atomicJson(progressPath, uploads)
        phase('uploading', { pendingClips: missing.length - Object.keys(verified).length })
      }
      if (repair) atomicJson(join(diagnostics, 'verified-uploads.json'), Object.fromEntries(missing.map(entry => [entry.id, { ...uploads[entry.id] as object, references: entry.references }])))
      const merged = mergeUploadedRecordings(catalog, published, index, sources, candidate, verified, new Date().toISOString())
      for (const [path, value] of metadataPaths.map((path, i) => [path, [merged.manifest, merged.index, merged.sources, merged.pending][i]] as const)) atomicJson(join(attempt, path), value)
    }
    if (!await run('git', ['diff', '--name-only', '--', ...metadataPaths], attempt)) {
      if (state.lastVerifiedCommit !== base && !await verifyDeployment(base)) return
      await finishPublication(base, attempt)
      return
    }
    phase('validating', { pendingClips: 0 })
    const lockHash = createHash('sha256').update(readFileSync(join(attempt, 'package-lock.json'))).digest('hex')
    const dependencies = join(root, 'dependencies', lockHash)
    if (!existsSync(join(dependencies, 'complete.json'))) {
      rmSync(join(dependencies, 'node_modules'), { recursive: true, force: true })
      mkdirSync(dependencies, { recursive: true, mode: 0o700 })
      for (const file of ['package.json', 'package-lock.json']) writeFileSync(join(dependencies, file), readFileSync(join(attempt, file)))
      await run('npm', ['ci', '--no-audit', '--no-fund'], dependencies)
      await run(join(dependencies, 'node_modules/.bin/playwright'), ['install', 'chromium'], dependencies)
      atomicJson(join(dependencies, 'complete.json'), { lockHash, installedAt: new Date().toISOString() })
    }
    symlinkSync(join(dependencies, 'node_modules'), join(attempt, 'node_modules'), 'dir')
    const validate = (name: string, command: string, args: string[]) => runAudioValidation(command, args, {
      cwd: attempt, directory: join(diagnostics, name), signal: abort.signal,
      timeoutMs: Math.min(20 * 60_000, repairDeadline - Date.now()),
    })
    phase('validating', { validationDirectory: diagnostics })
    if (combined) {
      // Carry the shared-audio import and content gates into the single release.
      const file = join(attempt, 'src/data/it-study-snapshot.json')
      const prior = readFileSync(file)
      const copy = join(diagnostics, 'study-before.json')
      mkdirSync(diagnostics, { recursive: true, mode: 0o700 })
      writeFileSync(copy, prior, { flag: 'wx' })
      await validate('import', 'npm', ['run', 'import:study', '--', copy])
      if (!prior.equals(readFileSync(file))) throw new Error('Study snapshot import changed in audio-only release')
      await validate('content', 'npm', ['run', 'validate:content'])
    }
    // Requiring current audio coverage includes the pending-snapshot checks.
    await validate('audio', process.execPath, ['scripts/validate-audio.ts'])
    await validate('unit', 'npm', ['test'])
    await validate('build', 'npm', ['run', 'build'])
    // Reuse proven browser checks only on top of the exact
    // deployed base with no other local changes. CI and repairs stay full.
    const modified = (await run('git', ['diff', '--name-only', 'HEAD'], attempt)).split('\n')
    const scopeFile = join(diagnostics, 'lesson-scope.json')
    let scope = fullLessons('repair or non-audio change')
    let baseRun: number | undefined
    if (!repair && !process.env.GITHUB_ACTIONS && modified.length && modified.every(path => metadataPaths.includes(path))
      && !(await run('git', ['ls-files', '--others', '--exclude-standard'], attempt))) {
      const url = 'repos/' + githubRepository + '/actions/workflows/deploy-pages.yml/runs?head_sha=' + base + '&branch=main&per_page=100'
      try {
        const runs: PagesRun[] = JSON.parse(await run('gh', ['api', url, '--jq', '[.workflow_runs[] | {id, head_sha, status, conclusion}]']))
        const latest = runs.find(row => row.head_sha === base)
        if (latest?.status === 'completed' && latest.conclusion === 'success') baseRun = latest.id
      } catch { checkRunning() }
      const after = readJson(join(attempt, 'src/data/audio-sources.json')) as AudioSources
      scope = baseRun && after.sharedSource.commit === sourceCommit
        ? audioLessonScope(catalog, previousSources, after, schedule.date)
        : fullLessons('no verified base or upstream mismatch')
    }
    scope.inheritedSuites = inheritedSuites(attempt, scope)
    atomicJson(scopeFile, { ...scope, base, baseRun, sourceCommit })
    const scopeHash = createHash('sha256').update(readFileSync(scopeFile)).digest('hex')
    console.log(JSON.stringify({ phase: 'browser_plan', mode: scope.mode, reason: scope.reason, dates: scope.dates, changed: scope.changedIds.length, reused: scope.reusedIds.length }))
    // A single fresh-browser retry covers transient desktop or network load.
    // The retry still runs the same assertions, including real playback.
    const playwright = [process.execPath, join(attempt, 'node_modules/playwright/cli.js'), 'test', '--reporter=line,json,html', '--retries=1']
    // Move only the browser command from Darwin background throttling to
    // utility disk I/O, with higher latency and throughput priority for this job only.
    const [browserCommand, ...browserArgs] = process.platform === 'darwin'
      ? ['/bin/sh', '-c', '/usr/sbin/taskpolicy -B -p "$$" && exec /usr/sbin/taskpolicy -t 0 -l 0 -d utility "$@"', 'playwright', ...playwright]
      : playwright
    await runAudioValidation(browserCommand, browserArgs, {
      cwd: attempt, directory: join(diagnostics, 'e2e'), signal: abort.signal,
      timeoutMs: Math.min(45 * 60_000, repairDeadline - Date.now()),
      // Playwright handles SIGINT by closing its own preview process group.
      interruptSignal: 'SIGINT',
      env: {
        N1_AUDIO_WORKER_E2E: '1', N1_AUDIO_SCOPE_FILE: scopeFile, N1_AUDIO_SCOPE_HASH: scopeHash,
        N1_INCREMENTAL_LESSONS: scope.mode === 'incremental' ? '1' : '0',
        N1_PREVIEW_PORT: String(await freePort()), N1_TEST_OUTPUT_DIR: join(diagnostics, 'e2e/test-results'),
        PLAYWRIGHT_HTML_REPORT: join(diagnostics, 'e2e/playwright-report'), PLAYWRIGHT_HTML_OPEN: 'never',
        PLAYWRIGHT_JSON_OUTPUT_FILE: join(diagnostics, 'e2e/playwright.json'),
        ...(repair ? { N1_AUDIO_VERIFY_DATES: repair.dates.join(',') }
          : scope.mode === 'incremental' ? { N1_AUDIO_VERIFY_DATES: scope.dates.join(',') } : {}),
      },
    })
    await run('git', ['diff', '--check'], attempt)
    await run('git', ['add', '--', ...metadataPaths], attempt)
    const changed = await run('git', ['diff', '--cached', '--name-only'], attempt)
    await run(process.execPath, ['scripts/verify-audio-changed-paths.ts', changed], attempt)
    await run('git', ['fetch', '--no-tags', 'origin', 'main'], attempt)
    if (await run('git', ['rev-parse', 'origin/main'], attempt) !== base) throw new Error('awaiting_rebase: main advanced; cached recordings retained')
    const actor = JSON.parse(await run('gh', ['api', 'user']))
    await run('git', ['config', 'user.name', actor.login], attempt)
    await run('git', ['config', 'user.email', `${actor.id}+${actor.login}@users.noreply.github.com`], attempt)
    await run('git', ['commit', '-m', 'content: publish verified incremental N1 audio'], attempt)
    const commit = await run('git', ['rev-parse', 'HEAD'], attempt)
    retainWorkerReleaseProof(join(root, 'verification'), commit, readFileSync(join(attempt, 'dist', releaseManifestName)))
    phase('pushing', { candidateCommit: commit })
    await run('git', ['-c', 'http.version=HTTP/1.1', '-c', 'http.postBuffer=16777216', 'push', 'origin', 'HEAD:main'], attempt)
    if (!await verifyDeployment(commit, join(attempt, 'dist'))) return
    await finishPublication(commit, attempt)
  } catch (error) {
    phase('retry_pending', { failedPhase: state.phase, lastError: error instanceof Error ? error.message : 'Audio worker failed',
      nextAttempt: claimed ? schedule.nextOpening.toISOString() : 'daily coordinator' })
    process.exitCode = 1
  } finally {
    clearTimeout(deadlineTimer)
    if (usedEngine) {
      const log = join(diagnostics, 'generation/stdout.log')
      let cleanup = shutdownEvidence(existsSync(log) ? readFileSync(log, 'utf8') : '')
      // A different batch may have been recording when synthesis finished.
      // Retry only normal local cleanup; never restart synthesis or reset the latch.
      if (cleanup.status !== 'closed' && !abort.signal.aborted) {
        try {
          const output = await runAudioValidation('python3', [join(sourceRoot, 'scripts/aivis-session.py'), '--quit-only'], {
            cwd: sourceRoot, directory: join(diagnostics, 'shutdown'), timeoutMs: 45_000,
          })
          cleanup = shutdownEvidence(output)
        } catch {
          const shutdownLog = join(diagnostics, 'shutdown/stdout.log')
          cleanup = shutdownEvidence(existsSync(shutdownLog) ? readFileSync(shutdownLog, 'utf8') : '')
        }
      }
      state = { ...state, appCleanup: cleanup, updatedAt: new Date().toISOString() }
      atomicJson(statePath, state)
      console.log(JSON.stringify({ appCleanup: cleanup }))
    }
    if (attempt) rmSync(attempt, { recursive: true, force: true })
    release()
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await audioWorker()
