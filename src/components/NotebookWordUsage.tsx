import { Fragment } from 'react'
import type { NotebookEntry } from '../lib/notebook'
import { notebookWordUsageParts } from '../lib/notebookWordUsage'

export function NotebookWordUsage({ entry, notes }: { entry: NotebookEntry; notes: string }) {
  return <p>{notebookWordUsageParts(entry, notes).map((part, index) =>
    part.bold ? <strong key={index}>{part.text}</strong> : <Fragment key={index}>{part.text}</Fragment>)}</p>
}
