import readings from './jlpt-readings.json' with { type: 'json' }
import { audioId, audioVoice } from '../../src/lib/audioText.ts'
import type { AudioSources } from '../../src/lib/audioSources.ts'

const table: Record<string, (string | number)[]> = readings
// Keep the full provenance table out of client JS. Only attach a reviewed
// alternate to the relevant audio scope, never to a local or pending clip.
export function preferredReading(sources: AudioSources, id: string) {
  const clip = sources.clips[id]
  if (!sources.complete || !clip || !Object.hasOwn(table, id) || sources.modelVersion !== '1.0.0' ||
      !Object.entries(audioVoice).every(([k, v]) => sources.voice[k] === v)) return
  const [origin, text, sha256, bytes, duration] = table[id]
  if (clip.sha256 !== origin || !clip.path.endsWith('--' + origin + '.mp3') || typeof text !== 'string' ||
    audioId(text) !== id || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) ||
    typeof bytes !== 'number' || bytes < 512 || typeof duration !== 'number' || duration < .18) return
  return { sha256, duration }
}
