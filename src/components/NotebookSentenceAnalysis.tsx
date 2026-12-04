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

export function NotebookSentenceAnalysis({ entry, analysis }: { entry: NotebookEntry; analysis: Analysis }) {
  return <div className="notebook-sentence-analysis" aria-label="句子精读解析">
    <section data-analysis-section="translation">
      <h4>1. 全文翻译</h4>
      <p>{entry.meaning || '尚未填写中文译文。'}</p>
    </section>
    <section data-analysis-section="vocabulary">
      <h4>2. 词汇解析</h4>
      <AnalysisTable label="词汇解析" headers={['词汇', '读音', '含义']}
        rows={analysis.vocabulary.map(item => [item.word, item.reading, item.meaning])} />
    </section>
    <section data-analysis-section="grammar">
      <h4>3. 语法解析</h4>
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
    </section>
    <section data-analysis-section="structure">
      <h4>4. 长句结构拆解</h4>
      <dl className="notebook-analysis-structure">
        {analysis.structure.map((part, index) => <div key={index}>
          <dt lang="ja">{part.japanese}</dt><dd><p>{part.chinese}</p><p>{part.role}</p></dd>
        </div>)}
      </dl>
    </section>
    <section data-analysis-section="formal">
      <h4>5. 更正式的日语表达</h4>
      <p>{analysis.formal.context}</p>
      <div className="notebook-analysis-quote"><p lang="ja">{analysis.formal.japanese}</p><p>{analysis.formal.chinese}</p></div>
      <p className="notebook-analysis-extension"><strong>语感与适用场合：</strong>{analysis.register}</p>
    </section>
  </div>
}
