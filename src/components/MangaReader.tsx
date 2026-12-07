import { useEffect, useState, type ReactNode } from 'react'
import { allowMangaPrefetch, mangaPrefetchDelay } from '../lib/mangaPrefetch'
import type { LiveMangaPage } from '../data/live-manga'
import '../live-manga.css'

export type ReaderPage = Pick<LiveMangaPage, 'id' | 'label' | 'alt' | 'width' | 'height'>

function PageImage({ page, index, originalUrl, nextUrl, eager }: { page: ReaderPage; index: number; originalUrl?: string; nextUrl?: string; eager?: boolean }) {
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [failed, setFailed] = useState(!originalUrl)
  const [loaded, setLoaded] = useState(false)
  const imageUrl = originalUrl && (retryAttempt ? originalUrl + (originalUrl.includes('?') ? '&' : '?') + 'manga-retry=' + retryAttempt : originalUrl)
  // Only a successfully displayed page can warm its immediate successor.
  // The browser owns the cache; do not retain a decoded page gallery in JS.
  useEffect(() => {
    if (!loaded || failed || !nextUrl || nextUrl === originalUrl) return
    const canPrefetch = () => allowMangaPrefetch({
      online: navigator.onLine, visible: document.visibilityState === 'visible',
      connection: (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection,
    })
    if (!canPrefetch()) return
    let prefetch: HTMLImageElement | undefined
    const timer = window.setTimeout(() => {
      if (!canPrefetch()) return
      prefetch = new Image()
      prefetch.fetchPriority = 'low'
      prefetch.decoding = 'async'
      prefetch.onload = prefetch.onerror = () => { prefetch = undefined }
      prefetch.src = nextUrl
    }, mangaPrefetchDelay)
    return () => {
      window.clearTimeout(timer)
      if (prefetch) { prefetch.onload = prefetch.onerror = null; prefetch = undefined }
    }
  }, [loaded, failed, nextUrl, originalUrl])
  const retry = () => {
    if (!originalUrl) { window.location.reload(); return }
    setLoaded(false)
    setFailed(false)
    setRetryAttempt(attempt => attempt + 1)
  }
  return failed ? <div className="live-manga-error" role="alert">
    <p>{originalUrl ? '这张漫画原图未能加载，请重试，或打开原图查看。' : '这张漫画原图暂时无法显示，请重新加载页面。'}</p>
    <button type="button" onClick={retry}>重试加载</button>
  </div> : <a className="live-manga-page-link" href={originalUrl} target="_blank" rel="noopener noreferrer"
    aria-label={`打开${page.label || `第 ${index + 1} 张`}原图（新标签页）`}>
    <img className="live-manga-image" key={imageUrl} src={imageUrl} alt={page.alt}
      width={page.width} height={page.height} loading={eager ? 'eager' : 'lazy'} decoding="async"
      fetchPriority={eager ? 'high' : 'auto'} onLoad={() => setLoaded(true)}
      onError={() => { setLoaded(false); setFailed(true) }} />
  </a>
}

export function MangaReader({ pages, index, originalUrl, nextUrl, eager, onSelect, children }: {
  pages: readonly ReaderPage[]; index: number; originalUrl?: string; nextUrl?: string; eager?: boolean
  onSelect: (index: number) => void; children?: ReactNode
}) {
  const page = pages[index]
  return <div className="live-manga-reader">
    {children}
    {page ? <>
      <div className="live-manga-controls">
        <label className="live-manga-page-select">
          <span>跳转到</span>
          <select aria-label="选择漫画页" value={page.id}
            onChange={event => onSelect(pages.findIndex(item => item.id === event.target.value))}>
            {pages.map((item, pageIndex) => <option key={item.id} value={item.id}>
              {pageIndex + 1} / {pages.length}{item.label ? ' · ' + item.label : ''}
            </option>)}
          </select>
        </label>
      </div>
      <div className="live-manga-page-heading">
        <p className="live-manga-status" role="status" aria-live="polite" aria-atomic="true">
          第 {index + 1} / {pages.length} 张{page.label ? ' · ' + page.label : ''}
        </p>
        {originalUrl ? <a className="live-manga-original" href={originalUrl} target="_blank" rel="noopener noreferrer">打开原图</a> : null}
      </div>
      <div className="live-manga-navigation" role="group" aria-label="漫画翻页">
        <button className="live-manga-prev" type="button" aria-label="上一页"
          disabled={index === 0} onClick={() => onSelect(index - 1)}>
          <span className="live-manga-turn-arrow" aria-hidden="true">‹</span>
          <span className="live-manga-turn-label">上一页</span>
        </button>
        <figure className="live-manga-page">
          <PageImage key={originalUrl ?? page.id} page={page} index={index} originalUrl={originalUrl} nextUrl={nextUrl} eager={eager} />
        </figure>
        <button className="live-manga-next" type="button" aria-label="下一页"
          disabled={index === pages.length - 1} onClick={() => onSelect(index + 1)}>
          <span className="live-manga-turn-arrow" aria-hidden="true">›</span>
          <span className="live-manga-turn-label">下一页</span>
        </button>
      </div>
    </> : <p className="live-manga-empty">暂时没有可显示的漫画原图。</p>}
  </div>
}
