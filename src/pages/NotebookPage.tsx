import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Icon, SectionHeader } from '../components/StudyUI'
import { NotebookSentenceAnalysis } from '../components/NotebookSentenceAnalysis'
import { NotebookWordUsage } from '../components/NotebookWordUsage'
import { DictionaryLookup,DictionaryQuery } from '../components/DictionaryLookup'
import { getNotebookSentenceAnalysis, getNotebookVisibleNotes } from '../lib/notebookSentenceAnalysis'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { tokyoDate } from '../lib/progress'
import { decodeNotebook, filterNotebookEntries, initialNotebook, notebookEntries, notebookKey,
  notebookKindLabels, notebookLimits, removeNotebookEntry, saveNotebookEntry,
  type NotebookDraft, type NotebookEntry, type NotebookKind } from '../lib/notebook'
import '../notebook.css'

const blank = (): NotebookDraft => ({ kind: 'word', text: '', reading: '', meaning: '', notes: '' })

export default function NotebookPage() {
  const [stored, setStored, storage] = useLocalStorage(notebookKey, initialNotebook, decodeNotebook)
  const entries = useMemo(() => notebookEntries(stored), [stored])
  const [kind, setKind] = useState<NotebookKind | 'all'>('all')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<NotebookEntry | null>(null)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState<NotebookDraft>(blank)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const textInput = useRef<HTMLTextAreaElement>(null)
  const visible = useMemo(() => filterNotebookEntries(entries, kind, query), [entries, kind, query])
  const formOpen = creating || editing !== null
  const counts = { all: entries.length, word: entries.filter(item => item.kind === 'word').length,
    sentence: entries.filter(item => item.kind === 'sentence').length }

  const clearEditor = () => { setCreating(false); setEditing(null); setDraft(blank()); setError('') }
  const add = () => {
    setCreating(true); setEditing(null); setDeleting(null); setDraft(blank()); setError(''); setMessage('')
  }
  const edit = (entry: NotebookEntry) => {
    setEditing(entry); setCreating(false); setDeleting(null); setDraft({ kind: entry.kind, text: entry.text,
      reading: entry.reading, meaning: entry.meaning, notes: entry.notes }); setError(''); setMessage('')
    window.requestAnimationFrame(() => document.getElementById('notebook-editor')?.scrollIntoView({ block: 'start', behavior: 'instant' }))
  }
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const entry: NotebookEntry = { ...draft, text: draft.text.trim(), reading: draft.reading.trim(),
      meaning: draft.meaning.trim(), notes: draft.notes.trim(),
      id: editing?.id ?? 'local-' + crypto.randomUUID(), createdOn: editing?.createdOn ?? tokyoDate() }
    try {
      // Check the same displayed snapshot before queuing the explicit edit.
      // SharedStorage merges changes to unrelated notes across tabs.
      saveNotebookEntry(stored, entry)
      setStored(previous => saveNotebookEntry(previous, entry))
      setMessage(editing ? '已更新这条记录。' : '已添加到记事本。')
      clearEditor(); setQuery(''); setKind('all')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法保存这条记录。')
      textInput.current?.focus({ preventScroll: true })
    }
  }
  const remove = (entry: NotebookEntry) => {
    setStored(previous => removeNotebookEntry(previous, entry.id))
    if (editing?.id === entry.id) clearEditor()
    setDeleting(null); setMessage('已删除这条记录。')
  }

  return <div className="page-enter notebook-page">
    <SectionHeader eyebrow="NOTEBOOK" title="记事本" description="收藏自己觉得有用的日语词汇、短语和句子，随时回顾。" />
    <div className="notebook-toolbar">
      <div className="notebook-filters" role="group" aria-label="记事本分类">
        {(['all', 'word', 'sentence'] as const).map(value => <button key={value} type="button" aria-pressed={kind === value}
          className={kind === value ? 'active' : ''} onClick={() => setKind(value)}>
          {value === 'all' ? '全部' : notebookKindLabels[value]} <small>{counts[value]}</small>
        </button>)}
      </div>
      <button className="primary-btn notebook-add" type="button" onClick={add} disabled={formOpen}>＋ 新增笔记</button>
    </div>
    <label className="notebook-search"><span>搜索记事本</span>
      <input type="search" placeholder="日语、读音、中文释义或备注" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    <p className="notebook-local-note">个人编辑保存在此浏览器；不上传到服务器，不计入每日学习进度，也不包含在现有「学習履歴」备份中。</p>
    <details className="shared-dictionary"><summary>查词工具（独立于个人笔记）</summary><DictionaryQuery /></details>
    {storage.failed ? <div className="storage-notice" role="alert"><p>本机保存失败。关闭或刷新页面前，请先重试保存，以免丢失本次修改。</p><button className="text-btn" onClick={storage.retry}>重试保存</button></div>
      : storage.recovered ? <div className="storage-notice" role="status"><p>部分本地笔记数据无法读取，其他有效记录已保留。</p><button className="text-btn" onClick={storage.dismiss}>关闭提示</button></div> : null}
    {formOpen ? <form className="notebook-editor" id="notebook-editor" onSubmit={save} aria-label={editing ? '编辑笔记' : '新增笔记'}>
      <h3>{editing ? '编辑笔记' : '新增笔记'}</h3>
      <div className="notebook-field">
        <label htmlFor="notebook-kind">类型</label>
        <select id="notebook-kind" value={draft.kind} onChange={event => setDraft(value => ({ ...value, kind: event.target.value as NotebookKind }))}>
          <option value="word">词汇 / 短语</option><option value="sentence">句子</option>
        </select>
      </div>
      {/* Keep labels outside textareas: React may update their text content,
          which otherwise changes the implicit label after a validation retry. */}
      <div className="notebook-field">
        <label htmlFor="notebook-text">日语原文</label>
        <textarea id="notebook-text" ref={textInput} autoFocus required rows={draft.kind === 'sentence' ? 4 : 2} maxLength={notebookLimits.text}
          aria-invalid={error ? true : undefined} aria-describedby={error ? 'notebook-error' : undefined}
          value={draft.text} onChange={event => { setDraft(value => ({ ...value, text: event.target.value })); setError('') }} />
      </div>
      <div className="notebook-field">
        <label htmlFor="notebook-reading">读音（可选）</label>
        <textarea id="notebook-reading" rows={2} maxLength={notebookLimits.reading}
          value={draft.reading} onChange={event => setDraft(value => ({ ...value, reading: event.target.value }))} />
      </div>
      <div className="notebook-field">
        <label htmlFor="notebook-meaning">中文释义（可选）</label>
        <textarea id="notebook-meaning" rows={2} maxLength={notebookLimits.meaning}
          value={draft.meaning} onChange={event => setDraft(value => ({ ...value, meaning: event.target.value }))} />
      </div>
      <div className="notebook-field">
        <label htmlFor="notebook-notes">用法与例句（可选）</label>
        <textarea id="notebook-notes" rows={4} maxLength={notebookLimits.notes}
          value={draft.notes} onChange={event => setDraft(value => ({ ...value, notes: event.target.value }))} />
      </div>
      {error ? <p className="notebook-error" id="notebook-error" role="alert">{error}</p> : null}
      <div className="notebook-actions"><button className="primary-btn" type="submit">保存笔记</button>
        <button className="notebook-secondary" type="button" onClick={clearEditor}>取消</button></div>
    </form> : null}
    {message && !storage.failed ? <p className="notebook-message" role="status">{message}</p> : null}
    <div className="notebook-results" aria-label="收藏的词句">
      {visible.length === 0 ? <div className="empty-state"><Icon name="notebook" size={28} /><p>{entries.length ? '没有找到符合条件的笔记。' : '还没有收藏，点击「新增笔记」开始记录。'}</p></div> : null}
      {visible.map(entry => {
        const analysis = getNotebookSentenceAnalysis(entry)
        const visibleNotes = getNotebookVisibleNotes(entry)
        return <article className="notebook-card" key={entry.id} data-notebook-id={entry.id} data-notebook-kind={entry.kind}>
        <div className="notebook-card-meta"><span className="tag">{notebookKindLabels[entry.kind]}</span><time dateTime={entry.createdOn}>{entry.createdOn}</time></div>
        <h3 lang="ja" className={entry.kind === 'sentence' ? 'notebook-sentence' : ''}>{entry.text}</h3>
        {entry.reading ? <p className="notebook-reading" lang="ja">{entry.reading}</p> : null}
        {analysis ? <NotebookSentenceAnalysis entry={entry} analysis={analysis} /> :
          entry.meaning ? <div className="notebook-meaning"><span className="detail-label">中文释义</span><p>{entry.meaning}</p></div> : null}
        {visibleNotes ? <div className="notebook-usage"><span className="detail-label">{analysis ? '个人备注' : '用法与例句'}</span>{entry.kind === 'word' ? <NotebookWordUsage entry={entry} notes={visibleNotes} /> : <p>{visibleNotes}</p>}</div> : null}
        {entry.kind === 'word' && <DictionaryLookup word={entry.text} reading={entry.reading} />}
        <div className="notebook-actions">
          {deleting === entry.id ? <><span className="notebook-delete-question">确认删除这条笔记？</span>
            <button type="button" className="notebook-secondary notebook-danger" onClick={() => remove(entry)}>确认删除</button>
            <button type="button" className="notebook-secondary" onClick={() => setDeleting(null)}>取消删除</button></>
            : <><button type="button" className="notebook-secondary" onClick={() => edit(entry)} disabled={formOpen}>编辑</button>
              <button type="button" className="notebook-secondary notebook-danger" onClick={() => setDeleting(entry.id)} disabled={formOpen}>删除</button></>}
        </div>
      </article>})}
    </div>
  </div>
}
