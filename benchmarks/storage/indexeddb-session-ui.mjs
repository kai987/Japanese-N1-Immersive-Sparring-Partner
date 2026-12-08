// Disposable lab UI; only the test route serves this module.
import { createLabSession } from './indexeddb-session-lab.mjs'
const scope='lab-session'
const stateNode=document.querySelector('#session-state')
const buttons=[...document.querySelectorAll('[data-intent]')]
const retry=document.querySelector('#retry'),refresh=document.querySelector('#refresh')
let session,busy=false,action=0,latest
window.labAction=null
function render(state){
  latest=state
  for(const key of ['phase','revision','count','mode','cache','pending'])stateNode.dataset[key]=String(state[key])
  stateNode.textContent='Status: '+state.phase+' · revision '+state.revision+' · '+state.count+' records'
  document.querySelector('#mark-value').textContent=state.progress.vocab['lab-card']??'new'
  document.querySelector('#attempt-count').textContent=String((state.progress.readingAttempts['stress-q-0']??[]).length)
  document.querySelector('#date-count').textContent=String(state.progress.studyDates.length)
  document.querySelector('#error').textContent=state.error
  document.querySelector('#recovery').textContent=state.recovery
  buttons.forEach(button=>button.disabled=busy||state.phase!=='ready')
  retry.disabled=busy||!state.pending
  refresh.disabled=busy
}
async function act(kind,operation){
  if(busy)return
  busy=true
  const started=performance.now(),id=++action
  if(latest)render(latest)
  try{
    const result=await operation()
    // Two rAFs ensure the committed state was rendered before the measure
    // ends. In background/hidden contexts rAF may be throttled.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    window.labAction={id,kind,elapsedMs:performance.now()-started,phase:result.phase,revision:result.revision,
      count:result.count,metrics:result.metrics}
  }catch(error){
    document.querySelector('#error').textContent=String(error)
    window.labAction={id,kind,error:String(error)}
  }finally{busy=false;if(latest)render(latest)}
}
const intents={
  mastered:()=>({kind:'mark',key:'lab-card',value:'mastered'}),
  review:()=>({kind:'mark',key:'lab-card',value:'review'}),
  answer:()=>({kind:'answer',key:'stress-q-0',answer:2,at:'2026-12-08T02:03:04.000Z'}),
  date:()=>({kind:'date'}),
}
buttons.forEach(button=>button.addEventListener('click',()=>void act(button.dataset.intent,()=>session.submit(intents[button.dataset.intent]()))))
retry.addEventListener('click',()=>void act('retry',()=>session.retry()))
refresh.addEventListener('click',()=>void act('refresh',()=>session.refresh()))
try{
  session=await createLabSession(scope,{onState:render,autoRefresh:new URLSearchParams(location.search).get('auto')!=='0'})
  window.labSession=session
  render(session.getState())
  window.addEventListener('pagehide',()=>session.close(),{once:true})
}catch(error){stateNode.dataset.phase='open-failed';document.querySelector('#error').textContent=String(error)}
