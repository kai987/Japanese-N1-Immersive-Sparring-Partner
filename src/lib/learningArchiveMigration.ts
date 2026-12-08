import { admitFullLearningArchive,decodeFullLearningArchive } from './learningArchive.ts'
import { openMixedLearningMigration } from '../../benchmarks/storage/indexeddb-mixed-learning.ts'

/** The candidate has no writer interface. No live migration or activation
 * flag is written. Preserve the original portable evidence atomically. */
export async function stageLearningArchive(text:string){
  const archive=await decodeFullLearningArchive(text),admitted=admitFullLearningArchive(archive)
  const db=await openMixedLearningMigration()
  try{
    await db.seed(admitted.source,text)
    const {saved,evidence}=await db.inspect()
    if(!saved||!evidence||evidence.archive!==text||JSON.stringify(saved.source)!==JSON.stringify(admitted.source))
      throw Error('Migration candidate verification failed')
    return {generation:saved.head.generation,rows:saved.head.count,authority:'legacy' as const,activationAllowed:false as const}
  }finally{db.close()}
}
export async function inspectLearningArchiveCandidate(){
  const db=await openMixedLearningMigration()
  try{
    const {saved,evidence}=await db.inspect()
    if(!saved||!evidence)return null
    const archive=await decodeFullLearningArchive(evidence.archive),admitted=admitFullLearningArchive(archive)
    if(JSON.stringify(saved.source)!==JSON.stringify(admitted.source))throw Error('Migration candidate evidence mismatch')
    return {generation:saved.head.generation,rows:saved.head.count,archive:evidence.archive,
      authority:'legacy' as const,activationAllowed:false as const}
  }finally{db.close()}
}
export async function clearLearningArchiveCandidate(){
  const db=await openMixedLearningMigration()
  try{await db.clear()}finally{db.close()}
}
