import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { ResourceBoundary } from './components/ResourceBoundary'
import './styles.css'
import './readability.css'
import './search.css'
import './hero-title.css'
import './navigation-theme.css'
import './audio.css'

const AsyncLearningRoot=lazy(()=>import('./components/AsyncLearningRoot'))
const storageLab=new URLSearchParams(window.location.search).get('storage-lab')==='1'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ResourceBoundary>{storageLab?<Suspense fallback={<p role="status">試験用保存方式を読み込んでいます…</p>}><AsyncLearningRoot>{notice=><App storageNotice={notice} />}</AsyncLearningRoot></Suspense>:<App />}</ResourceBoundary>
  </StrictMode>,
)
