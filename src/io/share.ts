import { requireJson } from '../json/syntax'
export const HASH_MAX = 6000
export function fragment(source: string) {
  requireJson(source)
  const bytes = new TextEncoder().encode(source)
  if (bytes.length > HASH_MAX)
    throw Error('This JSON is too large for a link. Export a file instead.')
  const hash =
    '#s=v1.' +
    btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join(''))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  if (hash.length > HASH_MAX)
    throw Error('This JSON is too large for a link. Export a file instead.')
  return hash
}
export function unfragment(hash: string) {
  if (!hash) return ''
  if (hash.length > HASH_MAX || !/^#s=v1\.[A-Za-z0-9_-]+$/.test(hash))
    throw Error('Unsupported or oversized share link.')
  try {
    const s = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(
        atob(hash.slice(6).replace(/-/g, '+').replace(/_/g, '/')),
        (x) => x.charCodeAt(0),
      ),
    )
    requireJson(s)
    if (fragment(s) !== hash) throw Error()
    return s
  } catch {
    throw Error('The share link does not contain valid UTF-8 JSON.')
  }
}
