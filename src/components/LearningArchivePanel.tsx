import { useRef,useState } from 'react'
import { captureBrowserFullLearningArchive,encodeFullLearningArchive,decodeFullLearningArchive,
  admitFullLearningArchive,summarizeFullLearningArchive,fullArchiveLimits } from '../lib/learningArchive'
import { stageLearningArchive,inspectLearningArchiveCandidate,clearLearningArchiveCandidate } from '../lib/learningArchiveMigration'
import { tokyoDate } from '../lib/progress'
import { legacyPendingStorageCount } from '../lib/sharedStorage'
import '../progress-backup.css'

function download(text:string){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}))
  try{const link=document.createElement('a');link.href=url;link.download='n1-full-learning-archive-'+tokyoDate()+'.json';link.click()}
  finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
type Preview={text:string;summary:ReturnType<typeof summarizeFullLearningArchive>;rows:number|null;reason:string}
export default function LearningArchivePanel(){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
  const [preview,setPreview]=useState<Preview|null>(null)
  const [confirmClear,setConfirmClear]=useState(false)
  const input=useRef<HTMLInputElement>(null),locked=useRef(false)
  async function perform(action:()=>Promise<void>){
    if(locked.current)return
    locked.current=true;setBusy(true);setMessage('');setError('')
    try{await action()}catch(e){setError(e instanceof Error?e.message:'完全バックアップの操作に失敗しました。')}
    finally{locked.current=false;setBusy(false)}
  }
  const exportArchive=()=>perform(async()=>{
    const snapshot=captureBrowserFullLearningArchive(),text=await encodeFullLearningArchive(snapshot)
    download(text)
    setMessage('完全バックアップのダウンロードを開始しました。保存先のファイルをご確認ください。')
  })
  const choose=(file:File|undefined)=>perform(async()=>{
    setPreview(null)
    if(!file)return
    if(file.size>fullArchiveLimits.archiveBytes)throw Error('完全バックアップの容量上限を超えています。')
    const text=await file.text(),archive=await decodeFullLearningArchive(text),summary=summarizeFullLearningArchive(archive)
    let rows:number|null=null,reason=''
    try{rows=admitFullLearningArchive(archive).report.count}
    catch(e){reason=e instanceof Error?e.message:'現在の移行条件を満たしていません。'}
    setPreview({text,summary,rows,reason})
  })
  const stage=()=>perform(async()=>{
    if(!preview||preview.rows===null)return
    const result=await stageLearningArchive(preview.text)
    setMessage('移行候補を検証して保存しました。操作記録 '+result.rows+' 件。現在の保存方式は変更していません。')
    setPreview(null);if(input.current)input.current.value=''
  })
  const inspect=()=>perform(async()=>{
    const saved=await inspectLearningArchiveCandidate()
    if(!saved){setMessage('保存済みの移行候補はありません。');return}
    download(saved.archive)
    setMessage('移行候補を再検証しました。操作記録 '+saved.rows+' 件。元の完全バックアップのダウンロードを開始しました。')
  })
  const clear=()=>perform(async()=>{
    await clearLearningArchiveCandidate()
    setConfirmClear(false);setMessage('独立した移行候補だけを削除しました。現在の学習記録とダウンロード済みファイルは変更していません。')
  })
  return <section className="progress-backup" aria-labelledby="full-learning-archive-title">
    <h2 id="full-learning-archive-title">学習記録の完全バックアップ・移行準備</h2>
    <p>4種類の保存済みデータ、元の操作ログ、このタブの未保存操作をそのままファイルに保存します。他のタブの未保存操作は含まれません。移行候補は独立した領域に保存し、現在の保存方式には切り替えません。</p>
    <div className="progress-backup-actions">
      <button type="button" className="secondary-btn" disabled={busy} onClick={()=>void exportArchive()}>完全バックアップをエクスポート</button>
      <label className="progress-backup-file">完全バックアップを選択<input ref={input} type="file" disabled={busy} accept=".json,application/json" aria-label="完全バックアップを選択" onChange={e=>void choose(e.target.files?.[0])}/></label>
      <button type="button" className="secondary-btn" disabled={busy} onClick={()=>void inspect()}>移行候補を再検証・エクスポート</button>
    </div>
    <div className="progress-backup-preview">
      <h3>IndexedDB 保存方式の実記録試用</h3>
      <p>この端末で明示的に開始する機能です。開始前の完全バックアップが必要です。旧方式への自動復帰は行いません。</p>
      <button type="button" className="secondary-btn" disabled={busy} onClick={()=>{
        if(legacyPendingStorageCount()){setError('未保存の操作を確定してから試用してください。');return}
        const url=new URL(location.href);url.searchParams.set('storage-upgrade','1');location.assign(url.href)
      }}>IndexedDBの試用を準備</button>
    </div>
    {preview&&<div className="progress-backup-preview">
      <h3>完全バックアップの検証結果</h3>
      <p>保存領域 {preview.summary.stores} 件 · 元の操作ログ {preview.summary.rows} 件 · 未保存操作 {preview.summary.pending} 件</p>
      <p>{preview.rows===null?'元のデータは保持できますが、移行条件を満たしていません：'+preview.reason:'チェックサム・形式・再生結果を確認しました。移行対象の操作 '+preview.rows+' 件。'}</p>
      <div className="progress-backup-actions">
        <button type="button" className="primary-btn" disabled={busy||preview.rows===null} onClick={()=>void stage()}>検証済みの移行候補を保存</button>
        <button type="button" className="text-btn" disabled={busy} onClick={()=>{setPreview(null);if(input.current)input.current.value=''}}>選択を取り消す</button>
      </div>
    </div>}
    {confirmClear?<div className="progress-backup-preview">
      <p>独立した移行候補のみを削除します。元の完全バックアップを保管してください。</p>
      <button type="button" className="secondary-btn" disabled={busy} onClick={()=>void clear()}>移行候補の削除を確定</button>
      <button type="button" className="text-btn" disabled={busy} onClick={()=>setConfirmClear(false)}>キャンセル</button>
    </div>:<button type="button" className="text-btn" disabled={busy} onClick={()=>setConfirmClear(true)}>独立した移行候補を削除</button>}
    {busy&&<p role="status">完全バックアップを処理しています…</p>}
    {error?<p role="alert" className="progress-backup-error">{error} 現在の学習記録は切り替えていません。</p>:message?<p role="status">{message}</p>:null}
  </section>
}
