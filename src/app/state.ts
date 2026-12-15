export const views = ['tree', 'text', 'column', 'table'] as const
export type View = (typeof views)[number]
export type Doc = {
  id: string
  title: string
  source: string
  revision: number
  lastSavedRevision: number
  view: View
  textHint?: boolean
  selectionPath: string
  undo: string[]
}
export const newDoc = (
  source = '',
  title = 'Untitled',
  view: View = 'tree',
  textHint = false,
): Doc => ({
  id: crypto.randomUUID(),
  title,
  source,
  revision: 0,
  lastSavedRevision: source ? -1 : 0,
  view,
  textHint,
  selectionPath: '$',
  undo: [],
})
export type State = { docs: Doc[]; active: string }
export type Action =
  | { type: 'add'; doc: Doc }
  | { type: 'open' | 'close'; id: string }
  | { type: 'update'; id: string; patch: Partial<Doc> }
  | { type: 'source'; id: string; source: string; remember?: boolean }
  | { type: 'undo'; id: string }
export function reduce(state: State, a: Action): State {
  if (a.type === 'add')
    return { docs: [...state.docs, a.doc], active: a.doc.id }
  if (a.type === 'open')
    return state.docs.some((d) => d.id === a.id)
      ? { ...state, active: a.id }
      : state
  if (a.type === 'close') {
    const i = state.docs.findIndex((d) => d.id === a.id)
    const docs = state.docs.filter((d) => d.id !== a.id)
    if (!docs.length) docs.push(newDoc())
    return {
      docs,
      active:
        state.active === a.id ? docs[Math.max(0, i - 1)].id : state.active,
    }
  }
  return {
    ...state,
    docs: state.docs.map((d) => {
      if (d.id !== a.id) return d
      if (a.type === 'update') return { ...d, ...a.patch }
      if (a.type === 'source')
        return d.source === a.source
          ? d
          : {
              ...d,
              source: a.source,
              revision: d.revision + 1,
              undo: a.remember ? [...d.undo.slice(-4), d.source] : d.undo,
            }
      if (a.type === 'undo' && d.undo.length)
        return {
          ...d,
          source: d.undo.at(-1)!,
          undo: d.undo.slice(0, -1),
          revision: d.revision + 1,
        }
      return d
    }),
  }
}
