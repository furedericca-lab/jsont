import { EXPANDED, MALFORMED, SHARE_MAX_BYTES } from './share-format'
import { chineseWords, englishWords } from './share-v4-words'

const words = {
  textChinese1k: chineseWords, jsonChinese1k: chineseWords, textEnglish1k: englishWords,
}
type Mode = keyof typeof words
const encoder = new TextEncoder()

// At UTF-8 scalar boundaries 0x80..0xbf cannot start a literal. The 960
// remaining IDs use 0xf5..0xfc (invalid UTF-8) and a byte in 0x20..0x97.
// The worker can therefore copy all literal text verbatim, without escapes.
export function packLargePhrases(source: string, size: number, json = false) {
  if (size < 64 || size > SHARE_MAX_BYTES) return
  // Reuse the Chinese table for prose-heavy JSON. Skip regular structured
  // records cheaply rather than adding another Brotli trial to every share.
  if (json && size <= 2 * source.length) return
  const chinese = /[\u4e00-\u9fff]/u.test(source)
  if (json && !chinese) return
  const mode: Mode = json ? 'jsonChinese1k' : chinese ? 'textChinese1k' : 'textEnglish1k'
  const book = words[mode]
  const index = new Map<string, number[]>()
  book.forEach((word, id) => {
    const bucket = index.get(word[0]) ?? []
    bucket.push(id)
    index.set(word[0], bucket)
  })
  for (const bucket of index.values())
    bucket.sort((a, b) => book[b].length - book[a].length)

  const out = new Uint8Array(size)
  let start = 0, written = 0
  function literal(end: number) {
    if (end > start)
      written += encoder.encodeInto(source.slice(start, end), out.subarray(written)).written
  }
  for (let i = 0; i < source.length; i++) {
    const bucket = index.get(source[i])
    if (!bucket) continue
    // Do not match English phrases partway through an unrelated word.
    if (mode === 'textEnglish1k' && i > 0 &&
        /[a-zA-Z]/.test(source[i - 1]) && /[a-zA-Z]/.test(source[i])) continue
    const id = bucket.find(n => source.startsWith(book[n], i))
    if (id === undefined) continue
    literal(i)
    if (id < 64) out[written++] = 0x80 + id
    else {
      out[written++] = 0xf5 + Math.floor((id - 64) / 120)
      out[written++] = 0x20 + ((id - 64) % 120)
    }
    start = i + book[id].length
    i = start - 1
  }
  if (!start) return
  literal(source.length)
  if (size - written < Math.max(12, size / 128)) return
  return { mode, bytes: out.subarray(0, written) }
}

// The outer fatal TextDecoder validates all literal UTF-8. Check expansion
// before writing, even when a tiny compressed link contains only long tags.
export function unpackLargePhrases(data: Uint8Array, mode: Mode) {
  const book = words[mode]
  const out = new Uint8Array(SHARE_MAX_BYTES)
  let written = 0
  for (let i = 0; i < data.length;) {
    const tag = data[i]
    if ((tag & 0xc0) === 0x80 || tag >= 0xf5) {
      let id = tag - 0x80
      if (tag >= 0xf5) {
        if (++i >= data.length || tag > 0xfc || data[i] < 0x20 || data[i] > 0x97)
          throw Error(MALFORMED)
        id = 64 + (tag - 0xf5) * 120 + data[i] - 0x20
      }
      const word = book[id]
      const result = encoder.encodeInto(word, out.subarray(written))
      if (result.read !== word.length) throw Error(EXPANDED)
      written += result.written
      i++
    } else {
      const width = tag < 0x80 ? 1 : tag < 0xe0 ? 2 : tag < 0xf0 ? 3 : 4
      if (tag === 0xc0 || tag === 0xc1 || i + width > data.length) throw Error(MALFORMED)
      if (written + width > out.length) throw Error(EXPANDED)
      for (let j = 0; j < width; j++) out[written++] = data[i++]
    }
  }
  if (written <= data.length) throw Error(MALFORMED)
  return out.subarray(0, written)
}
