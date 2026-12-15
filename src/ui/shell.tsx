import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import { type Doc, type View, newDoc, reduce, views } from '../app/state'
import { inspect, type Inspection } from '../app/inspect'
import { editTree, minify } from '../json/format'
import { raw, MAX_BYTES, utf8, pointer, type Entry } from '../json/syntax'
import { download, importFile, httpsUrl, importUrl, copy } from '../io/files'
import {
  deleteFile,
  listFiles,
  putFile,
  readPrefs,
  writePrefs,
  type Saved,
  type Prefs,
} from '../io/persistence'
import { isTextFragment, unfragment } from '../io/share'
import { selectedEntry, Tree, Table } from '../views/structured'
import { Dialog } from './dialog'
import { Icon, Mark, EmptyIllustration } from './icons'
import { translator } from './i18n'
import type { PanelName } from './panels'
const t = translator()
const Editor = lazy(() => import('../views/text'))
const Tools = lazy(() => import('./panels'))
const labels: Record<View, string> = {
  tree: 'Tree',
  text: 'Text',
  column: 'Column',
  table: 'Table',
}
export const fixture =
  '{\n  "message": "hello",\n  "rows": [{"n": 42}, {"n": 9}],\n  "ok": true\n}'
type Modal =
  | { kind: 'tool'; name: PanelName }
  | { kind: 'menu' | 'files' | 'tabs' | 'https' | 'paste' }
  | {
      kind: 'text'
      title: string
      value: string
      confirm: (input: string) => void | Promise<void>
    }
  | {
      kind: 'confirm'
      title: string
      body: string
      confirm: () => void | Promise<void>
    }
  | { kind: 'https-confirm'; url: URL }
  | { kind: 'copy'; value: string }
  | { kind: 'edit'; entry: Entry }
export function Shell() {
  const [initialDoc] = useState(() => newDoc('', 'Untitled')),
    [state, dispatch] = useReducer(reduce, {
      docs: [initialDoc],
      active: initialDoc.id,
    })
  const [prefs, setPrefs] = useState(readPrefs),
    [notice, setNotice] = useState(''),
    [modal, setModal] = useState<Modal | null>(null),
    [error, setError] = useState(''),
    [editMode, setEditMode] = useState(false),
    [drag, setDrag] = useState(false),
    [queryOpen, setQueryOpen] = useState(false)
  const [files, setFiles] = useState<Saved[]>([]),
    [savedIds, setSavedIds] = useState<Record<string, string>>({})
  const [input, setInput] = useState(''),
    [member, setMember] = useState(''),
    [operation, setOperation] = useState<'value' | 'rename' | 'add' | 'remove'>(
      'value',
    ),
    [busy, setBusy] = useState(false)
  const [parseCache, setParseCache] = useState<{
    source: string
    textHint?: boolean
    parsed: Inspection
  }>(() => ({ source: initialDoc.source, parsed: inspect(initialDoc.source) }))
  const file = useRef<HTMLInputElement>(null),
    more = useRef<HTMLButtonElement>(null),
    queryButton = useRef<HTMLButtonElement>(null),
    queryClose = useRef<HTMLButtonElement>(null)
  const doc = state.docs.find((d) => d.id === state.active)!
  const parsed = useMemo(
    () =>
      doc.source.length < 30000
        ? inspect(doc.source, doc.textHint)
        : parseCache.source === doc.source &&
            parseCache.textHint === doc.textHint
          ? parseCache.parsed
          : undefined,
    [doc.source, doc.textHint, parseCache],
  )
  const byteLength = useMemo(() => utf8(doc.source), [doc.source])
  const plainText = parsed?.kind === 'text'
  const needsText = plainText || parsed?.kind === 'invalid'
  const activeView = needsText && doc.view !== 'column' ? 'text' : doc.view
  const diagnostic = useMemo(
    () =>
      parsed?.kind === 'invalid'
        ? { ...parsed, error: t(parsed.error) }
        : undefined,
    [parsed],
  )
  const root = parsed?.kind === 'valid' ? parsed.root : undefined
  const dirty = doc.revision !== doc.lastSavedRevision
  const title = (d: Doc) =>
    ['Untitled', 'Shared document', 'Query result'].includes(d.title)
      ? t(d.title)
      : d.title
  useEffect(() => {
    if (doc.source.length < 30000) return
    const timer = setTimeout(
      () =>
        setParseCache({
          source: doc.source,
          textHint: doc.textHint,
          parsed: inspect(doc.source, doc.textHint),
        }),
      150,
    )
    return () => clearTimeout(timer)
  }, [doc.source, doc.textHint])
  useEffect(() => {
    // Keep the editor mounted when the user turns text into valid JSON.
    if (needsText && doc.view !== 'text' && doc.view !== 'column')
      dispatch({ type: 'update', id: doc.id, patch: { view: 'text' } })
  }, [doc.id, doc.view, needsText])
  useEffect(() => {
    setNotice('')
    setEditMode(false)
  }, [doc.id])
  useEffect(() => {
    if (notice !== t('Copied.')) return
    const timer = setTimeout(() => setNotice(''), 2200)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme
    document.documentElement.style.colorScheme = prefs.theme
  }, [prefs.theme])
  useEffect(() => {
    let pending: AbortController | undefined
    function load() {
      pending?.abort()
      const controller = new AbortController()
      pending = controller
      const hash = location.hash
      if (!hash) return
      void unfragment(hash, controller.signal)
        .then((source) => {
          if (!controller.signal.aborted && location.hash === hash) {
            const text = isTextFragment(hash)
            dispatch({
              type: 'add',
              doc: newDoc(
                source,
                'Shared document',
                text ? 'text' : 'tree',
                text,
              ),
            })
          }
        })
        .catch((e: Error) => {
          if (!controller.signal.aborted && location.hash === hash)
            setNotice(e.message)
        })
    }
    load()
    window.addEventListener('hashchange', load)
    return () => {
      pending?.abort()
      window.removeEventListener('hashchange', load)
    }
  }, [])
  const pendingImport = useRef<AbortController | null>(null)
  const cancelImport = () => {
    const current = pendingImport.current
    pendingImport.current = null
    current?.abort()
  }
  useEffect(() => cancelImport, [])
  const close = () => {
    cancelImport()
    setModal(null)
    setError('')
    setBusy(false)
  }
  const pop = (m: Modal) => {
    cancelImport()
    setError('')
    setBusy(false)
    setInput(
      m.kind === 'text'
        ? m.value
        : m.kind === 'edit'
          ? raw(doc.source, m.entry.node)
          : '',
    )
    setMember(m.kind === 'edit' ? m.entry.label : '')
    setOperation('value')
    setModal(m)
  }
  const closeQuery = () => {
    setQueryOpen(false)
    queryButton.current?.focus()
  }
  const panel = (name: PanelName) => {
    if (name === 'Query' && matchMedia('(min-width: 841px)').matches) {
      close()
      if (queryOpen) closeQuery()
      else setQueryOpen(true)
    } else pop({ kind: 'tool', name })
  }
  useEffect(() => {
    if (!queryOpen) return
    queryClose.current?.focus()
  }, [queryOpen])
  useEffect(() => {
    if (!queryOpen) return
    const key = (e: KeyboardEvent) => {
      if (!modal && e.key === 'Escape') {
        e.preventDefault()
        closeQuery()
      }
    }
    const media = matchMedia('(min-width: 841px)')
    const resize = () => {
      if (!media.matches) closeQuery()
    }
    window.addEventListener('keydown', key)
    media.addEventListener('change', resize)
    return () => {
      window.removeEventListener('keydown', key)
      media.removeEventListener('change', resize)
    }
  }, [queryOpen, modal])
  const patch = (patch: Partial<Doc>, id = doc.id) =>
    dispatch({ type: 'update', id, patch })
  const alter = (source: string, remember = false) => {
    setNotice('')
    dispatch({ type: 'source', id: doc.id, source, remember })
  }
  const select = (e: Entry) => patch({ selectionPath: e.id })
  const add = (source = '', name = 'Untitled', textHint = false) => {
    dispatch({ type: 'add', doc: newDoc(source, name, 'tree', textHint) })
    close()
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (
        modal ||
        e.defaultPrevented ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input, textarea, [contenteditable]'))
      )
        return
      const value = e.clipboardData?.getData('text/plain')
      if (!value) return
      e.preventDefault()
      // Pasting away from an editor must not silently replace the open document.
      if (doc.source) add(value)
      else alter(value, true)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [doc.id, doc.source, modal])
  const showError = (err: unknown) =>
    setNotice(err instanceof Error ? err.message : 'The operation failed.')
  const tryDo = (fn: () => void) => {
    try {
      fn()
    } catch (e) {
      showError(e)
    }
  }
  const asyncDo = (fn: () => Promise<void>) => void fn().catch(showError)
  const clipboard = (s: string) =>
    void copy(s).then((ok) =>
      ok ? setNotice(t('Copied.')) : pop({ kind: 'copy', value: s }),
    )
  const openFile = (f: File) =>
    asyncDo(async () =>
      add(
        await importFile(f),
        f.name.replace(/\.(json|txt)$/i, ''),
        /\.(txt|md|log|csv|tsv|yaml|yml|xml|ini|toml)$/i.test(f.name),
      ),
    )
  const fileList = () => {
    pop({ kind: 'files' })
    setFiles([])
    setBusy(true)
    void listFiles()
      .then(setFiles, (e) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const saveAt = async (name: string, overwrite: boolean) => {
    const clean = name.trim()
    if (!clean) throw Error('Enter a file name.')
    const id = (overwrite ? savedIds[doc.id] : undefined) ?? crypto.randomUUID()
    await putFile({
      id,
      title: clean,
      source: doc.source,
      textHint: doc.textHint,
      time: Date.now(),
    })
    setSavedIds((prev) => ({ ...prev, [doc.id]: id }))
    patch({ title: clean, lastSavedRevision: doc.revision })
    close()
    setNotice('')
  }
  const save = (as = false) => {
    if (!as && savedIds[doc.id]) asyncDo(() => saveAt(doc.title, true))
    else
      pop({
        kind: 'text',
        title: t(as ? 'Save as' : 'Save'),
        value: title(doc),
        confirm: (s) => saveAt(s, false),
      })
  }
  const openStored = (f: Saved) => {
    const existing = state.docs.find((d) => savedIds[d.id] === f.id)
    if (existing) {
      dispatch({ type: 'open', id: existing.id })
      close()
      return
    }
    const d = newDoc(f.source, f.title, 'tree', f.textHint)
    d.lastSavedRevision = 0
    setSavedIds((x) => ({ ...x, [d.id]: f.id }))
    dispatch({ type: 'add', doc: d })
    close()
  }
  const closeDoc = (d: Doc) => {
    const remove = () => {
      dispatch({ type: 'close', id: d.id })
      setSavedIds(({ [d.id]: _closed, ...rest }) => rest)
      close()
    }
    if (d.revision !== d.lastSavedRevision)
      pop({
        kind: 'confirm',
        title: t('Close tab'),
        body: t('This document has unsaved edits.'),
        confirm: remove,
      })
    else remove()
  }
  const exportDoc = () => {
    const doExport = (rawOnly = false) => {
      const ext = rawOnly ? '.txt' : '.json'
      download(
        doc.source,
        rawOnly && /\.(md|log|csv|tsv|yaml|yml|ini|toml)$/i.test(title(doc))
          ? title(doc)
          : title(doc).replace(/\.(json|txt)$/i, '') + ext,
        rawOnly ? 'text/plain;charset=utf-8' : 'application/json',
      )
      close()
    }
    const kind = (parsed ?? inspect(doc.source, doc.textHint)).kind
    if (kind === 'valid') doExport()
    else if (kind === 'text') doExport(true)
    else
      pop({
        kind: 'confirm',
        title: '导出原始文本',
        body: '内容不是有效 JSON。是否将原始文本下载为 .txt？',
        confirm: () => doExport(true),
      })
  }
  const setPreferences = (v: Prefs) => {
    setPrefs(v)
    try {
      writePrefs(v)
      setNotice('')
    } catch (e) {
      setNotice(t(e instanceof Error ? e.message : 'The operation failed.'))
    }
  }
  const renameDoc = (d: Doc) =>
    pop({
      kind: 'text',
      title: t('Rename tab'),
      value: title(d),
      confirm: (s) => {
        if (!s.trim()) throw Error('Title cannot be empty.')
        patch({ title: s.trim() }, d.id)
        close()
      },
    })
  const clear = () =>
    pop({
      kind: 'confirm',
      title: t('Clear'),
      body: t('Clear the current document?'),
      confirm: () => {
        alter('', true)
        patch({ textHint: false })
        close()
      },
    })
  const handleTool = (name: string) => {
    if (name === 'New tab') return add()
    if (name === 'Open file') {
      close()
      file.current?.click()
      return
    }
    if (name === 'Save' || name === 'Save as') return save(name === 'Save as')
    if (name === 'Local files') return fileList()
    if (name === 'Download') return exportDoc()
    if (name === 'HTTPS import') return pop({ kind: 'https' })
    if (
      name === 'Copy' ||
      name === 'Copy minified' ||
      name === 'Copy escaped'
    ) {
      close()
      return tryDo(() =>
        clipboard(
          name === 'Copy'
            ? doc.source
            : name === 'Copy minified'
              ? minify(doc.source)
              : JSON.stringify(doc.source),
        ),
      )
    }
    if (name === 'Clear') return clear()
    if (name === 'Undo') {
      dispatch({ type: 'undo', id: doc.id })
      close()
      return
    }
    return panel(name as PanelName)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (modal || !(e.ctrlKey || e.metaKey) || e.altKey) return
      if (e.key.toLowerCase() === 'o') {
        e.preventDefault()
        file.current?.click()
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        save(e.shiftKey)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [doc, modal, savedIds])
  const requiresJson = (name: string) =>
    [
      'Format',
      'Diff',
      'Convert',
      'Query',
      'Diagram',
      'Copy minified',
      'Local mock',
    ].includes(name)
  const disabled = (name: string) =>
    (name === 'Undo' && !doc.undo.length) ||
    (plainText && requiresJson(name) && !(name === 'Query' && queryOpen)) ||
    (!doc.source &&
      ['Copy', 'Copy minified', 'Copy escaped', 'Clear', 'Download'].includes(
        name,
      ))
  const toolButton = (name: string, extra = '', text = true) => (
    <button
      ref={name === 'Query' ? queryButton : undefined}
      className={'tool-button ' + extra}
      aria-label={t(name)}
      title={
        plainText && requiresJson(name)
          ? '输入有效 JSON 后可用'
          : name === 'Save'
            ? '保存到本地文件（Ctrl+S）'
            : name === 'Open file'
              ? '打开文件（Ctrl+O）'
              : t(name)
      }
      disabled={disabled(name)}
      aria-pressed={name === 'Query' ? queryOpen : undefined}
      onClick={() => handleTool(name)}
    >
      <Icon name={name} />
      {text && <span>{t(name)}</span>}
    </button>
  )
  const startEdit = (entry: Entry) => pop({ kind: 'edit', entry })
  const props = root
    ? { root, source: doc.source, t, selection: doc.selectionPath, select }
    : undefined
  const currentEntry = root ? selectedEntry(root, doc.selectionPath) : undefined
  const writable = (s: string) => alter(s)
  const groups = [
    {
      title: 'JSON 处理',
      tools: ['Format', 'Validate', 'Diff', 'Convert', 'Query', 'Diagram'],
    },
    {
      title: '复制与分享',
      tools: ['Copy', 'Copy minified', 'Copy escaped', 'Share', 'Embed'],
    },
    {
      title: '文档',
      tools: [
        'New tab',
        'Open file',
        'Local files',
        'Save',
        'Save as',
        'Download',
        'Undo',
        'Clear',
      ],
    },
    {
      title: '高级工具与设置',
      advanced: true,
      tools: ['HTTPS import', 'Local mock', 'Settings', 'Help'],
    },
  ]
  function form(e: FormEvent, fn: () => void | Promise<void>) {
    e.preventDefault()
    setError('')
    setBusy(true)
    Promise.resolve()
      .then(fn)
      .catch((e) => setError((e as Error).message))
      .finally(() => setBusy(false))
  }
  let modalBody: ReactNode = null,
    heading = '',
    wide = false
  const buttons = (
    <div className="row panel-actions">
      <button className="primary" disabled={busy}>
        {t('Confirm')}
      </button>
      <button type="button" onClick={close}>
        {t('Cancel')}
      </button>
    </div>
  )
  if (modal?.kind === 'tool') {
    heading = t(modal.name)
    wide = ['Diff', 'Query', 'Diagram'].includes(modal.name)
    modalBody = (
      <Suspense fallback={<p>{t('Loading…')}</p>}>
        <Tools
          key={doc.id + ':' + doc.revision + ':' + modal.name}
          name={modal.name}
          doc={doc}
          docs={state.docs}
          inspection={parsed}
          t={t}
          prefs={prefs}
          setPrefs={setPreferences}
          apply={(s) => {
            alter(s, true)
            close()
          }}
          copy={clipboard}
          newTab={add}
          notify={setNotice}
        />
      </Suspense>
    )
  }
  if (modal?.kind === 'menu') {
    heading = t('More tools')
    modalBody = (
      <div className="menu-groups">
        {plainText && (
          <p className="muted">
            当前为纯文本。输入有效 JSON 后可使用结构化工具。
          </p>
        )}
        {groups.map(({ title, tools, advanced }) => {
          const grid = (
            <div className="menu-grid">
              {tools.map((x) => (
                <button
                  key={x}
                  disabled={disabled(x)}
                  onClick={() => handleTool(x)}
                >
                  <Icon name={x} />
                  {t(x)}
                </button>
              ))}
            </div>
          )
          return advanced ? (
            <details key={title}>
              <summary>{title}</summary>
              {grid}
            </details>
          ) : (
            <section key={title} aria-label={title}>
              <h3>{title}</h3>
              {grid}
            </section>
          )
        })}
      </div>
    )
  }
  if (modal?.kind === 'tabs') {
    heading = t('Document tabs')
    modalBody = (
      <>
        <button className="primary" onClick={() => add()}>
          {t('New tab')}
        </button>
        <ul className="item-list">
          {state.docs.map((d) => (
            <li key={d.id}>
              <button
                className="file-label"
                aria-current={d.id === doc.id ? 'true' : undefined}
                onClick={() => {
                  dispatch({ type: 'open', id: d.id })
                  close()
                }}
              >
                {title(d)}
                {d.lastSavedRevision !== d.revision ? ' •' : ''}
              </button>
              <button onClick={() => renameDoc(d)}>{t('Rename tab')}</button>
              <button onClick={() => closeDoc(d)}>{t('Close tab')}</button>
            </li>
          ))}
        </ul>
      </>
    )
  }
  if (modal?.kind === 'files') {
    heading = t('Local files')
    modalBody = (
      <>
        {busy && <p>{t('Loading…')}</p>}
        {!busy && !files.length && !error && <p>{t('No saved files.')}</p>}
        <ul className="item-list">
          {files.map((f) => (
            <li key={f.id}>
              <button className="file-label" onClick={() => openStored(f)}>
                {f.title}
              </button>
              <button
                onClick={() =>
                  pop({
                    kind: 'text',
                    title: t('Rename'),
                    value: f.title,
                    confirm: async (s) => {
                      if (!s.trim()) throw Error('Title cannot be empty.')
                      await putFile({ ...f, title: s.trim() })
                      for (const d of state.docs)
                        if (savedIds[d.id] === f.id)
                          patch({ title: s.trim() }, d.id)
                      fileList()
                    },
                  })
                }
              >
                {t('Rename')}
              </button>
              <button
                onClick={() =>
                  pop({
                    kind: 'confirm',
                    title: t('Delete'),
                    body: '删除本地文件：' + f.title,
                    confirm: async () => {
                      await deleteFile(f.id)
                      for (const d of state.docs)
                        if (savedIds[d.id] === f.id)
                          patch({ lastSavedRevision: -1 }, d.id)
                      setSavedIds((x) =>
                        Object.fromEntries(
                          Object.entries(x).filter(([, v]) => v !== f.id),
                        ),
                      )
                      fileList()
                    },
                  })
                }
              >
                {t('Delete')}
              </button>
            </li>
          ))}
        </ul>
      </>
    )
  }
  if (modal?.kind === 'copy') {
    heading = t('Clipboard unavailable')
    modalBody = (
      <label className="field">
        {t('Copy this text manually.')}
        <textarea
          readOnly
          value={modal.value}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
    )
  }
  if (modal?.kind === 'confirm') {
    heading = modal.title
    modalBody = (
      <form onSubmit={(e) => form(e, modal.confirm)}>
        <p>{modal.body}</p>
        {buttons}
      </form>
    )
  }
  if (modal?.kind === 'text') {
    heading = modal.title
    modalBody = (
      <form onSubmit={(e) => form(e, () => modal.confirm(input))}>
        <label className="field">
          {t('File name')}
          <input
            data-initial-focus
            value={input}
            maxLength={100}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        {buttons}
      </form>
    )
  }
  if (modal?.kind === 'paste') {
    heading = t('Paste JSON')
    modalBody = (
      <form
        onSubmit={(e) =>
          form(e, () => {
            if (!input.length) throw Error('请先粘贴或输入内容。')
            alter(input, true)
            close()
          })
        }
      >
        <label className="field">
          {t('Enter JSON')}
          <textarea
            data-initial-focus
            value={input}
            spellCheck={false}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        {buttons}
      </form>
    )
  }
  if (modal?.kind === 'https-confirm') {
    heading = t('HTTPS import')
    const { url } = modal
    modalBody = (
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (pendingImport.current) return
          const request = new AbortController()
          pendingImport.current = request
          setError('')
          setBusy(true)
          void importUrl(url, request.signal)
            .then(
              (source) => {
                if (pendingImport.current === request)
                  add(source, t('HTTPS import'))
              },
              (reason: unknown) => {
                if (pendingImport.current === request)
                  setError((reason as Error).message)
              },
            )
            .finally(() => {
              if (pendingImport.current !== request) return
              pendingImport.current = null
              setBusy(false)
            })
        }}
      >
        <p>{'向此来源发出一次请求，并在新标签页打开结果？ ' + url.origin}</p>
        {busy && <p role="status">{t('Loading…')}</p>}
        {buttons}
      </form>
    )
  }
  if (modal?.kind === 'https') {
    heading = t('HTTPS import')
    modalBody = (
      <form
        onSubmit={(e) =>
          form(e, () => {
            const u = httpsUrl(input)
            pop({ kind: 'https-confirm', url: u })
          })
        }
      >
        <label className="field">
          HTTPS 地址
          <input
            type="url"
            data-initial-focus
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            required
          />
        </label>
        <p className="muted">
          {'目标网站必须允许 CORS。请求不会携带凭据或自定义标头。'}
        </p>
        {buttons}
      </form>
    )
  }
  if (modal?.kind === 'edit') {
    heading = '编辑 JSON 节点'
    const e = modal.entry
    modalBody = (
      <form
        onSubmit={(ev) =>
          form(ev, () => {
            alter(editTree(doc.source, e, operation, input, member), true)
            close()
          })
        }
      >
        <p className="path">{'$' + pointer(e.path)}</p>
        <label className="field">
          {t('Select node')}
          <select
            value={operation}
            onChange={(ev) => {
              const op = ev.target.value as typeof operation
              setOperation(op)
              if (op === 'add') {
                setInput('null')
                setMember('')
              } else if (op === 'value') setInput(raw(doc.source, e.node))
              else setMember(e.label)
            }}
          >
            <option value="value">{t('Change value')}</option>
            {e.owner?.type === 'property' && (
              <option value="rename">{t('Rename key')}</option>
            )}
            {['object', 'array'].includes(e.node.type) && (
              <option value="add">{t('Add child')}</option>
            )}
            {e.parent && <option value="remove">{t('Remove')}</option>}
          </select>
        </label>
        {(operation === 'rename' ||
          (operation === 'add' && e.node.type === 'object')) && (
          <label className="field">
            {t('Member name')}
            <input
              value={member}
              onChange={(ev) => setMember(ev.target.value)}
            />
          </label>
        )}
        {(operation === 'value' || operation === 'add') && (
          <label className="field">
            {t('JSON value')}
            <textarea
              aria-label={t('JSON value')}
              spellCheck={false}
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
            />
          </label>
        )}
        {(operation === 'value' || operation === 'add') && (
          <p className="muted">
            请填写 JSON 值。字符串需要双引号，例如 <code>"你好"</code>。
          </p>
        )}
        {operation === 'remove' && (
          <p className="notice">{'移除所选节点？可以撤销更改。'}</p>
        )}
        {buttons}
      </form>
    )
  }
  const content = doc.source || doc.view === 'text' || doc.view === 'column'
  const editor = (
    <Suspense fallback={<p className="panel-pad">{t('Loading…')}</p>}>
      <Editor
        key={doc.id}
        source={doc.source}
        change={writable}
        offset={doc.view === 'column' ? currentEntry?.node.offset : undefined}
        error={diagnostic}
        plainText={plainText}
        dark={prefs.theme === 'dark'}
      />
    </Suspense>
  )
  const status =
    parsed?.kind === 'valid'
      ? t('Valid JSON')
      : plainText
        ? '纯文本'
        : parsed?.kind === 'invalid'
          ? t('Invalid JSON')
          : parsed?.kind === 'empty'
            ? t('No document')
            : t('Preparing…')
  return (
    <div
      className="workbench"
      style={{ '--doc-font': prefs.font + 'px' } as CSSProperties}
      onDragOver={(e) => {
        if (!modal && e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrag(true)
        }
      }}
      onDragLeave={(e) => {
        if (
          e.currentTarget === e.target ||
          !e.currentTarget.contains(e.relatedTarget as Node | null)
        )
          setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (modal) return
        if (e.dataTransfer.files.length === 1) openFile(e.dataTransfer.files[0])
        else if (e.dataTransfer.files.length)
          setNotice('一次只能打开一个文件。')
      }}
    >
      <header className="topbar">
        <div className="brand" title="JSONT · JSON 与文本工具">
          <Mark />
          <span>JSONT</span>
        </div>
        <span className="separator" />
        <button
          className="active-tab"
          aria-label={t('Document tabs')}
          title={title(doc)}
          onClick={() => pop({ kind: 'tabs' })}
        >
          <span>{title(doc)}</span>
          {dirty && <span className="unsaved-dot" aria-label="未保存" />}
          {state.docs.length > 1 && (
            <span className="tab-count">{state.docs.length}</span>
          )}
          <Icon name="Chevron" width={14} height={14} />
        </button>
        {toolButton('New tab', 'add-button', false)}
        <span className="separator desktop" />
        {toolButton('Open file', 'desktop')}
        {toolButton('Save', 'desktop')}
        {toolButton('Download', 'desktop')}
        <span className="separator desktop-text" />
        {toolButton('Format', 'desktop-text')}
        {toolButton('Copy', 'desktop-text')}
        <span className="spacer" />
        {toolButton('Diagram', 'secondary desktop-text')}
        {toolButton('Share', 'primary share-button')}
        <button
          ref={more}
          className="tool-button more-button"
          aria-label={t('More tools')}
          title={t('More tools')}
          aria-expanded={modal?.kind === 'menu'}
          onClick={() => pop({ kind: 'menu' })}
        >
          <Icon name="More tools" />
        </button>
        <input
          type="file"
          hidden
          ref={file}
          accept=".json,.txt,.md,.log,.csv,.tsv,.yaml,.yml,.toml,.ini,.xml,application/json,text/*"
          aria-label={t('Select JSON file')}
          onChange={(e) => {
            const selected = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (selected) openFile(selected)
          }}
        />
      </header>
      <div className="workspace">
        <nav className="rail" aria-label={t('Read JSON')}>
          {views.map((v) => (
            <button
              className={activeView === v ? 'current' : ''}
              disabled={needsText && v !== 'text' && activeView !== v}
              title={
                needsText && v !== 'text'
                  ? '输入有效 JSON 后可用'
                  : t(labels[v])
              }
              aria-label={t(labels[v])}
              aria-pressed={activeView === v}
              key={v}
              onClick={() => patch({ view: v })}
            >
              <Icon name={labels[v]} />
              <span>{t(labels[v])}</span>
            </button>
          ))}
        </nav>
        <main className="canvas">
          {diagnostic && (
            <div className="diagnostic" role="alert">
              {diagnostic.error}
              {byteLength <= MAX_BYTES && (
                <button onClick={() => patch({ textHint: true, view: 'text' })}>
                  按纯文本编辑
                </button>
              )}
            </div>
          )}
          {!content ? (
            <div className="empty">
              <div className="empty-card">
                <EmptyIllustration />
                <h1>{t('Drop a JSON file or paste JSON')}</h1>
                <p>
                  支持 JSON、日志等 UTF-8 文本<span> · 最大 5 MiB</span>
                </p>
                <div className="row">
                  <button
                    className="primary"
                    onClick={() => file.current?.click()}
                  >
                    <Icon name="Open file" />
                    {t('Open JSON file')}
                  </button>
                  <button
                    className="outline"
                    onClick={() => pop({ kind: 'paste' })}
                  >
                    <Icon name="Paste" />
                    {t('Paste JSON')}
                  </button>
                </div>
                <button
                  className="sample-link"
                  onClick={() => alter(fixture, true)}
                >
                  {t('Open sample')}
                  <Icon name="Arrow" width={15} height={15} />
                </button>
              </div>
            </div>
          ) : activeView === 'text' ? (
            editor
          ) : doc.view === 'column' ? (
            <div className="column-view">
              {props ? (
                <Tree {...props} key={doc.id + '-navigation'} nav />
              ) : (
                <div className="nav-tree panel-pad muted">
                  输入有效 JSON 后可浏览结构。
                </div>
              )}
              <section className="column-editor" aria-label={t('Text')}>
                {editor}
              </section>
            </div>
          ) : doc.view === 'table' && props ? (
            <Table {...props} key={doc.id} />
          ) : doc.view === 'tree' && props ? (
            <Tree
              {...props}
              key={doc.id}
              editable={editMode}
              edit={startEdit}
              actions={
                <>
                  <button
                    aria-pressed={editMode}
                    onClick={() => setEditMode((v) => !v)}
                  >
                    {t(editMode ? 'Editable' : 'Read only')}
                  </button>
                  {editMode && currentEntry && (
                    <button onClick={() => startEdit(currentEntry)}>
                      {t('Change value')}
                    </button>
                  )}
                  <button
                    disabled={!doc.undo.length}
                    onClick={() => dispatch({ type: 'undo', id: doc.id })}
                  >
                    {t('Undo')}
                  </button>
                </>
              }
            />
          ) : (
            editor
          )}
        </main>
        {queryOpen && (
          <aside
            className="query-dock"
            role="dialog"
            aria-label={t('Query')}
            aria-modal="false"
          >
            <div className="dialog-title">
              <h2>{t('Query')}</h2>
              <button
                ref={queryClose}
                onClick={closeQuery}
                aria-label={t('Close')}
              >
                ×
              </button>
            </div>
            <div className="dialog-body">
              <Suspense fallback={<p>{t('Loading…')}</p>}>
                <Tools
                  name="Query"
                  doc={doc}
                  docs={state.docs}
                  inspection={parsed}
                  t={t}
                  prefs={prefs}
                  setPrefs={setPreferences}
                  apply={(s) => alter(s, true)}
                  copy={clipboard}
                  newTab={(s, n) => {
                    add(s, n)
                    closeQuery()
                  }}
                  notify={setNotice}
                />
              </Suspense>
            </div>
          </aside>
        )}
      </div>
      <footer className="statusbar">
        {toolButton('Local files')}
        {toolButton('Query')}
        <span
          className="footer-status"
          title={t(notice) || status}
          role="status"
        >
          <span
            className="status-indicator"
            data-state={parsed?.kind}
            aria-hidden="true"
          />
          <span className="footer-status-text">{t(notice) || status}</span>
        </span>
        <span className="size">
          {doc.source
            ? byteLength < 1024
              ? byteLength + ' B'
              : (byteLength / 1024).toFixed(1) + ' KiB'
            : ''}
        </span>
        <span className="spacer" />
        {toolButton('Settings')}
        {toolButton('Help')}
      </footer>
      {drag && (
        <div className="drop-overlay" aria-hidden="true">
          {t('Drop a JSON file or paste JSON')}
        </div>
      )}
      {modal && (
        <Dialog
          title={heading}
          close={close}
          label={t('Close')}
          wide={wide}
          key={heading}
        >
          {error && (
            <p className="problem" role="alert">
              {t(error)}
            </p>
          )}
          {modalBody}
        </Dialog>
      )}
    </div>
  )
}
