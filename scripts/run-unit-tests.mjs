import { spawnSync } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function unitTestConcurrency(hosted, cpus) {
  // Keep the existing local/Mac audio-worker cap; on hosted Ubuntu use at
  // most three test processes, never more than the CPUs available.
  return hosted ? Math.max(1, Math.min(3, cpus)) : 2
}

export function unitTestCommands(node, concurrency) {
  return [
    [node, ['--test', '--test-concurrency=' + concurrency, 'tests/*.test.ts']],
    ['python3', ['-m', 'unittest', 'discover', '-s', 'tests', '-p', '*_test.py']],
  ]
}

function main() {
  const hosted = process.env.GITHUB_ACTIONS === 'true' && process.platform === 'linux' && process.env.RUNNER_ENVIRONMENT === 'github-hosted'
  const concurrency = unitTestConcurrency(hosted, availableParallelism())
  console.log('Unit test concurrency: ' + concurrency)
  for (const [command, args] of unitTestCommands(process.execPath, concurrency)) {
    const result = spawnSync(command, args, { stdio: 'inherit' })
    if (result.error) { console.error(result.error); return 1 }
    if (result.status !== 0) return result.status ?? 1
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main()
}
