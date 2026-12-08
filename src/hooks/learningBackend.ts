import {createContext,useContext} from 'react'
import type {LearningRecords,ProgressBackup} from '../lib/progressBackup'
export type LearningKey=keyof LearningRecords
export type LearningUpdate<T>=T|((previous:T)=>T)
export type LearningSnapshot<T>={value:T;failed:boolean;recovered:boolean}
export interface LearningStoreAdapter<T>{
  getSnapshot:()=>LearningSnapshot<T>
  subscribe:(listener:()=>void)=>()=>void
  connect:()=>()=>void
  updateFrom:(observed:T,next:LearningUpdate<T>)=>void
  retry:()=>void
  dismiss:()=>void
}
export interface LearningBackend{
  store:<K extends LearningKey>(key:K)=>LearningStoreAdapter<LearningRecords[K]>
  readRecords:()=>LearningRecords
  importRecords:(backup:ProgressBackup)=>Promise<void>
}
export const LearningBackendContext=createContext<LearningBackend|null>(null)
export const useLearningBackend=()=>useContext(LearningBackendContext)
