import { useState } from 'react'
import { useLearningBackend } from '../hooks/learningBackend'
import { downloadBrowserLearningRecords, downloadLearningRecords } from '../lib/progressBackup'

/** Keep the failure path available offline. This is deliberately bundled
 * rather than depending on the lazy HistoryPage backup component. */
export function EmergencyBackupButton({ language = 'ja' }: { language?: 'ja' | 'zh' }) {
  const backend=useLearningBackend()
  const [message, setMessage] = useState('')
  const chinese = language === 'zh'
  const download = () => {
    try {
      const { importable } = backend?downloadLearningRecords(backend.readRecords()):downloadBrowserLearningRecords()
      setMessage(chinese
        ? importable ? '已开始下载本地备份（包括当前页面未保存的操作）。下载不等于浏览器保存成功，请保留文件。'
          : '已开始下载完整记录，但文件超过2 MB，当前导入功能不能直接恢复，请保留文件。'
        : importable ? '未保存の変更を含むバックアップのダウンロードを開始しました。ブラウザーへの保存はまだ完了していません。'
          : '全記録のダウンロードを開始しました。2 MBを超えるため現在は直接取り込めません。ファイルを保管してください。')
    } catch {
      setMessage(chinese ? '备份下载失败。请保持页面打开并重试。' : 'バックアップを開始できません。ページを閉じずに、もう一度お試しください。')
    }
  }
  return <>
    <button className="text-btn" onClick={download}>{chinese ? '下载当前学习记录备份' : '現在の学習記録をバックアップ'}</button>
    {message ? <p aria-live="polite">{message}</p> : null}
  </>
}
