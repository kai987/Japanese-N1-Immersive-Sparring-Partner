// Test-only disposable learning UI. Each button closes over the exact
// session-issued view that rendered the displayed answer and count.
import { createPrefixSession } from './indexeddb-prefix-view-session.mjs'
const status=document.querySelector('#prefix-status'),cards=document.querySelector('#questions')
const retry=document.querySelector('#retry'),refresh=document.querySelector('#refresh'),error=document.querySelector('#error')
const recover=document.querySelector('#recover')
let recoveryId=null
const questions=['q1','q2']
let session,busy=false,sequence=0
window.prefixAction=null
function disabled(){
  for(const button of cards.querySelectorAll('button'))button.disabled=busy||status.dataset.phase!=='ready'
  retry.disabled=busy||status.dataset.pending!=='1'
  refresh.disabled=busy
  if(recover)recover.disabled=busy||!recoveryId||status.dataset.phase!=='ready'||status.dataset.pending==='1'
}
function render(state){
  for(const key of ['phase','revision','count','nodeCount','pending','mode','durability'])status.dataset[key]=String(state[key])
  status.textContent=state.phase+' · revision '+state.revision+' · '+state.count+' answers'
  error.textContent=state.error
  status.dataset.recoverable=String(state.recoverable.length)
  recoveryId=state.recoverable[0]?.id??null
  if(recover){recover.hidden=!recoveryId;recover.textContent='Recover saved answer ('+state.recoverable.length+')'}
  if(state.phase==='ready'){
    cards.replaceChildren()
    for(const question of questions){
      const view=session.viewFor(question),card=document.createElement('section')
      card.dataset.question=question
      card.dataset.revision=String(view.revision)
      card.dataset.beforeMode=view.beforeMode
      const heading=document.createElement('h2');heading.textContent=question;card.append(heading)
      const count=document.createElement('output');count.dataset.attemptCount='';count.textContent=String(view.attemptCount);card.append(count)
      const current=document.createElement('output');current.dataset.answer='';current.textContent=String(view.answer??'none');card.append(current)
      for(let answer=0;answer<4;answer++){
        const button=document.createElement('button')
        button.textContent=question+' answer '+answer
        button.addEventListener('click',()=>void act('answer',()=>session.submit(view,answer,'2026-12-08T00:00:00.000Z')))
        card.append(button)
      }
      cards.append(card)
    }
  }
  disabled()
}
// A background Safari tab may suspend animation frames. Paint is an
// observational metric, not a prerequisite for a committed answer.
function observePaint(){
  if(document.visibilityState!=='visible')return Promise.resolve(false)
  return new Promise(resolve=>{
    let frame=0,finished=false
    const finish=observed=>{
      if(finished)return
      finished=true;clearTimeout(timer);cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange',visibility)
      resolve(observed)
    }
    const visibility=()=>{if(document.visibilityState!=='visible')finish(false)}
    const timer=setTimeout(()=>finish(false),500)
    document.addEventListener('visibilitychange',visibility)
    frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(()=>finish(true))})
  })
}
async function act(kind,operation){
  if(busy)return
  busy=true;disabled()
  const start=performance.now(),id=++sequence
  let result
  try{
    result=await operation()
    const paintObserved=await observePaint()
    window.prefixAction={id,kind,elapsedMs:performance.now()-start,paintObserved,...result}
  }catch(e){window.prefixAction={id,kind,error:String(e)};error.textContent=String(e)}
  finally{busy=false;disabled()}
}
retry.addEventListener('click',()=>void act('retry',()=>session.retry()))
refresh.addEventListener('click',()=>void act('refresh',()=>session.refresh()))
recover?.addEventListener('click',()=>{const id=recoveryId;if(id)void act('recover',()=>session.recover(id))})
try{
  const params=new URLSearchParams(location.search)
  session=await createPrefixSession('lab-prefix-ui',{onState:render,autoRefresh:params.get('auto')!=='0',durable:params.get('durable')==='1'})
  window.prefixSession=session
  await session.refresh()
  // A persisted pagehide freezes a BFCache page; it is not teardown.
  window.addEventListener('pagehide',event=>{if(!event.persisted)session.close()})
  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return
    if(busy)void session.refresh().catch(()=>{})
    else void act('resume',()=>session.refresh())
  })
}catch(e){status.dataset.phase='open-failed';error.textContent=String(e)}
