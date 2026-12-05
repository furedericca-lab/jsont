import {
  MAX_RESULT,
  type Job,
  type QueryRequest,
  type QueryResponse,
  type Reply,
} from './protocol'
export * from './protocol'
export function runQuery(job: Job, receive: (result: Reply) => void) {
  const w = new Worker(new URL('./query.worker.ts', import.meta.url), {
    type: 'module',
  })
  let active = true
  let ready = false
  const stop = () => {
    if (!active) return
    active = false
    clearTimeout(timer)
    w.terminate()
  }
  const error = (error: string) => {
    if (!active) return
    stop()
    receive({ id: job.id, revision: job.revision, ok: false, error })
  }
  let timer = setTimeout(
    () => error('The query engine took too long to load. Try again.'),
    20000,
  )
  const send = (request: QueryRequest) => w.postMessage(request)
  w.onmessage = ({ data }: MessageEvent<QueryResponse>) => {
    if (!active) return
    if (
      !data ||
      typeof data !== 'object' ||
      data.id !== job.id ||
      data.revision !== job.revision
    )
      return error('Unexpected worker response.')
    if ('ready' in data) {
      if (ready || data.ready !== true)
        return error('Unexpected worker response.')
      ready = true
      clearTimeout(timer)
      timer = setTimeout(() => error('Time limit (2 s). Query cancelled.'), 2000)
      send({ execute: true })
      return
    }
    if (
      typeof data.ok !== 'boolean' ||
      (data.ok
        ? !ready || typeof data.text !== 'string' || data.text.length > MAX_RESULT
        : typeof data.error !== 'string')
    )
      return error('Unexpected worker response.')
    stop()
    receive(data)
  }
  w.onerror = () => error('Tool worker could not start.')
  send({ job })
  return stop
}
