import { useEffect, useState } from 'react'
import type { LiveMangaGallery as MangaGallery } from '../data/live-manga'
import { MangaReader } from './MangaReader'

// Resolve URLs only in the browser component: the shared metadata is also
// imported by Node validation and audio collection, which must not load JPEGs.
const imageUrls = import.meta.glob<string>('../assets/live-manga/**/*.{jpg,webp}', {
  eager: true, query: '?url', import: 'default',
})

function bookmarkedPage(unitId: string, gallery: MangaGallery) {
  const params = new URLSearchParams(window.location.search)
  if (params.get('live-unit') !== unitId) return
  return gallery.pages.find(page => params.get('manga-page') === gallery.id + '/' + page.id)
}

export function LiveMangaGallery({ unitId, gallery, showTitle = false }: { unitId: string; gallery: MangaGallery; showTitle?: boolean }) {
  const [open, setOpen] = useState(() => !!bookmarkedPage(unitId, gallery))
  const [selectedId, setSelectedId] = useState(() => bookmarkedPage(unitId, gallery)?.id ?? gallery.pages[0]?.id ?? '')
  const index = Math.max(0, gallery.pages.findIndex(page => page.id === selectedId))
  const page = gallery.pages[index]
  const originalUrl = page ? imageUrls[`../assets/live-manga/${page.file}`] : undefined
  function bookmark(pageId: string | null) {
    const url = new URL(window.location.href)
    if (pageId) {
      url.searchParams.set('live-unit', unitId)
      url.searchParams.set('manga-page', gallery.id + '/' + pageId)
    } else if (url.searchParams.get('manga-page')?.startsWith(gallery.id + '/')) {
      url.searchParams.delete('manga-page')
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }

  useEffect(() => {
    const restore = () => {
      const page = bookmarkedPage(unitId, gallery)
      setOpen(!!page)
      setSelectedId(page?.id ?? gallery.pages[0]?.id ?? '')
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [unitId, gallery])
  const choosePage = (nextIndex: number) => {
    const next = gallery.pages[nextIndex]
    if (!next) return
    bookmark(next.id)
    setSelectedId(next.id)
  }
  return <details className="live-manga-gallery" data-manga-gallery={gallery.id} open={open}
    onToggle={event => {
      const expanded = event.currentTarget.open
      if (expanded === open) return
      setOpen(expanded)
      bookmark(expanded ? selectedId : null)
    }}>
    <summary>漫画原图 · {showTitle ? <><span lang="ja">{gallery.title}</span> · </> : null}{gallery.pages.length} 张</summary>
    {open && <MangaReader pages={gallery.pages} index={index} originalUrl={originalUrl} onSelect={choosePage}>
      <header className="live-manga-heading">
        <h3 lang="ja">{gallery.title}</h3>
        <p>{gallery.description}</p>
      </header>
    </MangaReader>}
  </details>
}
