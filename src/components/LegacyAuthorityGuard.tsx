import {useEffect,useState,type ReactNode} from 'react'
import {learningAuthorityKey} from '../lib/learningAuthority'
import {legacyPendingStorageCount,retryLegacyPendingStorage} from '../lib/sharedStorage'
import {downloadBrowserLearningRecords} from '../lib/progressBackup'

function changed(){
  try{return localStorage.getItem(learningAuthorityKey)!==null}catch{return false}
}
// Cooperating tabs stop accepting new edits when another window starts a
// migration. Previously loaded versions cannot be fenced; their immutable
// journal operations are reconciled separately by the new writer.
export function LegacyAuthorityGuard({children}:{children:ReactNode}){
  const [blocked,setBlocked]=useState(changed)
  const [pending,setPending]=useState(0)
  const [message,setMessage]=useState('')
  useEffect(()=>{
    const check=()=>{
      if(changed()){setBlocked(true);setPending(legacyPendingStorageCount())}
    }
    const onStorage=(event:StorageEvent)=>{if(event.key===learningAuthorityKey||event.key===null)check()}
    window.addEventListener('storage',onStorage);window.addEventListener('focus',check)
    document.addEventListener('visibilitychange',check);check()
    return()=>{window.removeEventListener('storage',onStorage);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check)}
  },[])
  if(!blocked)return children
  return <main className="progress-backup" data-legacy-migration-blocked="true">
    <h1>別のタブで保存方式が変更されました</h1>
    <p>この画面では新しい学習操作を受け付けません。未保存操作を確定してから再読み込みしてください。</p>
    <p role="status">このタブの未保存操作 {pending} 件</p>
    <button type="button" onClick={()=>setPending(retryLegacyPendingStorage())}>未保存操作を再試行</button>
    <button type="button" onClick={()=>{try{downloadBrowserLearningRecords();setMessage('学習記録のダウンロードを開始しました。')}catch{setMessage('バックアップを作成できませんでした。')}}}>現在の学習記録をバックアップ</button>
    <button type="button" disabled={pending!==0} onClick={()=>{const count=legacyPendingStorageCount();setPending(count);if(!count)location.reload()}}>保存方式を再読み込み</button>
    {message&&<p role="status">{message}</p>}
  </main>
}
