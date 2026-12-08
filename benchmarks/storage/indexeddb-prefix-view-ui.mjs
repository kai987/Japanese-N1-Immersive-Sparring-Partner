// Test-only disposable learning UI. Each button closes over the exact
// session-issued view that rendered the displayed answer and count.
import { createPrefixSession } from './indexeddb-prefix-view-session.mjs'
const status=document.querySelector('#prefix-status'),cards=document.querySelector('#questions')
const retry=document.querySelector('#retry'),refresh=document.querySelector('#refresh'),error=document.querySelector('#error')
const questions=['q1','q2']
let session,busy=false,sequence=0
window.prefixAction=null
function disabled(){
  for(const button of cards.querySelectorAll('button'))button.disabled=busy||status.dataset.phase!=='ready'
  retry.disabled=busy||status.dataset.pending!=='1'
  refresh.disabled=busy
}
function render(state){
  for(const key of ['phase','revision','count','nodeCount','pending','mode'])status.dataset[key]=String(state[key])
  status.textContent=state.phase+' · revision '+state.revision+' · '+state.count+' answers'
  error.textContent=state.error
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
async function act(kind,operation){
  if(busy)return
  busy=true;disabled()
  const start=performance.now(),id=++sequence
  let result
  try{
    result=await operation()
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    window.prefixAction={id,kind,elapsedMs:performance.now()-start,...result}
  }catch(e){window.prefixAction={id,kind,error:String(e)};error.textContent=String(e)}
  finally{busy=false;disabled()}
}
retry.addEventListener('click',()=>void act('retry',()=>session.retry()))
refresh.addEventListener('click',()=>void act('refresh',()=>session.refresh()))
try{
  session=await createPrefixSession('lab-prefix-ui',{onState:render,autoRefresh:new URLSearchParams(location.search).get('auto')!=='0'})
  window.prefixSession=session
  await session.refresh()
  window.addEventListener('pagehide',()=>session.close(),{once:true})
}catch(e){status.dataset.phase='open-failed';error.textContent=String(e)}
