import {useEffect,useState,useSyncExternalStore,type ReactNode} from 'react'
import {AsyncLearningBackend} from '../lib/asyncLearningBackend'
import {LearningBackendContext} from '../hooks/learningBackend'

function exitLab(){
  const url=new URL(window.location.href)
  url.searchParams.delete('storage-lab')
  window.location.assign(url.href)
}
function Ready({backend,children}:{backend:AsyncLearningBackend;children:(notice:ReactNode)=>ReactNode}){
  const state=useSyncExternalStore(backend.subscribe,backend.getStatus,backend.getStatus)
  return <LearningBackendContext.Provider value={backend}>
    {children(<div className="storage-notice" data-compact-ui-phase={state.phase} data-compact-ui-pending={state.pending} data-compact-ui-memory={state.memoryOnly}>
      <strong>独立したIndexedDB学習試験</strong>
      <p>試験用の学習記録です。通常の学習記録とは分離されています。完全バックアップと移行準備は通常モードで利用できます。</p>
      <p role="status">{state.phase==='ready'?'試験用記録を保存済み':state.phase==='saving'?'試験用記録を保存中…':'試験用記録の保存を再試行してください。'}（保存待ち {state.pending} 件）</p>
      {state.error&&<p role="alert">{state.error}</p>}
      {state.phase==='failed'&&<button type="button" className="text-btn" onClick={backend.retry}>試験用保存を再試行</button>}
      <button type="button" className="text-btn" disabled={state.pending>0} onClick={exitLab}>通常の学習に戻る</button>
    </div>)}
  </LearningBackendContext.Provider>
}
export default function AsyncLearningRoot({children}:{children:(notice:ReactNode)=>ReactNode}){
  const [backend,setBackend]=useState<AsyncLearningBackend|null>(null)
  const [error,setError]=useState('')
  const [attempt,setAttempt]=useState(0)
  useEffect(()=>{
    let cancelled=false,opened:AsyncLearningBackend|undefined
    setError('')
    void AsyncLearningBackend.openLab().then(value=>{
      if(cancelled){value.close();return}
      opened=value;setBackend(value)
    }).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:String(e))})
    return()=>{cancelled=true;opened?.close()}
  },[attempt])
  if(error)return <div className="storage-notice" role="alert">
    <p>独立した試験用保存を開けませんでした。通常の学習記録は変更していません。</p><p>{error}</p>
    <button type="button" onClick={()=>setAttempt(n=>n+1)}>再試行</button><button type="button" onClick={exitLab}>通常の学習に戻る</button>
  </div>
  if(!backend)return <p role="status">試験用学習記録を読み込んでいます…</p>
  return <Ready backend={backend}>{children}</Ready>
}
