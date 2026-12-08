import type {Entry,JapaneseDefinition,JapaneseLearningNote,Pair} from '../vendor/jlpt-vocab/client.mjs'

export type DefinitionLanguage='ja'|'zh'|'en'
type Sense=Entry['senses'][number]
export type SensePresentation={language:'ja';definitions:JapaneseDefinition[]}|{language:'zh';texts:string[]}|{language:'en'|'original';glosses:Sense['glosses']}|{language:'missing'}
export type ReadableSense={sense:Sense;presentation:SensePresentation;examples:NonNullable<Entry['examples']>;learningNotes:JapaneseLearningNote[]}
const LANGUAGE_KEY='jlpt-dictionary-language-v1'
export function readDictionaryLanguage():DefinitionLanguage{
 try{const value=localStorage.getItem(LANGUAGE_KEY);if(value==='zh'||value==='en')return value}catch{/* Preferences are optional. */}
 return 'ja'
}
export function saveDictionaryLanguage(value:DefinitionLanguage){
 try{localStorage.setItem(LANGUAGE_KEY,value)}catch{/* Reading the dictionary never depends on storage. */}
}
const hasPair=(pairs:Pair[],pair:Pair)=>pairs.some(p=>p.form===pair.form&&p.reading===pair.reading)
const hasText=(value:unknown)=>typeof value==='string'&&value.trim().length>0
function fits(sense:Sense,pair:Pair){
 return ['stagk','stagr'].every(type=>{
  const rows=sense.restrictions.filter(r=>r.type===type)
  return !rows.length||rows.some(r=>r.value===(type==='stagk'?pair.form:pair.reading))
 })
}
export function sensePresentation(entry:Entry,sense:Sense,pair:Pair,preferred:DefinitionLanguage):SensePresentation{
 if(!hasPair(entry.pairs,pair)||!fits(sense,pair))return {language:'missing'}
 if(preferred==='ja'){
  const definitions=(entry.japaneseDefinitions??[]).filter(d=>(d.status==='supplement'||d.status==='reviewed')&&d.sense===sense.id&&hasPair(d.pairs,pair)&&hasText(d.text))
  if(definitions.length)return {language:'ja',definitions}
 }
 if(preferred!=='en'){
  const texts=(entry.translations??[]).filter(t=>t.master_sense===sense.id).flatMap(t=>t.glosses.map(g=>g.text)).filter(hasText)
  if(texts.length)return {language:'zh',texts}
 }
 const glosses=sense.glosses.filter(gloss=>hasText(gloss.text)),english=glosses.filter(g=>g.lang==='eng')
 if(english.length)return {language:'en',glosses:english}
 return glosses.length?{language:'original',glosses}:{language:'missing'}
}
export function dictionarySenseGroups(entry:Entry,pair:Pair,preferred:DefinitionLanguage,supportedSenseIds?:number[]){
 const readable:ReadableSense[]=[],empty:Sense[]=[]
 if(!hasPair(entry.pairs,pair))return {readable,empty}
 for(const sense of entry.senses){
  if(!fits(sense,pair)||(supportedSenseIds!==undefined&&!supportedSenseIds.includes(sense.id)))continue
  const presentation=sensePresentation(entry,sense,pair,preferred)
  const examples=(entry.examples??[]).filter(example=>example.sense===sense.id&&(hasText(example.ja)||hasText(example.en)))
  const learningNotes=preferred==='en'?[]:japaneseLearningForSense(entry,sense,pair)
  if(presentation.language!=='missing'||examples.length||learningNotes.length)readable.push({sense,presentation,examples,learningNotes})
  else empty.push(sense)
 }
 return {readable,empty}
}
export function japaneseLearningForSense(entry:Entry,sense:Sense,pair:Pair):JapaneseLearningNote[]{
 if(entry.japaneseLearningStatus!=='available'||!hasPair(entry.pairs,pair)||!fits(sense,pair))return []
 const definitions=(entry.japaneseDefinitions??[]).filter(d=>d.source==='jmdict_ja_supplement'&&d.status==='supplement'&&d.method==='ai_assisted'&&d.reviewStatus==='unreviewed'&&d.sense===sense.id&&hasPair(d.pairs,pair))
 return (entry.japaneseLearningNotes??[]).filter(note=>note.id===entry.id&&note.sense===sense.id&&hasPair(note.pairs,pair)&&definitions.some(d=>d.key===note.definitionKey&&d.sourceHash===note.definitionHash&&d.targetHash===note.targetHash))
}
export function japaneseReferences(entry:Entry,pair:Pair,supportedSenseIds?:number[]){
 // Entry-level references have not been aligned to the lesson's limited senses.
 if(supportedSenseIds!==undefined||!hasPair(entry.pairs,pair))return []
 return (entry.japaneseDefinitions??[]).filter(d=>(d.status==='reference'||d.status==='candidate')&&hasPair(d.pairs,pair))
}
