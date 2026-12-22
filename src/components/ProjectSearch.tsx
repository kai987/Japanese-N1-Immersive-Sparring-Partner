import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProjectSearchResult } from '../lib/projectSearch'
import { useProjectSearchEngine } from '../hooks/useProjectSearchEngine'
import { reloadWithSearch } from '../lib/resourceRecovery'
import { SearchHighlight } from './SearchHighlight'
import { DictionaryLookup } from './DictionaryLookup'

const resultTarget = (result: ProjectSearchResult) => {
  switch (result.kind) {
    case 'lesson': return result.date
    case 'compound': return result.seriesId
    case 'live': return result.groupId
    case 'manga': return result.bookId
  }
}
const resultKey = (result: ProjectSearchResult) => `${result.kind}/${resultTarget(result)}`

export function ProjectSearch({ query, contentQuery, onChange, onOpen, located, onNavigateMatches }: {
  query: string; contentQuery: string
  onChange: (query: string, composing: boolean) => void
  onOpen: (result: ProjectSearchResult) => void
  located: number
  onNavigateMatches?: (direction: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const { groups: liveGroups, lessonIndex, noteIndex, loadError, noteError, computing, searchFailed, ensureLessons, ensureNotes, retrySearch, backend } = useProjectSearchEngine(contentQuery, expanded ? null : 4)
  const [pressed, setPressed] = useState<{ pointerId: number; query: string; groups: typeof liveGroups } | null>(null)
  const groups = pressed?.query === contentQuery ? pressed.groups : liveGroups
  useEffect(() => {
    if (!pressed) return
    let timer: number | undefined
    const release = (event: PointerEvent) => {
      if (event.pointerId !== pressed.pointerId) return
      // Mouse click follows pointerup in the same dispatch task. Touch can
      // deliver a compatibility click later (e.g. to disambiguate double-tap).
      // The actual click clears this immediately; the timeout only handles taps
      // that end without a click. Cancellation needs no compatibility window.
      const compatibilityWindow = event.type === 'pointerup' && event.pointerType === 'touch' ? 500 : 0
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setPressed(value => value === pressed ? null : value), compatibilityWindow)
    }
    const blur = () => setPressed(value => value === pressed ? null : value)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    window.addEventListener('blur', blur)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      window.removeEventListener('blur', blur)
    }
  }, [pressed])
  const inputRef = useRef<HTMLInputElement>(null)
  const composingRef = useRef(false)
  useEffect(() => {
    const historyState = window.history.state
    if (typeof historyState?.n1SearchQuery !== 'string') return
    const { n1SearchQuery: resumedQuery, ...state } = historyState
    window.history.replaceState(state, '')
    onChange(resumedQuery, false)
    setOpen(true)
  }, [onChange])
  const ensureLoaded = useCallback(() => { ensureLessons(); ensureNotes() }, [ensureLessons, ensureNotes])
  useEffect(() => { setExpanded(false); setSelected(null) }, [contentQuery])
  const results = groups.flatMap(group => group.results)
  const selectedIndex = results.findIndex(result => resultKey(result) === selected)
  const total = groups.reduce((count, group) => count + group.total, 0)
  const hasMore = groups.some(group => group.total > group.results.length)
  const showResults = open && !!query.trim() && !composingRef.current

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus({ preventScroll: true })
        ensureLoaded()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [ensureLoaded])
  // Revealing a located match must not put the popup over the reading area.
  useEffect(() => { if (located) setOpen(false) }, [located])

  const refreshSearch = () => reloadWithSearch(contentQuery)
  const choose = (result: ProjectSearchResult) => { onOpen(result); setOpen(false); setSelected(null); setPressed(null) }
  const clear = () => {
    composingRef.current = false
    onChange('', false)
    setSelected(null)
    setExpanded(false)
    inputRef.current?.focus({ preventScroll: true })
  }
  let resultIndex = -1
  return <div className="daily-search" data-search-engine={backend} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
  }}>
    <div className="daily-search-input-wrap">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>
      <input ref={inputRef} value={query}
        onChange={event => { onChange(event.target.value, composingRef.current); setSelected(null); setExpanded(false); setOpen(true) }}
        onCompositionStart={() => { composingRef.current = true; onChange(query, true) }}
        onCompositionEnd={event => { composingRef.current = false; onChange(event.currentTarget.value, false); setExpanded(false); setOpen(true) }}
        onFocus={() => { setOpen(true); ensureLoaded() }} onClick={() => setOpen(true)}
        onKeyDown={event => {
          if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false); setSelected(null) }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!results.length) return
            event.preventDefault()
            setOpen(true)
            const direction = event.key === 'ArrowDown' ? 1 : -1
            const index = selectedIndex < 0 ? (direction === 1 ? 0 : results.length - 1) : (selectedIndex + direction + results.length) % results.length
            setSelected(resultKey(results[index]))
            window.requestAnimationFrame(() => document.getElementById(`project-search-result-${index}`)?.scrollIntoView({ block: 'nearest' }))
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            if ((!showResults || event.shiftKey) && onNavigateMatches) onNavigateMatches(event.shiftKey ? -1 : 1)
            else if (results[selectedIndex < 0 ? 0 : selectedIndex]) choose(results[selectedIndex < 0 ? 0 : selectedIndex])
          }
        }}
        placeholder="搜索教材、笔记和漫画篇名…" aria-label="全站搜索"
        aria-controls={showResults ? 'project-search-results' : undefined} aria-expanded={!!showResults}
        aria-describedby="project-search-help" autoComplete="off" spellCheck={false} />
      {query ? <button className="daily-search-clear" onClick={clear} aria-label="検索をクリア">×</button> : <span className="daily-search-hint">⌘ K</span>}
    </div>
    <span id="project-search-help" className="sr-only">搜索日语、读音或中文。方向键选择结果，Enter 打开，Escape 关闭结果；关闭结果后可用 Enter／Shift+Enter 跳转复合动词中的匹配。</span>
    {showResults ? <div id="project-search-results" className="daily-search-results" role="region" aria-label="教材の検索結果" aria-busy={computing || (!lessonIndex && !loadError) || (!noteIndex && !noteError)}>
      <div className="daily-search-results-head"><span>{total ? `${total} 条结果` : lessonIndex && noteIndex && !computing && !searchFailed ? '没有找到匹配内容' : '全站搜索'}</span><small>↑ ↓ 选择 · Enter 打开 · Esc 关闭</small></div>
      {groups.map(group => <section key={group.kind} className="project-search-group" aria-label={group.label}>
        <h2>{group.label}<small>显示 {group.results.length} / {group.total} 条</small></h2>
        {group.results.map(result => {
          const index = ++resultIndex
          return <button id={`project-search-result-${index}`} key={resultKey(result)}
            className={`daily-search-result ${index === selectedIndex ? 'is-selected' : ''}`} data-search-kind={result.kind} data-search-anchor={result.kind === 'lesson' ? result.anchor : undefined}
            data-search-target={resultTarget(result)}
            onPointerDown={event => {
              // The lesson/note index may complete between press and release.
              // Do not reorder an interactive result under a held pointer.
              if (event.isPrimary && event.button === 0) setPressed({ pointerId: event.pointerId, query: contentQuery, groups })
            }}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(result)}>
            <span className="daily-search-date">{result.kind === 'manga' ? <b>漫画</b> :
              result.kind === 'compound' ? <><b>複合</b><small>シリーズ</small></> :
                <><b>{result.date.slice(5).replace('-', '/')}</b><small>{result.kind === 'lesson' ? `Day ${result.day}` : '直播'}</small></>}</span>
            <span className="daily-search-body">
              {result.kind !== 'manga' ? <span className="daily-search-label"><SearchHighlight text={result.label} query={contentQuery} /></span> : null}
              <strong lang={result.kind === 'manga' ? 'ja' : undefined}><SearchHighlight text={result.title} query={contentQuery} /></strong>
              <small><SearchHighlight text={result.kind === 'manga' ? result.label : result.snippet} query={contentQuery} /></small>
            </span>
            {result.kind === 'lesson' ? <span className="daily-search-count">{result.hits}か所</span> : null}
          </button>
        })}
      </section>)}
      {hasMore || expanded ? <div className="project-search-more"><button onMouseDown={event => event.preventDefault()} onClick={() => { setExpanded(value => !value); setSelected(null) }} aria-expanded={expanded}>
        {expanded ? '收起结果' : `查看全部结果（共 ${total} 条）`}
      </button></div> : null}
      {lessonIndex && noteIndex && !computing && !searchFailed && !results.length ? <div className="daily-search-empty">试试日语、读音或中文，例如「間に合う」「はなしあう」「期限」。</div> : null}
      {contentQuery.trim()&&<DictionaryLookup key={contentQuery} word={contentQuery} prefix label="搜索共通词汇数据库" />}
      {computing && (lessonIndex || loadError) && (noteIndex || noteError) ? <div className="daily-search-empty" role="status">正在计算搜索结果…</div> : null}
      {searchFailed ? <div className="daily-search-empty" role="alert">搜索计算暂时失败，关键词会保留。<button className="text-btn" onMouseDown={event => event.preventDefault()} onClick={retrySearch}>重试搜索计算</button></div> : null}
      {!lessonIndex ? <div className="daily-search-empty" role="status">
        {loadError === 'missing' ? <>
          <p>每日教材的搜索索引已失效。刷新页面后可用原关键词继续搜索。</p>
          <button className="text-btn" onMouseDown={event => event.preventDefault()} onClick={refreshSearch}>刷新页面并继续搜索</button>
        </> : loadError ? <>
          <p>每日教材的搜索索引暂时无法加载，已输入的关键词会保留。</p>
          <button className="text-btn" onMouseDown={event => event.preventDefault()} onClick={ensureLessons}>重试加载搜索</button>
        </> : '正在加载搜索索引…'}
      </div> : null}
      {!noteIndex ? <div className="daily-search-empty" role="status">
        {noteError === 'missing' ? <>
          <p>直播笔记与复合动词搜索索引已失效。刷新页面后可继续当前查询。</p>
          <button className="text-btn" onMouseDown={event => event.preventDefault()} onClick={refreshSearch}>刷新页面并继续笔记搜索</button>
        </> : noteError ? <>
          <p>直播笔记与复合动词搜索索引暂时无法加载，关键词和已加载的每日教材搜索结果会保留。首次使用需联网加载，同版本的已缓存索引可离线使用。</p>
          <button className="text-btn" onMouseDown={event => event.preventDefault()} onClick={ensureNotes}>重试加载笔记搜索</button>
        </> : '正在加载笔记搜索索引…'}
      </div> : null}
    </div> : null}
  </div>
}
