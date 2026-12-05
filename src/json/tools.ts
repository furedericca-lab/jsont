import {
  assertUnique,
  decimal,
  keyOf,
  pointer,
  raw,
  requireJson,
  valueOf,
  type Ast,
} from './syntax'
import { format, minify } from './format'
export const formats = [
  'JS Object',
  'JSON5',
  'JSON Schema',
  'Query String',
  'TypeScript',
  'Postman Bulk',
  'XML',
  'YAML',
] as const
export type Format = (typeof formats)[number]
const obj = (n: Ast) => n.children ?? []
const map = (n: Ast) => new Map(obj(n).map((p) => [keyOf(p), valueOf(p)]))
type Shape = { type: string; props?: Map<string, Shape>; items?: Shape[] }
function shape(s: string, n: Ast): Shape {
  if (n.type === 'object')
    return {
      type: 'object',
      props: new Map([...map(n)].map(([k, v]) => [k, shape(s, v)])),
    }
  if (n.type === 'array')
    return { type: 'array', items: obj(n).map((x) => shape(s, x)) }
  return {
    type: n.type === 'number' && /^-?\d+$/.test(raw(s, n)) ? 'integer' : n.type,
  }
}
function ts(x: Shape): string {
  if (x.props)
    return (
      '{ ' +
      [...x.props]
        .map(([k, v]) => JSON.stringify(k) + ': ' + ts(v) + ';')
        .join(' ') +
      ' }'
    )
  if (x.items)
    return (
      'Array<' + ([...new Set(x.items.map(ts))].join(' | ') || 'unknown') + '>'
    )
  return x.type === 'integer' ? 'number' : x.type
}
function schema(x: Shape): object {
  if (x.props)
    return {
      type: 'object',
      properties: Object.fromEntries(
        [...x.props].map(([k, v]) => [k, schema(v)]),
      ),
    }
  if (x.items) {
    const unique = [
      ...new Set(x.items.map((v) => JSON.stringify(schema(v)))),
    ].map((v) => JSON.parse(v) as object)
    return {
      type: 'array',
      ...(unique.length
        ? { items: unique.length === 1 ? unique[0] : { anyOf: unique } }
        : {}),
    }
  }
  return { type: x.type }
}
const xml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[c]!,
  )
function xmlText(s: string, attribute = false) {
  if (
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\uD800-\uDFFF]/u.test(
      s,
    )
  )
    throw Error('XML cannot represent a character in this value.')
  const escaped = xml(s)
  // XML parsers normalize literal CR in text, and all literal attribute
  // whitespace. References are resolved after that normalization.
  return attribute
    ? escaped
        .replace(/\r/g, '&#13;')
        .replace(/\t/g, '&#9;')
        .replace(/\n/g, '&#10;')
    : escaped.replace(/\r/g, '&#13;')
}
function toXml(s: string, n: Ast, tag = 'root', attr = ''): string {
  const body =
    n.type === 'object'
      ? [...map(n)]
          .map(([k, v]) =>
            /^(?!xml)[A-Za-z_][\w.-]*$/i.test(k)
              ? toXml(s, v, k)
              : toXml(s, v, 'entry', ' key="' + xmlText(k, true) + '"'),
          )
          .join('')
      : n.type === 'array'
        ? obj(n)
            .map((v) => toXml(s, v, 'item'))
            .join('')
        : n.type === 'string'
          ? xmlText(String(n.value))
          : xmlText(raw(s, n))
  return '<' + tag + attr + ' type="' + n.type + '">' + body + '</' + tag + '>'
}
function yaml(s: string, n: Ast, depth = 0): string {
  const pad = '  '.repeat(depth)
  if (n.type === 'object' && obj(n).length)
    return obj(n)
      .map(
        (p) =>
          pad + JSON.stringify(keyOf(p)) + ':' + yamlItem(s, valueOf(p), depth),
      )
      .join('\n')
  if (n.type === 'array' && obj(n).length)
    return obj(n)
      .map((v) => pad + '-' + yamlItem(s, v, depth))
      .join('\n')
  return pad + raw(s, n)
}
function yamlItem(s: string, n: Ast, depth: number) {
  return (n.type === 'object' || n.type === 'array') && obj(n).length
    ? '\n' + yaml(s, n, depth + 1)
    : ' ' + raw(s, n)
}
export function convert(s: string, target: Format): string {
  const root = requireJson(s)
  if (target === 'JS Object') {
    assertUnique(s, root)
    return format(s, '  ', false, 'js')
  }
  if (target === 'JSON5') return format(s, '  ', false, 'single')
  assertUnique(s, root)
  if (target === 'TypeScript')
    return 'export type Root = ' + ts(shape(s, root)) + ';\n'
  if (target === 'JSON Schema')
    return JSON.stringify(
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        ...schema(shape(s, root)),
      },
      null,
      2,
    )
  if (target === 'XML')
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + toXml(s, root)
  if (target === 'YAML') return yaml(s, root) + '\n'
  if (root.type !== 'object')
    throw Error('This format requires an object root.')
  if (target === 'Postman Bulk')
    return [...map(root)]
      .map(([k, v]) => {
        if (!k || /[:\r\n]/.test(k) || k.startsWith('//') || k !== k.trim())
          throw Error(
            'A member name cannot be represented in Postman bulk format.',
          )
        const a = v.type === 'string' ? String(v.value) : minify(raw(s, v))
        if (/[\r\n]/.test(a))
          throw Error(
            'Multiline strings cannot be represented in Postman bulk format.',
          )
        return k + ':' + a
      })
      .join('\n')
  const params = new URLSearchParams()
  function visit(n: Ast, k: string) {
    if (n.type === 'object')
      for (const [p, v] of map(n)) visit(v, k + '[' + p + ']')
    else if (n.type === 'array')
      obj(n).forEach((v, i) =>
        visit(
          v,
          v.type === 'array' || v.type === 'object' ? k + '[' + i + ']' : k,
        ),
      )
    else params.append(k, n.type === 'string' ? String(n.value) : raw(s, n))
  }
  for (const [k, v] of map(root)) visit(v, k)
  return params.toString()
}
export type Change = {
  path: string
  kind: 'added' | 'removed' | 'changed'
  before?: string
  after?: string
}
export function diff(a: string, b: string): Change[] {
  const x = requireJson(a),
    y = requireJson(b)
  assertUnique(a, x)
  assertUnique(b, y)
  const rows: Change[] = []
  function go(l: Ast | undefined, r: Ast | undefined, p: (string | number)[]) {
    const path = pointer(p)
    if (!l || !r) {
      rows.push({
        path,
        kind: l ? 'removed' : 'added',
        before: l && raw(a, l),
        after: r && raw(b, r),
      })
      return
    }
    if (l.type === r.type) {
      if (l.type === 'object') {
        const lm = map(l),
          rm = map(r)
        for (const k of new Set([...lm.keys(), ...rm.keys()]))
          go(lm.get(k), rm.get(k), [...p, k])
        return
      }
      if (l.type === 'array') {
        for (let i = 0; i < Math.max(obj(l).length, obj(r).length); i++)
          go(obj(l)[i], obj(r)[i], [...p, i])
        return
      }
      if (
        l.type === 'number'
          ? decimal(raw(a, l)) === decimal(raw(b, r))
          : l.value === r.value
      )
        return
    }
    rows.push({ path, kind: 'changed', before: raw(a, l), after: raw(b, r) })
  }
  go(x, y, [])
  return rows
}
