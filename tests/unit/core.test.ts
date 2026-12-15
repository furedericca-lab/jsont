import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  entries,
  parse,
  pointer,
  preflightNumeric,
  requireJson,
  rootEntry,
  decimal,
} from '../../src/json/syntax'
import { editTree, format, minify } from '../../src/json/format'
import { convert, diff, type Format } from '../../src/json/tools'
import {
  decodeFragment,
  encodeFragment,
  SHARE_MAX_BYTES,
} from '../../src/io/share-format'
import { fragment } from '../../src/io/share'
import { importFile, httpsUrl, safeName } from '../../src/io/files'
import { diagram, svg } from '../../src/tools/diagram'
import { validateSchema } from '../../src/tools/schema'
import { runQuery, type Job, type QueryResponse } from '../../src/tools/query'
import { newDoc, reduce } from '../../src/app/state'
const attack =
  '{"x":"<script>alert(1)</script>","a~/":{"n":9007199254740993,"zero":-0,"exp":9e999},"x":"雪","__proto__":{"polluted":true}}'
describe('F10: query worker deadlines', () => {
  const job: Job = {
    id: 'job',
    revision: 1,
    source: '{"n":42}',
    query: 'data.n',
    engine: 'JS Function',
  }
  function start() {
    vi.useFakeTimers()
    class TestWorker {
      postMessage = vi.fn()
      terminate = vi.fn()
      onmessage?: (event: { data: QueryResponse }) => void
    }
    const worker = new TestWorker()
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          return worker
        }
      },
    )
    const receive = vi.fn()
    const cancel = runQuery(job, receive)
    const ready = () =>
      worker.onmessage?.({
        data: { id: job.id, revision: job.revision, ready: true },
      })
    return { worker, receive, cancel, ready }
  }
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('does not issue execution or spend its watchdog budget before readiness', () => {
    const { worker, receive, ready } = start()
    vi.advanceTimersByTime(3000)
    expect(worker.postMessage.mock.calls).toEqual([[{ job }]])
    expect(receive).not.toHaveBeenCalled()
    ready()
    expect(worker.postMessage).toHaveBeenLastCalledWith({ execute: true })
    vi.advanceTimersByTime(1999)
    expect(receive).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(receive).toHaveBeenCalledWith({
      id: job.id,
      revision: job.revision,
      ok: false,
      error: 'Time limit (2 s). Query cancelled.',
    })
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
  it('terminates stalled initialization and ignores late readiness', () => {
    const { worker, receive, ready } = start()
    vi.advanceTimersByTime(20000)
    ready()
    expect(receive).toHaveBeenCalledExactlyOnceWith({
      id: job.id,
      revision: job.revision,
      ok: false,
      error: 'The query engine took too long to load. Try again.',
    })
    expect(worker.postMessage).toHaveBeenCalledOnce()
    expect(worker.terminate).toHaveBeenCalledOnce()
  })
  it('cancels initialization without starting execution or delivering a result', () => {
    const { worker, receive, cancel, ready } = start()
    cancel()
    ready()
    vi.advanceTimersByTime(20000)
    expect(worker.postMessage).toHaveBeenCalledOnce()
    expect(worker.terminate).toHaveBeenCalledOnce()
    expect(receive).not.toHaveBeenCalled()
  })
})
describe('F01–F06: source integrity and document lifecycle', () => {
  it('strict accepts scalars, preserves invalid source, and bounds depth and input bytes', () => {
    expect(parse('true').kind).toBe('valid')
    expect(parse('null').kind).toBe('valid')
    expect(parse(' ').kind).toBe('empty')
    for (const s of [
      '{}//x',
      '{"a":1,}',
      '{"a":}',
      '01',
      'true false',
      '[/*x*/0]',
      '"a\nb"',
    ])
      expect(parse(s).kind, s).toBe('invalid')
    expect(parse('['.repeat(129) + '0' + ']'.repeat(129))).toMatchObject({
      kind: 'invalid',
      error: 'Maximum JSON depth is 128.',
    })
    expect(parse('"' + '雪'.repeat(1_750_000) + '"')).toMatchObject({
      kind: 'invalid',
      error: 'Document exceeds 5 MiB.',
    })
    expect(parse('{\r\n"a":\r\n}')).toMatchObject({
      kind: 'invalid',
      error: expect.stringMatching(/3:1/),
    })
  })
  it('keeps unsafe lexemes, literal markup, order and duplicate keys in JSON-preserving formats', () => {
    const pretty = format(attack, '\t', true)
    expect(minify(pretty)).toBe(attack)
    expect(pretty.endsWith('\n')).toBe(true)
    expect(format('{"x":1}', '')).toBe('{"x":1}')
    expect(JSON.parse(JSON.stringify(attack))).toBe(attack)
    expect(() => preflightNumeric(attack, requireJson(attack))).toThrow()
    expect(pointer(['a~/', 'b/c', 0])).toBe('/a~0~1/b~1c/0')
  })
  it('addresses duplicate members by position, and treats prototype names as data', () => {
    const source = '{"a":1,"a":2,"__proto__":{"v":3}}'
    const root = rootEntry(requireJson(source))
    const list = entries(root)
    expect(list.map((x) => x.id)).toEqual(['$/0', '$/1', '$/2'])
    expect(editTree(source, list[1], 'value', '9007199254740993')).toBe(
      '{"a":1,"a":9007199254740993,"__proto__":{"v":3}}',
    )
    expect(minify(editTree(source, list[1], 'rename', '', 'a/~'))).toBe(
      '{"a":1,"a/~":2,"__proto__":{"v":3}}',
    )
    expect(minify(editTree(source, list[1], 'remove'))).toBe(
      '{"a":1,"__proto__":{"v":3}}',
    )
    expect(
      minify(editTree(source, root, 'add', 'false', 'constructor')),
    ).toContain('"constructor":false')
    expect(({} as Record<string, unknown>).v).toBeUndefined()
    expect(() => editTree(source, list[0], 'value', '[')).toThrow()
    const ar = rootEntry(requireJson('[1,2,3]'))
    expect(minify(editTree('[1,2,3]', entries(ar)[2], 'remove'))).toBe('[1,2]')
    expect(minify(editTree('[1,2,3]', ar, 'add', '4'))).toBe('[1,2,3,4]')
  })
  it('guards UTF-8 imports and filenames without trusting file MIME', async () => {
    expect(
      await importFile(
        new File(['\ufeff{"ok":true}'], 'sample.dat', {
          type: 'application/octet-stream',
        }),
      ),
    ).toBe('{"ok":true}')
    await expect(
      importFile(new File([new Uint8Array([255, 0])], 'binary.json')),
    ).rejects.toThrow('UTF-8')
    await expect(
      importFile(
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'too-large.json'),
      ),
    ).rejects.toThrow('5 MiB')
    expect(safeName('../a\\x')).not.toContain('/')
    for (const u of [
      'http://example.test',
      'https://u:p@example.test',
      'file:///test',
    ])
      expect(() => httpsUrl(u)).toThrow()
  })
  it('maintains independent revisions, selection, and transaction undo', () => {
    const a = newDoc('1', 'A'),
      b = newDoc('2', 'B')
    let s = reduce({ docs: [a], active: a.id }, { type: 'add', doc: b })
    s = reduce(s, { type: 'source', id: b.id, source: '[3]', remember: true })
    expect(s.docs.map((x) => x.source)).toEqual(['1', '[3]'])
    s = reduce(s, { type: 'open', id: a.id })
    expect(s.active).toBe(a.id)
    s = reduce(s, { type: 'undo', id: b.id })
    expect(s.docs[1].source).toBe('2')
    s = reduce(s, { type: 'close', id: b.id })
    s = reduce(s, { type: 'close', id: a.id })
    expect(s.docs[0].source).toBe('')
  })
})
describe('F07–F12: formatting, schema, diff, conversions and sharing', () => {
  it('rejects non-roundtripping values for JS-compatible tools', () => {
    for (const s of [
      '9007199254740993',
      '9e999',
      '1e-999',
      '1.000000000000000001',
      '-0',
    ])
      expect(() => preflightNumeric(s, requireJson(s))).toThrow()
    for (const s of ['0.125', '0.1', '1e-3', '2e2'])
      expect(() => preflightNumeric(s, requireJson(s))).not.toThrow()
    expect(decimal('1e' + '9'.repeat(50))).toBe('1e' + '9'.repeat(50))
  })
  it('validates draft-07 local references and rejects remote references and malformed schemas', () => {
    const s =
      '{"definitions":{"n":{"type":"number"}},"properties":{"n":{"$ref":"#/definitions/n"}}}'
    expect(JSON.parse(validateSchema('{"n":2}', s)).valid).toBe(true)
    const result = JSON.parse(validateSchema('{"n":"2"}', s))
    expect(result.valid).toBe(false)
    expect(
      result.errors.some((e: { keyword: string }) => e.keyword === 'type'),
    ).toBe(true)
    expect(() =>
      validateSchema('{}', '{"$ref":"https://example.test/schema"}'),
    ).toThrow('local')
    expect(() => validateSchema('{}', '{"type":4}')).toThrow('Invalid schema')
    expect(() => validateSchema('[]', '{"uniqueItems":"true"}')).toThrow(
      'Invalid schema',
    )
    expect(() => validateSchema('x', '{}')).toThrow()
  })
  it('diffs semantics rather than formatting, preserves numeric precision and pointer escapes', () => {
    expect(diff('{"x":1,"y":2.0}', '{"y":2e0,"x":1.0}')).toEqual([])
    expect(diff('{"a/~":[1,2]}', '{"a/~":[2,3]}').map((x) => x.path)).toEqual([
      '/a~1~0/0',
      '/a~1~0/1',
    ])
    expect(diff('9007199254740993', '9007199254740992')).toHaveLength(1)
    expect(diff('{"a":1}', '{"b":2}').map((x) => x.kind)).toEqual([
      'removed',
      'added',
    ])
    expect(() => diff('{"a":1,"a":2}', '{}')).toThrow('Duplicate')
  })
  const base = '{"greeting":"雪<&", "rows":[1,2],"n":9007199254740993}'
  const expected: Record<Format, string> = {
    'JS Object':
      '{\n  greeting: "雪<&",\n  rows: [\n    1,\n    2\n  ],\n  n: 9007199254740993\n}',
    JSON5:
      "{\n  'greeting': '雪<&',\n  'rows': [\n    1,\n    2\n  ],\n  'n': 9007199254740993\n}",
    'JSON Schema': JSON.stringify(
      {
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: {
          greeting: { type: 'string' },
          rows: { type: 'array', items: { type: 'integer' } },
          n: { type: 'integer' },
        },
      },
      null,
      2,
    ),
    'Query String': 'greeting=%E9%9B%AA%3C%26&rows=1&rows=2&n=9007199254740993',
    TypeScript:
      'export type Root = { "greeting": string; "rows": Array<number>; "n": number; };\n',
    'Postman Bulk': 'greeting:雪<&\nrows:[1,2]\nn:9007199254740993',
    XML: '<?xml version="1.0" encoding="UTF-8"?>\n<root type="object"><greeting type="string">雪&lt;&amp;</greeting><rows type="array"><item type="number">1</item><item type="number">2</item></rows><n type="number">9007199254740993</n></root>',
    YAML: '"greeting": "雪<&"\n"rows":\n  - 1\n  - 2\n"n": 9007199254740993\n',
  }
  for (const target of Object.keys(expected) as Format[])
    it('golden ' + target, () => {
      expect(convert(base, target)).toBe(expected[target])
      expect(() => convert('', target)).toThrow()
      expect(() => convert('[', target)).toThrow()
      if (['Query String', 'Postman Bulk'].includes(target))
        expect(() => convert('1', target)).toThrow('object root')
      else expect(typeof convert('1', target)).toBe('string')
    })
  it('bounds sharing fragments and rejects old or noncanonical encoding', async () => {
    const bytes = new Uint8Array(5995).fill(42)
    const hash = encodeFragment(bytes)
    expect(hash.startsWith('#s=v1.')).toBe(true)
    expect(hash).toHaveLength(8000)
    expect(decodeFragment(hash)).toEqual({ bytes, mode: 'json' })
    expect(() => encodeFragment(new Uint8Array(5996))).toThrow('8,000')
    for (const bad of ['#s=v2.YQ', '#s=v1._', '#s=v1.YR', hash + 'a'])
      expect(() => decodeFragment(bad)).toThrow()
    await expect(fragment('x'.repeat(SHARE_MAX_BYTES + 1))).rejects.toThrow(
      '128 KiB',
    )
  })
  it('renders SVG labels as inert text and caps nodes', () => {
    const out = svg('{"<script>":"&<"}')
    expect(out).toContain('&lt;script&gt;')
    expect(out).not.toContain('<script>')
    const d = diagram(JSON.stringify(Array.from({ length: 500 }, (_, i) => i)))
    expect(d.boxes.length).toBe(160)
    expect(d.clipped).toBe(true)
  })
})
