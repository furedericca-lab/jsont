import { lazy, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { views, type View } from './app/state'
import { Tree, Table, selectedEntry } from './views/structured'
import { parse } from './json/syntax'
import { unfragment } from './io/share'
import { copy, download } from './io/files'
import { translator } from './ui/i18n'
import { Mark } from './ui/icons'
import './ui/styles.css'
const Editor = lazy(() => import('./views/text'))
function Reader() {
  const settings = new URLSearchParams(location.search),
    lang = settings.get('lang') === 'zh' ? 'zh' : 'en',
    dark = settings.get('theme') === 'dark',
    p = settings.get('view')
  const [view, setView] = useState<View>(
      views.includes(p as View) ? (p as View) : 'tree',
    ),
    [sel, setSel] = useState('$'),
    [status, setStatus] = useState(''),
    [fallback, setFallback] = useState(false)
  const [initial] = useState(() => {
    try {
      return { source: unfragment(location.hash), error: '' }
    } catch (e) {
      return { source: '', error: (e as Error).message }
    }
  })
  const { source, error } = initial,
    t = translator(lang),
    parsed = parse(source)
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  const props =
    parsed.kind === 'valid'
      ? {
          root: parsed.root,
          source,
          t,
          selection: sel,
          select: (e: { id: string }) => setSel(e.id),
        }
      : undefined
  const editor = props && (
    <Suspense fallback={<p>{t('Loading…')}</p>}>
      <Editor
        source={source}
        dark={dark}
        offset={
          view === 'column'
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
          <Mark /> JSONT
        </div>
        <span className="spacer" />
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
        <button
          disabled={!props}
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
          disabled={!props}
          onClick={() => download(source, 'embedded.json', 'application/json')}
        >
          {t('Download')}
        </button>
      </header>
      <main className="canvas">
        {error ? (
          <p className="problem" role="alert">
            {error}
          </p>
        ) : !props ? (
          <p className="panel-pad">{t('No document')}</p>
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
createRoot(document.getElementById('root')!).render(<Reader />)
