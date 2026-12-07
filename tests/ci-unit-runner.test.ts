import test from 'node:test'
import assert from 'node:assert/strict'
import { unitTestCommands, unitTestConcurrency } from '../scripts/run-unit-tests.mjs'

test('hosted unit test concurrency respects available CPUs, local cap is unchanged', () => {
  assert.equal(unitTestConcurrency(false, 16), 2)
  assert.equal(unitTestConcurrency(true, 1), 1)
  assert.equal(unitTestConcurrency(true, 2), 2)
  assert.equal(unitTestConcurrency(true, 4), 3)
  assert.equal(unitTestConcurrency(true, 32), 3)
})

test('unit runner preserves both complete test suites and supplies a bounded concurrency', () => {
  assert.deepEqual(unitTestCommands('/node', 3), [
    ['/node', ['--test', '--test-concurrency=3', 'tests/*.test.ts']],
    ['python3', ['-m', 'unittest', 'discover', '-s', 'tests', '-p', '*_test.py']],
  ])
})
