import {test,expect} from '@playwright/test'
import {createHash} from 'node:crypto'
const base='https://kai987.github.io/Comprehensive-Japanese-JLPT-Vocabulary-Database/'
test('lazy dictionary lookup, explicit selection and original N1 progress',async({page})=>{
 const version='a'.repeat(20),snapshot='b'.repeat(64),files=new Map<string,string>()
 const set=(path:string,obj:unknown)=>files.set(path,JSON.stringify(obj))
 let requests=0
 await page.route(base+'data/**',async route=>{
  requests++;const path=route.request().url().slice((base+'data/').length)
  return route.fulfill({status:files.has(path)?200:503,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:files.get(path)??'{}'})
 })
 await page.goto('/')
 await page.getByRole('button',{name:'N1 語彙',exact:true}).click()
 const card=page.locator('.learning-card[data-vocabulary-id]').first(),box=card.locator('[data-shared-dictionary]')
 await expect(box).toBeAttached()
 const word=(await box.getAttribute('data-word'))!,reading=(await box.getAttribute('data-reading'))!
 const norm=(s:string)=>s.trim().normalize('NFKC').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
 const original=await card.locator('.meaning').innerText()
 set('manifest.json',{mode:'public',version,snapshot,created:'2026-12-07',entries:1,sources:['dictionary'],credits:{dictionary:'JMdict'},license:'CC BY-SA 4.0'})
 set(version+'/search/'+norm(word).codePointAt(0)!%256+'.json',[[norm(word),1,word,reading,norm(reading),'N1']])
 set(version+'/entries/1.json',[{id:1,forms:[word],readings:[reading],pairs:[{form:word,reading}],senses:[{id:1,pos:['n'],glosses:[{lang:'eng',text:'fixture definition'}],restrictions:[],notes:[]}]}])
 set('catalog-integrity.json',{schema:1,producer:'c'.repeat(64),files:Object.fromEntries([...files].map(([p,s])=>[p,{bytes:Buffer.byteLength(s),sha256:createHash('sha256').update(s).digest('hex')}]))})
 expect(requests).toBe(0)
 await box.getByRole('button',{name:'共通辞書で確認'}).click()
 await expect(box).toContainText('fixture definition')
 await expect(card.locator('.meaning')).toHaveText(original)
 await card.getByRole('button',{name:'要復習',exact:true}).click()
 await page.getByRole('button',{name:'誤答復習',exact:true}).click()
 await expect(page.locator('.manual-review-row').filter({hasText:word})).toBeVisible()
 await page.getByRole('button',{name:'没入読解',exact:true}).click()
 const query=page.locator('[data-dictionary-query]')
 await expect(query).toBeVisible()
 await query.getByRole('button',{name:'展开手动查词'}).click()
 await query.getByRole('textbox',{name:'词汇原形'}).fill(word)
 await query.getByRole('textbox',{name:'词库读音（可选）'}).fill(reading)
 await query.getByRole('button',{name:'查词',exact:true}).click()
 await expect(query).toContainText('fixture definition')
})
