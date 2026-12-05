import {
  decodeFragment,
  SHARE_MAX_BYTES,
  type ShareRequest,
  type ShareResponse,
} from './share-format'

function run(request: ShareRequest, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const worker = new Worker(new URL('./share.worker.ts', import.meta.url), {
      type: 'module',
    })
    let active = true
    let ready = false
    const finish = () => {
      active = false
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      worker.terminate()
    }
    const fail = (error: unknown) => {
      if (!active) return
      finish()
      reject(error)
    }
    const abort = () => fail(signal?.reason)
    let timeout = setTimeout(
      () => fail(Error('The share codec took too long to load. Try again.')),
      20000,
    )
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }: MessageEvent<ShareResponse>) => {
      if (!active) return
      if (!data || typeof data !== 'object')
        return fail(Error('Unexpected share worker response.'))
      if ('ready' in data) {
        if (ready || data.ready !== true)
          return fail(Error('Unexpected share worker response.'))
        ready = true
        clearTimeout(timeout)
        timeout = setTimeout(
          () => fail(Error('Sharing took too long. Export a file instead.')),
          5000,
        )
        worker.postMessage(request)
        return
      }
      if ('error' in data && typeof data.error === 'string')
        return fail(Error(data.error))
      if (!ready || !('value' in data) || typeof data.value !== 'string')
        return fail(Error('Unexpected share worker response.'))
      finish()
      resolve(data.value)
    }
    worker.onerror = () => fail(Error('The share codec could not load.'))
  })
}
export async function fragment(source: string, signal?: AbortSignal) {
  if (source.length > SHARE_MAX_BYTES)
    throw Error('This JSON is too large for a link. Export a file instead.')
  return run({ source }, signal)
}
export async function unfragment(hash: string, signal?: AbortSignal) {
  return hash ? run({ bytes: decodeFragment(hash) }, signal) : ''
}
