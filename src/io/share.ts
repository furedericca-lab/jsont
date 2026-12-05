import { decodeFragment, SHARE_MAX_BYTES } from './share-format'

type Request = { source: string } | { bytes: Uint8Array }
function run(request: Request, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const worker = new Worker(new URL('./share.worker.ts', import.meta.url), {
      type: 'module',
    })
    const finish = () => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      worker.terminate()
    }
    const fail = (error: unknown) => {
      finish()
      reject(error)
    }
    const abort = () => fail(signal?.reason)
    const timeout = setTimeout(
      () => fail(Error('Sharing took too long. Export a file instead.')),
      5000,
    )
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({
      data,
    }: MessageEvent<{ value: string } | { error: string }>) => {
      finish()
      if ('error' in data) reject(Error(data.error))
      else resolve(data.value)
    }
    worker.onerror = () => fail(Error('The share codec could not load.'))
    worker.postMessage(request)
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
