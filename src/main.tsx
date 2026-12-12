import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { readLocation } from './hooks/useAppNavigation'
import { audioScopes } from './lib/audioClient'
import { loadLesson } from './data/history'
import { ResourceBoundary } from './components/ResourceBoundary'
import { LegacyAuthorityGuard } from './components/LegacyAuthorityGuard'
import { selectLearningStartup } from './lib/defaultLearningAuthority'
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
// Fetch the requested public resources while selecting the local storage
// authority. The normal page loaders share pending requests and handle errors.
const { active, selectedDate } = readLocation()
if (active === 'manga') void import('./components/MangaLibrary').catch(() => {})
else if (active === 'live-reactions') void import('./components/LiveReactions').catch(() => {})
else if (active === 'notebook') void import('./pages/NotebookPage').catch(() => {})
else if (active === 'compound-verbs') void import('./components/CompoundVerbs').catch(() => {})
else if (active !== 'history') {
  void loadLesson(selectedDate).catch(() => {})
  void audioScopes.load('lesson/' + selectedDate).catch(() => {})
}

void selectLearningStartup(params).then(authority=>{
  root.render(<StrictMode><ResourceBoundary><Suspense fallback={<p role="status">保存方式を読み込んでいます…</p>}>
    {authority.mode!=='legacy'?<ProductionLearningRoot initial={authority}>{notice=><App storageNotice={notice}/>}</ProductionLearningRoot>:
      params.get('storage-lab')==='1'?<AsyncLearningRoot>{notice=><App storageNotice={notice}/>}</AsyncLearningRoot>:
        <LegacyAuthorityGuard><App/></LegacyAuthorityGuard>}
  </Suspense></ResourceBoundary></StrictMode>)
})
