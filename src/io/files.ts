import { MAX_BYTES, utf8 } from '../json/syntax'
export const safeName = (text: string) =>
  text
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 100)
    .replace(/^\.+/, '') || 'document'
function decode(bytes: Uint8Array) {
  if (bytes.length > MAX_BYTES) throw Error('Maximum import size is 5 MiB.')
  let s: string
  try {
    s = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw Error('Expected a UTF-8 text file.')
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))
    throw Error('Binary or unsupported control bytes.')
  return s
}
export async function importFile(file: File) {
  if (file.size > MAX_BYTES) throw Error('Maximum import size is 5 MiB.')
  return decode(new Uint8Array(await file.arrayBuffer()))
}
export function httpsUrl(text: string) {
  let u: URL
  try {
    u = new URL(text.trim())
  } catch {
    throw Error('Enter an absolute HTTPS URL.')
  }
  if (u.protocol !== 'https:' || u.username || u.password)
    throw Error('Only HTTPS URLs without credentials are allowed.')
  return u
}
export async function importUrl(u: URL, cancel: AbortSignal) {
  const sig = AbortSignal.any([cancel, AbortSignal.timeout(8000)])
  try {
    const r = await fetch(u, {
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: sig,
    })
    if (!r.ok) throw Error('Remote response failed: HTTP ' + r.status)
    if (Number(r.headers.get('content-length')) > MAX_BYTES)
      throw Error('Maximum import size is 5 MiB.')
    if (!r.body) throw Error('Empty response body.')
    const read = r.body.getReader()
    const pieces: Uint8Array[] = []
    let n = 0
    try {
      while (true) {
        const v = await read.read()
        if (v.done) break
        n += v.value.length
        if (n > MAX_BYTES) {
          void read.cancel()
          throw Error('Maximum import size is 5 MiB.')
        }
        pieces.push(v.value)
      }
    } finally {
      read.releaseLock()
    }
    const bytes = new Uint8Array(n)
    let p = 0
    for (const c of pieces) {
      bytes.set(c, p)
      p += c.length
    }
    sig.throwIfAborted()
    return decode(bytes)
  } catch (e) {
    cancel.throwIfAborted()
    if (e instanceof TypeError || sig.aborted)
      throw Error(
        'HTTPS import failed. Check CORS, redirects, reachability, or timeout.',
      )
    throw e
  }
}
export function download(
  text: string | Blob,
  name: string,
  type = 'text/plain;charset=utf-8',
) {
  const url = URL.createObjectURL(
      typeof text === 'string' ? new Blob([text], { type }) : text,
    ),
    link = document.createElement('a')
  link.href = url
  link.download = safeName(name)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
export function boundedText(s: string, max = MAX_BYTES) {
  if (utf8(s) > max) throw Error('Content exceeds the permitted size.')
  return s
}
