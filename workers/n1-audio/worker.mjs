// The only write operation is an authenticated, content-addressed insert.
const objectKey = /^morioki-normal\/[0-9a-f]{16}--([0-9a-f]{64})\.mp3$/
const maxBytes = 1024 * 1024
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag',
  'X-Content-Type-Options': 'nosniff',
}
const empty = (status, headers = {}) => new Response(null, {
  status, headers: { 'Cache-Control': 'no-store', ...headers },
})
async function digest(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')
}
async function upload(request, env) {
  if (!/^[0-9a-f]{64}$/.test(env.UPLOAD_TOKEN_SHA256 ?? '')) return empty(503)
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return empty(401)
  const actual = await digest(new TextEncoder().encode(token))
  let difference = 0
  for (let i = 0; i < 64; i++) difference |= actual.charCodeAt(i) ^ env.UPLOAD_TOKEN_SHA256.charCodeAt(i)
  if (difference) return empty(401)
  const path = request.headers.get('x-n1-object-path') ?? ''
  const hash = objectKey.exec(path)?.[1]
  if (!hash) return empty(400)
  if (request.headers.get('content-type') !== 'audio/mpeg' || request.headers.has('content-encoding')) return empty(415)
  const size = Number(request.headers.get('content-length'))
  if (!Number.isSafeInteger(size) || size < 4 || !request.body) return empty(400)
  if (size > maxBytes) return empty(413)
  const data = new Uint8Array(size)
  let offset = 0
  const reader = request.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (offset + value.length > size) {
        await reader.cancel()
        return empty(413)
      }
      data.set(value, offset)
      offset += value.length
    }
  } finally { reader.releaseLock() }
  if (offset !== size) return empty(400)
  if (!(data[0] === 73 && data[1] === 68 && data[2] === 51) &&
      !(data[0] === 255 && (data[1] & 224) === 224 && (data[1] & 6) !== 0)) return empty(415)
  if (await digest(data) !== hash) return empty(422)
  const stored = await env.AUDIO.put(path, data, {
    onlyIf: new Headers({ 'If-None-Match': '*' }),
    sha256: hash,
    httpMetadata: { contentType: 'audio/mpeg', cacheControl: 'public,max-age=31536000,immutable' },
  })
  return empty(stored === null ? 409 : 201)
}
async function read(request, bucket, path) {
  if (!objectKey.test(path)) return empty(404, cors)
  if (request.method === 'OPTIONS') return empty(204, { ...cors,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, If-Range, If-None-Match, Cache-Control',
    'Access-Control-Max-Age': '86400' })
  if (request.method !== 'GET' && request.method !== 'HEAD') return empty(405)
  const head = request.method === 'HEAD'
  const range = head ? null : request.headers.get('range')
  let span
  if (range) {
    const info = await bucket.head(path)
    if (!info) return empty(404, cors)
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (!request.headers.has('if-range') || request.headers.get('if-range') === info.httpEtag) {
      const offset = match?.[1] ? Number(match[1]) : Math.max(0, info.size - Number(match?.[2]))
      const end = match?.[1] && match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1
      if (!match || !Number.isSafeInteger(offset) || offset > end) {
        return empty(416, { ...cors, 'Content-Range': 'bytes */' + info.size })
      }
      span = { offset, length: end - offset + 1 }
    }
  }
  const obj = head ? await bucket.head(path) : await bucket.get(path, span ? { range: span } : {})
  if (!obj) return empty(404, cors)
  const headers = { ...cors, 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes',
    'Cache-Control': 'public,max-age=31536000,immutable', 'ETag': obj.httpEtag }
  if (request.headers.get('if-none-match') === obj.httpEtag) {
    await obj.body?.cancel()
    return new Response(null, { status: 304, headers })
  }
  headers['Content-Length'] = String(span?.length ?? obj.size)
  if (span) headers['Content-Range'] = 'bytes ' + span.offset + '-' + (span.offset + span.length - 1) + '/' + obj.size
  return new Response(head ? null : obj.body, { status: span ? 206 : 200, headers })
}
export default {
  async fetch(request, env) {
    try {
      const path = new URL(request.url).pathname.slice(1)
      if (path === 'upload') return request.method === 'POST' ? await upload(request, env) : empty(405)
      return await read(request, env.AUDIO, path)
    } catch { return empty(503) }
  },
}
