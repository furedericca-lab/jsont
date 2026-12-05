import brotli from 'brotli-wasm'
import { requireJson } from '../json/syntax'
import {
  encodeFragment,
  SHARE_MAX_BYTES,
  type ShareRequest,
  type ShareResponse,
} from './share-format'

const send = (response: ShareResponse) => self.postMessage(response)
void brotli.then(
  () => send({ ready: true }),
  () => send({ error: 'The share codec could not load.' }),
)

self.onmessage = async ({ data }: MessageEvent<ShareRequest>) => {
  try {
    const codec = await brotli
    if ('source' in data) {
      const bytes = new TextEncoder().encode(data.source)
      if (bytes.length > SHARE_MAX_BYTES)
        throw Error('This JSON is too large for a link. Export a file instead.')
      requireJson(data.source)
      send({
        value: encodeFragment(codec.compress(bytes, { quality: 11 })),
      })
    } else {
      const decoder = new codec.DecompressStream()
      try {
        let part: ReturnType<typeof decoder.decompress>
        try {
          part = decoder.decompress(data.bytes, SHARE_MAX_BYTES + 1)
        } catch {
          throw Error('The share link does not contain valid Brotli JSON.')
        }
        try {
          if (
            decoder.total_out() > SHARE_MAX_BYTES ||
            part.code === codec.BrotliStreamResultCode.NeedsMoreOutput
          )
            throw Error(
              `The shared JSON exceeds the ${SHARE_MAX_BYTES / 1024} KiB limit.`,
            )
          if (
            part.code !== codec.BrotliStreamResultCode.ResultSuccess ||
            part.input_offset !== data.bytes.length
          )
            throw Error('The share link does not contain valid Brotli JSON.')
          const source = new TextDecoder('utf-8', {
            fatal: true,
            ignoreBOM: true,
          }).decode(part.buf)
          requireJson(source)
          send({ value: source })
        } finally {
          part.free()
        }
      } finally {
        decoder.free()
      }
    }
  } catch (e) {
    send({
      error:
        e instanceof Error
          ? e.message
          : 'The share link could not be processed.',
    })
  }
}
