// Internal only: operations have already passed the compact journal's
// admitted path/schema validation. This avoids cloning answer histories
// and unaffected maps for ordinary event-v2 edits. Legacy-v1 replay is
// intentionally unchanged.
import type {LearningRecords} from './progressBackup.ts'
import type {StorageMutation} from './storageMerge.ts'
import type {StoredProgress} from '../types.ts'

type Key=keyof LearningRecords
function changeMap(target:Record<string,unknown>,kind:string,key:string,value:unknown){
  if(kind==='remove')delete target[key]
  else Object.defineProperty(target,key,{value,enumerable:true,configurable:true,writable:true})
}
export function applyEventOrdinary<K extends Key>(key:K,previous:LearningRecords[K],rows:readonly StorageMutation[]):LearningRecords[K]{
  if(!rows.length)return previous
  if(key==='n1-theme'){
    let result=previous
    for(const row of rows)for(const change of row.changes){
      if(change.kind!=='set'||change.path.length)throw Error('Unexpected event theme operation')
      result=change.value as LearningRecords[K]
    }
    return result
  }
  if(key==='n1-completed-lessons'){
    const result={...previous as LearningRecords['n1-completed-lessons']}
    for(const row of rows)for(const c of row.changes)changeMap(result,c.kind,c.path[0],c.value)
    return result as LearningRecords[K]
  }
  if(key==='n1-live-reactions-progress-v1'){
    const base=previous as LearningRecords['n1-live-reactions-progress-v1'],groups={...base.groups}
    for(const row of rows)for(const c of row.changes)changeMap(groups,c.kind,c.path[1],c.value)
    return {...base,groups} as LearningRecords[K]
  }
  const old=previous as StoredProgress
  const result={...old},cloned=new Set<string>()
  let dates:Set<string>|undefined
  for(const row of rows)for(const c of row.changes){
    const field=c.path[0]
    if(field==='studyDates'){
      dates??=new Set(old.studyDates)
      for(const item of c.remove??[])dates.delete(item as string)
      for(const item of c.add??[])dates.add(item as string)
      continue
    }
    if(field!=='vocab'&&field!=='grammar'&&field!=='readingAnswers')throw Error('Unexpected ordinary event operation')
    if(!cloned.has(field)){
      Object.defineProperty(result,field,{value:{...old[field]},enumerable:true,configurable:true,writable:true})
      cloned.add(field)
    }
    changeMap(result[field],c.kind,c.path[1],c.value)
  }
  if(dates)result.studyDates=[...dates].sort()
  return result as LearningRecords[K]
}
