import { useMemo, useState, type ReactNode } from 'react'
import {
  entries,
  pointer,
  raw,
  rootEntry,
  type Entry,
  type Ast,
} from '../json/syntax'
import { type T } from '../ui/i18n'
export function describe(s: string, e: Entry) {
  const n = e.node
  return n.type === 'object'
    ? '{ ' + (n.children?.length ?? 0) + ' }'
    : n.type === 'array'
      ? '[ ' + (n.children?.length ?? 0) + ' ]'
      : n.length > 240
        ? s.slice(n.offset, n.offset + 240) + '…'
        : raw(s, n)
}
function lineIndex(s: string) {
  const offsets = [0]
  for (let i = 0; i < s.length; i++)
    if (s[i] === '\n' || (s[i] === '\r' && s[i + 1] !== '\n'))
      offsets.push(i + 1)
  return (v: number) => {
    let l = 0,
      r = offsets.length
    while (l + 1 < r) {
      const m = (l + r) >> 1
      if (offsets[m] <= v) l = m
      else r = m
    }
    return l + 1
  }
}
function getEntry(root: Entry, id: string) {
  let at = root
  for (const part of id.split('/').slice(1)) {
    const n = entries(at, 1, Number(part))[0]
    if (!n) return root
    at = n
  }
  return at
}
export const selectedEntry = (root: Ast, id: string) =>
  getEntry(rootEntry(root), id)
type Props = {
  source: string
  root: Ast
  selection: string
  select: (e: Entry) => void
  t: T
  editable?: boolean
  edit?: (e: Entry) => void
  nav?: boolean
  actions?: ReactNode
}
export function Tree(props: Props) {
  const { t, root, source, selection, select, edit, editable, nav } = props
  const [overrides, set] = useState<Record<string, boolean>>({}),
    [mode, setMode] = useState<0 | 1 | 2>(0),
    [from, setFrom] = useState(0),
    [pageSize, setPageSize] = useState(220),
    [filter, setFilter] = useState('')
  const line = useMemo(() => lineIndex(source), [source])
  const { rows, searchLimited } = useMemo(() => {
    const result: {
      e: Entry
      depth: number
      branch: boolean
      open: boolean
      end?: boolean
      more?: boolean
    }[] = []
    const tree = rootEntry(root)
    const needle = filter.trim().toLowerCase()
    let scan = 0
    function walk(e: Entry, depth: number) {
      if (result.length >= pageSize + from || depth > 128) return
      if (needle && ++scan > 4000) return
      const branch = e.node.type === 'object' || e.node.type === 'array'
      const open =
        branch &&
        (Object.hasOwn(overrides, e.id)
          ? overrides[e.id]
          : mode === 2 || (mode === 0 && depth < 4))
      if (
        !needle ||
        e.label.toLowerCase().includes(needle) ||
        pointer(e.path).toLowerCase().includes(needle)
      )
        result.push({ e, depth, branch, open })
      if (open || needle) {
        const max = Math.min(
          e.node.children?.length ?? 0,
          needle ? Infinity : pageSize + from,
        )
        for (
          let i = 0;
          i < max &&
          result.length < pageSize + from &&
          (!needle || scan <= 4000);
          i++
        ) {
          const next = entries(e, 1, i)[0]
          if (next) walk(next, depth + 1)
        }
      }
      if (
        !nav &&
        open &&
        (e.node.children?.length ?? 0) > 0 &&
        result.length < pageSize + from
      )
        result.push({ e, depth, branch, open, end: true })
    }
    walk(tree, 0)
    return { rows: result, searchLimited: !!needle && scan > 4000 }
  }, [root, overrides, mode, pageSize, from, filter, nav])
  return (
    <section
      className={'tree-view ' + (nav ? 'nav-tree' : '')}
      aria-label={t(nav ? 'Navigation' : 'Tree')}
    >
      <div className="view-head">
        <span
          className="path"
          title={pointer(getEntry(rootEntry(root), selection).path)}
        >
          {'$' + pointer(getEntry(rootEntry(root), selection).path)}
        </span>
        {nav ? (
          <input
            aria-label={t('Search paths')}
            placeholder={t('Search paths')}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setFrom(0)
            }}
          />
        ) : (
          <div className="row actions">
            {props.actions}
            <button
              onClick={() => {
                setMode(2)
                set({})
                setFrom(0)
              }}
            >
              {t('Expand all')}
            </button>
            <button
              onClick={() => {
                setMode(1)
                set({})
                setFrom(0)
              }}
            >
              {t('Collapse all')}
            </button>
          </div>
        )}
      </div>
      {searchLimited && (
        <p className="notice panel-pad" role="status">
          {t(
            'Search checked only the first 4,000 nodes. Browse deeper paths in Tree or Text.',
          )}
        </p>
      )}
      {nav && filter.trim() && !rows.length && !searchLimited && (
        <p className="panel-pad" role="status">
          {t('No matching paths.')}
        </p>
      )}
      <div className="tree-scroll" role="list">
        {rows.slice(from).map(({ e, depth, branch, open, end }) => (
          <div
            className={
              'tree-row ' + (!end && selection === e.id ? 'selected' : '')
            }
            key={e.id + (end ? '-end' : '')}
            role="listitem"
          >
            {!nav && (
              <span className="gutter">
                {line(e.node.offset + (end ? e.node.length - 1 : 0))}
              </span>
            )}
            <div
              className="tree-node"
              style={{ paddingInlineStart: Math.min(depth, 20) * 15 }}
            >
              {end ? (
                <span className="closing-brace">
                  {e.node.type === 'object' ? '}' : ']'}
                </span>
              ) : (
                <>
                  <button
                    className="disclose"
                    disabled={!branch}
                    tabIndex={branch ? 0 : -1}
                    aria-label={(open ? 'Collapse ' : 'Expand ') + e.label}
                    aria-expanded={branch ? open : undefined}
                    onClick={() => set((x) => ({ ...x, [e.id]: !open }))}
                  >
                    {branch ? (open ? '▾' : '▸') : '·'}
                  </button>
                  <button
                    className="node-value"
                    aria-label={t('Select node') + ' ' + e.label}
                    onClick={() => select(e)}
                    onDoubleClick={() => editable && edit?.(e)}
                  >
                    {(nav || e.id !== '$' || !branch) && (
                      <span className="key">
                        {!nav && e.owner?.type === 'property'
                          ? JSON.stringify(e.label)
                          : e.label}
                      </span>
                    )}
                    {!nav && (
                      <>
                        {(e.id !== '$' || !branch) && (
                          <span className="punct">: </span>
                        )}
                        <span className={'token ' + e.node.type}>
                          {branch && open
                            ? (e.node.type === 'object' ? '{' : '[') +
                              ((e.node.children?.length ?? 0)
                                ? ''
                                : e.node.type === 'object'
                                  ? '}'
                                  : ']')
                            : describe(source, e)}
                        </span>
                      </>
                    )}
                  </button>
                  {editable && edit && (
                    <button
                      className="edit-node"
                      onClick={() => edit(e)}
                      aria-label={'Edit ' + e.label}
                    >
                      ✎
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
        {from > 0 && (
          <button
            className="inline-more"
            onClick={() => setFrom(Math.max(0, from - pageSize))}
          >
            {t('Show previous')}
          </button>
        )}
        {rows.length >= from + pageSize && (
          <button
            className="inline-more"
            onClick={() => {
              setFrom(from + pageSize)
              setPageSize(Math.min(400, pageSize))
            }}
          >
            {t('Show more')}
          </button>
        )}
      </div>
    </section>
  )
}
export function Table({ root, source, selection, select, t }: Props) {
  const [stack, setStack] = useState<string[]>(['$']),
    [limit, setLimit] = useState(100),
    [density, setDensity] = useState(false)
  const e = getEntry(rootEntry(root), stack.at(-1) ?? '$')
  const children = entries(e, limit)
  const objectRows =
    e.node.type === 'array' && children.some((r) => r.node.type === 'object')
  const availableCols = objectRows
    ? [...new Set(children.flatMap((r) => entries(r, 32).map((c) => c.label)))]
    : []
  const cols = availableCols.slice(0, 24)
  const columnsLimited =
    objectRows &&
    (availableCols.length > 24 ||
      children.some(
        (r) => r.node.type === 'object' && (r.node.children?.length ?? 0) > 32,
      ))
  const drill = (entry: Entry) => {
    select(entry)
    if (entry.node.type === 'object' || entry.node.type === 'array') {
      setStack((x) => [...x, entry.id])
      setLimit(100)
    }
  }
  return (
    <section className="table-view" aria-label={t('Table')}>
      <div className="view-head">
        <div className="row path">
          {stack.map((s, i) => (
            <button
              key={s}
              onClick={() => {
                setStack(stack.slice(0, i + 1))
                setLimit(100)
              }}
            >
              {i === 0 ? '$' : getEntry(rootEntry(root), s).label}
            </button>
          ))}
        </div>
        <button onClick={() => setDensity((x) => !x)}>
          {t(density ? 'Comfortable' : 'Compact')}
        </button>
      </div>
      {columnsLimited && (
        <p className="notice panel-pad" role="status">
          {t(
            'Column preview is limited to 24 columns. Open a row to see its remaining fields.',
          )}
        </p>
      )}
      <div className={'data-scroll ' + (density ? 'compact' : '')}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('Name')}</th>
              {cols.length ? (
                cols.map((c) => (
                  <th scope="col" key={c}>
                    {c}
                  </th>
                ))
              ) : (
                <>
                  <th scope="col">{t('Value')}</th>
                  <th scope="col">{t('Type')}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {(children.length ? children : [e]).map((r) => (
              <tr className={selection === r.id ? 'selected' : ''} key={r.id}>
                <th scope="row">
                  <button onClick={() => drill(r)}>{r.label}</button>
                </th>
                {cols.length ? (
                  cols.map((c) => {
                    const fields = entries(r, 32).filter((f) => f.label === c)
                    return (
                      <td key={c}>
                        {fields.map((f) => (
                          <button
                            key={f.id}
                            className={'token ' + f.node.type}
                            onClick={() => drill(f)}
                          >
                            {describe(source, f)}
                          </button>
                        ))}
                        {fields.length === 0 &&
                          (r.node.type === 'object'
                            ? '—'
                            : describe(source, r))}
                      </td>
                    )
                  })
                ) : (
                  <>
                    <td className={'token ' + r.node.type}>
                      {describe(source, r)}
                    </td>
                    <td>{r.node.type}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {(e.node.children?.length ?? 0) > limit && (
          <button
            className="inline-more"
            onClick={() => setLimit((x) => x + 100)}
          >
            {t('Show more')}
          </button>
        )}
      </div>
    </section>
  )
}
