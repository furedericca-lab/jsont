export const HASH_MAX = 8000
export const SHARE_MAX_BYTES = 128 * 1024
export const TOO_LARGE = '内容超过 128 KiB。请改用文件传递。'
export const EXPANDED = '分享内容超过 128 KiB。请改用文件传递。'
export const MALFORMED = '分享链接已损坏或内容不完整。'

// The original v1 is strictly Brotli JSON. v2 carries a kind (j/t) and
// reversible byte transform (u: UTF-8, d: decimal delta, w: UTF-16LE read only).
// v3 packs decimal and hex token streams or uses a frozen phrase table.
// v4.j shares v4.c's codebook but restores a validated JSON document.
const prefixes = {
  json: '#s=v1.',
  text: '#s=v2.tu.',
  jsonDelta: '#s=v2.jd.',
  textDelta: '#s=v2.td.',
  jsonWide: '#s=v2.jw.',
  textWide: '#s=v2.tw.',
  jsonTokens: '#s=v3.j.',
  textTokens: '#s=v3.t.',
  textChinese: '#s=v3.c.',
  textEnglish: '#s=v3.e.',
  textChinese1k: '#s=v4.c.',
  textEnglish1k: '#s=v4.e.',
  jsonChinese1k: '#s=v4.j.',
} as const
export type ShareMode = keyof typeof prefixes
export type SharePacket = { bytes: Uint8Array; mode: ShareMode }
export type ShareRequest = { source: string } | SharePacket
export type ShareResponse = { ready: true } | { value: string } | { error: string }

const modes = Object.keys(prefixes) as ShareMode[]
const modeOf = (hash: string) => modes.find((mode) => hash.startsWith(prefixes[mode]))
export const isTextFragment = (hash: string) => modeOf(hash)?.startsWith('text') ?? false
export const fragmentLength = (bytes: Uint8Array, mode: ShareMode) =>
  prefixes[mode].length + Math.ceil((bytes.length * 4) / 3)

// Compare the serialized fragment, not the intermediate byte stream. Integer
// arithmetic makes exactly 3% inclusive regardless of floating-point rounding.
export const meetsShareSavings = (candidate: number, baseline: number) =>
  candidate * 100 <= baseline * 97

export function encodeFragment(bytes: Uint8Array, mode: ShareMode = 'json') {
  if (fragmentLength(bytes, mode) > HASH_MAX)
    throw Error('链接超过 8,000 个字符。请改用文件传递。')
  return (
    prefixes[mode] +
    btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join(''))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  )
}

export function decodeFragment(hash: string): SharePacket {
  const mode = modeOf(hash)
  if (!mode || hash.length > HASH_MAX)
    throw Error('分享链接格式不支持或已超过 8,000 个字符。')
  const value = hash.slice(prefixes[mode].length)
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw Error(MALFORMED)
  try {
    const bytes = Uint8Array.from(
      atob(value.replace(/-/g, '+').replace(/_/g, '/')),
      (x) => x.charCodeAt(0),
    )
    if (encodeFragment(bytes, mode) !== hash) throw Error()
    return { bytes, mode }
  } catch {
    throw Error(MALFORMED)
  }
}
