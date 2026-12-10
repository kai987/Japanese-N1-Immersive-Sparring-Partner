import { memo, useMemo, useState } from 'react'
import { historyItems } from '../data/history'
import { lessonPlanDay } from '../lib/lessonCalendar'
import type { SectionId } from '../types'

const currentDateFormatter = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
})
const optionDateFormatter = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', weekday: 'short',
})
const tokyoNoon = (date: string) => new Date(`${date}T12:00:00+09:00`)
// History is immutable for the lifetime of a published page. Prepare its
// display labels only when the archive menu is opened for the first time.
let archiveLabels: readonly string[] | undefined
function getArchiveLabels() {
  return archiveLabels ??= historyItems.map(item => optionDateFormatter.format(tokyoNoon(item.date)))
}

export const DateDropdown = memo(function DateDropdown({
  date,
  day,
  activeSection,
  onOpen,
}: {
  date: string
  day: number
  activeSection: SectionId
  onOpen: (date: string, section: SectionId) => void
}) {
  const [open, setOpen] = useState(false)
  const currentLabel = useMemo(() => currentDateFormatter.format(tokyoNoon(date)), [date])
  const optionLabels = open ? getArchiveLabels() : undefined
  const currentCycle = lessonPlanDay(date)?.cycle ?? 1

  const choose = (nextDate: string) => {
    onOpen(nextDate, activeSection)
    setOpen(false)
  }

  return (
    <div
      className="date-dropdown"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <button
        className="date-dropdown-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
        }}
      >
        <span className="date-dropdown-copy">
          <strong>{currentLabel}</strong>
          <small>Day {day} · {currentCycle > 1 ? `第${currentCycle}期` : '99日N1計画'}</small>
        </span>
        <svg className={open ? 'open' : ''} viewBox="0 0 24 24" aria-hidden="true">
          <path d="m7 9 5 5 5-5" />
        </svg>
      </button>

      {open ? (
        <div className="date-dropdown-menu" role="listbox" aria-label="教材の日付を選ぶ">
          <div className="date-dropdown-head">
            <strong>学習アーカイブ</strong>
            <span>{historyItems.length} 日</span>
          </div>
          <div className="date-dropdown-list">
            {historyItems.map((item, index) => {
              const selected = item.date === date
              const cycle = lessonPlanDay(item.date)?.cycle ?? 1
              return (
                <button
                  type="button"
                  key={item.date}
                  className={`date-dropdown-option ${selected ? 'selected' : ''}`}
                  role="option"
                  aria-selected={selected}
                  data-lesson-date={item.date}
                  aria-label={cycle > 1 ? `第${cycle}期 Day ${item.day} · ${optionLabels?.[index]} · ${item.title}` : undefined}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(item.date)}
                >
                  <span className="date-dropdown-day">Day {item.day}</span>
                  <span className="date-dropdown-option-main">
                    <strong>{optionLabels?.[index]}</strong>
                    <small>{cycle > 1 ? `第${cycle}期 · ` : null}{item.title}</small>
                  </span>
                  {selected ? <span className="date-dropdown-check">✓</span> : null}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
})
