// EXPERIMENT ONLY. Separate disposable database, no production imports.
// Atomic immutable prefix nodes + answer rows + commit head. A view token
// refers to an EXACT observed sequence, not the merged current history.
const name='n1-attempt-prefix-tx-lab-v1'
const maxRows=100000,maxNodes=100000,maxDepth=100000,maxBatch=1000
const integer=x=>Number.isSafeInteger(x)&&x>=0
const scopeCheck=scope=>{
  if(typeof scope!=='string'||!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid prefix lab scope')
}
const questionCheck=question=>{
  if(typeof question!=='string'||!question||question.length>512||Object.hasOwn(Object.prototype,question)||question==='prototype')throw Error('Invalid question')
}
const attemptCheck=value=>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||
    !Object.hasOwn(value,'answer')||!Object.hasOwn(value,'at')||!Number.isInteger(value.answer)||
    value.answer<0||value.answer>3||!(value.at===null||typeof value.at==='string'&&Number.isFinite(Date.parse(value.at))))
    throw Error('Invalid attempt')
}
const signature=attempt=>JSON.stringify([attempt.answer,attempt.at])
const token=(scope,question,ref,depth)=>({scope,question,ref,depth})
const emptyHead=scope=>({scope,revision:0,count:0,nodeCount:0})
function headCheck(h,scope){
  if(h.scope!==scope||!integer(h.revision)||!integer(h.count)||!integer(h.nodeCount)||
     h.count>maxRows||h.nodeCount>maxNodes||h.revision>h.count||
     (h.count===0)!==(h.revision===0)||(!h.count&&h.nodeCount))throw Error('Invalid prefix journal head')
  return h
}
function rw(db,stores){
  try{return db.transaction(stores,'readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&error?.name!=='NotSupportedError')throw error
    return db.transaction(stores,'readwrite')
  }
}
function transact(tx,work){
  return new Promise((resolve,reject)=>{
    let result,failure,stopping=false
    const fail=error=>{if(stopping)return;stopping=true;failure=error;try{tx.abort()}catch{}}
    const done=value=>{result=value}
    const request=(req,success)=>{req.onsuccess=()=>{
      if(stopping)return
      try{success(req.result)}catch(error){fail(error)}
    }}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing prefix transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Prefix transaction aborted'))
    try{work(request,done,fail)}catch(error){fail(error)}
  })
}
export function openPrefixLab(){
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(name,1)
    let blocked=false
    r.onupgradeneeded=()=>{
      const db=r.result
      db.createObjectStore('heads',{keyPath:'scope'})
      const nodes=db.createObjectStore('nodes',{keyPath:['scope','ref']})
      nodes.createIndex('transition',['scope','question','parent','signature'],{unique:true})
      nodes.createIndex('revision',['scope','revision'])
      const rows=db.createObjectStore('rows',{keyPath:['scope','id']})
      rows.createIndex('revision',['scope','revision'])
      db.createObjectStore('checkpoints',{keyPath:'scope'})
    }
    r.onerror=()=>reject(r.error??Error('Prefix lab open failed'))
    r.onblocked=()=>{blocked=true;reject(Error('Prefix lab open blocked'))}
    r.onsuccess=()=>{
      const db=r.result
      if(blocked){db.close();return}
      db.onversionchange=()=>db.close()
      resolve({close:()=>db.close(),appendSequence:(scope,question,before,answers,options)=>appendSequence(db,scope,question,before,answers,options),
        readSince:(scope,since=0)=>readSince(db,scope,since),
        readHead:scope=>readHead(db,scope),
        readWindow:(scope,since,pinned,budget=2048)=>readWindow(db,scope,since,pinned,budget),
        saveCheckpoint:(envelope,nodeCount,options)=>saveCheckpoint(db,envelope,nodeCount,options),
        loadCheckpoint:scope=>loadCheckpoint(db,scope),
        exportBackup:scope=>exportBackup(db,scope),
        restoreBackup:(archive,scope,options)=>restoreBackup(db,archive,scope,options)})
    }
  })
}

/** Append logical sequential views in one transaction (batch for seeding
 * and retry tests). For actual concurrent edits, use the exact displayed
 * view, not a previous writer's returned extension as merged state.
 * 'before' is either an explicit clean ordered list or a scoped token
 * previously returned by this DB. Root reference 0 means empty history.
 * Exact same-ID retries succeed; any conflicting ID aborts all writes. */
function appendSequence(db,scope,question,before,answers,{abortBeforeCommit=false}={}){
  scopeCheck(scope);questionCheck(question)
  const input=structuredClone({before,answers})
  if(!Array.isArray(input.answers)||!input.answers.length||input.answers.length>maxBatch)throw Error('Invalid prefix batch')
  const ids=new Set()
  for(const answer of input.answers){
    if(!answer||typeof answer.id!=='string'||!answer.id||answer.id.length>512||ids.has(answer.id)||
       !Number.isSafeInteger(answer.clock)||Object.keys(answer).length!==4)throw Error('Invalid or duplicate batch ID')
    attemptCheck({answer:answer.answer,at:answer.at});ids.add(answer.id)
  }
  if(Array.isArray(input.before)){
    if(input.before.length>maxDepth)throw Error('Explicit history budget exceeded')
    input.before.forEach(attemptCheck)
  }else{
    const v=input.before
    if(!v||v.scope!==scope||v.question!==question||!integer(v.ref)||!integer(v.depth)||v.depth>maxDepth||
       (v.ref===0)!==(v.depth===0))throw Error('Invalid observed view token')
  }
  const tx=rw(db,['heads','nodes','rows'])
  const heads=tx.objectStore('heads'),nodes=tx.objectStore('nodes'),rows=tx.objectStore('rows')
  return transact(tx,(request,done,fail)=>{
    request(heads.get(scope),stored=>{
      const head=headCheck(stored??emptyHead(scope),scope)
      // A full journal can still acknowledge an exact existing ID.
      // New rows remain bounded by the row-count gate before insertion;
      // a nonempty new revision necessarily increments that count.
      const revision=head.revision+1
      let nodeCount=head.nodeCount,added=0,view=null
      const receipts=[]
      // No awaits in IDB callbacks. Existing transitions must agree with
      // the requested parent, question and exact value.
      function extend(parent,attempt,next){
        if(parent.depth>=maxDepth)throw Error('Prefix history depth exceeded')
        const sig=signature(attempt)
        request(nodes.index('transition').get([scope,question,parent.ref,sig]),old=>{
          if(old){
            if(old.scope!==scope||old.question!==question||old.parent!==parent.ref||
               old.depth!==parent.depth+1||old.signature!==sig||signature(old.attempt)!==sig||
               !integer(old.ref)||old.ref===0||old.ref>nodeCount)throw Error('Invalid existing transition')
            next(token(scope,question,old.ref,old.depth));return
          }
          if(nodeCount>=maxNodes)throw Error('Prefix node budget exceeded')
          const node={scope,question,ref:++nodeCount,parent:parent.ref,depth:parent.depth+1,
            attempt,signature:sig,revision}
          request(nodes.add(node),()=>next(token(scope,question,node.ref,node.depth)))
        })
      }
      function finish(){
        if(!added&&nodeCount!==head.nodeCount)throw Error('Retry cannot create orphan nodes')
        const next={scope,revision:added?revision:head.revision,count:head.count+added,nodeCount}
        if(next.count>maxRows)throw Error('Prefix row budget exceeded')
        const complete=()=>{
          if(abortBeforeCommit){fail(Error('Injected prefix transaction abort'));return}
          done({...next,added,newNodes:nodeCount-head.nodeCount,view,receipts})
        }
        if(added)request(heads.put(next),complete);else complete()
      }
      function appendAt(index){
        if(index===input.answers.length){finish();return}
        const a=input.answers[index],observed=view,attempt={answer:a.answer,at:a.at}
        request(rows.get([scope,a.id]),old=>{
          extend(observed,attempt,after=>{
            const value={scope,id:a.id,clock:a.clock,question,answer:a.answer,at:a.at,
              beforeRef:observed.ref,afterRef:after.ref,revision}
            if(old){
              const exact=Object.keys(value).filter(key=>key!=='revision').every(key=>old[key]===value[key])
              if(!exact||!integer(old.revision)||old.revision<1||old.revision>head.revision)
                throw Error('Conflicting answer ID: '+a.id)
              receipts.push(old);view=after;appendAt(index+1);return
            }
            if(head.count+added>=maxRows)throw Error('Prefix row budget exceeded')
            request(rows.add(value),()=>{added++;receipts.push(value);view=after;appendAt(index+1)})
          })
        })
      }
      if(Array.isArray(input.before)){
        view=token(scope,question,0,0)
        function captureAt(index){
          if(index===input.before.length){appendAt(0);return}
          extend(view,input.before[index],next=>{view=next;captureAt(index+1)})
        }
        captureAt(0)
      }else if(input.before.ref===0){view=token(scope,question,0,0);appendAt(0)}
      else request(nodes.get([scope,input.before.ref]),node=>{
        if(!node||node.scope!==scope||node.question!==question||node.ref!==input.before.ref||
          node.depth!==input.before.depth||node.ref>head.nodeCount)throw Error('Observed view token not found')
        view=token(scope,question,node.ref,node.depth);appendAt(0)
      })
    })
  })
}

/** One readonly transaction returns new nodes and answer rows together.
 * Clients validate count/revision/reference continuity before accepting.
 * No automatic expansion of the historic before arrays. */
function readSince(db,scope,since){
  scopeCheck(scope)
  if(!integer(since))throw Error('Invalid prefix revision')
  const tx=db.transaction(['heads','nodes','rows'],'readonly')
  return transact(tx,(request,done)=>{
    request(tx.objectStore('heads').get(scope),stored=>{
      const head=headCheck(stored??emptyHead(scope),scope)
      if(since>head.revision)throw Error('Known prefix revision is ahead')
      if(since===head.revision){done({...head,nodes:[],rows:[]});return}
      const range=IDBKeyRange.bound([scope,since+1],[scope,head.revision])
      let nodes,rows
      const finish=()=>{
        if(!nodes||!rows)return
        if(since===0&&(nodes.length!==head.nodeCount||rows.length!==head.count))throw Error('Incomplete prefix journal')
        done({...head,nodes,rows})
      }
      request(tx.objectStore('nodes').index('revision').getAll(range),value=>{nodes=value;finish()})
      request(tx.objectStore('rows').index('revision').getAll(range),value=>{rows=value;finish()})
    })
  })
}


// A cold reader may pin a committed head, then read complete revision
// windows in separate readonly transactions. The lab's journal is
// immutable and append-only; newer revisions cannot alter this prefix.
// Each transaction is closed before yielding (Safari auto-commit safe).
function readHead(db,scope){
  scopeCheck(scope)
  const tx=db.transaction('heads','readonly')
  return transact(tx,(request,done)=>{
    request(tx.objectStore('heads').get(scope),stored=>done(headCheck(stored??emptyHead(scope),scope)))
  })
}
function readWindow(db,scope,since,pinned,budget){
  scopeCheck(scope)
  if(!pinned||typeof pinned!=='object')throw Error('Invalid pinned prefix head')
  headCheck(pinned,scope)
  if(!integer(since)||since>=pinned.revision||!Number.isSafeInteger(budget)||budget<2||budget>8192)
    throw Error('Invalid prefix read window')
  const tx=db.transaction(['heads','nodes','rows'],'readonly')
  const nodes=tx.objectStore('nodes').index('revision'),rows=tx.objectStore('rows').index('revision')
  return transact(tx,(request,done)=>{
    request(tx.objectStore('heads').get(scope),stored=>{
      const current=headCheck(stored??emptyHead(scope),scope)
      if(current.revision<pinned.revision||current.count<pinned.count||current.nodeCount<pinned.nodeCount||
        current.revision===pinned.revision&&(current.count!==pinned.count||current.nodeCount!==pinned.nodeCount))
        throw Error('Pinned prefix head no longer available')
      function select(through){
        const range=IDBKeyRange.bound([scope,since+1],[scope,through])
        let nodeCount,rowCount
        const measured=()=>{
          if(nodeCount===undefined||rowCount===undefined)return
          if(rowCount>pinned.count||nodeCount>pinned.nodeCount)throw Error('Prefix read window exceeds pinned head')
          const size=nodeCount+rowCount,span=through-since
          if(size>budget&&span>1){
            const next=Math.max(1,Math.min(span-1,Math.floor(span*budget/size)))
            select(since+next);return
          }
          let pageNodes,pageRows
          const finish=()=>{
            if(pageNodes===undefined||pageRows===undefined)return
            if(pageNodes.length!==nodeCount||pageRows.length!==rowCount)
              throw Error('Incomplete prefix read window')
            done({scope,through,nodes:pageNodes,rows:pageRows,oversized:size>budget})
          }
          request(nodes.getAll(range),v=>{pageNodes=v;finish()})
          request(rows.getAll(range),v=>{pageRows=v;finish()})
        }
        request(nodes.count(range),v=>{nodeCount=v;measured()})
        request(rows.count(range),v=>{rowCount=v;measured()})
      }
      // At least one row exists in every legitimate committed revision.
      // Never split a single revision; an unusually large transaction is
      // reported as oversized rather than silently discarding records.
      select(Math.min(pinned.revision,since+budget))
    })
  })
}

// Derived cache only. Bind existing checkpoint envelope to the exact
// committed head AND node count. Invalid/stale caches never delete rows.
function saveCheckpoint(db,envelope,nodeCount,{abortBeforeCommit=false}={}){
  scopeCheck(envelope.scope)
  if(!integer(envelope.revision)||!integer(envelope.count)||!integer(nodeCount)||
     typeof envelope.payload!=='string'||new TextEncoder().encode(envelope.payload).length>4*1024*1024||
     typeof envelope.sha256!=='string'||!/^[a-f0-9]{64}$/.test(envelope.sha256))throw Error('Invalid prefix checkpoint envelope')
  const tx=rw(db,['heads','checkpoints'])
  return transact(tx,(request,done,fail)=>{
    request(tx.objectStore('heads').get(envelope.scope),stored=>{
      const head=headCheck(stored??emptyHead(envelope.scope),envelope.scope)
      if(head.revision!==envelope.revision||head.count!==envelope.count||head.nodeCount!==nodeCount){done(false);return}
      request(tx.objectStore('checkpoints').put({...envelope,nodeCount}),()=>{
        if(abortBeforeCommit){fail(Error('Injected prefix checkpoint abort'));return}
        done(true)
      })
    })
  })
}
function loadCheckpoint(db,scope){
  scopeCheck(scope)
  const tx=db.transaction(['heads','checkpoints'],'readonly')
  return transact(tx,(request,done)=>{
    request(tx.objectStore('heads').get(scope),stored=>{
      const head=headCheck(stored??emptyHead(scope),scope)
      request(tx.objectStore('checkpoints').get(scope),checkpoint=>done({head,checkpoint:checkpoint??null}))
    })
  })
}


// Backup uses primary keys, not the revision index: malformed or orphan
// rows hidden beyond the recorded revision must not be silently omitted.
// One readonly transaction captures the head and both full record sets.
const scopeRange=scope=>IDBKeyRange.bound([scope],[scope+'\0'],false,true)
function readBackupSnapshot(db,scope){
  scopeCheck(scope)
  const tx=db.transaction(['heads','nodes','rows'],'readonly'),range=scopeRange(scope)
  return transact(tx,(request,done)=>{
    let head,nodes,rows
    const finish=()=>{
      if(head===undefined||nodes===undefined||rows===undefined)return
      if(nodes.length!==head.nodeCount||rows.length!==head.count)throw Error('Incomplete prefix backup snapshot')
      done({...head,nodes,rows})
    }
    request(tx.objectStore('heads').get(scope),stored=>{head=headCheck(stored??emptyHead(scope),scope);finish()})
    request(tx.objectStore('nodes').getAll(range),value=>{nodes=value;finish()})
    request(tx.objectStore('rows').getAll(range),value=>{rows=value;finish()})
  })
}
async function exportBackup(db,scope){
  // Load only for backup use; existing minimal lab routes do not need
  // to serve the codec or its TypeScript dependencies.
  const {encodePrefixBackup}=await import('./prefix-backup.ts')
  return encodePrefixBackup(await readBackupSnapshot(db,scope))
}
async function restoreBackup(db,archive,scope,{abortBeforeCommit=false}={}){
  scopeCheck(scope)
  const {decodePrefixBackup}=await import('./prefix-backup.ts')
  // Complete size, checksum, shape, references and replay validation
  // BEFORE opening any write transaction.
  const source=await decodePrefixBackup(archive)
  const head={scope,revision:source.revision,count:source.count,nodeCount:source.nodeCount}
  // decodePrefixBackup returns a privately owned parsed snapshot. Re-scope
  // in place instead of allocating a second complete set of records.
  const {nodes,rows}=source
  for(const node of nodes)node.scope=scope
  for(const row of rows)row.scope=scope
  const tx=rw(db,['heads','nodes','rows','checkpoints']),range=scopeRange(scope)
  return transact(tx,(request,done,fail)=>{
    const heads=tx.objectStore('heads'),nodeStore=tx.objectStore('nodes'),rowStore=tx.objectStore('rows')
    let remaining=4,occupied=false
    const checked=value=>{
      occupied ||= value
      if(--remaining)return
      // This check is inside the same exclusive transaction as all
      // inserts. A concurrent append/restore cannot race past it.
      if(occupied)throw Error('Prefix backup destination is not empty')
      function writeRows(i){
        if(i<rows.length){request(rowStore.add(rows[i]),()=>writeRows(i+1));return}
        request(heads.add(head),()=>{
          if(abortBeforeCommit){fail(Error('Injected prefix backup restore abort'));return}
          done(head)
        })
      }
      function writeNodes(i){
        if(i<nodes.length){request(nodeStore.add(nodes[i]),()=>writeNodes(i+1));return}
        writeRows(0)
      }
      writeNodes(0)
    }
    request(heads.get(scope),v=>checked(v!==undefined))
    request(nodeStore.count(range),v=>checked(v!==0))
    request(rowStore.count(range),v=>checked(v!==0))
    request(tx.objectStore('checkpoints').get(scope),v=>checked(v!==undefined))
  })
}
