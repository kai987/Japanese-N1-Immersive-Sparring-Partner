// EXPERIMENT ONLY. Atomic four-store compatibility snapshot in a separate
// lab DB. No operation can write, delete or activate the legacy source.
import { captureLearningSource,learningSourceDigest,validateLearningSource,type LearningSource,type RawStore } from './learning-cutover-admission.ts'

const dbName='n1-learning-admission-lab-v1'
const scopeCheck=(scope:string)=>{
  if(typeof scope!=='string'||!/^lab-[a-z0-9-]{1,64}$/.test(scope))throw Error('Invalid learning admission scope')
}
type Head={scope:string;version:1;digest:string;count:number;state:'verified-snapshot'}
type Cell={scope:string;index:number;store:RawStore}
function transaction<T>(tx:IDBTransaction,work:(done:(value:T)=>void,fail:(error:unknown)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    let result:T|undefined,failure:unknown
    const done=(value:T)=>{result=value}
    const fail=(error:unknown)=>{failure=error;try{tx.abort()}catch{/* transaction already ended */}}
    tx.oncomplete=()=>result===undefined?reject(Error('Missing admission transaction result')):resolve(result)
    tx.onabort=()=>reject(failure??tx.error??Error('Learning admission transaction aborted'))
    try{work(done,fail)}catch(error){fail(error)}
  })
}
function rw(db:IDBDatabase){
  try{return db.transaction(['heads','stores'],'readwrite',{durability:'strict'})}
  catch(error){
    if(!(error instanceof TypeError)&&!(error instanceof DOMException&&error.name==='NotSupportedError'))throw error
    return db.transaction(['heads','stores'],'readwrite')
  }
}
const range=(scope:string)=>IDBKeyRange.bound([scope],[scope,[]],false,true)
async function stage(db:IDBDatabase,scope:string,source:LearningSource,{abortBeforeCommit=false}={}){
  scopeCheck(scope)
  // Detached before any await; validate every store and existing v1
  // backup parity, then bind the exact raw bytes to the committed head.
  const frozen=structuredClone(source),report=validateLearningSource(frozen)
  const head:Head={scope,version:1,digest:await learningSourceDigest(frozen),count:report.count,state:'verified-snapshot'}
  const tx=rw(db),heads=tx.objectStore('heads'),stores=tx.objectStore('stores')
  return transaction<Head>(tx,(done,fail)=>{
    const old=heads.get(scope),occupied=stores.count(range(scope))
    let checked=0
    const check=()=>{
      if(++checked!==2)return
      try{
        if(old.result!==undefined||occupied.result!==0)throw Error('Learning admission destination is not empty')
        frozen.stores.forEach((store,index)=>stores.add({scope,index,store} satisfies Cell))
        heads.add(head)
        if(abortBeforeCommit){fail(Error('Injected learning admission abort'));return}
        done(head)
      }catch(error){fail(error)}
    }
    old.onsuccess=check;occupied.onsuccess=check
  })
}
async function inspect(db:IDBDatabase,scope:string){
  scopeCheck(scope)
  const tx=db.transaction(['heads','stores'],'readonly')
  const loaded=await transaction<{head:Head|null;cells:Cell[]}>(tx,(done)=>{
    const head=tx.objectStore('heads').get(scope),cells=tx.objectStore('stores').getAll(range(scope))
    let checked=0
    const check=()=>{if(++checked===2)done({head:head.result??null,cells:cells.result})}
    head.onsuccess=check;cells.onsuccess=check
  })
  if(loaded.head===null){
    if(loaded.cells.length)throw Error('Orphan learning admission cells')
    return null
  }
  const {head,cells}=loaded
  if(head.scope!==scope||head.version!==1||head.state!=='verified-snapshot'||cells.length!==4||
    cells.some((cell,i)=>cell.scope!==scope||cell.index!==i))
    throw Error('Invalid learning admission head or cells')
  const source:LearningSource={version:1,stores:cells.map(cell=>cell.store)}
  if(await learningSourceDigest(source)!==head.digest)throw Error('Learning admission checksum mismatch')
  const report=validateLearningSource(source)
  if(report.count!==head.count)throw Error('Learning admission count mismatch')
  return {head,source,report}
}
export async function openLearningAdmissionLab(){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(dbName,1)
    let blocked=false
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('heads',{keyPath:'scope'})
      request.result.createObjectStore('stores',{keyPath:['scope','index']})
    }
    request.onblocked=()=>{blocked=true;reject(Error('Learning admission open blocked'))}
    request.onerror=()=>reject(request.error??Error('Learning admission open failed'))
    request.onsuccess=()=>{
      if(blocked){request.result.close();return}
      request.result.onversionchange=()=>request.result.close()
      resolve(request.result)
    }
  })
  return {
    close:()=>db.close(),
    stage:(scope:string,source:LearningSource,options?:{abortBeforeCommit?:boolean})=>stage(db,scope,source,options),
    inspect:(scope:string)=>inspect(db,scope),
    async audit(scope:string){
      const staged=await inspect(db,scope)
      const current=captureLearningSource(localStorage)
      const matches=!!staged&&JSON.stringify(staged.source)===JSON.stringify(current)
      return {status:matches?'matching-snapshot':'source-advanced',activationAllowed:false as const,authority:'legacy' as const}
    },
  }
}
