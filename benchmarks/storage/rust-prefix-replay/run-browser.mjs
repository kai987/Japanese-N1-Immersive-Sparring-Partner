import { readFile,writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
import { chromium,firefox,webkit } from '@playwright/test'
const [wasmPath,reportPath]=process.argv.slice(2)
if(!wasmPath||!reportPath)throw Error('Usage: node run-browser.mjs WASM REPORT')
const root=new URL('../../../',import.meta.url)
const allowed=[
  'src/lib/progress.ts','src/lib/storageMerge.ts',
  'benchmarks/storage/prefix-reader.ts','benchmarks/storage/prefix-fixture.ts',
  'benchmarks/storage/prefix-direct-replay.ts','benchmarks/storage/compact-prefix-checkpoint.ts',
  'benchmarks/storage/incremental-checkpoint.ts',
  'benchmarks/storage/rust-prefix-replay/adapter.mjs','benchmarks/storage/rust-prefix-replay/experiment.mjs'
]
const modules=new Map()
for(const path of allowed){
  const source=await readFile(new URL(path,root),'utf8')
  modules.set('/'+path,path.endsWith('.ts')?stripTypeScriptTypes(source,{mode:'strip'}):source)
}
const wasm=await readFile(wasmPath)
const server=createServer((req,res)=>{
  if(req.method!=='GET'){res.writeHead(405).end();return}
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><title>N1 isolated numeric replay lab</title>');return}
  if(req.url==='/kernel.wasm'){res.writeHead(200,{'Content-Type':'application/wasm'}).end(wasm);return}
  if(modules.has(req.url)){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'}).end(modules.get(req.url));return}
  res.writeHead(404).end()
})
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
const results=[]
try{
  for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
    const browser=await engine.launch({headless:true})
    try{
      const page=await browser.newPage()
      await page.goto('http://127.0.0.1:'+server.address().port+'/')
      const result=await page.evaluate(async()=>{
        const {runExperiment}=await import('/benchmarks/storage/rust-prefix-replay/experiment.mjs')
        const response=await fetch('/kernel.wasm')
        if(!response.ok)throw Error('WASM unavailable')
        return runExperiment(new Uint8Array(await response.arrayBuffer()),{trials:12,cases:[[10000,false],[10000,true]],rounds:5})
      })
      results.push({name,version:browser.version(),...result})
      console.log('N1 Rust/WASM browser: '+JSON.stringify({name,version:browser.version(),loadMs:result.loadMs,gates:result.gates,results:result.results.map(({count,repeated,medians})=>({count,repeated,medians}))}))
    }finally{await browser.close()}
  }
}finally{await new Promise(resolve=>server.close(resolve))}
await writeFile(reportPath,JSON.stringify({schema:1,results,scope:'Hosted browser engines, same packed algorithm and complete JS projection; no IndexedDB, UI, physical Safari or device-memory claims.'},null,2)+'\n')
