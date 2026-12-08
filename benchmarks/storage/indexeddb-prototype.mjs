// EXPERIMENT ONLY. This module is not imported by the application or copied
// into dist. All tests use disposable browser contexts and this separate DB.
// It stores raw legacy journal bytes unchanged, not a new learner schema.
const name = 'n1-indexeddb-journal-lab-v1'
const channelName = scope => name + ':' + scope
const scopeCheck = scope => {
  if (typeof scope !== 'string' || !/^lab-[a-z0-9-]{1,64}$/.test(scope)) throw Error('Invalid lab scope')
}
const parse = raw => {
  if (typeof raw !== 'string') throw Error('Journal must be raw JSON')
  const row = JSON.parse(raw)
  if (!row || row.version !== 1 || typeof row.id !== 'string' || !row.id ||
      !Number.isSafeInteger(row.clock) || !Array.isArray(row.changes)) throw Error('Invalid journal envelope')
  // Full production mutation and projection validation are performed by the
  // test driver. This adapter does not replace the production decoder.
  return { id: row.id, clock: row.clock, raw }
}
const emptyHead = scope => ({ scope, revision: 0, count: 0 })
function validHead(head, scope) {
  if (head.scope !== scope || !Number.isSafeInteger(head.revision) || head.revision < 0 ||
      !Number.isSafeInteger(head.count) || head.count < 0 ||
      (head.revision === 0) !== (head.count === 0) || head.revision > head.count) throw Error('Invalid journal head')
  return head
}
export function listenForCommit(scope, listener) {
  scopeCheck(scope)
  const channel = new BroadcastChannel(channelName(scope))
  channel.onmessage = event => listener(event.data)
  return () => channel.close()
}
function notify(scope, revision) {
  // A notification is only a hint. The authoritative revision is read from
  // IndexedDB; a sleeping tab or unavailable channel must not lose edits.
  try {
    const channel = new BroadcastChannel(channelName(scope))
    channel.postMessage({ scope, revision })
    channel.close()
  } catch { /* explicit reconciliation still works */ }
}
export function openJournalLab() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    let blocked = false
    request.onupgradeneeded = () => {
      const db = request.result
      const rows = db.createObjectStore('journal', { keyPath: ['scope', 'id'] })
      rows.createIndex('byRevision', ['scope', 'revision'], { unique: false })
      db.createObjectStore('heads', { keyPath: 'scope' })
      // Lab contexts are disposable. Existing v1 lab databases lacking
      // this optional store fail closed; no production schema is changed.
      db.createObjectStore('checkpoints', { keyPath: 'scope' })
    }
    request.onerror = () => reject(request.error ?? Error('IndexedDB open failed'))
    request.onblocked = () => { blocked = true; reject(Error('IndexedDB lab open blocked')) }
    request.onsuccess = () => {
      const db = request.result
      if (blocked) { db.close(); return }
      db.onversionchange = () => db.close()
      resolve({ close: () => db.close(), append: (scope, raws, options) => append(db, scope, raws, options),
        readSince: (scope, since = 0) => readSince(db, scope, since),
        saveCheckpoint: (envelope, options) => saveCheckpoint(db, envelope, options),
        loadCheckpoint: scope => loadCheckpoint(db, scope) })
    }
  })
}

/** One serialized readwrite transaction covers ID checks, new rows and the
 * committed revision/count. No await between transaction requests. Exact
 * retries are idempotent. Conflicting bytes for the same ID reject the entire
 * transaction rather than silently selecting one legacy duplicate. */
function append(db, scope, raws, { abortBeforeCommit = false, broadcast = true } = {}) {
  scopeCheck(scope)
  if (!Array.isArray(raws) || raws.length > 1000) throw Error('Lab batch limit is 1000 rows')
  const unique = new Map()
  for (const raw of raws) {
    const row = parse(raw), previous = unique.get(row.id)
    if (previous && previous.raw !== raw) throw Error('Conflicting journal ID in batch: ' + row.id)
    unique.set(row.id, row)
  }
  return new Promise((resolve, reject) => {
    // Use strict durability in this Chromium experiment; transaction
    // completion is not a claim of physical disk fsync in every browser.
    let tx
    try { tx = db.transaction(['journal', 'heads'], 'readwrite', { durability: 'strict' }) }
    catch (error) {
      // Older engines may not accept the durability option. Only fall
      // back for unsupported options, not failed/blocked transactions.
      if (!(error instanceof TypeError) && error?.name !== 'NotSupportedError') throw error
      tx = db.transaction(['journal', 'heads'], 'readwrite')
    }
    const rows = tx.objectStore('journal'), heads = tx.objectStore('heads')
    let failure, stopping = false, result, added = 0, remaining = unique.size
    const fail = error => {
      if (stopping) return
      stopping = true; failure = error
      try { tx.abort() } catch { /* transaction already ended */ }
    }
    tx.onabort = () => reject(failure ?? tx.error ?? Error('Journal transaction aborted'))
    tx.oncomplete = () => {
      if (!result) { reject(Error('Missing commit result')); return }
      if (broadcast && result.added) notify(scope, result.revision)
      resolve(result)
    }
    const headRequest = heads.get(scope)
    headRequest.onsuccess = () => {
      if (stopping) return
      try {
        const head = validHead(headRequest.result ?? emptyHead(scope), scope)
        if (head.revision >= Number.MAX_SAFE_INTEGER) throw Error('Revision exhausted')
        const revision = head.revision + 1
        const finish = () => {
          if (abortBeforeCommit) { fail(Error('Injected lab abort before commit')); return }
          const count = head.count + added
          if (!Number.isSafeInteger(count)) { fail(Error('Count exhausted')); return }
          result = { revision: added ? revision : head.revision, count, added }
          if (added) heads.put({ scope, revision, count })
        }
        if (!remaining) { finish(); return }
        for (const row of unique.values()) {
          const request = rows.get([scope, row.id])
          request.onsuccess = () => {
            if (stopping) return
            try {
              const old = request.result
              if (old) {
                if (old.raw !== row.raw || old.clock !== row.clock) throw Error('Conflicting journal ID: ' + row.id)
              } else {
                rows.add({ scope, revision, ...row })
                added++
              }
              if (--remaining === 0) finish()
            } catch (error) { fail(error) }
          }
        }
      } catch (error) { fail(error) }
    }
  })
}

/** Read the head and rows in one readonly transaction. A revision is a
 * committed batch, not an operation clock. Range reads are transport
 * deltas only: old production replay still receives the complete history. */
function readSince(db, scope, since) {
  scopeCheck(scope)
  if (!Number.isSafeInteger(since) || since < 0) throw Error('Invalid known revision')
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['journal', 'heads'], 'readonly')
    let result, failure
    const fail = error => { failure = error; try { tx.abort() } catch {} }
    tx.onabort = () => reject(failure ?? tx.error ?? Error('Journal read aborted'))
    tx.oncomplete = () => result ? resolve(result) : reject(Error('Missing journal snapshot'))
    const request = tx.objectStore('heads').get(scope)
    request.onsuccess = () => {
      try {
        const head = validHead(request.result ?? emptyHead(scope), scope)
        if (since > head.revision) throw Error('Known revision is ahead of committed data')
        if (since === head.revision) { result = { revision: head.revision, count: head.count, rows: [] }; return }
        const range = IDBKeyRange.bound([scope, since + 1], [scope, head.revision])
        const fetched = tx.objectStore('journal').index('byRevision').getAll(range)
        fetched.onsuccess = () => {
          try {
            const records = fetched.result
            if ((since === 0 && records.length !== head.count) || records.some(row =>
              row.scope !== scope || !Number.isSafeInteger(row.revision) ||
              row.revision <= since || row.revision > head.revision || typeof row.raw !== 'string'))
              throw Error('Inconsistent committed journal')
            result = { revision: head.revision, count: head.count, rows: records }
          } catch (error) { fail(error) }
        }
      } catch (error) { fail(error) }
    }
  })
}


// Checkpoint CAS is atomic with the journal head. It is a derived cache,
// never the durable journal authority. A stale builder cannot overwrite a
// current checkpoint. The caller verifies payload checksum/schema/base.
function saveCheckpoint(db,envelope,{abortBeforeCommit=false}={}){
  scopeCheck(envelope.scope)
  if(!Number.isSafeInteger(envelope.revision)||envelope.revision<0||
     !Number.isSafeInteger(envelope.count)||envelope.count<0||
     typeof envelope.payload!=='string'||envelope.payload.length>4*1024*1024||
     !/^[a-f0-9]{64}$/.test(envelope.sha256))throw Error('Invalid checkpoint envelope')
  return new Promise((resolve,reject)=>{
    let tx
    try{tx=db.transaction(['heads','checkpoints'],'readwrite',{durability:'strict'})}
    catch(error){
      if(!(error instanceof TypeError)&&error?.name!=='NotSupportedError')throw error
      tx=db.transaction(['heads','checkpoints'],'readwrite')
    }
    let saved=false,failure
    const fail=error=>{failure=error;try{tx.abort()}catch{}}
    tx.onabort=()=>reject(failure??tx.error??Error('Checkpoint transaction aborted'))
    tx.oncomplete=()=>resolve(saved)
    const request=tx.objectStore('heads').get(envelope.scope)
    request.onsuccess=()=>{
      try{
        const head=validHead(request.result??emptyHead(envelope.scope),envelope.scope)
        if(head.revision!==envelope.revision||head.count!==envelope.count)return
        tx.objectStore('checkpoints').put(envelope)
        saved=true
        if(abortBeforeCommit)fail(Error('Injected checkpoint abort'))
      }catch(error){fail(error)}
    }
  })
}
function loadCheckpoint(db,scope){
  scopeCheck(scope)
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['heads','checkpoints'],'readonly')
    let result,failure
    const fail=error=>{failure=error;try{tx.abort()}catch{}}
    tx.onabort=()=>reject(failure??tx.error??Error('Checkpoint read aborted'))
    tx.oncomplete=()=>result?resolve(result):reject(Error('Missing checkpoint read'))
    const request=tx.objectStore('heads').get(scope)
    request.onsuccess=()=>{
      try{
        const head=validHead(request.result??emptyHead(scope),scope)
        const cached=tx.objectStore('checkpoints').get(scope)
        cached.onsuccess=()=>{result={head,checkpoint:cached.result??null}}
      }catch(error){fail(error)}
    }
  })
}
