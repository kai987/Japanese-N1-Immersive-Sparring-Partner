import { useState, type ReactNode } from 'react'
import type { NotebookEntry } from '../lib/notebook'
import type { NotebookSentenceAnalysis as Analysis } from '../lib/notebookSentenceAnalysis'

function AnalysisTable({ headers, rows, label }: {
  headers: readonly string[]; rows: readonly (readonly string[])[]; label: string
}) {
  return <table className="notebook-analysis-table" aria-label={label}>
    <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column} lang={column === 0 ? 'ja' : undefined}>{cell}</td>)}</tr>)}</tbody>
  </table>
}

const sectionTitles = {
  translation: '1. 全文翻译',
  vocabulary: '2. 词汇解析',
  grammar: '3. 语法解析',
  structure: '4. 长句结构拆解',
  formal: '5. 更正式的日语表达',
} as const
type AnalysisSectionId = keyof typeof sectionTitles
const sectionIds = Object.keys(sectionTitles) as AnalysisSectionId[]

function AnalysisSection({ entryId, name, expanded, onToggle, children }: {
  entryId: string; name: AnalysisSectionId; expanded: boolean; onToggle: () => void; children: ReactNode
}) {
  const contentId = entryId + '-analysis-' + name
  return <section data-analysis-section={name}>
    <h4><button className="notebook-analysis-toggle" type="button" aria-expanded={expanded}
      aria-controls={contentId} onClick={onToggle}>
      <span>{sectionTitles[name]}</span><span className="notebook-analysis-chevron" aria-hidden="true" />
    </button></h4>
    <div className="notebook-analysis-content" id={contentId} hidden={!expanded}>{children}</div>
  </section>
}

export function NotebookSentenceAnalysis({ entry, analysis }: { entry: NotebookEntry; analysis: Analysis }) {
  // Translation remains visible on first visit; all five sections can be
  // collapsed independently. Disclosure state is intentionally UI-only.
  const [expanded, setExpanded] = useState<ReadonlySet<AnalysisSectionId>>(() => new Set<AnalysisSectionId>(['translation']))
  const toggle = (name: AnalysisSectionId) => setExpanded(previous => {
    const next = new Set(previous)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    return next
  })
  const allExpanded = sectionIds.every(name => expanded.has(name))
  const section = (name: AnalysisSectionId, children: ReactNode) =>
    <AnalysisSection entryId={entry.id} name={name} expanded={expanded.has(name)} onToggle={() => toggle(name)}>{children}</AnalysisSection>

  return <div className="notebook-sentence-analysis" aria-label="句子精读解析">
    <div className="notebook-analysis-toolbar">
      <span>精读解析 · {expanded.size} / 5 已展开</span>
      <button className="notebook-secondary notebook-analysis-all" type="button"
        onClick={() => setExpanded(allExpanded ? new Set<AnalysisSectionId>() : new Set(sectionIds))}>
        {allExpanded ? '全部折叠' : '全部展开'}
      </button>
    </div>
    {section('translation', <>
      <p>{entry.meaning || '尚未填写中文译文。'}</p>
    </>)}
    {section('vocabulary', <>
      <AnalysisTable label="词汇解析" headers={['词汇', '读音', '含义']}
        rows={analysis.vocabulary.map(item => [item.word, item.reading, item.meaning])} />
    </>)}
    {section('grammar', <>
      {analysis.grammar.map((item, index) => <div className="notebook-grammar-block" key={item.title}>
        <h5>{index + 1}. {item.title}</h5>
        <div className="notebook-analysis-quote"><strong lang="ja">{item.excerpt}</strong><p>{item.translation}</p></div>
        <p>{item.explanation}</p>
        {item.comparison ? <AnalysisTable label={item.title + '：表达辨析'} headers={item.comparison.headers} rows={item.comparison.rows} /> : null}
        <div className="notebook-analysis-examples">
          <span className="detail-label">例句</span>
          {item.examples.map(example => <div className="notebook-analysis-example" key={example.japanese}>
            <p lang="ja">{example.japanese}</p><p>{example.chinese}</p>
          </div>)}
        </div>
        {item.extension ? <p className="notebook-analysis-extension"><strong>补充：</strong>{item.extension}</p> : null}
      </div>)}
    </>)}
    {section('structure', <>
      <dl className="notebook-analysis-structure">
        {analysis.structure.map((part, index) => <div key={index}>
          <dt lang="ja">{part.japanese}</dt><dd><p>{part.chinese}</p><p>{part.role}</p></dd>
        </div>)}
      </dl>
    </>)}
    {section('formal', <>
      <p>{analysis.formal.context}</p>
      <div className="notebook-analysis-quote"><p lang="ja">{analysis.formal.japanese}</p><p>{analysis.formal.chinese}</p></div>
      <p className="notebook-analysis-extension"><strong>语感与适用场合：</strong>{analysis.register}</p>
    </>)}
  </div>
}
