import type {Entry,JapaneseDefinition,Pair} from '../vendor/jlpt-vocab/client.mjs'

export type DefinitionLanguage='ja'|'zh'|'en'
type Sense=Entry['senses'][number]
export type SensePresentation={language:'ja';definitions:JapaneseDefinition[]}|{language:'zh';texts:string[]}|{language:'en'|'original';glosses:Sense['glosses']}|{language:'missing'}
const LANGUAGE_KEY='jlpt-dictionary-language-v1'
export function readDictionaryLanguage():DefinitionLanguage{
 try{const value=localStorage.getItem(LANGUAGE_KEY);if(value==='zh'||value==='en')return value}catch{/* Preferences are optional. */}
 return 'ja'
}
export function saveDictionaryLanguage(value:DefinitionLanguage){
 try{localStorage.setItem(LANGUAGE_KEY,value)}catch{/* Reading the dictionary never depends on storage. */}
}
const hasPair=(pairs:Pair[],pair:Pair)=>pairs.some(p=>p.form===pair.form&&p.reading===pair.reading)
function fits(sense:Sense,pair:Pair){
 return ['stagk','stagr'].every(type=>{
  const rows=sense.restrictions.filter(r=>r.type===type)
  return !rows.length||rows.some(r=>r.value===(type==='stagk'?pair.form:pair.reading))
 })
}
export function sensePresentation(entry:Entry,sense:Sense,pair:Pair,preferred:DefinitionLanguage):SensePresentation{
 if(!hasPair(entry.pairs,pair)||!fits(sense,pair))return {language:'missing'}
 if(preferred==='ja'){
  const definitions=(entry.japaneseDefinitions??[]).filter(d=>(d.status==='supplement'||d.status==='reviewed')&&d.sense===sense.id&&hasPair(d.pairs,pair))
  if(definitions.length)return {language:'ja',definitions}
 }
 if(preferred!=='en'){
  const texts=(entry.translations??[]).filter(t=>t.master_sense===sense.id).flatMap(t=>t.glosses.map(g=>g.text)).filter(Boolean)
  if(texts.length)return {language:'zh',texts}
 }
 const english=sense.glosses.filter(g=>g.lang==='eng')
 if(english.length)return {language:'en',glosses:english}
 return sense.glosses.length?{language:'original',glosses:sense.glosses}:{language:'missing'}
}
export function japaneseReferences(entry:Entry,pair:Pair,supportedSenseIds?:number[]){
 // Entry-level references have not been aligned to the lesson's limited senses.
 if(supportedSenseIds!==undefined||!hasPair(entry.pairs,pair))return []
 return (entry.japaneseDefinitions??[]).filter(d=>(d.status==='reference'||d.status==='candidate')&&hasPair(d.pairs,pair))
}
