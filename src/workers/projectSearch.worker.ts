import { createProjectSearchEngine, type WorkerRequest, type WorkerReply } from '../lib/projectSearchEngine.ts'

// The application TS config uses DOM types. Declare only the message surface
// needed here, rather than adding conflicting DOM and WebWorker globals.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage: (message: WorkerReply) => void
}
let engine: ReturnType<typeof createProjectSearchEngine> | undefined
scope.onmessage = ({ data }) => {
  if (data.type === 'init') {
    engine = createProjectSearchEngine(data.config)
    scope.postMessage({ type: 'ready' })
    return
  }
  if (!engine) throw Error('Search Worker not initialized')
  void engine.execute(data.command).then(reply => scope.postMessage({ type: 'reply', id: data.id, reply }))
}
