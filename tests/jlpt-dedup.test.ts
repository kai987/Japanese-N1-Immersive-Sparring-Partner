import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audioSources } from '../src/lib/audioSources.ts'
import { validJlptPath, JLPT } from '../scripts/jlpt-catalog.mjs'
import { audioId } from '../src/lib/audioText.ts'
import { validateAudioSources, type Manifest } from '../scripts/validate-audio.ts'
import { readFileSync } from 'node:fs'
import { dailyCandidates } from '../scripts/plan-audio-storage.ts'
test('new JLPT provider binds full reading, speaker, source bytes, duration and immutable path',()=>{
  const text = 'めんじょ', id = audioId(text)
  const sources = structuredClone(audioSources)
  const m = JSON.parse(readFileSync('public/audio/manifest.json','utf8')) as Manifest
  const original = sources.clips[id]
  const sha256 = '6ed1affb8bfd752a41a09d22ac9186623f804f42e3981eebbd784f486a9c9711'
  const path = 'v2/ebf2802cd28d91f373ad021fc8a6d5c524457b8bf2ef5e8279539fbfd99c502c/ebd211b86d6c3740ce3769941e290f6928a86515b973ab21ff2b3fa38b743be7--'+sha256+'.mp3'
  assert(validJlptPath(text,path,sha256))
  assert(!validJlptPath(text+'う',path,sha256))
  assert.equal(original.provider,'daily')
  const bytes = 13166, duration = 1.097
  sources.summary.savedBytes += bytes - m.clips[id].bytes
  Object.assign(m.clips[id], {sha256,bytes,duration})
  sources.providers.jlpt = JLPT
  sources.clips[id] = { provider:'jlpt', path,sha256,bytes,duration }
  validateAudioSources(m,sources)
  sources.clips[id].path=path.replace('ebd211','eba211')
  assert.throws(()=>validateAudioSources(m,sources),/JLPT/)
})
test('a virtual daily key must not enter the daily upload list',()=>{
  const m = JSON.parse(readFileSync('public/audio/manifest.json','utf8'))
  const daily={date:'2026-12-15',voice:{...m.voice,modelVersion:'1.0.0'},format:{container:'mp3',sampleRate:44100,channels:1,bitrate:'96k'},
    settings:{wordSpeed:1,intonationScale:1},items:[{reading:'めんじょ',word:'vocab-01.mp3',wordSha256:'a'.repeat(64)}]}
  assert.equal(dailyCandidates(daily,'manifest.json','1.0.0').length,1)
  assert.equal(dailyCandidates({...daily,reuse:{'2026-12-15/vocab-01.mp3':'external'}},'manifest.json','1.0.0').length,0)
})
