import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ResourceBoundary } from './components/ResourceBoundary'
import { LegacyAuthorityGuard } from './components/LegacyAuthorityGuard'
import { resolveStartupAuthority } from './lib/learningAuthority'
import './styles.css'
import './readability.css'
import './search.css'
import './hero-title.css'
import './navigation-theme.css'
import './audio.css'

const AsyncLearningRoot=lazy(()=>import('./components/AsyncLearningRoot'))
const ProductionLearningRoot=lazy(()=>import('./components/ProductionLearningRoot'))
const params=new URLSearchParams(window.location.search)
const root=createRoot(document.getElementById('root')!)
root.render(<p role="status">学習記録を確認しています…</p>)
void resolveStartupAuthority(params.get('storage-upgrade')==='1').then(authority=>{
  root.render(<StrictMode><ResourceBoundary><Suspense fallback={<p role="status">保存方式を読み込んでいます…</p>}>
    {authority.mode!=='legacy'?<ProductionLearningRoot initial={authority}>{notice=><App storageNotice={notice}/>}</ProductionLearningRoot>:
      params.get('storage-lab')==='1'?<AsyncLearningRoot>{notice=><App storageNotice={notice}/>}</AsyncLearningRoot>:
        <LegacyAuthorityGuard><App/></LegacyAuthorityGuard>}
  </Suspense></ResourceBoundary></StrictMode>)
})
