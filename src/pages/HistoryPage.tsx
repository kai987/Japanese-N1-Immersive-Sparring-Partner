import { Icon, SectionHeader } from '../components/StudyUI'
import { lazy, Suspense, useState } from 'react'
import { useLearningBackend } from '../hooks/learningBackend'
import { ResourceBoundary } from '../components/ResourceBoundary'
import { historyItems, lesson as latestLesson } from '../data/history'
import { lessonPlanDay } from '../lib/lessonCalendar'
import type { DailyLesson } from '../types'

const ProgressBackup = lazy(() => import('../components/ProgressBackup'))
const LearningArchivePanel = lazy(() => import('../components/LearningArchivePanel'))
const StoragePreview = lazy(() => import('../components/StoragePreview'))

export function HistoryPage({ lesson, today, openLesson, searchQuery }:  { lesson: DailyLesson; today: string; openLesson: (date: string) => void; searchQuery: string }) {
  const backend=useLearningBackend()
  const plan = lessonPlanDay(latestLesson.date)
  const [showPreview, setShowPreview] = useState(() => new URLSearchParams(window.location.search).get('storage-preview') === '1')
  const disablePreview = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('storage-preview')
    window.history.replaceState(window.history.state, '', url)
    setShowPreview(false)
  }
  return (
  <div className="page-enter">
    <SectionHeader eyebrow="HISTORY" title="N1 学習アーカイブ" description="各期の教材を日付順に収録しています。日付を選んで学習を再開できます。" />
    <section className="history-summary">
      <div><span>{plan && plan.cycle > 1 ? `第${plan.cycle}期の進捗` : '現在の計画'}</span><strong>{latestLesson.day}<small> / {plan?.totalDays ?? 99}</small></strong></div>
      <div><span>収録教材</span><strong>{historyItems.length}<small> 日</small></strong></div>
      <div><span>復習を統合した教材</span><strong>{historyItems.filter((item) => item.merged).length}<small> 日</small></strong></div>
    </section>
    <ResourceBoundary searchQuery={searchQuery}><Suspense fallback={<p role="status">学習記録を読み込んでいます…</p>}><ProgressBackup /></Suspense></ResourceBoundary>
    {!backend && <ResourceBoundary searchQuery={searchQuery}><Suspense fallback={<p role="status">完全バックアップ機能を読み込んでいます…</p>}><LearningArchivePanel /></Suspense></ResourceBoundary>}
    {!backend && showPreview && <ResourceBoundary searchQuery={searchQuery}><Suspense fallback={<p role="status">試用機能を読み込んでいます…</p>}><StoragePreview onDisable={disablePreview} /></Suspense></ResourceBoundary>}
    <div className="history-table-wrap">
      <div className="history-head"><span>日付</span><span>テーマ</span><span>目安時間</span><span>状態</span></div>
      {historyItems.map((item) => {
        const current = item.date === lesson.date
        const latest = item.date === latestLesson.date
        const cycle = lessonPlanDay(item.date)?.cycle ?? 1
        return (
          <button className={`history-row history-row-button ${current ? 'selected' : ''}`} key={item.date} onClick={() => openLesson(item.date)}>
            <span><b>{item.date.slice(5).replace('-', '/')}</b><small>{cycle > 1 ? `第${cycle}期 · ` : null}Day {item.day}</small></span>
            <span className="history-title">{item.title}</span>
            <span>{item.minutes} min</span>
            <span className={`history-status ${item.merged ? 'merged' : ''}`}>{item.date === today ? '今日' : latest ? '最新' : item.merged ? '復習統合' : '収録済み'}</span>
          </button>
        )
      })}
    </div>
    <div className="history-note"><Icon name="layers" size={20} /><p>8月30日〜9月4日の教材は、学習と誤答復習を日付ごとに統合しています。各日の没入読解・語彙・文法・読解・復習を確認できます。</p></div>
  </div>
  )
}
