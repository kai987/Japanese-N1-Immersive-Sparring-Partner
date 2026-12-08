import {japaneseTargetHash,normalize} from '../src/vendor/jlpt-vocab/client.mjs'
import type {Entry,JapaneseDefinition,JapaneseSource,Pair} from '../src/vendor/jlpt-vocab/client.mjs'

export const dictionaryBase='https://kai987.github.io/Comprehensive-Japanese-JLPT-Vocabulary-Database/'
async function digest(text:string){
 const value=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return Array.from(new Uint8Array(value),b=>b.toString(16).padStart(2,'0')).join('')
}
export async function japaneseCatalog(word='甲',reading='こう',missing=false,options:{mode?:'reading'|'suru'}={}){
 const version='a'.repeat(20),snapshot='b'.repeat(64),pair={form:word,reading},other={form:'別表記',reading:'べつひょうき'}
 const pos=(id:number)=>options.mode==='suru'&&![2,14,15,16].includes(id)?['n','vs']:['n']
 const entry:Entry={id:1,forms:[word,other.form],readings:[reading,other.reading],pairs:[pair,other],senses:[
  {id:1,pos:pos(1),glosses:[{lang:'eng',text:'fixture English definition'}],restrictions:[{type:'stagk',value:word}],notes:[]},
  {id:2,pos:pos(2),glosses:[{lang:'eng',text:'excluded other sense'}],restrictions:[{type:'stagk',value:other.form}],notes:[]},
 ],translations:[{master_sense:1,glosses:[{text:'中文补充释义'}],review_status:'unreviewed'}]}
 if(options.mode){
  // Keep source IDs intact: empty and other-pair records must not consume the
  // first ten readable positions. Language-only records change the true count.
  for(let id=3;id<=16;id++)entry.senses.push({id,pos:pos(id),glosses:id>=7&&id<=15?[{lang:'eng',text:'fixture English definition '+id}]:[],restrictions:[{type:'stagk',value:word}],notes:[]})
  entry.translations!.push({master_sense:5,glosses:[{text:'仅有中文的第五义项'}],review_status:'unreviewed'})
  entry.examples=[
   {sense:3,source_type:'fixture',source_id:'blank-example',ja:'  ',en:'\t',target:word},
   {sense:4,source_type:'fixture',source_id:'independent-example',ja:'これは独立した例文です。',en:'An independent example is retained.',target:word},
   {sense:2,source_type:'fixture',source_id:'other-pair-example',ja:'表示してはいけない別表記の例文。',en:'Excluded example for the other pair.',target:other.form},
  ]
 }
 const sources:JapaneseSource[]=[['wordnet','Fixture WordNet'],['wordnet_english','Fixture English WordNet'],['verb_handbook','Fixture verb handbook'],['jmdict_ja_supplement','Project explanations']].map(([id,name])=>({id:id as JapaneseSource['id'],name,version:'1',url:'https://example.invalid/'+id,license:'Fixture license',licenseUrl:'https://example.invalid/license',licenseText:'Fixture license notice.',attribution:'Fixture source attribution.',modifications:'Extracted references and original supplementary explanations.'}))
 const definitions:JapaneseDefinition[]=[]
 const supplements:[number,string,Pair][]=[[1,'日本語の補足説明です。',pair],[2,'別の表記だけの説明。',other]]
 if(options.mode)supplements.push([6,'日本語だけの第六語義です。',pair])
 for(const [sense,text,selected] of supplements){
  const targetHash=await japaneseTargetHash(entry,sense)
  const projection={examples:['これは補足の例文です。'],method:'ai_assisted' as const,source:'jmdict_ja_supplement' as const,sourceEntry:'1',sourceSense:String(sense),targetHash,text}
  definitions.push({...projection,key:'jmdict_ja_supplement:1:'+sense,sourceHash:await digest(JSON.stringify(projection)),pairs:[selected],status:'supplement',reviewStatus:'unreviewed',sense})
 }
 const reference:JapaneseDefinition={key:'wordnet:reference:1',source:'wordnet',sourceEntry:'reference',sourceSense:'1',sourceHash:'d'.repeat(64),text:'辞書の参考説明です。',examples:[],pairs:[pair],status:'reference',method:'exact_pair_pos',reviewStatus:'unreviewed'}
 const candidateTarget=await japaneseTargetHash(entry,1)
 for(let i=1;i<=(options.mode?14:1);i++){
  const suffix=options.mode?'-'+String(i).padStart(2,'0'):'',sourceEntry='reference'+suffix,candidateEntry='candidate'+suffix
  definitions.push({...reference,key:'wordnet:'+sourceEntry+':1',sourceEntry,text:options.mode?'辞書の参考説明 '+i+'。':reference.text},
   {...reference,key:'wordnet:'+candidateEntry+':1',sourceEntry:candidateEntry,text:options.mode?'辞書の候補説明 '+i+'。':'辞書の候補説明です。',status:'candidate',method:'english_gloss_overlap',candidates:[{sense:1,sharedGlosses:['fixture english definition'],targetHash:candidateTarget}]})
 }
 definitions.push({...reference,key:'wordnet:wrongpair:1',sourceEntry:'wrongpair',text:'表示してはいけない別表記の参考。',pairs:[other]})
 definitions.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
 const files=new Map<string,string>(),set=(path:string,value:unknown)=>files.set(path,JSON.stringify(value))
 set('manifest.json',{mode:'public',version,snapshot,created:'2026-12-09',entries:1,sources:['dictionary','chinese',...(entry.examples?['examples']:[])],credits:{dictionary:'JMdict'},license:'CC BY-SA 4.0',japaneseIndex:1,japaneseBucketCount:256,japaneseEntryCount:missing?0:1,japaneseDefinitionCount:missing?0:definitions.length,japaneseCandidateCount:missing?0:definitions.filter(d=>d.status==='candidate').length,japaneseSupplementCount:missing?0:definitions.filter(d=>d.status==='supplement').length,japaneseReviewedCount:0})
 set(version+'/search/'+normalize(word).codePointAt(0)!%256+'.json',[[normalize(word),1,word,reading,normalize(reading),'N1']])
 set(version+'/entries/1.json',[entry])
 set(version+'/japanese/index.json',Array.from({length:256},(_,i)=>[i,!missing&&i===1?1:0,!missing&&i===1?definitions.length:0]))
 set(version+'/japanese/sources.json',sources)
 set(version+'/japanese/entries/1.json',missing?[]:[{id:1,definitions}])
 set('catalog-integrity.json',{schema:1,producer:'c'.repeat(64),files:Object.fromEntries(await Promise.all([...files].map(async([p,s])=>[p,{bytes:new TextEncoder().encode(s).byteLength,sha256:await digest(s)}])))})
 return {files,entry:{...entry,japaneseDefinitions:missing?[]:definitions,japaneseSources:sources,japaneseStatus:missing?'missing':'available'} as Entry,pair,other}
}
