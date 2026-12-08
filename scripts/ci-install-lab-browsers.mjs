// Lab-only browser preparation. Keep the full dependency installer as a
// verified fallback; never treat an installation exit code as browser readiness.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const supported=['chromium','firefox','webkit']
export async function prepareLabBrowsers(engines,{install,probe,warn=console.warn}){
  if(!Array.isArray(engines)||!engines.length||new Set(engines).size!==engines.length||
    engines.some(name=>!supported.includes(name)))throw Error('Invalid lab browser selection')
  let fallback=[]
  try{
    await install(engines,false)
    for(const name of engines){
      try{await probe(name)}
      catch(error){warn('Browser probe needs dependencies for '+name+': '+String(error));fallback.push(name)}
    }
  }catch(error){
    warn('Fast lab browser install failed: '+String(error))
    fallback=[...engines]
  }
  if(fallback.length){
    await install(fallback,true)
    for(const name of fallback)await probe(name)
  }
  return {mode:fallback.length?'fallback':'fast',engines:[...engines],fallback}
}

async function main(){
  if(process.platform!=='linux'||process.env.GITHUB_ACTIONS!=='true')
    throw Error('Lab browser installer is restricted to hosted Linux CI')
  const engines=process.argv.slice(2)
  const cli=resolve('node_modules/playwright/cli.js')
  const playwright=await import('@playwright/test')
  const started=performance.now()
  const server=createServer((_request,response)=>{
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    response.end('<p>Browser readiness</p>')
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const url='http://127.0.0.1:'+server.address().port+'/'
  let result
  try{
    result=await prepareLabBrowsers(engines,{
    install:(names,withDeps)=>execFileSync(process.execPath,
      [cli,'install',...(withDeps?['--with-deps']:[]),...names],
      {stdio:'inherit',timeout:6*60_000}),
    probe:async name=>{
      const browser=await playwright[name].launch({headless:true,timeout:20000})
      try{
        const page=await browser.newPage()
        await page.goto(url,{timeout:10000})
        let timer
        const evaluation=page.evaluate(async()=>{
          if(document.querySelector('p')?.textContent!=='Browser readiness')return false
          await WebAssembly.compile(new Uint8Array([0,97,115,109,1,0,0,0]))
          const db=await new Promise((resolve,reject)=>{
            const request=indexedDB.open('n1-ci-readiness',1)
            request.onupgradeneeded=()=>request.result.createObjectStore('probe')
            request.onsuccess=()=>resolve(request.result)
            request.onerror=()=>reject(request.error)
          })
          try{
            await new Promise((resolve,reject)=>{
              const tx=db.transaction('probe','readwrite')
              tx.objectStore('probe').put('ready','key')
              tx.oncomplete=resolve
              tx.onabort=()=>reject(tx.error)
            })
            return true
          }finally{db.close()}
        })
        try{
          const ready=await Promise.race([evaluation,new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('Lab browser readiness probe timed out')),15000)
          })])
          if(!ready)throw Error('DOM / IndexedDB / WASM readiness probe failed')
        }finally{clearTimeout(timer)}
      }finally{await browser.close()}
    }
    })
  }finally{await new Promise(resolve=>server.close(resolve))}
  const report={...result,elapsedMs:performance.now()-started}
  console.log('N1 lab browser preparation: '+JSON.stringify(report))
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    'Lab browser preparation: '+report.mode+' · '+(report.elapsedMs/1000).toFixed(1)+'s · '+engines.join(', ')+'\n')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main()
