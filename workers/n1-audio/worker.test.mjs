import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import worker from './worker.mjs'

const bytes = Buffer.from('ID3this is a test fixture')
const hash = x => createHash('sha256').update(x).digest('hex')
const key = 'morioki-normal/0123456789abcdef--' + hash(bytes) + '.mp3'
const token = 'f'.repeat(64), base = 'https://audio.example/'
function setup() {
  let value
  const env = { UPLOAD_TOKEN_SHA256: hash(token), AUDIO: {
    async put(path, body, options) {
      assert.equal(path, key)
      assert.equal(options.onlyIf.get('If-None-Match'), '*')
      assert.equal(options.sha256, hash(bytes))
      assert.equal(options.httpMetadata.contentType, 'audio/mpeg')
      if (value) return null
      value = body
      return {}
    },
    async head(path) {
      return path === key && value ? { size: value.length, httpEtag: '"abc"' } : null
    },
    async get(path, { range }) {
      const info = await this.head(path)
      if (!info) return null
      const body = range ? value.slice(range.offset, range.offset + range.length) : value
      return { ...info, body: new Response(body).body }
    },
  } }
  const call = (path, options) => worker.fetch(new Request(base + path, options), env)
  const send = (headers = {}, body = bytes) => call('upload', { method: 'POST', body,
    headers: { authorization: 'Bearer ' + token, 'x-n1-object-path': key, 'content-type': 'audio/mpeg',
      'content-length': String(body.length), ...headers } })
  return { call, send }
}
test('fixed bucket, authenticated inserts only, verify body and enforce size before writing', async () => {
  const {call,send} = setup()
  assert.equal((await send({authorization:''})).status,401)
  assert.equal((await send({authorization:'Bearer '+'0'.repeat(64)})).status,401)
  assert.equal((await send({'x-n1-object-path':'other-bucket/'+key})).status,400)
  assert.equal((await send({'content-type':'text/plain'})).status,415)
  assert.equal((await send({'content-length':'1048577'})).status,413)
  assert.equal((await send({},Buffer.from('ID3different'))).status,422)
  assert.equal((await send({},Buffer.from('not audio'))).status,415)
  assert.equal((await call(key)).status,404)
  assert.equal((await send()).status,201)
  assert.equal((await send()).status,409)
  assert.equal((await call(key,{method:'DELETE'})).status,405)
  assert.equal((await call('')).status,404)
  assert.deepEqual(Buffer.from(await (await call(key)).arrayBuffer()),bytes)
})
test('supports cross-origin playback, HEAD, range requests and seeks', async () => {
  const {call,send} = setup()
  await send()
  const head = await call(key,{method:'HEAD'})
  assert.equal(head.body,null)
  assert.equal(head.headers.get('content-length'),String(bytes.length))
  assert.equal(head.headers.get('access-control-allow-origin'),'*')
  for (const [range, start, end] of [['bytes=0-',0,bytes.length],['bytes=3-8',3,9],['bytes=-4',bytes.length-4,bytes.length]]) {
    const r = await call(key,{headers:{range}})
    assert.equal(r.status,206)
    assert.equal(r.headers.get('content-range'),'bytes '+start+'-'+(end-1)+'/'+bytes.length)
    assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end))
  }
  assert.equal((await call(key,{headers:{range:'bytes=200-'}})).status,416)
  assert.equal((await call(key,{headers:{'if-none-match':'"abc"'}})).status,304)
})
