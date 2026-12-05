import { MAX_RESULT, type Job, type Reply } from './protocol'
export * from './protocol'
export function runQuery(job: Job, receive: (result: Reply) => void) {
  const w = new Worker(new URL('./query.worker.ts', import.meta.url), {
    type: 'module',
  })
  const stop = () => {
    clearTimeout(timer)
    w.terminate()
  }
  const error = (error: string) => {
    stop()
    receive({ ...job, ok: false, error })
  }
  const timer = setTimeout(
    () => error('Time limit (2 s). Query cancelled.'),
    2000,
  )
  w.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (
      !data ||
      data.id !== job.id ||
      data.revision !== job.revision ||
      typeof data.ok !== 'boolean' ||
      (data.ok
        ? typeof data.text !== 'string' || data.text.length > MAX_RESULT
        : typeof data.error !== 'string')
    ) {
      error('Unexpected worker response.')
      return
    }
    stop()
    receive(data)
  }
  w.onerror = () => error('Tool worker could not start.')
  w.postMessage(job)
  return stop
}
