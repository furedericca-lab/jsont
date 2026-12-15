import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { type Doc, views } from '../app/state'
import { inspect, type Inspection } from '../app/inspect'
import { type T } from './i18n'
import { format } from '../json/format'
import { convert, diff, formats, type Format, type Change } from '../json/tools'
import { keyOf, valueOf, requireJson } from '../json/syntax'
import { download, importFile } from '../io/files'
import { fragment } from '../io/share'
import { runQuery, engines, examples, type Engine } from '../tools/query'
import { type Prefs } from '../io/persistence'
export type PanelName =
  | 'Format'
  | 'Validate'
  | 'Diff'
  | 'Convert'
  | 'Share'
  | 'Embed'
  | 'Diagram'
  | 'Local mock'
  | 'Query'
  | 'Help'
  | 'Settings'
type Props = {
  name: PanelName
  t: T
  doc: Doc
  docs: Doc[]
  inspection?: Inspection
  prefs: Prefs
  setPrefs: (p: Prefs) => void
  apply: (s: string) => void
  newTab: (s: string, title: string) => void
  copy: (s: string) => void
  notify: (s: string) => void
}
export const PanelActions = ({ children }: { children: ReactNode }) => (
  <div className="row panel-actions">{children}</div>
)
const area = (label: string, value: string, set: (s: string) => void) => (
  <label className="field">
    {label}
    <textarea
      aria-label={label}
      spellCheck={false}
      value={value}
      onChange={(e) => set(e.target.value)}
    />
  </label>
)
function Result({
  t,
  value,
  copy,
  name = 'result.txt',
  copyLabel,
}: {
  t: T
  value: string
  copy: (s: string) => void
  name?: string
  copyLabel?: string
}) {
  return (
    <>
      <label className="field">
        {t('Result')}
        <textarea
          readOnly
          aria-label={t('Result')}
          spellCheck={false}
          value={value}
        />
      </label>
      <PanelActions>
        <button onClick={() => copy(value)}>
          {copyLabel ?? t('Copy output')}
        </button>
        <button onClick={() => download(value, name)}>
          {t('Download output')}
        </button>
      </PanelActions>
    </>
  )
}
const rootQueries: Record<Engine, string> = {
  'JS Function': 'data',
  JMESPath: '@',
  JSONPath: '$',
  'JQ Cmd': '.',
}

// The walkthrough queries assume rows[].n. Offer those only when this shape
// exists; a user's unrelated document should produce a useful result on Run.
function hasExampleRows(inspection?: Inspection) {
  if (inspection?.kind !== 'valid' || inspection.root.type !== 'object')
    return false
  const property = inspection.root.children?.find((p) => keyOf(p) === 'rows')
  if (!property) return false
  const rows = valueOf(property)
  return (
    rows.type === 'array' &&
    !!rows.children?.length &&
    rows.children.every(
      (row) =>
        row.type === 'object' && row.children?.some((p) => keyOf(p) === 'n'),
    )
  )
}

export default function ToolPanel(p: Props) {
  const { name, t, doc, docs, prefs, setPrefs, copy } = p
  const [input, setInput] = useState(''),
    [result, setResult] = useState<string | null>(null),
    [error, setError] = useState(''),
    [indent, setIndent] = useState('2'),
    [quote, setQuote] = useState<'json' | 'single' | 'js'>('json'),
    [ending, setEnding] = useState(false),
    [conversion, setConversion] = useState<Format>('JS Object'),
    [target, setTarget] = useState(''),
    [changes, setChanges] = useState<Change[] | null>(null),
    [engine, setEngine] = useState<Engine>('JS Function'),
    [queryDraft, setQuery] = useState<string | null>(null),
    [running, setRunning] = useState(false),
    [schema, setSchema] = useState(false),
    [theme, setTheme] = useState(prefs.theme),
    [view, setView] = useState(doc.view),
    [mockMethod, setMockMethod] = useState<'GET' | 'POST'>('GET'),
    [zoom, setZoom] = useState(1),
    [picture, setPicture] = useState<{
      url: string
      wide: number
      clip: boolean
    } | null>(null),
    [fit, setFit] = useState(false)
  const queryDefaults = useMemo(
    () =>
      name === 'Query' && hasExampleRows(p.inspection) ? examples : rootQueries,
    [name, p.inspection],
  )
  const query = queryDraft ?? queryDefaults[engine]
  const comparison = useRef<HTMLInputElement>(null)
  const uploadRevision = useRef(0)
  const stop = useRef<null | (() => void)>(null)
  useEffect(() => {
    return () => {
      stop.current?.()
      stop.current = null
    }
  }, [doc.id, doc.revision])
  useEffect(() => {
    setResult(null)
    setError('')
    setRunning(false)
  }, [doc.id, doc.revision])
  useEffect(
    () => () => {
      if (picture) URL.revokeObjectURL(picture.url)
    },
    [picture],
  )
  const act = (fn: () => void) => {
    setError('')
    try {
      fn()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const asyncAct = (fn: () => Promise<void>) => {
    setError('')
    void fn().catch((e) => setError((e as Error).message))
  }
  function startShare(fn: (hash: string) => void) {
    stop.current?.()
    const controller = new AbortController()
    stop.current = () => controller.abort()
    setError('')
    setResult(null)
    setRunning(true)
    void fragment(doc.source, controller.signal)
      .then((hash) => {
        if (!controller.signal.aborted) fn(hash)
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRunning(false)
          stop.current = null
        }
      })
  }
  function queryRun() {
    stop.current?.()
    setError('')
    setResult(null)
    setRunning(true)
    stop.current = runQuery(
      {
        id: crypto.randomUUID(),
        revision: doc.revision,
        source: doc.source,
        query: name === 'Query' ? query : input,
        engine: name === 'Query' ? engine : 'Schema',
      },
      (r) => {
        setRunning(false)
        stop.current = null
        if (r.ok) setResult(r.text)
        else setError(r.error)
      },
    )
  }
  function clearResult() {
    setError('')
    setResult(null)
    stop.current?.()
    stop.current = null
    setRunning(false)
  }

  const output =
    result === null ? null : (
      <Result
        t={t}
        value={result}
        copy={copy}
        copyLabel={name === 'Share' ? t('Copy link') : undefined}
        name={
          name === 'Query'
            ? 'query.json'
            : name === 'Convert'
              ? 'converted' +
                {
                  'JS Object': '.js',
                  JSON5: '.json5',
                  'JSON Schema': '.schema.json',
                  'Query String': '.txt',
                  TypeScript: '.ts',
                  'Postman Bulk': '.txt',
                  XML: '.xml',
                  YAML: '.yaml',
                }[conversion]
              : name === 'Local mock'
                ? 'mock-fixture.json'
                : 'result.txt'
        }
      />
    )
  let body: ReactNode
  if (name === 'Settings') {
    body = (
      <div className="settings">
        <label className="field">
          {t('Theme')}
          <select
            value={prefs.theme}
            onChange={(e) =>
              setPrefs({ ...prefs, theme: e.target.value as Prefs['theme'] })
            }
          >
            <option value="light">{t('Light')}</option>
            <option value="dark">{t('Dark')}</option>
          </select>
        </label>
        <label className="field">
          {t('Font size')}
          <select
            value={prefs.font}
            onChange={(e) =>
              setPrefs({
                ...prefs,
                font: Number(e.target.value) as Prefs['font'],
              })
            }
          >
            {[12, 14, 16, 18].map((n) => (
              <option key={n} value={n}>
                {n} px
              </option>
            ))}
          </select>
        </label>
      </div>
    )
  } else if (name === 'Help') {
    body = (
      <>
        <p>
          拖入 UTF-8 文本文件，或直接粘贴内容。JSON
          可以切换视图，普通文本可直接编辑和分享。
        </p>
        <p>
          保存只会写入当前浏览器的本地文件。清除网站数据后无法恢复，重要内容请下载备份。
        </p>
        <p>分享链接包含可还原的原文。发送前请移除密钥、密码和个人信息。</p>
        <p>
          <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>O</kbd> {t('Open file')} ·{' '}
          <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>S</kbd> {t('Save')} ·{' '}
          <kbd>Esc</kbd> {t('Close')}
        </p>
      </>
    )
  } else if (name === 'Format') {
    const go = () =>
      format(
        doc.source,
        indent === 'tab'
          ? '\t'
          : indent === 'compact'
            ? ''
            : ' '.repeat(Number(indent)),
        ending,
        quote,
      )
    body = (
      <>
        <div className="fields-row">
          <label className="field">
            {'缩进'}
            <select
              value={indent}
              onChange={(e) => {
                setIndent(e.target.value)
                clearResult()
              }}
            >
              <option value="2">{t('2 spaces')}</option>
              <option value="4">{t('4 spaces')}</option>
              <option value="tab">{t('Tabs')}</option>
              <option value="compact">{t('No line breaks')}</option>
            </select>
          </label>
          <label className="field">
            {'语法'}
            <select
              value={quote}
              onChange={(e) => {
                setQuote(e.target.value as typeof quote)
                clearResult()
              }}
            >
              <option value="json">{t('Strict JSON')}</option>
              <option value="js">{t('JS object keys · export only')}</option>
              <option value="single">{t('Single quotes · export only')}</option>
            </select>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={ending}
            onChange={(e) => {
              setEnding(e.target.checked)
              clearResult()
            }}
          />
          末尾添加换行
        </label>
        <PanelActions>
          <button onClick={() => act(() => setResult(go()))}>
            {t('Preview')}
          </button>
          <button
            className="primary"
            disabled={quote !== 'json'}
            onClick={() => act(() => p.apply(go()))}
          >
            {t('Apply')}
          </button>
        </PanelActions>
        {output}
      </>
    )
  } else if (name === 'Validate') {
    body = (
      <>
        <label className="field">
          {t('Validation mode')}
          <select
            value={schema ? 'schema' : 'strict'}
            onChange={(e) => {
              setSchema(e.target.value === 'schema')
              clearResult()
            }}
          >
            <option value="strict">{t('Strict JSON')}</option>
            <option value="schema">JSON Schema draft-07</option>
          </select>
        </label>
        {schema &&
          area(t('JSON schema'), input, (s) => {
            setInput(s)
            clearResult()
          })}
        <PanelActions>
          <button
            className="primary"
            disabled={running}
            onClick={() =>
              schema
                ? queryRun()
                : act(() => {
                    requireJson(doc.source)
                    setResult(t('Valid JSON'))
                  })
            }
          >
            {t('Validate')}
          </button>
          {running && <button onClick={clearResult}>{t('Cancel')}</button>}
        </PanelActions>
        {output}
      </>
    )
  } else if (name === 'Diff') {
    body = (
      <>
        {docs.length > 1 && (
          <label className="field">
            {t('Compare with tab')}
            <select
              value={target}
              onChange={(e) => {
                clearResult()
                uploadRevision.current++
                setTarget(e.target.value)
                setChanges(null)
              }}
            >
              <option value="">{t('Paste comparison JSON')}</option>
              {docs
                .filter((x) => x.id !== doc.id)
                .map((x) => (
                  <option value={x.id} key={x.id}>
                    {['Untitled', 'Shared document', 'Query result'].includes(
                      x.title,
                    )
                      ? t(x.title)
                      : x.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        {!target && (
          <>
            {area(t('Paste comparison JSON'), input, (s) => {
              uploadRevision.current++
              clearResult()
              setInput(s)
              setChanges(null)
            })}
            <input
              ref={comparison}
              hidden
              type="file"
              aria-label={t('Upload comparison')}
              accept=".json,.txt,application/json,text/plain"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                const request = ++uploadRevision.current
                clearResult()
                setChanges(null)
                void importFile(file).then(
                  (value) => {
                    if (request === uploadRevision.current) setInput(value)
                  },
                  (error: Error) => {
                    if (request === uploadRevision.current)
                      setError(error.message)
                  },
                )
              }}
            />
          </>
        )}
        <PanelActions>
          <button
            className="primary"
            onClick={() =>
              act(() => {
                setChanges(null)
                setChanges(
                  diff(
                    doc.source,
                    docs.find((d) => d.id === target)?.source ?? input,
                  ),
                )
              })
            }
          >
            {t('Compare')}
          </button>
          {!target && (
            <button onClick={() => comparison.current?.click()}>
              {t('Upload comparison')}
            </button>
          )}
        </PanelActions>
        {changes &&
          (changes.length ? (
            <div className="diff-list">
              <div className="diff-row diff-heading">
                <span>变化</span>
                <span>路径</span>
                <span>当前文档</span>
                <span>对比文档</span>
              </div>
              {changes.slice(0, 300).map((c) => (
                <div className={'diff-row ' + c.kind} key={c.path}>
                  <b>{t(c.kind)}</b>
                  <code>{c.path || '$'}</code>
                  <span>{c.before?.slice(0, 500)}</span>
                  <span>{c.after?.slice(0, 500)}</span>
                </div>
              ))}
              {changes.length > 300 && (
                <button
                  onClick={() =>
                    download(JSON.stringify(changes, null, 2), 'changes.json')
                  }
                >
                  下载全部 {changes.length} 项差异
                </button>
              )}
            </div>
          ) : (
            <p>{t('No differences.')}</p>
          ))}
      </>
    )
  } else if (name === 'Convert') {
    body = (
      <>
        <label className="field">
          {t('Format output')}
          <select
            value={conversion}
            onChange={(e) => {
              setConversion(e.target.value as Format)
              clearResult()
            }}
          >
            {formats.map((f) => (
              <option key={f} value={f}>
                {t(f)}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">{t('Original source preserved.')}</p>
        <PanelActions>
          <button
            className="primary"
            onClick={() =>
              act(() => setResult(convert(doc.source, conversion)))
            }
          >
            {t('Convert')}
          </button>
        </PanelActions>
        {output}
      </>
    )
  } else if (name === 'Query') {
    body = (
      <>
        <label className="field">
          {t('Query engine')}
          <select
            value={engine}
            onChange={(e) => {
              const v = e.target.value as Engine
              setEngine(v)
              setQuery(null)
              clearResult()
            }}
          >
            {engines.map((f) => (
              <option key={f} value={f}>
                {t(f)}
              </option>
            ))}
          </select>
        </label>
        {area(t('Query input'), query, (s) => {
          setQuery(s)
          clearResult()
        })}
        <p className="muted">
          {engine === 'JS Function'
            ? '输入以 data 为参数的表达式或箭头函数，在隔离的 QuickJS 中执行。'
            : engine === 'JSONPath'
              ? '仅允许 JSONPath 选择器，脚本过滤已停用。'
              : '结果仅保留在本地，不会替换源文档。'}
        </p>
        <PanelActions>
          <button
            className="primary"
            disabled={running || !p.inspection || !query.trim()}
            onClick={queryRun}
          >
            {t('Run')}
          </button>
          {queryDraft !== null && !running && (
            <button
              onClick={() => {
                setQuery(null)
                clearResult()
              }}
            >
              重置查询
            </button>
          )}
          {running && (
            <button
              onClick={() => {
                clearResult()
                p.notify('查询已取消。')
              }}
            >
              {t('Cancel query')}
            </button>
          )}
          {result !== null && (
            <button onClick={() => p.newTab(result, 'Query result')}>
              {t('Use as new tab')}
            </button>
          )}
        </PanelActions>
        {output}
      </>
    )
  } else if (name === 'Share' || name === 'Embed') {
    const textEmbed =
      name === 'Embed' &&
      (p.inspection ?? inspect(doc.source, doc.textHint)).kind !== 'valid'
    const embedView = textEmbed ? 'text' : view
    body = (
      <>
        <p className="notice">
          内容会直接写入链接，不上传服务器。任何拿到链接的人都能读取；链接不会过期，也无法撤回。请勿分享密钥或隐私资料。
        </p>
        {name === 'Share' && (
          <p className="muted">
            支持 JSON、纯文本和日志。直接生成链接即可，原文不会被转换或覆盖。
          </p>
        )}
        {name === 'Embed' && (
          <>
            <p className="muted">
              {'请在不同源的页面上使用此 iframe，同源嵌入不提供隔离。'}
            </p>
            <div className="fields-row">
              <label className="field">
                {t('Theme')}
                <select
                  value={theme}
                  onChange={(e) => {
                    setTheme(e.target.value as typeof theme)
                    clearResult()
                  }}
                >
                  <option value="light">{t('Light')}</option>
                  <option value="dark">{t('Dark')}</option>
                </select>
              </label>
              <label className="field">
                {t('View')}
                <select
                  value={embedView}
                  disabled={textEmbed}
                  onChange={(e) => {
                    setView(e.target.value as typeof view)
                    clearResult()
                  }}
                >
                  {(textEmbed ? ['text'] : views).map((v) => (
                    <option key={v} value={v}>
                      {t(v[0].toUpperCase() + v.slice(1))}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
        {!doc.source.length && (
          <p className="muted">请先输入或打开要分享的内容。</p>
        )}
        <PanelActions>
          <button
            className="primary"
            disabled={running || doc.source.length === 0}
            onClick={() =>
              startShare((hash) => {
                if (name === 'Share') {
                  const u = new URL(location.href)
                  u.search = ''
                  u.hash = hash
                  setResult(u.href)
                } else {
                  const u = new URL('./embed/', location.href)
                  u.search = new URLSearchParams({
                    theme,
                    view: embedView,
                  }).toString()
                  u.hash = hash
                  setResult(
                    '<iframe title="分享文档" src="' +
                      u.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;') +
                      '" sandbox="allow-scripts allow-same-origin allow-downloads" referrerpolicy="no-referrer" width="100%" height="440"></iframe>',
                  )
                }
              })
            }
          >
            {running
              ? '正在压缩…'
              : t(name === 'Share' ? 'Generate link' : 'Generate iframe')}
          </button>
        </PanelActions>
        {output}
      </>
    )
  } else if (name === 'Diagram') {
    const pngFile = () =>
      import('../tools/diagram').then((d) => d.png(doc.source))
    body = (
      <>
        <PanelActions>
          <button
            className="primary"
            onClick={() =>
              asyncAct(async () => {
                const d = await import('../tools/diagram')
                const a = d.diagram(doc.source)
                setPicture({
                  url: URL.createObjectURL(
                    new Blob([d.svg(doc.source)], { type: 'image/svg+xml' }),
                  ),
                  wide: a.width,
                  clip: a.clipped,
                })
              })
            }
          >
            {t('Preview')}
          </button>
          <button onClick={() => setFit((x) => !x)}>{t('Fit')}</button>
          <button
            aria-label={t('Zoom out')}
            onClick={() => {
              setZoom((x) => Math.max(0.25, x - 0.25))
              setFit(false)
            }}
          >
            −
          </button>
          <button
            aria-label={t('Zoom in')}
            onClick={() => {
              setZoom((x) => Math.min(3, x + 0.25))
              setFit(false)
            }}
          >
            ＋
          </button>
        </PanelActions>
        {picture && (
          <>
            <div className="diagram">
              <img
                src={picture.url}
                alt="JSON 结构图"
                style={{ width: fit ? '100%' : picture.wide * zoom }}
              />
            </div>
            {picture.clip && (
              <p className="notice">{'图示最多显示 160 个节点。'}</p>
            )}
          </>
        )}
        <PanelActions>
          <button
            onClick={() =>
              asyncAct(async () =>
                download(
                  (await import('../tools/diagram')).svg(doc.source),
                  'diagram.svg',
                  'image/svg+xml',
                ),
              )
            }
          >
            {t('Download SVG')}
          </button>
          <button
            onClick={() =>
              asyncAct(async () => download(await pngFile(), 'diagram.png'))
            }
          >
            {t('Download PNG')}
          </button>
          <button
            onClick={() =>
              asyncAct(async () => {
                const data = await pngFile()
                try {
                  await navigator.clipboard.write([
                    new ClipboardItem({ 'image/png': data }),
                  ])
                  p.notify(t('Copied.'))
                } catch {
                  p.notify('无法复制图像，已改为导出 PNG。')
                  download(data, 'diagram.png')
                }
              })
            }
          >
            {t('Copy image')}
          </button>
        </PanelActions>
      </>
    )
  } else {
    body = (
      <>
        <p className="notice">
          {'仅本地预览，不创建 URL，也不会发送网络请求。'}
        </p>
        <label className="field">
          {t('Method')}
          <select
            value={mockMethod}
            onChange={(e) => {
              setMockMethod(e.target.value as typeof mockMethod)
              clearResult()
            }}
          >
            <option>GET</option>
            <option>POST</option>
          </select>
        </label>
        <PanelActions>
          <button
            className="primary"
            onClick={() =>
              act(() => {
                const formatted = format(doc.source, '  ')
                setResult(
                  '{\n  "request": {"method": "' +
                    mockMethod +
                    '", "path": "/example", "headers": {"accept": "application/json"}' +
                    (mockMethod === 'POST' ? ', "body": ' + formatted : '') +
                    '},\n  "response": {"status": ' +
                    (mockMethod === 'POST' ? '201' : '200') +
                    ', "headers":{"content-type":"application/json"}, "body": ' +
                    formatted +
                    '}\n}',
                )
              })
            }
          >
            {t('Preview')}
          </button>
          <button
            onClick={() =>
              act(() =>
                download(
                  format(doc.source, '  '),
                  'mock-response.json',
                  'application/json',
                ),
              )
            }
          >
            {'下载响应内容'}
          </button>
        </PanelActions>
        {output}
      </>
    )
  }
  return (
    <div className="panel-content">
      {error && (
        <p role="alert" className="problem">
          {t(error)}
        </p>
      )}
      {running && <p role="status">{t('Preparing…')}</p>}
      {body}
    </div>
  )
}
