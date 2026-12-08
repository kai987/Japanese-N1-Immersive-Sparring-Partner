import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Decoded } from '../lib/progress'
import { sharedStorage } from '../lib/sharedStorage'
import { learningRecordKeys } from '../lib/progressBackup'
import { useLearningBackend,type LearningKey,type LearningStoreAdapter,type LearningUpdate } from './learningBackend'

export function useLocalStorage<T>(key: string, initialValue: T, decode: (input: unknown) => Decoded<T>) {
  const backend=useLearningBackend()
  const adapter=useMemo(()=>backend&&learningRecordKeys.includes(key as LearningKey)?
    backend.store(key as LearningKey) as unknown as LearningStoreAdapter<T>:null,[backend,key])
  // Do not instantiate a legacy writer when an asynchronous backend owns
  // this key. Preserve the stable legacy setter and established behavior.
  const legacy=useMemo(()=>adapter?null:sharedStorage(key,initialValue,decode),[adapter,key])
  const store=adapter??legacy!
  const snapshot=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot)
  useEffect(store.connect,[store])
  const updateAsync=useCallback((next:LearningUpdate<T>)=>adapter?.updateFrom(snapshot.value,next),[adapter,snapshot.value])
  return [snapshot.value,adapter?updateAsync:legacy!.update,{failed:snapshot.failed,recovered:snapshot.recovered,
    retry:store.retry,dismiss:store.dismiss}] as const
}
