import { readFile,writeFile } from 'node:fs/promises'
import { runExperiment } from './experiment.mjs'
const [wasmPath,reportPath]=process.argv.slice(2)
if(!wasmPath||!reportPath)throw Error('Usage: node run-node.mjs WASM REPORT')
const result=await runExperiment(await readFile(wasmPath))
const report={schema:1,runtime:process.version,platform:process.platform,arch:process.arch,...result}
await writeFile(reportPath,JSON.stringify(report,null,2)+'\n')
console.log('N1 Rust/WASM Node: '+JSON.stringify({wasmBytes:report.wasmBytes,loadMs:report.loadMs,gates:report.gates,results:report.results.map(({count,repeated,acceptMs,packedBytes,outputBytes,medians})=>({count,repeated,acceptMs,packedBytes,outputBytes,medians}))}))
