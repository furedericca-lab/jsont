import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { Annotation, Compartment, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { json } from '@codemirror/lang-json'
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { setDiagnostics } from '@codemirror/lint'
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
type Props = {
  source: string
  change?: (s: string) => void
  offset?: number
  error?: { offset: number; error: string }
  dark: boolean
}
export default function TextEditor({
  source,
  change,
  offset,
  error,
  dark,
}: Props) {
  const div = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null),
    cb = useRef(change),
    theme = useRef(new Compartment())
  cb.current = change
  useEffect(() => {
    const v = new EditorView({
      parent: div.current!,
      state: EditorState.create({
        doc: source,
        extensions: [
          basicSetup,
          json(),
          highlighting,
          theme.current.of(colors(dark)),
          EditorState.readOnly.of(!cb.current),
          EditorView.editable.of(!!cb.current),
          EditorView.contentAttributes.of({
            'aria-label': 'JSON text editor',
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
    if (v && v.state.doc.toString() !== source) {
      const old = v.state.doc.toString()
      let prefix = 0,
        end = 0
      while (
        prefix < Math.min(old.length, source.length) &&
        old[prefix] === source[prefix]
      )
        prefix++
      while (
        end < Math.min(old.length - prefix, source.length - prefix) &&
        old[old.length - 1 - end] === source[source.length - 1 - end]
      )
        end++
      v.dispatch({
        changes: {
          from: prefix,
          to: old.length - end,
          insert: source.slice(prefix, source.length - end),
        },
        annotations: external.of(true),
      })
    }
  }, [source])
  useEffect(() => {
    view.current?.dispatch({ effects: theme.current.reconfigure(colors(dark)) })
  }, [dark])
  useEffect(() => {
    const v = view.current
    if (!v || offset === undefined) return
    v.dispatch({
      selection: { anchor: Math.min(offset, v.state.doc.length) },
      scrollIntoView: true,
    })
  }, [offset])
  useEffect(() => {
    const v = view.current
    if (!v) return
    const from = error ? Math.min(error.offset, v.state.doc.length) : 0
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
