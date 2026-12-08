import { defineConfig } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const port=Number(process.env.N1_IDB_LAB_PORT||4197)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid lab port')
const baseURL='http://127.0.0.1:'+port
const selected=process.env.N1_IDB_BROWSER||'chromium'
if(selected!=='chromium'&&selected!=='firefox'&&selected!=='webkit')throw Error('Unknown IndexedDB lab browser')
export default defineConfig({
  testDir:'./tests',testMatch:['indexeddb-prototype.spec.ts','indexeddb-migration.spec.ts','indexeddb-shadow.spec.ts','indexeddb-session.spec.ts','indexeddb-prefix-transactions.spec.ts','indexeddb-prefix-view.spec.ts','indexeddb-prefix-backup.spec.ts','indexeddb-learning-admission.spec.ts'],
  // Do not make 50k capacity probes a cross-browser functional requirement.
  grep:/atomic batches|versionchange releases|IndexedDB migration staging|IndexedDB checkpoint|IndexedDB shadow coordination|IndexedDB session UI|IndexedDB prefix transactions|IndexedDB prefix view UI|IndexedDB prefix backup|IndexedDB learning admission/,
  workers:1,timeout:90_000,expect:{timeout:15_000},
  outputDir:process.env.N1_IDB_OUTPUT_DIR||join(tmpdir(),'n1-idb-lab-'+selected),
  reporter:'line',
  use:{baseURL,browserName:selected,headless:true},
  webServer:{command:'node benchmarks/storage/lab-server.mjs',url:baseURL+'/health',reuseExistingServer:false}
})
