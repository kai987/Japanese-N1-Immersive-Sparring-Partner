import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react'
import {dictionaryLink} from '../vendor/jlpt-vocab/client.mjs'
import type {Candidate,Entry,JapaneseDefinition,JapaneseLearningNote,Pair,Snapshot} from '../vendor/jlpt-vocab/client.mjs'
import {candidateDetail,clearDictionarySnapshot,dictionarySnapshot,noteLines,queryAllowed,selectedWord} from '../lib/sharedDictionary'
import {reviewAddLink,reviewHomeLink} from '../vendor/jlpt-vocab/handoff.mjs'
import type {Reference} from '../vendor/jlpt-vocab/handoff.mjs'
import type {LookupContext,LexicalCandidate,ContextReview,Extension} from '../vendor/jlpt-vocab/lexical.mjs'
import {dictionarySenseGroups,japaneseReferences,readDictionaryLanguage,saveDictionaryLanguage,type DefinitionLanguage,type SensePresentation} from '../lib/dictionaryPresentation'
import '../shared-dictionary.css'

type Query={word:string;reading:string;prefix:boolean;context?:LookupContext}
type View={kind:'loading'}|{kind:'error'}|{kind:'module-error'}|{kind:'candidates';snapshot:Snapshot;items:Candidate[];prefix:boolean;reviewed?:ContextReview}|{kind:'related';snapshot:Snapshot;items:LexicalCandidate[]}|{kind:'extension';extension:Extension}|{kind:'detail';snapshot:Snapshot;entry:Entry;pair:Pair;reference:Reference;association?:LexicalCandidate;reviewed?:ContextReview}|{kind:'missing'}
function ExtensionDetail({value}:{value:Extension}){
 return <div className="dictionary-entry" data-lexical-extension={value.id}>
  <div className="dictionary-entry-head"><strong>{value.word}（{value.reading}）</strong><small>{value.id}</small></div>
  <p>{value.verified?'独立扩展表达（不是 JMdict 整词匹配）':'组件证据有变化，待复核'}</p>
  <p>{value.note}</p>{value.lemmaReading!==value.reading&&<p>完整原形读音候选：{value.lemmaReading}</p>}
  {value.components.map(c=><p key={JSON.stringify([c.form,c.reading])}>{c.form}（{c.reading}） · {c.verified?'JMdict':'待复核'} {c.candidates.map(x=><a key={x.id+':'+x.form+':'+x.reading} href={dictionaryLink({entryId:x.id})} target="_blank" rel="noopener noreferrer">#{x.id} </a>)}</p>)}
  {value.excludedIds.length>0&&<p>同音异义，不得合并：{value.excludedIds.map(id=>'#'+id).join(' / ')}</p>}
  <p className="dictionary-muted">保留原教材释义与记录，不将整个表达自动添加为组成词汇的复习卡片。</p>
 </div>
}
class LexicalModuleLoadError extends Error {}

function JapaneseDefinitionText({definition:d,entry,allExamples=false}:{definition:JapaneseDefinition;entry:Entry;allExamples?:boolean}){
 const source=entry.japaneseSources?.find(s=>s.id===d.source)
 const kind=d.status==='reference'?'来源参考 · 未对齐义项':d.status==='candidate'?'候选关联 · 待确认义项':d.status==='supplement'?(d.method==='ai_assisted'?'AI 辅助补充':'学习补充'):'人工审校释义'
 return <div className="dictionary-japanese" data-japanese-definition={d.key}>
  <p lang="ja">{d.text}</p>
  <small>{kind} · {d.reviewStatus==='reviewed'?`已审校：${d.reviewer} · ${d.reviewDate}`:'未审校'} · {source?<a href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a>:d.source} · {d.sourceEntry} / {d.sourceSense}</small>
  {(allExamples?d.examples:d.examples.slice(0,2)).map((example,i)=><p className="dictionary-source-example" lang="ja" key={i}>{d.status==='supplement'?'补充例句：':'来源例句：'}{example}</p>)}
 </div>
}

function SenseDefinition({entry,value,language,learningNotes}:{entry:Entry;value:SensePresentation;language:DefinitionLanguage;learningNotes:JapaneseLearningNote[]}){
 if(value.language==='ja')return <div data-definition-language="ja"><small>日本語</small>{value.definitions.map(d=><JapaneseDefinitionText key={d.key} definition={d} entry={entry} allExamples={learningNotes.some(note=>note.definitionKey===d.key)}/>)}</div>
 const fallback=language==='ja'?'暂无对齐的日语释义，显示':language==='zh'?'暂无中文释义，显示':''
 if(value.language==='zh')return <div data-definition-language="zh"><small>{language==='ja'?fallback:''}中文 · 源译文未审校</small><p><strong>{value.texts.join('；')}</strong></p></div>
 if(value.language==='en'||value.language==='original')return <div data-definition-language={value.language}><small>{fallback}{value.language==='en'?'English（原文）':'原文'}</small><p>{value.glosses.map(g=>g.lang+': '+g.text).join('；')}</p></div>
 return <p className="dictionary-muted">暂无可显示的释义，以下保留来源例句。</p>
}

function JapaneseLearningText({note,entry,language}:{note:JapaneseLearningNote;entry:Entry;language:DefinitionLanguage}){
 const source=entry.japaneseSources?.find(s=>s.id==='jmdict_ja_supplement')
 return <div className="dictionary-learning" data-japanese-learning={note.definitionKey} lang="zh-CN">
  <strong>中文学习说明</strong>
  <p>{note.explanationZh}</p>
  <small>项目原创学习补充 · AI 辅助 · 未审校{source&&<> · <a href={source.url} target="_blank" rel="noopener noreferrer">项目来源</a> · <a href={source.licenseUrl} target="_blank" rel="noopener noreferrer">{source.license}</a></>}</small>
  {note.exampleTranslations.map((example,i)=><div className="dictionary-learning-example" key={i}>
   {language==='zh'&&<p lang="ja">{example.ja}</p>}
   <p><small>例句中文：</small>{example.zh}</p>
  </div>)}
  <details className="dictionary-learning-usage"><summary>用法、搭配与辨析</summary>
   <p>{note.usageZh}</p>
   <ul>{note.collocations.map((collocation,i)=><li key={i}><span lang="ja">{collocation.ja}</span> — {collocation.zh}</li>)}</ul>
   <p>{note.distinctionZh}</p>
  </details>
 </div>
}

function JapaneseReferenceGroup({entry,status,rows}:{entry:Entry;status:'reference'|'candidate';rows:JapaneseDefinition[]}){
 const [expanded,setExpanded]=useState(false)
 if(!rows.length)return null
 return <details className="dictionary-source-references" data-japanese-references={status} data-source-count={rows.length}>
  <summary>{status==='reference'?'日语来源参考（未对齐义项）':'日语来源候选（待确认义项）'} · {rows.length} 条</summary>
  {(expanded?rows:rows.slice(0,12)).map(d=><JapaneseDefinitionText key={d.key} definition={d} entry={entry}/>)}
  {rows.length>12&&<button type="button" data-source-toggle={status} aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?'收起来源资料':`显示其余 ${rows.length-12} 条来源资料`}</button>}
 </details>
}

function DictionaryReading({entry,pair,language,supported}:{entry:Entry;pair:Pair;language:DefinitionLanguage;supported?:number[]}){
 const [expanded,setExpanded]=useState(false)
 const {readable,empty}=dictionarySenseGroups(entry,pair,language,supported)
 const references=language==='ja'?japaneseReferences(entry,pair,supported):[]
 const visible=expanded?readable:readable.slice(0,10)
 return <>
  {(['reference','candidate'] as const).map(status=><JapaneseReferenceGroup key={status} entry={entry} status={status} rows={references.filter(d=>d.status===status)}/>)}
  {!readable.length&&!empty.length&&<p>该表记与读音的义项限制需要人工核对。</p>}
  {!!readable.length&&<p className="dictionary-muted" data-readable-sense-count={readable.length}>显示 {visible.length} / {readable.length} 个可阅读义项</p>}
  {visible.map(({sense,presentation,examples,learningNotes})=><section className="dictionary-sense" data-sense-id={sense.id} key={sense.id}>
   <small>义项 {sense.id} · {sense.pos.join(' / ')}</small>
   {!(language==='zh'&&learningNotes.length&&presentation.language!=='zh')&&<SenseDefinition entry={entry} value={presentation} language={language} learningNotes={learningNotes}/>}
   {learningNotes.map(note=><JapaneseLearningText key={note.definitionKey} note={note} entry={entry} language={language}/>)}
   {sense.restrictions.length>0&&<small>限定：{sense.restrictions.map(r=>r.value).join(' / ')}</small>}
   {examples.slice(0,2).map((example,i)=><div className="dictionary-example" key={i}><p lang="ja">{example.ja}</p><p>{example.en}</p><small>{example.source_type}: {example.source_id}</small></div>)}
  </section>)}
  {readable.length>10&&<button type="button" data-sense-toggle aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>{expanded?'收起义项':`显示其余 ${readable.length-10} 个义项`}</button>}
  {!!empty.length&&<details className="dictionary-empty-senses" data-empty-sense-count={empty.length}>
   <summary>另有 {empty.length} 个义项暂无可显示内容</summary>
   <p>原义项编号：{empty.map(sense=>sense.id).join('、')}。当前资料未提供可显示的释义或例句。</p>
  </details>}
 </>
}

function DictionaryResults({query}:{query:Query}){
 const [view,setView]=useState<View>({kind:'loading'})
 const [language,setLanguage]=useState<DefinitionLanguage>(readDictionaryLanguage)
 const [attempt,setAttempt]=useState(0),token=useRef(0),contextKey=JSON.stringify(query.context??{})
 async function select(s:Snapshot,c:Pick<Candidate,'id'>,pair:Pair,n:number,association?:LexicalCandidate,reviewed?:ContextReview){
  try{const entry=await candidateDetail(s,c,pair);const reference=await s.makeReference(c.id,pair.form,pair.reading);if(n===token.current)setView({kind:'detail',snapshot:s,entry,pair,reference,association,reviewed})}
  catch{if(n===token.current){clearDictionarySnapshot();setView({kind:'error'})}}
 }
 useEffect(()=>{
  const n=++token.current;setView({kind:'loading'})
  // Prefix search needs only the base SDK. Load lexical evidence in parallel
  // with the snapshot on the first explicit exact lookup, never on startup.
  const lexical = query.prefix ? Promise.resolve(null) : import('../vendor/jlpt-vocab/lexical.mjs')
   .catch(() => { throw new LexicalModuleLoadError('词库关联模块加载失败') })
  void Promise.all([dictionarySnapshot(), lexical]).then(async ([s, engine])=>{
   if(n!==token.current)return
   if(query.prefix){const items=await s.search(query,20);if(n!==token.current)return;setView(items.length?{kind:'candidates',snapshot:s,items,prefix:true}:{kind:'missing'});return}
   if(!engine)throw new Error('Missing lexical engine for exact lookup')
   const resolved=await engine.resolveLexical(s,query,query.context)
   if(n!==token.current)return
   if(resolved.extension){setView({kind:'extension',extension:resolved.extension});return}
   if(resolved.candidates.length){
    if(resolved.candidates.length===1){const c=resolved.candidates[0];await select(s,c,c,n,c)}
    else setView({kind:'related',snapshot:s,items:resolved.candidates})
    return
   }
   const items=resolved.exact.candidates
   if(!items.length){setView({kind:'missing'});return}
   if(resolved.status==='exact'&&items.length===1&&items[0].pairs.length===1)await select(s,items[0],items[0].pairs[0],n)
   else setView({kind:'candidates',snapshot:s,items,prefix:false,reviewed:resolved.reviewed})
  }).catch(error=>{if(n===token.current){
   if(error instanceof LexicalModuleLoadError)setView({kind:'module-error'})
   else{clearDictionarySnapshot();setView({kind:'error'})}
  }})
  return()=>{++token.current}
 },[query.word,query.reading,query.prefix,contextKey,attempt])
 const retry=()=>{clearDictionarySnapshot();setAttempt(v=>v+1)}
 if(view.kind==='loading')return <p role="status">正在查询共通词库…</p>
 if(view.kind==='module-error')return <div role="status"><p>词库关联模块暂时无法加载，教材与已保存的学习记录不受影响。</p><button type="button" onClick={()=>window.location.reload()}>刷新页面后重新查词</button></div>
 if(view.kind==='error')return <div role="status"><p>词库暂时不可用，教材与学习记录不受影响。</p><button type="button" onClick={retry}>重试</button></div>
 if(view.kind==='missing')return <p role="status">没有找到{query.prefix?'匹配':'精确词条或有证据的关联候选'}。请尝试词汇原形或核对读音；不自动改写教材。</p>
 if(view.kind==='extension')return <ExtensionDetail value={view.extension}/>
 if(view.kind==='related')return <div><p>存在多个原形关联候选，请结合语境选择。</p>{view.items.slice(0,30).map(c=><button type="button" className="dictionary-candidate" key={JSON.stringify([c.id,c.form,c.reading])} onClick={()=>{const n=++token.current;setView({kind:'loading'});void select(view.snapshot,c,c,n,c)}}>{c.form}（{c.reading}） #{c.id} · {c.relation}</button>)}</div>
 if(view.kind==='candidates'){
  const reviewed=view.reviewed,all=view.items.flatMap(c=>c.pairs.map(pair=>({c,pair}))).sort((a,b)=>Number(b.c.id===reviewed?.selectedId)-Number(a.c.id===reviewed?.selectedId))
  return <div><p>{view.prefix?'词典搜索候选（最多20个词条）':'存在多个候选，请根据语境选择。'}</p>
   {reviewed&&<p data-context-review={reviewed.selectedId}>已审核教材语境候选：#{reviewed.selectedId} · {reviewed.reason}</p>}
   {all.slice(0,30).map(({c,pair})=>{const rec=c.id===reviewed?.selectedId&&reviewed.supportedPairs.some(x=>x.form===pair.form&&x.reading===pair.reading)?reviewed:undefined;return <button type="button" className="dictionary-candidate" key={JSON.stringify([c.id,pair.form,pair.reading])} onClick={()=>{const n=++token.current;setView({kind:'loading'});void select(view.snapshot,c,pair,n,undefined,rec)}}>{pair.form}（{pair.reading}） <small>#{c.id}{c.level?' · '+c.level:''}{rec?' · 语境候选':''}</small></button>})}
   {all.length>30&&<p className="dictionary-muted">仅显示前30组表记读音，更多请在完整词库查询。</p>}
  </div>
 }
 const {entry:e,pair,snapshot:s}=view
 const association=view.association,reviewed=view.reviewed,supported=association?.supportSenseIds??reviewed?.supportedPairs.find(p=>p.form===pair.form&&p.reading===pair.reading)?.supportSenseIds
 return <div className="dictionary-entry" data-dictionary-entry={e.id}>
  <div className="dictionary-entry-head"><strong lang="ja">{pair.form}（{pair.reading}）</strong><small>JMdict #{e.id} · {s.metadata.created}</small></div>
  {association&&<><p data-lexical-association={association.relation}>原形关联候选（不是精确匹配）</p>{association.readingEvidence&&<p>原教材读音：{association.readingEvidence.originalReading} · 原形读音：{association.readingEvidence.lemmaReading} · JMdict：{association.readingEvidence.dictionaryReading}</p>}</>}
  {reviewed&&<p data-context-review={reviewed.selectedId}>已审核教材语境候选：{reviewed.reason}</p>}
  {!!e.levels?.length&&<p className="dictionary-muted">社区参考等级（非官方）：{e.levels.map(l=>l.level).join(' / ')}</p>}
  <div className="dictionary-language" role="group" aria-label="释义语言">{([['ja','日本語'],['zh','中文'],['en','English / 原文']] as const).map(([value,label])=><button type="button" key={value} aria-pressed={language===value} onClick={()=>{setLanguage(value);saveDictionaryLanguage(value)}}>{label}</button>)}</div>
  {language==='ja'&&e.japaneseStatus!=='available'&&<div data-japanese-status={e.japaneseStatus}><p className="dictionary-muted">{e.japaneseStatus==='error'?'日语资料暂时加载失败':e.japaneseStatus==='unsupported'?'当前词库版本暂不提供日语释义':'尚未收录日语释义'}，显示可用的中文或原文。</p>{e.japaneseStatus==='error'&&<button type="button" onClick={retry}>重试日语资料</button>}</div>}
  {language!=='en'&&e.japaneseLearningStatus==='error'&&<div data-japanese-learning-status="error" role="status"><p className="dictionary-muted">中文学习补充暂时加载失败，已加载的词典释义仍可阅读。</p><button type="button" onClick={retry}>重试学习补充</button></div>}
   <DictionaryReading key={JSON.stringify([e.id,pair,language,supported])} entry={e} pair={pair} language={language} supported={supported}/>
  {!!e.japaneseSources?.length&&<details className="dictionary-source-credits"><summary>日语资料来源与许可</summary>{e.japaneseSources.map(source=><section key={source.id}><p><a href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a> · {source.version} · <a href={source.licenseUrl} target="_blank" rel="noopener noreferrer">{source.license}</a></p><p>{source.attribution}</p><p>{source.modifications}</p><details><summary>许可原文</summary><p className="dictionary-license">{source.licenseText}</p></details></section>)}</details>}
  {!!e.notes?.length&&<details><summary>词汇辨析与搭配（词条级补充）</summary>{e.notes.slice(0,12).map((n,i)=><section key={i}><small>{n.source_table} · 源资料未审校</small>{noteLines(n.data).slice(0,16).map((line,j)=><p key={j}>{line}</p>)}</section>)}</details>}
  <p className="dictionary-muted">JMdict / Tomoshi / Tanaka・Tatoeba · CC BY-SA / CC BY。词典信息与教材语境释义独立。</p>
  <a href={dictionaryLink({entryId:e.id})} target="_blank" rel="noopener noreferrer">打开完整词汇数据库</a>
  <p><a data-review-handoff href={reviewAddLink(view.reference,'n1')} target="_blank" rel="noopener noreferrer">{association?'加入原形统一复习（确认）':'加入统一复习（确认）'}</a> · <a data-review-home href={reviewHomeLink()} target="_blank" rel="noopener noreferrer">打开统一复习</a></p>
 </div>
}
export function DictionaryLookup({word,reading='',prefix=false,label='共通辞書で確認',context}:{word:string;reading?:string;prefix?:boolean;label?:string;context?:LookupContext}){
 const [open,setOpen]=useState(false),contextKey=JSON.stringify(context??{})
 useEffect(()=>{setOpen(false)},[word,reading,prefix,contextKey])
 if(!queryAllowed(word))return null
 return <div className="shared-dictionary" data-shared-dictionary data-word={word} data-reading={reading}>
  <button className="dictionary-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'关闭词库补充':label}</button>
  {open&&<DictionaryResults key={JSON.stringify([word,reading,prefix,contextKey])} query={{word,reading,prefix,context}}/>}
 </div>
}
export function DictionaryQuery({selectionRoot}:{selectionRoot?:RefObject<HTMLElement|null>}){
 const [word,setWord]=useState(''),[reading,setReading]=useState(''),[query,setQuery]=useState<Query>(),[notice,setNotice]=useState(''),[expanded,setExpanded]=useState(false)
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!queryAllowed(word)){setNotice('请输入100字以内的词汇或原形');return}
  setNotice('');setQuery({word:word.trim(),reading:reading.trim(),prefix:false})
 }
 function fromSelection(){
  const selected=selectedWord(window.getSelection(),selectionRoot?.current??null)
  if(!selected){setNotice('请先选中正文中的一个词汇（最多100字）');return}
  setExpanded(true);setWord(selected);setReading('');setNotice('');setQuery({word:selected,reading:'',prefix:false})
 }
 return <div className="shared-dictionary dictionary-query" data-dictionary-query>
  <div className="dictionary-query-head"><strong>共通辞書 · 词汇查找</strong><button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'收起手动查词':'展开手动查词'}</button>{selectionRoot&&<button type="button" onMouseDown={e=>e.preventDefault()} onClick={fromSelection}>查找选中的正文词汇</button>}</div>
  {notice&&<p role="status">{notice}</p>}
  {expanded&&<><form onSubmit={submit}><label>词汇原形<input value={word} maxLength={100} onChange={e=>setWord(e.target.value)} placeholder="例：踏ん張る"/></label><label>词库读音（可选）<input value={reading} maxLength={100} onChange={e=>setReading(e.target.value)} placeholder="ふんばる"/></label><button type="submit">查词</button></form>
  <p className="dictionary-muted">只在主动查词时读取公开词库分片；不会上传正文、记事本或学习记录。</p>
  {query&&<DictionaryResults key={JSON.stringify(query)} query={query}/>}</>}
 </div>
}
