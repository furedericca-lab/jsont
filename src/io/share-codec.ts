import type { BrotliWasmType } from 'brotli-wasm'
import { parse, utf8 } from '../json/syntax'
import { packPhrases, unpackPhrases } from './share-dictionary'
import { packTokens, unpackTokens } from './share-tokens'
import {
  EXPANDED,
  fragmentLength,
  MALFORMED,
  SHARE_MAX_BYTES,
  TOO_LARGE,
  type ShareMode,
  type SharePacket,
} from './share-format'

const isDigit = (b: number) => b >= 48 && b <= 57

// Predict each run of ASCII digits from the last run with the same preceding
// non-digit context. Subtract/add right-to-left, modulo 10^width. The run's
// width and separators never change, so the inverse has the same context,
// even for hash collisions, leading zeros and values too large for Number.
export function decimalDelta(input: Uint8Array, inverse = false) {
  const out = new Uint8Array(input)
  const original = inverse ? out : input
  const previous = new Uint32Array(4096)
  let context = 0
  for (let i = 0; i < input.length; ) {
    if (!isDigit(input[i])) {
      context = (context * 17 + input[i++]) & 4095
      continue
    }
    const start = i
    while (i < input.length && isDigit(input[i])) i++
    let ref = previous[context] - 1
    previous[context] = i
    context = 0
    let carry = 0
    for (let j = i - 1; j >= start; j--) {
      const prior = ref >= 0 && isDigit(original[ref]) ? original[ref--] - 48 : 0
      const n = prior + carry
      const d = input[j] - 48 + (inverse ? n : -n)
      out[j] = 48 + ((d + 10) % 10)
      carry = d < 0 || d >= 10 ? 1 : 0
    }
  }
  return out
}

function utf16le(source: string) {
  const bytes = new Uint8Array(2 * source.length)
  for (let i = 0; i < source.length; i++) {
    const unit = source.charCodeAt(i)
    bytes[2 * i] = unit & 255
    bytes[2 * i + 1] = unit >> 8
  }
  return bytes
}

// Compare final URL lengths (including the mode), keeping the old encoding
// on ties. Never minify, serialize a parsed value or wrap the user's text.
export function packShare(source: string, codec: BrotliWasmType): SharePacket {
  if (!source.length) throw Error('请先输入要分享的内容。')
  if (source.length > SHARE_MAX_BYTES) throw Error(TOO_LARGE)
  if (/[\uD800-\uDFFF]/u.test(source))
    throw Error('内容含有不完整的 Unicode 字符，请修正后再分享。')
  const raw = new TextEncoder().encode(source)
  if (raw.length > SHARE_MAX_BYTES) throw Error(TOO_LARGE)
  const started = performance.now()
  const json = parse(source).kind === 'valid'
  const compress = (input: Uint8Array) => codec.compress(input, { quality: 11 })
  let best: SharePacket = { mode: json ? 'json' : 'text', bytes: compress(raw) }
  const consider = (input: Uint8Array, mode: ShareMode) => {
    const bytes = compress(input)
    if (fragmentLength(bytes, mode) < fragmentLength(best.bytes, best.mode))
      best = { mode, bytes }
  }
  let tokenSource: Uint8Array = raw
  if (/[0-9]/.test(source)) {
    const delta = decimalDelta(raw)
    if (delta.some((b, i) => b !== raw[i])) {
      const mode = json ? 'jsonDelta' : 'textDelta'
      consider(delta, mode)
      if (best.mode === mode) tokenSource = delta
    }
  }
  if (2 * source.length < raw.length)
    consider(utf16le(source), json ? 'jsonWide' : 'textWide')
  // At most one additional high-quality pass. Keep the best v1/v2 result
  // if the device is slow or the optional Brotli call cannot complete.
  if (performance.now() - started < 2000) {
    const packed = packTokens(tokenSource, tokenSource !== raw)
    const phrases = !packed && !json ? packPhrases(source, raw.length) : undefined
    try {
      if (packed) consider(packed, json ? 'jsonTokens' : 'textTokens')
      else if (phrases) consider(phrases.bytes, phrases.mode)
    } catch {
      return best
    }
  }
  return best
}

function decompress(bytes: Uint8Array, codec: BrotliWasmType) {
  const decoder = new codec.DecompressStream()
  try {
    let part: ReturnType<typeof decoder.decompress>
    try {
      part = decoder.decompress(bytes, SHARE_MAX_BYTES + 1)
    } catch {
      throw Error(MALFORMED)
    }
    try {
      if (
        decoder.total_out() > SHARE_MAX_BYTES ||
        part.code === codec.BrotliStreamResultCode.NeedsMoreOutput
      )
        throw Error(EXPANDED)
      if (
        part.code !== codec.BrotliStreamResultCode.ResultSuccess ||
        part.input_offset !== bytes.length
      )
        throw Error(MALFORMED)
      return part.buf
    } finally {
      part.free()
    }
  } finally {
    decoder.free()
  }
}

export function unpackShare({ mode, bytes }: SharePacket, codec: BrotliWasmType) {
  let data = decompress(bytes, codec)
  const wide = mode === 'jsonWide' || mode === 'textWide'
  let delta = mode === 'jsonDelta' || mode === 'textDelta'
  if (mode === 'jsonTokens' || mode === 'textTokens') {
    const tokens = unpackTokens(data)
    data = tokens.bytes
    delta = tokens.delta
  } else if (mode === 'textChinese' || mode === 'textEnglish') {
    data = unpackPhrases(data, mode)
  }
  let source: string
  try {
    source = new TextDecoder(wide ? 'utf-16le' : 'utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(delta ? decimalDelta(data, true) : data)
  } catch {
    throw Error(MALFORMED)
  }
  if (wide && utf8(source) > SHARE_MAX_BYTES) throw Error(EXPANDED)
  if (
    !source.length ||
    (mode.startsWith('json') && parse(source).kind !== 'valid')
  )
    throw Error(MALFORMED)
  return source
}
