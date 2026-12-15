import { boundedText } from './files'
export type Saved = {
  id: string
  title: string
  source: string
  time: number
  textHint?: boolean
}
export type Prefs = {
  theme: 'light' | 'dark'
  font: 12 | 14 | 16 | 18
}
export const defaults: Prefs = {
  theme: 'light',
  font: 14,
}
const prefKey = 'jsont.preferences.v1'
export function readPrefs(): Prefs {
  try {
    // Legacy v1 language preferences have no effect; keep theme and size.
    const p = JSON.parse(localStorage.getItem(prefKey) ?? 'null')
    if (
      p &&
      ['light', 'dark'].includes(p.theme) &&
      [12, 14, 16, 18].includes(p.font)
    )
      return { theme: p.theme, font: p.font }
  } catch {
    /* setting unavailable */
  }
  return defaults
}
export function writePrefs(p: Prefs) {
  try {
    localStorage.setItem(prefKey, JSON.stringify(p))
  } catch {
    throw Error('Preferences could not be saved. Storage is disabled or full.')
  }
}
async function db() {
  return new Promise<IDBDatabase>((ok, fail) => {
    let r: IDBOpenDBRequest
    try {
      r = indexedDB.open('jsont.workspace', 1)
    } catch {
      fail(Error('Local files are unavailable.'))
      return
    }
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('documents'))
        r.result.createObjectStore('documents', { keyPath: 'id' })
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => fail(Error('Local files are unavailable.'))
    r.onblocked = () =>
      fail(Error('Close other workbench tabs to open the local database.'))
  })
}
async function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const d = await db()
  try {
    return await new Promise<T>((ok, fail) => {
      try {
        const tx = d.transaction('documents', mode),
          r = fn(tx.objectStore('documents'))
        tx.oncomplete = () => ok(r.result)
        tx.onabort = tx.onerror = () =>
          fail(Error('Local storage rejected this operation.'))
      } catch {
        fail(Error('Local storage rejected this operation.'))
      }
    })
  } finally {
    d.close()
  }
}
export async function listFiles() {
  const files = (await run('readonly', (s) => s.getAll())) as unknown[]
  if (
    !files.every((f) => {
      if (!f || typeof f !== 'object') return false
      const x = f as Saved
      return (
        typeof x.id === 'string' &&
        typeof x.title === 'string' &&
        typeof x.source === 'string' &&
        (x.textHint === undefined || typeof x.textHint === 'boolean') &&
        Number.isFinite(x.time)
      )
    })
  )
    throw Error('Invalid saved-file metadata. Current documents are unchanged.')
  return (files as Saved[]).sort((a, b) => b.time - a.time)
}
export function putFile(file: Saved) {
  boundedText(file.source)
  return run('readwrite', (s) => s.put(file))
}
export const deleteFile = (id: string) => run('readwrite', (s) => s.delete(id))
