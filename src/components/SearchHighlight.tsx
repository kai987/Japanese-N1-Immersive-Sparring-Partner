import { Fragment, memo } from 'react'
import { getSearchRanges, type SearchRange } from '../lib/searchHighlight'

export const SearchHighlight = memo(function SearchHighlight({ text, query = '', className = 'search-hit', ranges = getSearchRanges(text, query) }: { text: string; query?: string; className?: string; ranges?: readonly SearchRange[] }) {
  let cursor = 0
  return <>{ranges.map(range => {
    const before = text.slice(cursor, range.start)
    cursor = range.end
    return <Fragment key={`${range.start}-${range.end}`}>{before}<mark className={className}>{text.slice(range.start, range.end)}</mark></Fragment>
  })}{text.slice(cursor)}</>
})
