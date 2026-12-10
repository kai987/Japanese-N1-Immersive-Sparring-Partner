import {test,expect} from '@playwright/test'
import {createHash} from 'node:crypto'
const base='https://kai987.github.io/Comprehensive-Japanese-JLPT-Vocabulary-Database/'
test('morphology and independent extension preserve authored N1 cards',async({page})=>{
 const version='a'.repeat(20),files=new Map<string,string>(),buckets=new Map<number,unknown[]>(),shards=new Map<number,unknown[]>()
 const set=(path:string,value:unknown)=>files.set(path,JSON.stringify(value))
 function entry(id:number,word:string,reading:string,pos:string[]){
  const e={id,forms:[word],readings:[reading],pairs:[{form:word,reading}],senses:[{id:1,pos,glosses:[{lang:'eng',text:'fixture'}],restrictions:[],notes:[]}]}
  const n=id%1024,k=word.codePointAt(0)!%256;buckets.set(n,[...(buckets.get(n)??[]),e]);shards.set(k,[...(shards.get(k)??[]),[word,id,word,reading,reading,'']])
 }
 entry(1257950,'中止','ちゅうし',['n','vs']);entry(1174230,'永続','えいぞく',['n']);entry(2056760,'化','か',['suf'])
 set('manifest.json',{mode:'public',version,snapshot:'b'.repeat(64),created:'2026-12-07',entries:3,sources:['dictionary'],credits:{dictionary:'JMdict'},license:'CC BY-SA 4.0'})
 for(const [n,rows] of buckets)set(version+'/entries/'+n+'.json',rows);for(const [n,rows] of shards)set(version+'/search/'+n+'.json',rows)
 set('catalog-integrity.json',{schema:1,producer:'c'.repeat(64),files:Object.fromEntries([...files].map(([p,s])=>[p,{bytes:Buffer.byteLength(s),sha256:createHash('sha256').update(s).digest('hex')}]))})
 await page.route(base+'data/**',route=>{const path=route.request().url().slice((base+'data/').length);return route.fulfill({status:files.has(path)?200:404,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:files.get(path)??'{}'})})
 const lexicalRequests:string[]=[]
 page.on('request',request=>{if(/\/assets\/lexical-[^/]+\.js$/.test(new URL(request.url()).pathname))lexicalRequests.push(request.url())})
 await page.goto('/?date=2026-09-21&section=vocabulary')
 const morph=page.locator('[data-shared-dictionary][data-word="中止する"]').first(),outer=morph.locator('xpath=ancestor::*[@data-vocabulary-id][1]')
 const original=await outer.locator('.meaning').innerText(),id=await outer.getAttribute('data-vocabulary-id')
 expect(lexicalRequests).toHaveLength(0)
 await morph.getByRole('button',{name:'共通辞書で確認'}).click()
 await expect(morph.locator('[data-lexical-association]')).toHaveAttribute('data-lexical-association','suru-stem')
 expect(lexicalRequests).toHaveLength(1)
 const link=new URL((await morph.locator('[data-review-handoff]').getAttribute('href'))!)
 expect(new URLSearchParams(link.hash.split('?')[1]).get('entry')).toBe('1257950')
 await expect(outer.locator('.meaning')).toHaveText(original);await expect(outer).toHaveAttribute('data-vocabulary-id',id!)
 const otherMorphCard=page.locator('[data-vocabulary-id]').filter({hasNot:morph}).first()
 await otherMorphCard.getByRole('button',{name:'要復習',exact:true}).click()
 await expect(morph.locator('[data-lexical-association]')).toHaveAttribute('data-lexical-association','suru-stem')
 expect(lexicalRequests).toHaveLength(1)

 await page.goto('/?date=2026-09-18&section=vocabulary')
 const beforeExtension=lexicalRequests.length
 const independent=page.locator('[data-shared-dictionary][data-word="永続化"]').first()
 await independent.getByRole('button',{name:'共通辞書で確認'}).click()
 await expect(independent.locator('[data-lexical-extension]')).toHaveAttribute('data-lexical-extension','ext:m099')
 await expect(independent.locator('[data-review-handoff]')).toHaveCount(0)
 expect(lexicalRequests).toHaveLength(beforeExtension+1)
 // Editing another card must not reset the already open dictionary panel.
 const other=page.locator('[data-vocabulary-id]').filter({hasNot:independent}).first()
 await other.getByRole('button',{name:'要復習',exact:true}).click()
 await expect(independent.locator('[data-lexical-extension]')).toHaveAttribute('data-lexical-extension','ext:m099')
})
