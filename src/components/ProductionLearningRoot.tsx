import {useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react'
import {AsyncLearningBackend} from '../lib/asyncLearningBackend'
import {LearningBackendContext} from '../hooks/learningBackend'
import {activateProductionPilot,createPilotBackup,restoreProductionPilot,downloadArchiveFile,exportProductionPilotEvidence,cancelUnseededMigration} from '../lib/productionMigration'
import {compactArchiveBudget} from '../lib/compactMixedEngine'
import {resolveStartupAuthority,type StartupAuthority} from '../lib/learningAuthority'
import {tokyoDate} from '../lib/progress'
import {rememberLegacyPreference} from '../lib/defaultLearningAuthority'
import '../progress-backup.css'

function reload(){
  const url=new URL(location.href)
  url.searchParams.delete('storage-upgrade');url.searchParams.delete('storage-lab')
  location.assign(url.href)
}
function selectConservativeMode(conservative:boolean){
  const url=new URL(location.href)
  if(conservative)url.searchParams.set('storage-safe','1');else url.searchParams.delete('storage-safe')
  location.assign(url.href)
}
function PilotNotice({backend,children}:{backend:AsyncLearningBackend;children:(notice:ReactNode)=>ReactNode}){
  const state=useSyncExternalStore(backend.subscribe,backend.getStatus,backend.getStatus)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
  const exportAll=async()=>{
    if(busy)return
    setBusy(true);setError('');setMessage('')
    try{
      const text=await backend.exportFullArchive()
      downloadArchiveFile(text,'n1-indexeddb-complete-'+tokyoDate()+'.json')
      setMessage('完全バックアップのダウンロードを開始しました。保存先をご確認ください。')
    }catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{setBusy(false)}
  }
  return <LearningBackendContext.Provider value={backend}>
    {children(<div className="storage-notice" data-production-storage="active" data-event-replay={backend.isConservative?'reference':'incremental'} data-compact-ui-phase={state.phase}
      data-compact-ui-pending={state.pending} data-compact-ui-memory={state.memoryOnly}>
      <strong>IndexedDB 保存方式{backend.isConservative?'（互換再生）':''}</strong>
      <p>この端末の学習記録をIndexedDBに保存しています。以前の記録は削除していません。旧方式への自動切り替えは行いません。</p>
      <p role="status">{state.phase==='ready'?'保存済み':state.phase==='saving'?'保存中…':'保存を再試行してください。'}（保存待ち {state.pending} 件・未永続化 {state.memoryOnly} 件）</p>
      {state.error&&<p role="alert">{state.error} 元の操作を保持しています。別の旧タブが開いている場合は保存を確認してください。</p>}
      {state.phase==='failed'&&<button type="button" className="text-btn" onClick={backend.retry}>IndexedDBの保存を再試行</button>}
      <button type="button" className="secondary-btn" disabled={busy} onClick={()=>void exportAll()}>IndexedDB完全バックアップ</button>
      <button type="button" className="text-btn" disabled={busy||state.memoryOnly>0||state.phase==='saving'} onClick={()=>selectConservativeMode(!backend.isConservative)}>{backend.isConservative?'高速再生に戻す':'互換再生に切り替える'}</button>
      <p>互換再生は同じIndexedDBの全操作を再検証します。記録を古い保存領域へ戻す操作ではありません。未永続化の操作がある場合は先に保存してください。</p>
      {error?<p role="alert">{error}</p>:message?<p role="status">{message}</p>:null}
    </div>)}
  </LearningBackendContext.Provider>
}
function Active({generation,children}:{generation:string;children:(notice:ReactNode)=>ReactNode}){
  const [backend,setBackend]=useState<AsyncLearningBackend|null>(null)
  const [attempt,setAttempt]=useState(0),[error,setError]=useState('')
  useEffect(()=>{
    let cancelled=false,opened:AsyncLearningBackend|undefined
    setError('')
    void AsyncLearningBackend.openProduction(generation,new URLSearchParams(location.search).get('storage-safe')==='1'?'reference':'incremental').then(value=>{
      if(cancelled){value.close();return}
      opened=value;setBackend(value)
    }).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:String(e))})
    return()=>{cancelled=true;opened?.close()}
  },[generation,attempt])
  if(error)return <Recovery generation={generation} reason={error} onRetry={()=>setAttempt(n=>n+1)}/>
  if(!backend)return <p role="status">IndexedDBの学習記録を確認しています…</p>
  return <PilotNotice backend={backend}>{children}</PilotNotice>
}
function Migration({marker}:{marker:Extract<StartupAuthority,{mode:'migration'}>['marker']}){
  const [archive,setArchive]=useState(''),[confirmed,setConfirmed]=useState(false)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
  const locked=useRef(false)
  async function run(action:()=>Promise<void>){
    if(locked.current)return
    locked.current=true;setBusy(true);setError('');setMessage('')
    try{await action()}catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{locked.current=false;setBusy(false)}
  }
  const backup=()=>run(async()=>{
    setArchive('');setConfirmed(false)
    const text=await createPilotBackup()
    downloadArchiveFile(text,'n1-before-indexeddb-'+tokyoDate()+'.json')
    setArchive(text);setMessage('完全バックアップを作成しました。ダウンロードされたファイルを確認してください。')
  })
  const activate=()=>run(async()=>{
    if(!confirmed||!archive)throw Error('完全バックアップの確認が必要です。')
    await activateProductionPilot(archive);reload()
  })
  return <main className="progress-backup" data-production-storage="migration">
    <h1>IndexedDB 保存方式の試用</h1>
    <p>この端末の実際の学習記録を移行します。試用後の新しい操作はIndexedDBに保存されます。元のlocalStorageは保持します。</p>
    <p>先に他の学習タブの保存を完了して閉じ、完全バックアップを安全な場所に保管してください。まだ保存していない別のタブの操作は自動取得できません。旧方式への自動復帰はありません。</p>
    <div className="progress-backup-actions">
      <button type="button" className="secondary-btn" disabled={busy} onClick={()=>void backup()}>移行前の完全バックアップを作成</button>
      <label><input type="checkbox" checked={confirmed} disabled={!archive||busy} onChange={e=>setConfirmed(e.target.checked)}/> バックアップを確認し、他の学習タブを閉じました</label>
      <button type="button" className="primary-btn" disabled={!confirmed||!archive||busy} onClick={()=>void activate()}>IndexedDBの実記録試用を開始</button>
      <button type="button" className="text-btn" disabled={busy} onClick={()=>void run(async()=>{
        await cancelUnseededMigration(marker?.generation??null)
        rememberLegacyPreference();reload()
      })}>試用せず通常の学習に戻る</button>
    </div>
    {busy&&<p role="status">保存方式を確認しています…</p>}
    {error?<p role="alert">{error} 元の記録を削除していません。再読み込みして現在の保存方式をご確認ください。</p>:message?<p role="status">{message}</p>:null}
  </main>
}
function Recovery({generation,reason,onRetry}:{generation:string|null;reason:string;onRetry:()=>void}){
  const [file,setFile]=useState<File|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const locked=useRef(false)
  const restore=async()=>{
    if(!generation||!file||!confirmed||locked.current)return
    locked.current=true;setBusy(true);setError('')
    try{
      if(file.size>compactArchiveBudget)throw Error('完全バックアップの容量上限を超えています。')
      await restoreProductionPilot(await file.text(),generation);reload()
    }catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{locked.current=false;setBusy(false)}
  }
  const exportSaved=async()=>{
    if(locked.current)return
    locked.current=true;setBusy(true);setError('')
    try{downloadArchiveFile(await exportProductionPilotEvidence(generation),'n1-indexeddb-recovery-'+tokyoDate()+'.json')}
    catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{locked.current=false;setBusy(false)}
  }
  return <main className="progress-backup" data-production-storage="recovery">
    <h1>学習記録の復旧確認</h1>
    <p role="alert">{reason}</p>
    <p>古いlocalStorageに自動で戻すことはありません。保存済みデータは削除していません。再試行してください。</p>
    <button type="button" disabled={busy} onClick={onRetry}>保存方式を再確認</button>
    <button type="button" disabled={busy} onClick={()=>selectConservativeMode(true)}>互換再生で再確認</button>
    <button type="button" disabled={busy} onClick={()=>void exportSaved()}>保存済みIndexedDBをバックアップ</button>
    {generation&&<div className="progress-backup-preview">
      <p>IndexedDBが消失した場合に限り、同じ世代の完全バックアップを空の保存領域に復元できます。バックアップ作成後の操作が含まれない可能性があります。既存領域は上書きしません。</p>
      <label className="progress-backup-file">IndexedDB完全バックアップを選択<input type="file" accept=".json,application/json" disabled={busy} aria-label="IndexedDB完全バックアップを選択" onChange={e=>{setFile(e.target.files?.[0]??null);setConfirmed(false)}}/></label>
      <label><input type="checkbox" disabled={!file||busy} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> 保存領域の消失とバックアップの作成時点を確認しました</label>
      <button type="button" disabled={!file||!confirmed||busy} onClick={()=>void restore()}>空のIndexedDBに復元</button>
    </div>}
    {error&&<p role="alert">{error}</p>}
  </main>
}
export default function ProductionLearningRoot({initial,children}:{initial:Exclude<StartupAuthority,{mode:'legacy'}>;children:(notice:ReactNode)=>ReactNode}){
  const [state,setState]=useState(initial)
  const retry=()=>void resolveStartupAuthority(false).then(next=>{
    // An unverified recovery screen never routes directly to the legacy
    // writer, even if both persistent indicators have disappeared.
    if(next.mode==='production'||next.mode==='recovery')setState(next)
  })
  if(state.mode==='migration')return <Migration marker={state.marker}/>
  if(state.mode==='recovery')return <Recovery generation={state.generation} reason={state.reason} onRetry={retry}/>
  return <Active generation={state.generation}>{children}</Active>
}
