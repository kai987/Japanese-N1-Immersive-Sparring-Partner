import {useEffect,useRef,useState,type FormEvent,type RefObject} from 'react'
import {dictionaryLink} from '../vendor/jlpt-vocab/client.mjs'
import type {Candidate,Entry,Pair,Snapshot} from '../vendor/jlpt-vocab/client.mjs'
import {candidateDetail,clearDictionarySnapshot,compatibleSenses,dictionarySnapshot,noteLines,queryAllowed,selectedWord} from '../lib/sharedDictionary'
import {reviewAddLink,reviewHomeLink} from '../vendor/jlpt-vocab/handoff.mjs'
import type {Reference} from '../vendor/jlpt-vocab/handoff.mjs'
import '../shared-dictionary.css'

type Query={word:string;reading:string;prefix:boolean}
type View={kind:'loading'}|{kind:'error'}|{kind:'candidates';snapshot:Snapshot;items:Candidate[];prefix:boolean}|{kind:'detail';snapshot:Snapshot;entry:Entry;pair:Pair;reference:Reference}|{kind:'missing'}
function DictionaryResults({query}:{query:Query}){
 const [view,setView]=useState<View>({kind:'loading'})
 const [attempt,setAttempt]=useState(0),token=useRef(0)
 async function select(s:Snapshot,c:Candidate,pair:Pair,n:number){
  try{const entry=await candidateDetail(s,c,pair);const reference=await s.makeReference(c.id,pair.form,pair.reading);if(n===token.current)setView({kind:'detail',snapshot:s,entry,pair,reference})}
  catch{if(n===token.current){clearDictionarySnapshot();setView({kind:'error'})}}
 }
 useEffect(()=>{
  const n=++token.current;setView({kind:'loading'})
  void dictionarySnapshot().then(async s=>{
   const items=query.prefix?await s.search(query,20):(await s.lookup(query)).candidates
   if(n!==token.current)return
   if(!items.length){setView({kind:'missing'});return}
   if(!query.prefix&&items.length===1&&items[0].pairs.length===1)await select(s,items[0],items[0].pairs[0],n)
   else setView({kind:'candidates',snapshot:s,items,prefix:query.prefix})
  }).catch(()=>{if(n===token.current){clearDictionarySnapshot();setView({kind:'error'})}})
  return()=>{++token.current}
 },[query.word,query.reading,query.prefix,attempt])
 const retry=()=>{clearDictionarySnapshot();setAttempt(v=>v+1)}
 if(view.kind==='loading')return <p role="status">正在查询共通词库…</p>
 if(view.kind==='error')return <div role="status"><p>词库暂时不可用，教材与学习记录不受影响。</p><button type="button" onClick={retry}>重试</button></div>
 if(view.kind==='missing')return <p role="status">没有找到{query.prefix?'匹配':'完全一致'}的词条。请尝试词汇原形或核对读音；不自动改写教材。</p>
 if(view.kind==='candidates'){
  const all=view.items.flatMap(c=>c.pairs.map(pair=>({c,pair})))
  return <div><p>{view.prefix?'词典搜索候选（最多20个词条）':'存在多个候选，请根据语境选择。'}</p>
   {all.slice(0,30).map(({c,pair})=><button type="button" className="dictionary-candidate" key={JSON.stringify([c.id,pair.form,pair.reading])} onClick={()=>{const n=++token.current;setView({kind:'loading'});void select(view.snapshot,c,pair,n)}}>{pair.form}（{pair.reading}） <small>#{c.id}{c.level?' · '+c.level:''}</small></button>)}
   {all.length>30&&<p className="dictionary-muted">仅显示前30组表记读音，更多请在完整词库查询。</p>}
  </div>
 }
 const {entry:e,pair,snapshot:s}=view
 const senses=compatibleSenses(e,pair)
 return <div className="dictionary-entry" data-dictionary-entry={e.id}>
  <div className="dictionary-entry-head"><strong lang="ja">{pair.form}（{pair.reading}）</strong><small>JMdict #{e.id} · {s.metadata.created}</small></div>
  {!!e.levels?.length&&<p className="dictionary-muted">社区参考等级（非官方）：{e.levels.map(l=>l.level).join(' / ')}</p>}
  {!senses.length&&<p>该表记与读音的义项限制需要人工核对。</p>}
  {senses.slice(0,10).map(sense=><section className="dictionary-sense" key={sense.id}>
   <small>义项 {sense.id} · {sense.pos.join(' / ')}</small>
   {e.translations?.filter(t=>t.master_sense===sense.id).map((t,i)=><p key={i}><strong>{t.glosses.map(g=>g.text).join('；')}</strong><small> · 中文源译文未审校</small></p>)}
   <p>{sense.glosses.map(g=>g.lang+': '+g.text).join('；')}</p>
   {sense.restrictions.length>0&&<small>限定：{sense.restrictions.map(r=>r.value).join(' / ')}</small>}
   {e.examples?.filter(x=>x.sense===sense.id).slice(0,2).map((x,i)=><div className="dictionary-example" key={i}><p lang="ja">{x.ja}</p><p>{x.en}</p><small>{x.source_type}: {x.source_id}</small></div>)}
  </section>)}
  {senses.length>10&&<p className="dictionary-muted">显示前10个适用义项。</p>}
  {!!e.notes?.length&&<details><summary>词汇辨析与搭配（词条级补充）</summary>{e.notes.slice(0,12).map((n,i)=><section key={i}><small>{n.source_table} · 源资料未审校</small>{noteLines(n.data).slice(0,16).map((line,j)=><p key={j}>{line}</p>)}</section>)}</details>}
  <p className="dictionary-muted">JMdict / Tomoshi / Tanaka・Tatoeba · CC BY-SA / CC BY。词典信息与教材语境释义独立。</p>
  <a href={dictionaryLink({entryId:e.id})} target="_blank" rel="noopener noreferrer">打开完整词汇数据库</a>
  <p><a data-review-handoff href={reviewAddLink(view.reference,'n1')} target="_blank" rel="noopener noreferrer">加入统一复习（确认）</a> · <a data-review-home href={reviewHomeLink()} target="_blank" rel="noopener noreferrer">打开统一复习</a></p>
 </div>
}
export function DictionaryLookup({word,reading='',prefix=false,label='共通辞書で確認'}:{word:string;reading?:string;prefix?:boolean;label?:string}){
 const [open,setOpen]=useState(false)
 useEffect(()=>{setOpen(false)},[word,reading,prefix])
 if(!queryAllowed(word))return null
 return <div className="shared-dictionary" data-shared-dictionary data-word={word} data-reading={reading}>
  <button className="dictionary-toggle" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'关闭词库补充':label}</button>
  {open&&<DictionaryResults key={JSON.stringify([word,reading,prefix])} query={{word,reading,prefix}}/>}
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
