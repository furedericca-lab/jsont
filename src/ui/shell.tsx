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
import { editTree, minify } from '../json/format'
import {
  parse,
  raw,
  requireJson,
  utf8,
  pointer,
  type Entry,
  type Parsed,
} from '../json/syntax'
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
import { unfragment } from '../io/share'
import { selectedEntry, Tree, Table } from '../views/structured'
import { Dialog } from './dialog'
import { Icon, Mark } from './icons'
import { translator, tr, type T } from './i18n'
import type { PanelName } from './panels'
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
    parsed: Parsed
  }>(() => ({ source: initialDoc.source, parsed: parse(initialDoc.source) }))
  const file = useRef<HTMLInputElement>(null),
    more = useRef<HTMLButtonElement>(null),
    queryButton = useRef<HTMLButtonElement>(null),
    queryClose = useRef<HTMLButtonElement>(null)
  const doc = state.docs.find((d) => d.id === state.active)!,
    t = useMemo(() => translator(prefs.lang), [prefs.lang])
  const parsed =
    doc.source.length < 30000
      ? parse(doc.source)
      : parseCache.source === doc.source
        ? parseCache.parsed
        : undefined
  const root = parsed?.kind === 'valid' ? parsed.root : undefined
  const dirty = doc.revision !== doc.lastSavedRevision
  const title = (d: Doc) =>
    ['Untitled', 'Shared document', 'Query result'].includes(d.title)
      ? t(d.title)
      : d.title
  useEffect(() => {
    if (doc.source.length < 30000) return
    const timer = setTimeout(
      () => setParseCache({ source: doc.source, parsed: parse(doc.source) }),
      150,
    )
    return () => clearTimeout(timer)
  }, [doc.source])
  useEffect(() => {
    document.documentElement.lang = prefs.lang === 'zh' ? 'zh-CN' : 'en'
    document.documentElement.dataset.theme = prefs.theme
    document.documentElement.style.colorScheme = prefs.theme
  }, [prefs.lang, prefs.theme])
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
          if (!controller.signal.aborted && location.hash === hash)
            dispatch({ type: 'add', doc: newDoc(source, 'Shared document') })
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
  const add = (source = '', name = 'Untitled') => {
    dispatch({ type: 'add', doc: newDoc(source, name) })
    close()
  }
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
      add(await importFile(f), f.name.replace(/\.json$/i, '')),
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
    await putFile({ id, title: clean, source: doc.source, time: Date.now() })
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
    const d = newDoc(f.source, f.title)
    d.lastSavedRevision = 0
    setSavedIds((x) => ({ ...x, [d.id]: f.id }))
    dispatch({ type: 'add', doc: d })
    close()
  }
  const closeDoc = (d: Doc) => {
    const remove = () => {
      dispatch({ type: 'close', id: d.id })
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
        doc.title.replace(/\.(json|txt)$/i, '') + ext,
        rawOnly ? 'text/plain;charset=utf-8' : 'application/json',
      )
      close()
    }
    if (parse(doc.source).kind === 'valid') doExport()
    else
      pop({
        kind: 'confirm',
        title: tr(t, 'Export raw text', '导出原始文本'),
        body: tr(
          t,
          'This is not valid JSON. Download the original text as .txt?',
          '内容不是有效 JSON。是否将原始文本下载为 .txt？',
        ),
        confirm: () => doExport(true),
      })
  }
  const setPreferences = (v: Prefs) => {
    setPrefs(v)
    try {
      writePrefs(v)
      setNotice('')
    } catch (e) {
      setNotice(
        translator(v.lang)(
          e instanceof Error ? e.message : 'The operation failed.',
        ),
      )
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
  }, [doc, modal, savedIds, prefs.lang])
  const toolButton = (name: string, extra = '', text = true) => (
    <button
      ref={name === 'Query' ? queryButton : undefined}
      className={'tool-button ' + extra}
      aria-label={t(name)}
      title={t(name)}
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
  const diagramAndQuery = [
    'Query',
    'Format',
    'Validate',
    'Diff',
    'Convert',
    'Share',
    'Embed',
    'Diagram',
    'Local mock',
    'HTTPS import',
  ]
  const fileActions = [
    'New tab',
    'Open file',
    'Save',
    'Save as',
    'Local files',
    'Download',
    'Copy',
    'Copy minified',
    'Copy escaped',
    'Clear',
    'Undo',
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
      <div className="menu-grid">
        {[...fileActions, ...diagramAndQuery, 'Settings', 'Help'].map((x) => (
          <button
            key={x}
            disabled={x === 'Undo' && !doc.undo.length}
            onClick={() => handleTool(x)}
          >
            {t(x)}
          </button>
        ))}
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
                    body:
                      tr(t, 'Delete local file: ', '删除本地文件：') + f.title,
                    confirm: async () => {
                      await deleteFile(f.id)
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
            alter(input, true)
            close()
          })
        }
      >
        <label className="field">
          {t('Enter JSON')}
          <textarea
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
                  add(source, 'HTTPS import')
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
        <p>
          {tr(
            t,
            'Fetch once from this origin and open the result in a new tab? ',
            '向此来源发出一次请求，并在新标签页打开结果？ ',
          ) + url.origin}
        </p>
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
          HTTPS URL
          <input
            type="url"
            autoComplete="off"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            required
          />
        </label>
        <p className="muted">
          {tr(
            t,
            'The remote site must allow CORS. No credentials or custom headers are sent.',
            '目标网站必须允许 CORS。请求不会携带凭据或自定义标头。',
          )}
        </p>
        {buttons}
      </form>
    )
  }
  if (modal?.kind === 'edit') {
    heading = tr(t, 'Edit JSON node', '编辑 JSON 节点')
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
              spellCheck={false}
              value={input}
              onChange={(ev) => setInput(ev.target.value)}
            />
          </label>
        )}
        {operation === 'remove' && (
          <p className="notice">
            {tr(
              t,
              'Remove the selected node? You can undo the change.',
              '移除所选节点？可以撤销更改。',
            )}
          </p>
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
        error={parsed?.kind === 'invalid' ? parsed : undefined}
        dark={prefs.theme === 'dark'}
      />
    </Suspense>
  )
  const status =
    parsed?.kind === 'valid'
      ? t('Valid JSON')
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
        if (e.dataTransfer.types.includes('Files')) {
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
        if (e.dataTransfer.files.length === 1) openFile(e.dataTransfer.files[0])
        else if (e.dataTransfer.files.length)
          setNotice(
            tr(t, 'Choose a single JSON file.', '请选择一个 JSON 文件。'),
          )
      }}
      onPaste={(e) => {
        if (
          modal ||
          (e.target instanceof HTMLElement &&
            e.target.closest('input,textarea,[contenteditable]'))
        )
          return
        const s = e.clipboardData.getData('text')
        if (s) {
          e.preventDefault()
          alter(s, true)
        }
      }}
    >
      <header className="topbar">
        <div className="brand" title="JSONT Workbench">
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
          <span aria-hidden="true">{dirty ? '•' : '▾'}</span>
        </button>
        {toolButton('New tab', 'add-button', false)}
        <span className="separator desktop" />
        {toolButton('Open file', 'desktop')}
        {toolButton('Save', 'desktop')}
        {toolButton('Download', 'desktop')}
        {toolButton('Clear', 'secondary desktop-text')}
        {toolButton('Copy', 'secondary desktop-text')}
        <span className="spacer" />
        {toolButton('Local mock', 'secondary desktop-text')}
        {toolButton('Share', 'secondary desktop-text')}
        {toolButton('Diagram', 'secondary desktop-text')}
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
          accept=".json,.txt,application/json,text/plain"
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
              className={doc.view === v ? 'current' : ''}
              aria-label={t(labels[v])}
              aria-pressed={doc.view === v}
              key={v}
              onClick={() => patch({ view: v })}
            >
              <Icon name={labels[v]} />
              <span>{t(labels[v])}</span>
            </button>
          ))}
        </nav>
        <main className="canvas">
          {parsed?.kind === 'invalid' && (
            <div className="diagnostic" role="alert">
              {parsed.error}
              <button onClick={() => patch({ view: 'text' })}>
                {t('Text')}
              </button>
            </div>
          )}
          {!content ? (
            <div className="empty">
              <div className="empty-card">
                <div className="empty-mark">
                  <Mark size={52} />
                </div>
                <h1>{t('Drop a JSON file or paste JSON')}</h1>
                <p>
                  {tr(
                    t,
                    'Explore structured data without leaving your browser.',
                    '无需离开浏览器，即可查看和编辑结构化数据。',
                  )}
                </p>
                <div className="row">
                  <button
                    className="primary"
                    onClick={() => file.current?.click()}
                  >
                    {t('Open JSON file')}
                  </button>
                  <button
                    className="outline"
                    onClick={() => alter(fixture, true)}
                  >
                    {t('Open sample')}
                  </button>
                  <button
                    className="outline"
                    onClick={() => pop({ kind: 'paste' })}
                  >
                    {t('Paste JSON')}
                  </button>
                </div>
              </div>
            </div>
          ) : doc.view === 'text' ? (
            editor
          ) : doc.view === 'column' ? (
            <div className="column-view">
              {props && <Tree {...props} key={doc.id + '-navigation'} nav />}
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
        <span className="footer-status" title={notice || status} role="status">
          <span
            className="status-indicator"
            data-state={parsed?.kind}
            aria-hidden="true"
          />
          <span className="footer-status-text">{notice || status}</span>
        </span>
        <span className="size">
          {doc.source
            ? Math.ceil((utf8(doc.source) / 1024) * 10) / 10 + ' KiB'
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
              {error}
            </p>
          )}
          {modalBody}
        </Dialog>
      )}
    </div>
  )
}
