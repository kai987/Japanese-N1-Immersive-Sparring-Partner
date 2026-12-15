import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audioSources } from '../src/lib/audioSources.ts'
import { preferredReading } from '../scripts/lib/jlptReadings.ts'
import readings from '../scripts/lib/jlpt-readings.json' with { type: 'json' }

test('each alternate pins its whole utterance, verified voice, original bytes and actual duration', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/audio/manifest.json', import.meta.url), 'utf8'))
  for (const [id, [original, text, sha256, bytes, duration]] of Object.entries(readings)) {
    const current = audioSources.clips[id]
    if (current?.sha256 !== original) {
      assert.equal(preferredReading(audioSources, id), undefined)
      continue
    }
    assert.equal(manifest.clips[id].text, text)
    assert.ok(Number(bytes) > 512)
    assert.deepEqual(preferredReading(audioSources, id), { sha256, duration })
    assert.equal(preferredReading({ ...audioSources, voice: { ...audioSources.voice, speed: .86 } }, id), undefined)
    assert.equal(preferredReading({ ...audioSources, clips: { [id]: { ...current, sha256: '0'.repeat(64) } } }, id), undefined)
  }
})
