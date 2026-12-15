import {
  decodeFragment,
  SHARE_MAX_BYTES,
  TOO_LARGE,
  type ShareRequest,
  type ShareResponse,
} from './share-format'

export { isTextFragment } from './share-format'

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
      () => fail(Error('分享组件加载超时，请重试。')),
      20000,
    )
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }: MessageEvent<ShareResponse>) => {
      if (!active) return
      if (!data || typeof data !== 'object')
        return fail(Error('分享组件返回异常，请重试。'))
      if ('ready' in data) {
        if (ready || data.ready !== true)
          return fail(Error('分享组件返回异常，请重试。'))
        ready = true
        clearTimeout(timeout)
        timeout = setTimeout(
          () => fail(Error('处理超时，请改用文件传递。')),
          5000,
        )
        worker.postMessage(request)
        return
      }
      if ('error' in data && typeof data.error === 'string')
        return fail(Error(data.error))
      if (!ready || !('value' in data) || typeof data.value !== 'string')
        return fail(Error('分享组件返回异常，请重试。'))
      finish()
      resolve(data.value)
    }
    worker.onerror = () => fail(Error('无法加载分享组件，请刷新后重试。'))
  })
}
export async function fragment(source: string, signal?: AbortSignal) {
  if (source.length > SHARE_MAX_BYTES) throw Error(TOO_LARGE)
  return run({ source }, signal)
}
export async function unfragment(hash: string, signal?: AbortSignal) {
  return hash ? run(decodeFragment(hash), signal) : ''
}
