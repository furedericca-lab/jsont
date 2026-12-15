import { EXPANDED, MALFORMED, SHARE_MAX_BYTES } from './share-format'

// The five hex groups are exact, including hyphens and case. Everything else
// is just literal text or runs of decimal digits; no JSON parsing or coercion.
const tokens =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{10,128}|[0-9]{2,11}/g
const alphabet = '0123456789abcdef'

// v3: big-endian uint32 (hex byte count * 2 + decimal-delta flag), then
// literal UTF-8 with markers, then reversed decimal and hex byte streams.
// 0xf5..0xff never occur in UTF-8. Keep the literal runs together so Brotli
// sees repeating templates even when IDs, timestamps and amounts change.
export function packTokens(input: Uint8Array, delta: boolean) {
  const n = input.length
  if (n < 64 || n > SHARE_MAX_BYTES) return
  const body = new Uint8Array(n)
  const lanes = new Uint8Array(n)
  let pos = 0, written = 0, digits = 0, hex = n
  // A single-byte view keeps regex indices equal to byte offsets. Only
  // ASCII tokens are read from it. Non-ASCII text comes from input verbatim.
  const view = new TextDecoder('latin1').decode(input)
  // A two-digit tag plus its lane byte costs as much as the literal. In
  // numeric time series, leave timestamp pairs next to their punctuation
  // unless the rows also have separate two-digit measurement fields.
  const inlinePairs = !delta && /^[0-9T Z:.,;\t\r\n+-]+$/.test(view) &&
    !/[,;\t][+-]?\d{2}(?=[,;\s]|$)/.test(view)
  for (const match of view.matchAll(tokens)) {
    const s = match[0]
    if (inlinePairs && s.length === 2) continue
    body.set(input.subarray(pos, match.index), written)
    written += match.index - pos
    pos = match.index + s.length
    const uuid = s[8] === '-'
    if (uuid || /[a-f]/.test(s)) {
      const chars = uuid ? s.replaceAll('-', '') : s
      const count = chars.length >> 1
      body[written++] = 0xff
      body[written++] = uuid ? 0 : count
      for (let i = 0; i < 2 * count; i += 2)
        lanes[--hex] = parseInt(chars.slice(i, i + 2), 16)
      if (chars.length % 2) body[written++] = chars.charCodeAt(2 * count)
      continue
    }
    for (let i = 0; i < s.length; ) {
      const width = Math.min(11, s.length - i)
      if (width === 1) {
        body[written++] = s.charCodeAt(i++)
        continue
      }
      body[written++] = 0xf5 + width - 2
      const end = i + width
      if (width % 2) lanes[digits++] = Number(s[i++])
      for (; i < end; i += 2) lanes[digits++] = Number(s.slice(i, i + 2))
    }
  }
  body.set(input.subarray(pos), written)
  written += n - pos
  const count = n - hex
  const length = 4 + written + digits + count
  // Sparse tokens rarely repay another quality-11 pass. Never expand the
  // intermediate payload beyond the input or require a larger decode window.
  if (length > n || digits + count < Math.max(32, n / 32)) return
  const packed = new Uint8Array(length)
  new DataView(packed.buffer).setUint32(0, 2 * count + Number(delta))
  packed.set(body.subarray(0, written), 4)
  packed.set(lanes.subarray(0, digits).reverse(), 4 + written)
  packed.set(lanes.subarray(hex), length - count)
  return packed
}

export function unpackTokens(packed: Uint8Array) {
  if (packed.length <= 4 || packed.length > SHARE_MAX_BYTES)
    throw Error(MALFORMED)
  const header = new DataView(packed.buffer, packed.byteOffset, 4).getUint32(0)
  const hexStart = packed.length - (header >>> 1)
  if (hexStart <= 4) throw Error(MALFORMED)
  const out = new Uint8Array(SHARE_MAX_BYTES)
  let pos = 4, digits = hexStart, hex = packed.length, written = 0
  while (pos < digits) {
    const tag = packed[pos++]
    if (tag < 0xf5) {
      if (written >= SHARE_MAX_BYTES) throw Error(EXPANDED)
      out[written++] = tag
    } else if (tag === 0xff) {
      if (pos >= digits) throw Error(MALFORMED)
      const code = packed[pos++]
      const count = code || 16
      if (count < 5 || count > 64 || hex - count < hexStart)
        throw Error(MALFORMED)
      if (written + 2 * count + (code ? 0 : 4) > SHARE_MAX_BYTES)
        throw Error(EXPANDED)
      for (let i = 0; i < count; i++) {
        if (!code && (i === 4 || i === 6 || i === 8 || i === 10))
          out[written++] = 45
        const byte = packed[--hex]
        out[written++] = alphabet.charCodeAt(byte >> 4)
        out[written++] = alphabet.charCodeAt(byte & 15)
      }
    } else {
      const width = tag - 0xf5 + 2
      if (digits - Math.ceil(width / 2) < pos) throw Error(MALFORMED)
      if (written + width > SHARE_MAX_BYTES) throw Error(EXPANDED)
      for (let left = width; left > 0; ) {
        const value = packed[--digits]
        if (value >= (left % 2 ? 10 : 100)) throw Error(MALFORMED)
        if (left % 2 === 0) out[written++] = 48 + Math.floor(value / 10)
        out[written++] = 48 + (value % 10)
        left -= left % 2 ? 1 : 2
      }
    }
  }
  if (hex !== hexStart || digits === packed.length) throw Error(MALFORMED)
  return { bytes: out.subarray(0, written), delta: !!(header & 1) }
}
