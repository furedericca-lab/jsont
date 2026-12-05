import brotli from 'brotli-wasm'
import { requireJson } from '../json/syntax'
import { encodeFragment, SHARE_MAX_BYTES } from './share-format'

self.onmessage = async ({
  data,
}: MessageEvent<{ source: string } | { bytes: Uint8Array }>) => {
  try {
    const codec = await brotli
    if ('source' in data) {
      const bytes = new TextEncoder().encode(data.source)
      if (bytes.length > SHARE_MAX_BYTES)
        throw Error('This JSON is too large for a link. Export a file instead.')
      requireJson(data.source)
      self.postMessage({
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
          self.postMessage({ value: source })
        } finally {
          part.free()
        }
      } finally {
        decoder.free()
      }
    }
  } catch (e) {
    self.postMessage({
      error:
        e instanceof Error
          ? e.message
          : 'The share link could not be processed.',
    })
  }
}
