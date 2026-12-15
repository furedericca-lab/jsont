import { useEffect, useRef } from 'react'
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { history, defaultKeymap, historyKeymap } from '@codemirror/commands'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { Annotation, Compartment, EditorState } from '@codemirror/state'
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view'
import { json } from '@codemirror/lang-json'
import {
  HighlightStyle,
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { lintKeymap, setDiagnostics } from '@codemirror/lint'

// Neither the JSON language nor plain-text mode supplies a completion source.
// Keep pairing and editing commands without loading the unused suggestion UI.
const editorSetup = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  history(),
  foldGutter(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  bracketMatching(),
  closeBrackets(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...foldKeymap,
    ...lintKeymap,
  ]),
]

const highlighting = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.propertyName, color: 'var(--key)' },
    { tag: tags.string, color: 'var(--string)' },
    { tag: tags.number, color: 'var(--number)' },
    { tag: [tags.bool, tags.null], color: 'var(--literal)' },
    {
      tag: [tags.brace, tags.squareBracket, tags.separator],
      color: 'var(--muted)',
    },
  ]),
)
const language = (plain: boolean) =>
  plain ? EditorView.lineWrapping : [json(), highlighting]
const phrases = EditorState.phrases.of({
  'Go to line': '跳至行',
  go: '跳转',
  Find: '查找',
  Replace: '替换',
  next: '下一处',
  previous: '上一处',
  all: '全部',
  'match case': '区分大小写',
  regexp: '正则表达式',
  'by word': '全字匹配',
  replace: '替换',
  'replace all': '全部替换',
  close: '关闭',
  'Fold line': '折叠此行',
  'Unfold line': '展开此行',
  'Selection deleted': '已删除所选文本',
  'current match': '当前匹配项',
  'on line': '所在行',
  'replaced match on line $': '已替换第 $ 行的匹配项',
  'replaced $ matches': '已替换 $ 处匹配项',
})
const external = Annotation.define<boolean>()
const colors = (dark: boolean) =>
  EditorView.theme(
    {
      '&': { height: '100%', background: 'var(--canvas)', color: 'var(--ink)' },
      '.cm-scroller': { fontFamily: 'var(--mono)' },
      '.cm-gutters': {
        background: 'var(--subtle)',
        color: 'var(--muted)',
        borderRight: '1px solid var(--border)',
      },
      '.cm-activeLine': {
        background: 'color-mix(in srgb, var(--hover) 40%, transparent)',
      },
      '.cm-activeLineGutter': { background: 'var(--hover)' },
      '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
        { background: 'var(--editor-selection)' },
      '.cm-selectionMatch': { background: 'var(--editor-match)' },
      '.cm-content': { caretColor: 'var(--ink)' },
      '.cm-cursor': { borderLeftColor: 'var(--ink)' },
    },
    { dark },
  )
// CodeMirror counts CRLF as a single line break. Offsets from the source AST
// count both characters, so adjust selection and diagnostics without rewriting it.
function editorOffset(source: string, offset: number) {
  if (!source.includes('\r')) return offset
  return offset - (source.slice(0, offset).match(/\r\n/g)?.length ?? 0)
}
type Props = {
  source: string
  change?: (s: string) => void
  offset?: number
  error?: { offset: number; error: string }
  dark: boolean
  plainText?: boolean
}
export default function TextEditor({
  source,
  change,
  offset,
  error,
  dark,
  plainText = false,
}: Props) {
  const div = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null),
    cb = useRef(change),
    syntax = useRef(new Compartment()),
    theme = useRef(new Compartment())
  cb.current = change
  useEffect(() => {
    const v = new EditorView({
      parent: div.current!,
      state: EditorState.create({
        doc: source,
        extensions: [
          editorSetup,
          phrases,
          syntax.current.of(language(plainText)),
          theme.current.of(colors(dark)),
          EditorState.readOnly.of(!cb.current),
          EditorView.editable.of(!!cb.current),
          EditorView.contentAttributes.of({
            'aria-label': '文本编辑器',
            spellcheck: 'false',
          }),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((x) => x.annotation(external))
            )
              cb.current?.(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = v
    return () => {
      v.destroy()
      view.current = null
    }
  }, [])
  useEffect(() => {
    const v = view.current
    const next = source.includes('\r') ? source.replace(/\r\n?/g, '\n') : source
    if (v && v.state.doc.toString() !== next) {
      const old = v.state.doc.toString()
      let prefix = 0,
        end = 0
      while (
        prefix < Math.min(old.length, next.length) &&
        old[prefix] === next[prefix]
      )
        prefix++
      while (
        end < Math.min(old.length - prefix, next.length - prefix) &&
        old[old.length - 1 - end] === next[next.length - 1 - end]
      )
        end++
      v.dispatch({
        changes: {
          from: prefix,
          to: old.length - end,
          insert: next.slice(prefix, next.length - end),
        },
        annotations: external.of(true),
      })
    }
  }, [source])
  useEffect(() => {
    view.current?.dispatch({ effects: theme.current.reconfigure(colors(dark)) })
  }, [dark])
  useEffect(() => {
    view.current?.dispatch({
      effects: syntax.current.reconfigure(language(plainText)),
    })
  }, [plainText])
  useEffect(() => {
    const v = view.current
    if (!v || offset === undefined) return
    v.dispatch({
      selection: {
        anchor: Math.min(editorOffset(source, offset), v.state.doc.length),
      },
      scrollIntoView: true,
    })
  }, [offset])
  useEffect(() => {
    const v = view.current
    if (!v) return
    const from = error
      ? Math.min(editorOffset(source, error.offset), v.state.doc.length)
      : 0
    v.dispatch(
      setDiagnostics(
        v.state,
        error
          ? [
              {
                from,
                to: Math.min(from + 1, v.state.doc.length),
                severity: 'error',
                message: error.error,
              },
            ]
          : [],
      ),
    )
  }, [error, source])
  return <div className="code-editor" ref={div} />
}
