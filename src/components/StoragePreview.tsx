import { useState } from 'react'
import { runStoragePreview, clearStoragePreview, type StoragePreviewResult } from '../lib/storagePreview'
import '../progress-backup.css'

export default function StoragePreview({ onDisable }: { onDisable: () => void }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<StoragePreviewResult | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const run = async () => {
    setBusy(true); setResult(null); setMessage(''); setError('')
    try { setResult(await runStoragePreview()) }
    catch (e) { setError(e instanceof Error ? e.message : '試用の確認に失敗しました。') }
    finally { setBusy(false) }
  }
  const clear = async () => {
    setBusy(true); setResult(null); setMessage(''); setError('')
    try { await clearStoragePreview(); setMessage('試験用データを削除しました。現在の学習記録は変更していません。') }
    catch (e) { setError(e instanceof Error ? e.message : '試験用データを削除できませんでした。') }
    finally { setBusy(false) }
  }
  return <section className="progress-backup" aria-labelledby="storage-preview-title">
    <h2 id="storage-preview-title">新しい保存方式の試用（読取検証のみ）</h2>
    <p>端末に保存済みの学習記録を独立した試験用データベースで照合し、終了時に試験用の複製を削除します。現在の保存方式・学習記録・バックアップ形式は切り替えません。未保存の変更は対象外です。サーバーへの送信はありません。</p>
    <div className="progress-backup-actions">
      <button type="button" className="secondary-btn" disabled={busy} onClick={() => void run()}>保存方式を検証する</button>
      <button type="button" className="secondary-btn" disabled={busy} onClick={() => void clear()}>試験用データを削除</button>
      <button type="button" className="text-btn" disabled={busy} onClick={onDisable}>試用を終了</button>
    </div>
    {busy && <p role="status">試験用データを確認しています…</p>}
    {result && <div role="status" data-preview-result={result.status}>
      <p>{result.status === 'matching-snapshot' ? '保存済みの記録が一致しました。' : '検証中に元の記録が更新されました。再確認してください。'}</p>
      <p>操作記録 {result.rows} 件 · 回答履歴 {result.attempts} 件 · 既存形式の取り込み {result.backupImportable ? '可能' : '容量上限超過'} · {Math.round(result.elapsedMs)} ms</p>
      <p>試用データは削除済みです。現在の保存方式を引き続き使用します。</p>
    </div>}
    {error ? <p className="progress-backup-error" role="alert">{error} 現在の学習記録は切り替えていません。</p> : message ? <p role="status">{message}</p> : null}
  </section>
}
