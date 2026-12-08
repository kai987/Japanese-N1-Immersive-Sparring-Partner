// Deterministic synthetic prefix transport generator for tests only.
// It constructs node/row DTOs, not actual IndexedDB transactions.
import type { ReadingAttempt } from '../../src/types.ts'
import type { PrefixDelta, PrefixNode, PrefixRow } from './prefix-reader.ts'
export class PrefixFixture {
  readonly nodes:PrefixNode[]=[]
  readonly rows:PrefixRow[]=[]
  private transitions=new Map<string,number>()
  readonly scope:string
  constructor(scope='lab-direct'){this.scope=scope}
  private extend(question:string,parent:number,attempt:ReadingAttempt,revision:number){
    const signature=JSON.stringify([attempt.answer,attempt.at])
    const key=JSON.stringify([question,parent,signature])
    const prior=this.transitions.get(key)
    if(prior!==undefined)return prior
    const ref=this.nodes.length+1
    this.nodes.push({scope:this.scope,question,ref,parent,depth:(parent?this.nodes[parent-1].depth:0)+1,
      attempt:structuredClone(attempt),signature,revision})
    this.transitions.set(key,ref)
    return ref
  }
  append(question:string,before:number|readonly ReadingAttempt[],attempt:ReadingAttempt,clock:number,id='row-'+this.rows.length){
    const revision=this.rows.length+1
    let parent=0
    if(typeof before==='number')parent=before
    else for(const value of before)parent=this.extend(question,parent,value,revision)
    const afterRef=this.extend(question,parent,attempt,revision)
    this.rows.push({scope:this.scope,id,clock,question,answer:attempt.answer,at:attempt.at,beforeRef:parent,afterRef,revision})
    return afterRef
  }
  delta(since=0):PrefixDelta{
    return {scope:this.scope,revision:this.rows.length,count:this.rows.length,nodeCount:this.nodes.length,
      nodes:this.nodes.filter(n=>n.revision>since),rows:this.rows.filter(r=>r.revision>since)}
  }
}
export function concentratedPrefix(count:number,repeated=false){
  const fixture=new PrefixFixture(),history:ReadingAttempt[]=[]
  let before=0
  for(let i=0;i<count;i++){
    const attempt={answer:i%4,at:repeated?null:new Date(Date.UTC(2026,11,8)+i*1000).toISOString()}
    before=fixture.append('q',before,attempt,i+1)
    history.push(attempt)
  }
  return {fixture,history}
}
