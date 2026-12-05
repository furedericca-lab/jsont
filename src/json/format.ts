import {
  type Ast,
  type Entry,
  keyOf,
  valueOf,
  requireJson,
  raw,
} from './syntax'
export function format(
  s: string,
  indent = '  ',
  newline = false,
  style: 'json' | 'js' | 'single' = 'json',
) {
  const root = requireJson(s)
  const key = (k: string) =>
    style === 'js' && k === '__proto__'
      ? '[' + JSON.stringify(k) + ']'
      : style === 'js' && /^[A-Za-z_$][\w$]*$/.test(k)
        ? k
        : style === 'single'
          ? quote(k)
          : JSON.stringify(k)
  function quote(k: string) {
    return "'" + JSON.stringify(k).slice(1, -1).replace(/'/g, "\\'") + "'"
  }
  function render(n: Ast, depth: number): string {
    if (n.type !== 'object' && n.type !== 'array')
      return n.type === 'string' && style === 'single'
        ? quote(String(n.value))
        : raw(s, n)
    const obj = n.type === 'object',
      open = obj ? '{' : '[',
      close = obj ? '}' : ']'
    const parts = (n.children ?? []).map((c) =>
      obj
        ? key(keyOf(c)) +
          ':' +
          (indent ? ' ' : '') +
          render(valueOf(c), depth + 1)
        : render(c, depth + 1),
    )
    if (!parts.length) return open + close
    if (!indent) return open + parts.join(',') + close
    const pad = indent.repeat(depth + 1)
    return (
      open +
      '\n' +
      pad +
      parts.join(',\n' + pad) +
      '\n' +
      indent.repeat(depth) +
      close
    )
  }
  return render(root, 0) + (newline ? '\n' : '')
}
export const minify = (s: string) => format(s, '')
const replace = (s: string, from: number, to: number, part: string) =>
  s.slice(0, from) + part + s.slice(to)
export function editTree(
  s: string,
  e: Entry,
  action: 'value' | 'rename' | 'add' | 'remove',
  input = '',
  key = '',
) {
  let next: string
  const n = e.node
  if (action === 'value') {
    requireJson(input)
    next = replace(s, n.offset, n.offset + n.length, input.trim())
  } else if (action === 'rename') {
    const k = e.owner?.type === 'property' ? e.owner.children?.[0] : null
    if (!k) throw Error('Only object keys can be renamed.')
    next = replace(s, k.offset, k.offset + k.length, JSON.stringify(key))
  } else if (action === 'add') {
    requireJson(input)
    if (n.type !== 'array' && n.type !== 'object')
      throw Error('Choose an object or array.')
    const p = n.offset + n.length - 1
    next = replace(
      s,
      p,
      p,
      ((n.children?.length ?? 0) > 0 ? ', ' : '') +
        (n.type === 'object' ? JSON.stringify(key) + ': ' : '') +
        input.trim(),
    )
  } else {
    const parent = e.parent,
      owner = e.owner
    if (!parent || !owner) throw Error('Use Clear for the root.')
    const list = parent.children ?? [],
      i = list.indexOf(owner)
    const a =
      i === list.length - 1 && i > 0
        ? list[i - 1].offset + list[i - 1].length
        : owner.offset
    const b =
      i + 1 < list.length ? list[i + 1].offset : owner.offset + owner.length
    next = replace(s, a, b, '')
  }
  requireJson(next)
  return next
}
