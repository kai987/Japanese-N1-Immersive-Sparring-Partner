import { useEffect, useRef, useSyncExternalStore } from 'react'
import { mangaBooks } from '../data/manga-library'
import { MangaReader } from './MangaReader'
import '../manga-library.css'

const images = import.meta.glob<string>('../assets/manga-library/*/*.webp', {
  eager: true, query: '?url', import: 'default',
})
const imageUrl = (book: string, image: string) => images[`../assets/manga-library/${book}/${image}.webp`]
const bookLink = (id: string, number = 1) => `#manga/${id}/${number}`
const readHash = () => window.location.hash
function subscribe(notify: () => void) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

export default function MangaLibrary() {
  const hash = useSyncExternalStore(subscribe, readHash)
  const match = /^#manga\/([a-z-]+)(?:\/([1-9]\d*))?$/.exec(hash)
  const book = mangaBooks.find(item => item.id === match?.[1])
  const index = Number(match?.[2] ?? 1) - 1
  const page = book?.pages[index]
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (book) {
      heading.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [book])

  if (book && page) return <section className="manga-library manga-story">
    <a className="manga-back" href="#manga"><span aria-hidden="true">←</span> 返回漫画目录</a>
    <header className="manga-story-header">
      <h1 ref={heading} tabIndex={-1} lang="ja">{book.title}</h1>
      <p lang="ja">{book.edition}</p>
    </header>
    <MangaReader pages={book.pages} index={index} originalUrl={imageUrl(book.id, page.id)}
      onSelect={next => window.location.replace(bookLink(book.id, next + 1))} />
  </section>

  return <section className="manga-library" aria-labelledby="manga-shelf-title">
    <header className="manga-shelf-header">
      <h1 id="manga-shelf-title">漫画专栏</h1>
      <p>{mangaBooks.length} 篇日文短篇 · 双页从右向左阅读</p>
    </header>
    {hash.startsWith('#manga/') && <p role="status">这条链接对应的作品或页码不存在，请从目录选择。</p>}
    <ul className="manga-shelf">{mangaBooks.map(item => <li key={item.id}>
      <a className="manga-book" href={bookLink(item.id)} aria-labelledby={'title-' + item.id}>
        <div className="manga-cover"><img src={imageUrl(item.id, 'cover')} alt="" decoding="async" /></div>
        <div className="manga-book-info">
          <h2 id={'title-' + item.id} lang="ja">{item.title}</h2>
          <p lang="ja">{item.edition}</p>
          <span>{item.pages.length} 张{item.pages.every(page => page.width > page.height) ? '双页图' : '漫画图'}</span>
        </div>
      </a>
    </li>)}</ul>
  </section>
}
