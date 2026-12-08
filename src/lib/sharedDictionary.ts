import {createVocabularyClient,referenceKey,normalize} from '../vendor/jlpt-vocab/client.mjs'
import type {Snapshot,Candidate,Entry,Pair} from '../vendor/jlpt-vocab/client.mjs'
const client=createVocabularyClient()
let active:Promise<Snapshot>|undefined
export function clearDictionarySnapshot(){active=undefined}
export function dictionarySnapshot(){
 return active??=client.openSnapshot().catch(e=>{active=undefined;throw e})
}
export async function candidateDetail(s:Snapshot,c:Pick<Candidate,'id'>,p:Pair):Promise<Entry>{
 const entry=await s.getEntry(c.id,{japanese:true,learning:true})
 if(!entry||!entry.pairs.some(x=>referenceKey(c.id,x.form,x.reading)===referenceKey(c.id,p.form,p.reading)))throw Error('辞書の語彙IDと表記・読みが一致しません')
 return entry
}
export function compatibleSenses(entry:Entry,pair:Pair){
 return entry.senses.filter(s=>['stagk','stagr'].every(type=>{
  const allowed=s.restrictions.filter(r=>r.type===type)
  return !allowed.length||allowed.some(r=>r.value===(type==='stagk'?pair.form:pair.reading))
 }))
}
export function queryAllowed(word:string){const key=normalize(word);return key.length>0&&key.length<=100}
export function selectedWord(selection:Selection|null,root:HTMLElement|null){
 if(!selection||!root||!selection.rangeCount||selection.isCollapsed||!root.contains(selection.anchorNode)||!root.contains(selection.focusNode))return ''
 const word=selection.toString().trim()
 return queryAllowed(word)?word:''
}
export function noteLines(value:unknown):string[]{
 if(!value||typeof value!=='object')return []
 if(Array.isArray(value))return value.flatMap(noteLines)
 const r=value as Record<string,unknown>,out:string[]=[]
 for(const key of ['summary','common','recommend','pitfall','note','vi_display','vi_example','vt_display','vt_example','collocation'])if(typeof r[key]==='string'&&r[key])out.push(r[key] as string)
 for(const key of ['items','forms'])if(Array.isArray(r[key]))for(const item of r[key] as unknown[]){
  if(!item||typeof item!=='object')continue
  const i=item as Record<string,unknown>,head=[i.word??i.ja??i.form,i.reading].filter(x=>typeof x==='string').join(' · ')
  if(head)out.push(head)
  out.push(...noteLines(i))
 }
 return out
}
