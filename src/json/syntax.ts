import {
  createScanner,
  parseTree,
  printParseErrorCode,
  SyntaxKind,
  type Node,
  type ParseError,
} from 'jsonc-parser'
export type Ast = Node
export const MAX_BYTES = 5 * 1024 * 1024,
  MAX_DEPTH = 128
export const utf8 = (s: string) => new TextEncoder().encode(s).byteLength
export const keyOf = (p: Ast) => String(p.children?.[0]?.value)
export const valueOf = (p: Ast) => p.children![1]
export const pointer = (path: readonly (number | string)[]) =>
  path
    .map((k) => '/' + String(k).replace(/~/g, '~0').replace(/\//g, '~1'))
    .join('')
export function lineAt(s: string, n: number) {
  let line = 1,
    col = 1
  for (let i = 0; i < n; i++) {
    if (s[i] === '\r' || s[i] === '\n') {
      if (s[i] === '\r' && s[i + 1] === '\n' && i + 1 < n) i++
      line++
      col = 1
    } else col++
  }
  return { line, col }
}
export type Parsed =
  | { kind: 'empty' }
  | { kind: 'invalid'; error: string; offset: number }
  | { kind: 'valid'; root: Ast }
export function parse(s: string): Parsed {
  if (!s.trim()) return { kind: 'empty' }
  if (utf8(s) > MAX_BYTES)
    return { kind: 'invalid', error: 'Document exceeds 5 MiB.', offset: 0 }
  const scanner = createScanner(s, true)
  let depth = 0
  for (
    let token = scanner.scan();
    token !== SyntaxKind.EOF;
    token = scanner.scan()
  ) {
    if (
      token === SyntaxKind.OpenBraceToken ||
      token === SyntaxKind.OpenBracketToken
    ) {
      if (++depth > MAX_DEPTH)
        return {
          kind: 'invalid',
          error: 'Maximum JSON depth is 128.',
          offset: scanner.getTokenOffset(),
        }
    } else if (
      token === SyntaxKind.CloseBraceToken ||
      token === SyntaxKind.CloseBracketToken
    )
      depth = Math.max(0, depth - 1)
  }
  const errors: ParseError[] = []
  const root = parseTree(s, errors, {
    allowTrailingComma: false,
    disallowComments: true,
  })
  if (errors.length || !root) {
    const e = errors[0]
    const offset = e?.offset ?? 0
    const { line, col } = lineAt(s, offset)
    const code = e
      ? printParseErrorCode(e.error).replace(/([a-z])([A-Z])/g, '$1 $2')
      : 'Invalid JSON'
    return { kind: 'invalid', error: code + ' · ' + line + ':' + col, offset }
  }
  return { kind: 'valid', root }
}
export function requireJson(s: string) {
  const p = parse(s)
  if (p.kind !== 'valid')
    throw Error(p.kind === 'empty' ? 'Enter a JSON document.' : p.error)
  return p.root
}
export function raw(s: string, n: Ast) {
  return s.slice(n.offset, n.offset + n.length)
}
export type Entry = {
  id: string
  node: Ast
  path: (string | number)[]
  label: string
  owner?: Ast
  parent?: Ast
}
export const rootEntry = (node: Ast): Entry => ({
  id: '$',
  node,
  path: [],
  label: '$',
})
export function entries(e: Entry, limit = Infinity, start = 0): Entry[] {
  const { node, id, path } = e
  const children = node.children?.slice(start, start + limit) ?? []
  if (node.type === 'object')
    return children.map((owner, i) => ({
      id: id + '/' + (i + start),
      node: valueOf(owner),
      path: [...path, keyOf(owner)],
      label: keyOf(owner),
      owner,
      parent: node,
    }))
  if (node.type === 'array')
    return children.map((child, i) => ({
      id: id + '/' + (i + start),
      node: child,
      path: [...path, i + start],
      label: String(i + start),
      owner: child,
      parent: node,
    }))
  return []
}
export function preflightNumeric(s: string, n: Ast) {
  walk(s, n, true)
}
export function assertUnique(s: string, n: Ast) {
  walk(s, n, false)
}
function walk(s: string, n: Ast, checkNumbers: boolean): void {
  if (n.type === 'number' && checkNumbers) {
    const text = raw(s, n),
      value = Number(text)
    if (
      !Number.isFinite(value) ||
      (Number.isInteger(value) && !Number.isSafeInteger(value)) ||
      (value === 0 && /[1-9]/.test(text.split(/[eE]/)[0])) ||
      decimal(text) !== decimal(String(value)) ||
      Object.is(value, -0)
    )
      throw Error(
        'This operation cannot faithfully represent a number in the document.',
      )
  }
  if (n.type === 'object') {
    const keys = new Set()
    for (const p of n.children ?? []) {
      const k = keyOf(p)
      if (keys.has(k))
        throw Error(
          'This operation requires unique object keys. Duplicate member.',
        )
      keys.add(k)
      walk(s, valueOf(p), checkNumbers)
    }
  }
  if (n.type === 'array')
    for (const child of n.children ?? []) walk(s, child, checkNumbers)
}
export function decimal(s: string) {
  const [m, p = '0'] = s.toLowerCase().split('e')
  const minus = m.startsWith('-')
  const [a, b = ''] = m.replace(/^-/, '').split('.')
  const digits = (a + b).replace(/^0+/, '')
  if (!digits) return '0'
  const d = digits.replace(/0+$/, '')
  return (
    (minus ? '-' : '') +
    d +
    'e' +
    (BigInt(p) - BigInt(b.length) + BigInt(digits.length - d.length)).toString()
  )
}
