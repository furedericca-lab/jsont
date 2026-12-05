export const HASH_MAX = 8000
export const SHARE_MAX_BYTES = 128 * 1024
export type ShareRequest = { source: string } | { bytes: Uint8Array }
export type ShareResponse = { ready: true } | { value: string } | { error: string }
const PREFIX = '#s=v1.'
export function encodeFragment(bytes: Uint8Array) {
  const value =
    PREFIX +
    btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join(''))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  if (value.length > HASH_MAX)
    throw Error('This JSON is too large for a link. Export a file instead.')
  return value
}
export function decodeFragment(hash: string) {
  if (hash.length > HASH_MAX || !/^#s=v1\.[A-Za-z0-9_-]+$/.test(hash))
    throw Error('Unsupported or oversized share link.')
  try {
    const bytes = Uint8Array.from(
      atob(hash.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')),
      (x) => x.charCodeAt(0),
    )
    if (encodeFragment(bytes) !== hash) throw Error()
    return bytes
  } catch {
    throw Error('Malformed share link.')
  }
}
