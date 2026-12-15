import brotli from 'brotli-wasm'
import { packShare, unpackShare } from './share-codec'
import {
  encodeFragment,
  type ShareRequest,
  type ShareResponse,
} from './share-format'

const send = (response: ShareResponse) => self.postMessage(response)
void brotli.then(
  () => send({ ready: true }),
  () => send({ error: '无法加载分享组件，请刷新后重试。' }),
)

self.onmessage = async ({ data }: MessageEvent<ShareRequest>) => {
  try {
    const codec = await brotli
    if ('source' in data) {
      const { bytes, mode } = packShare(data.source, codec)
      send({ value: encodeFragment(bytes, mode) })
    } else {
      send({ value: unpackShare(data, codec) })
    }
  } catch (e) {
    send({ error: e instanceof Error ? e.message : '处理分享内容失败。' })
  }
}
