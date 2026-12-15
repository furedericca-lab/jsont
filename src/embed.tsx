import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { views, type View } from './app/state'
import { Tree, Table, selectedEntry } from './views/structured'
import { parse } from './json/syntax'
import { isTextFragment, unfragment } from './io/share'
import { copy, download } from './io/files'
import { translator } from './ui/i18n'
import { Mark } from './ui/icons'
import './ui/styles.css'
const Editor = lazy(() => import('./views/text'))
function Reader({ hash }: { hash: string }) {
  const settings = new URLSearchParams(location.search),
    dark = settings.get('theme') === 'dark',
    p = settings.get('view')
  const [view, setView] = useState<View>(
      views.includes(p as View) ? (p as View) : 'tree',
    ),
    [sel, setSel] = useState('$'),
    [status, setStatus] = useState(''),
    [fallback, setFallback] = useState(false)
  const [{ source, error, loading }, setDocument] = useState({
    source: '',
    error: '',
    loading: !!hash,
  })
  useEffect(() => {
    const controller = new AbortController()
    void unfragment(hash, controller.signal)
      .then((text) => {
        if (!controller.signal.aborted)
          setDocument({ source: text, error: '', loading: false })
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted)
          setDocument({ source: '', error: e.message, loading: false })
      })
    return () => controller.abort()
  }, [hash])
  const t = translator()
  const plainText = !!source && isTextFragment(hash)
  const parsed = useMemo(
    () => (source && !plainText ? parse(source) : undefined),
    [source, plainText],
  )
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  const props =
    parsed?.kind === 'valid'
      ? {
          root: parsed.root,
          source,
          t,
          selection: sel,
          select: (e: { id: string }) => setSel(e.id),
        }
      : undefined
  const editor = (
    <Suspense fallback={<p>{t('Loading…')}</p>}>
      <Editor
        source={source}
        dark={dark}
        plainText={plainText}
        offset={
          props && view === 'column'
            ? selectedEntry(props.root, sel).node.offset
            : undefined
        }
      />
    </Suspense>
  )
  return (
    <article className="reader">
      <header className="topbar">
        <div className="brand">
          <Mark /> <span>JSONT</span>
        </div>
        <span className="spacer" />
        {plainText ? (
          <span className="muted">纯文本</span>
        ) : props ? (
          <label className="row">
            {t('View')}
            <select
              value={view}
              onChange={(e) => setView(e.target.value as View)}
            >
              {views.map((v) => (
                <option key={v} value={v}>
                  {t(
                    {
                      tree: 'Tree',
                      text: 'Text',
                      column: 'Column',
                      table: 'Table',
                    }[v],
                  )}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button
          disabled={!source}
          onClick={() =>
            void copy(source).then((ok) => {
              setStatus(ok ? t('Copied.') : t('Clipboard unavailable'))
              setFallback(!ok)
            })
          }
        >
          {t('Copy')}
        </button>
        <button
          disabled={!source}
          onClick={() =>
            plainText
              ? download(source, '分享文本.txt')
              : download(source, '分享文档.json', 'application/json')
          }
        >
          {t('Download')}
        </button>
      </header>
      <main className="canvas">
        {error ? (
          <p className="problem" role="alert">
            {error}
          </p>
        ) : plainText ? (
          editor
        ) : !props ? (
          <p className="panel-pad">
            {loading ? t('Loading…') : '链接中没有分享内容。'}
          </p>
        ) : view === 'tree' ? (
          <Tree {...props} />
        ) : view === 'table' ? (
          <Table {...props} />
        ) : view === 'column' ? (
          <div className="column-view">
            <Tree {...props} nav />
            <section className="column-editor">{editor}</section>
          </div>
        ) : (
          editor
        )}
      </main>
      {fallback && (
        <label className="field">
          {t('Copy this text manually.')}
          <textarea readOnly value={source} />
        </label>
      )}
      {status && (
        <p className="panel-pad" role="status">
          {status}
        </p>
      )}
    </article>
  )
}
// A different fragment is a new document. Drop selection, clipboard feedback
// and any in-flight decoding together, including on browser back/forward.
const root = createRoot(document.getElementById('root')!)
function renderReader() {
  const { hash } = location
  root.render(<Reader key={hash} hash={hash} />)
}
window.addEventListener('hashchange', renderReader)
renderReader()
