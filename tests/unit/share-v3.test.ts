import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { brotliCompressSync } from 'node:zlib'
import type { BrotliWasmType } from 'brotli-wasm'
import { expect, it } from 'vitest'
import { decimalDelta, packShare, unpackShare } from '../../src/io/share-codec'
import { packPhrases, unpackPhrases } from '../../src/io/share-dictionary'
import {
  decodeFragment,
  encodeFragment,
  EXPANDED,
  fragmentLength,
  HASH_MAX,
  isTextFragment,
  MALFORMED,
  SHARE_MAX_BYTES,
} from '../../src/io/share-format'
import { packTokens, unpackTokens } from '../../src/io/share-tokens'
import { parse } from '../../src/json/syntax'
import { shareExamples } from './share-examples'

const codec = createRequire(import.meta.url)('brotli-wasm') as BrotliWasmType

it('preserves the v3 wire format and both immutable dictionary mappings', () => {
  // These streams were constructed independently of the production encoder.
  const fixed = [
    ['#s=v3.c.CwKAqq-ssYED', '一个用户需要文件。'],
    ['#s=v3.e.iwaAgImRc2FtcGxlCmBgYAoD', '## Installation\n```bash\nnpm install sample\n```\n'],
    ['#s=v3.t.CxKAAAAAEHJlcT3_CCBhbW91bnQ9-iBpZD31NAAFAABnRSMB782riQM',
      'req=89abcdef01234567 amount=0000500 id=52'],
    ['#s=v3.j.iwaAAAAAAVv1LPUs9V0CFAoD', '[10,20,22]'],
  ]
  for (const [hash, expected] of fixed) {
    expect(isTextFragment(hash)).toBe(!hash.startsWith('#s=v3.j.'))
    expect(unpackShare(decodeFragment(hash), codec)).toBe(expected)
  }
  const tags = Uint8Array.from({ length: 64 }, (_, i) => 0x80 + i)
  for (const [mode, expected] of [
    ['textChinese', 'c48f4b6ce23e45058d3357329df992ced32eb6ca9570245665f132e04fbfde44'],
    ['textEnglish', '3c38cc3dd9a5814a862b881adbaa3c8ddc105b86b4f7e05a934aef857f65c0fb'],
  ] as const) {
    const data = unpackPhrases(tags, mode)
    expect(createHash('sha256').update(data).digest('hex')).toBe(expected)
  }
})

it('keeps raw lexical forms, marker collisions and context changes reversible', () => {
  const parts = [
    '\ufeff{"x":9007199254740993,"x":-0.000E+005,"\\u0078":"雪👋"}\r\n',
    '01234567-89ab-cdef-0123-456789abcdef 01ABCDEF-89AB-CDEF-0123-456789ABCDEF',
    '1a2b3c4d5e6 00 001 0000 65535 800022 8888888 00000123 444444444',
    '9'.repeat(140) + ' / ' + 'abcde'.repeat(80),
  ]
  for (let i = 0; i < 36; i++) {
    const raw = Buffer.from(parts.join(String.fromCodePoint(0x1f600 + i)).repeat(i + 1))
    for (const delta of [false, true]) {
      const packed = packTokens(delta ? decimalDelta(raw) : raw, delta)!
      expect(packed.length).toBeLessThanOrEqual(raw.length)
      const restored = unpackTokens(packed)
      expect(restored.delta).toBe(delta)
      expect(raw.equals(delta ? decimalDelta(restored.bytes, true) : restored.bytes)).toBe(true)
    }
  }
  for (const prose of [
    '\uFEFF😀\r\n一个用户需要文件。é𝌆 㐀  \n用户需要设置时间。\u0000'.repeat(4),
    '## Usage\n\nthe user 🙋🏽‍♀️ can open the file via the browser 👩🏿‍💻. áčè\r\n'.repeat(4),
  ]) {
    const raw = Buffer.from(prose)
    const packet = packPhrases(prose, raw.length)!
    expect(raw.equals(unpackPhrases(packet.bytes, packet.mode))).toBe(true)
  }
})

it('keeps timestamp pairs inline only in plain numeric rows without two-digit fields', () => {
  const rows = (field: string) => Buffer.from(Array.from({ length: 20 }, (_, i) =>
    `${1000 + i},2026-02-03T06:12:39.123Z,${field}\r\n`).join(''))
  for (const [value, inline] of [['193', true], ['19', false], ['-19', false]] as const) {
    const input = rows(value)
    const packed = packTokens(input, false)!
    // 0xf5 is the width-2 marker. No decimal lane value can equal this byte.
    expect(packed.includes(0xf5)).toBe(!inline)
    expect(input.equals(unpackTokens(packed).bytes)).toBe(true)
    const delta = packTokens(decimalDelta(input), true)!
    expect(delta.includes(0xf5)).toBe(true)
    expect(input.equals(decimalDelta(unpackTokens(delta).bytes, true))).toBe(true)
  }
})

it('rejects invalid stream boundaries, bad digits, incomplete UTF-8 and expansion', () => {
  for (const body of [
    [], [0, 0, 0, 0], [255, 255, 255, 255, 0xff, 0],
    [0, 0, 0, 0, 0xff, 0], [0, 0, 0, 0, 0xff, 65],
    [0, 0, 0, 0, 0xf5, 100], [0, 0, 0, 0, 0xf6, 20, 10],
    [0, 0, 0, 0, 0xfe, 1], [0, 0, 0, 2, 0xf5, 5, 7],
    [0, 0, 0, 0, 65], [0, 0, 0, 0, 0xf5, 52, 0xff],
  ]) expect(() => unpackTokens(Uint8Array.from(body))).toThrow(MALFORMED)
  for (const body of [[0x80, 0xf1], [0xf5, 0x80, 0x80, 0x80, 0x80], [65]]) {
    const bytes = brotliCompressSync(Buffer.from(body))
    expect(() => unpackShare({ mode: 'textChinese', bytes }, codec)).toThrow(MALFORMED)
  }
  const bomb = Buffer.alloc(4 + 3800 * 18)
  bomb.writeUInt32BE(3800 * 16 * 2)
  for (let i = 0; i < 3800; i++) bomb[4 + 2 * i] = 0xff
  expect(() => unpackTokens(bomb)).toThrow(EXPANDED)
  const exact = Buffer.concat([Buffer.alloc(43690, 0x80), Buffer.from('ab')])
  expect(unpackPhrases(exact, 'textChinese')).toHaveLength(SHARE_MAX_BYTES)
  expect(() => unpackPhrases(Buffer.concat([exact, Buffer.of(65)]), 'textChinese')).toThrow(EXPANDED)
  expect(() => unpackPhrases(Buffer.alloc(10000, 0x80), 'textEnglish')).toThrow(EXPANDED)
  for (const hash of ['#s=v3.zz.YQ', '#s=v3.t.YR', '#s=v3.t.', '#s=v3.e.YQ='])
    expect(() => decodeFragment(hash)).toThrow()
})

// Independent pre-v3 baseline: keep the shortest UTF-8, decimal delta or
// eligible UTF-16LE representation, counting the complete versioned fragment.
it('keeps legacy readability when a sub-3% win just crosses the URL limit', () => {
  const source = Array.from({ length: 181 }, (_, i) =>
    createHash('sha256').update('fixture-ablation-v1-' + (i + 5633)).digest('hex'),
  ).join('\n')
  const raw = Buffer.from(source)
  const old = packTokens(decimalDelta(raw), true)!
  const oldLink = encodeFragment(codec.compress(old, { quality: 11 }), 'textTokens')
  expect(oldLink).toHaveLength(7787)
  expect(unpackShare(decodeFragment(oldLink), codec)).toBe(source)
  const selected = packShare(source, codec)
  expect(fragmentLength(selected.bytes, selected.mode)).toBe(8021)
  expect(() => encodeFragment(selected.bytes, selected.mode)).toThrow('8,000')
})

function previous(source: string) {
  const raw = Buffer.from(source)
  const json = parse(source).kind === 'valid'
  const compress = (v: Uint8Array) => codec.compress(v, { quality: 11 })
  const sizes = [fragmentLength(compress(raw), json ? 'json' : 'text')]
  const d = decimalDelta(raw)
  if (!raw.equals(d))
    sizes.push(fragmentLength(compress(d), json ? 'jsonDelta' : 'textDelta'))
  if (source.length * 2 < raw.length)
    sizes.push(fragmentLength(compress(Buffer.from(source, 'utf16le')), json ? 'jsonWide' : 'textWide'))
  return Math.min(...sizes)
}

// JSONT_SHARE_BENCH=1 npm run test:unit -- tests/unit/share-v3.test.ts --disableConsoleIntercept
it('compares the current selector against unfiltered v2 and keeps exact source', () => {
  const results = []
  for (const [name, source] of Object.entries(shareExamples())) {
    const start = performance.now()
    const before = previous(source)
    const mid = performance.now()
    const packet = packShare(source, codec)
    const end = performance.now()
    const after = fragmentLength(packet.bytes, packet.mode)
    // v2 would emit even a one-character improvement. Removing those
    // marginal variants can return a slightly longer, simpler fragment.
    expect(after * 97).toBeLessThanOrEqual(before * 100)
    if (['scene', 'crud', 'log'].includes(name))
      expect(after * 100).toBeLessThanOrEqual(before * 97)
    if (name === 'ids') {
      expect(before).toBeGreaterThan(HASH_MAX)
      expect(after).toBeLessThanOrEqual(HASH_MAX)
    }
    const fragment = encodeFragment(packet.bytes, packet.mode)
    const base = 'https://www.jsont.run/'
    const link = new URL(fragment, base)
    expect(link.href).toHaveLength(base.length + after)
    expect(unpackShare(decodeFragment(link.hash), codec)).toBe(source)
    results.push({
      name, bytes: Buffer.byteLength(source), before, after, mode: packet.mode,
      v2ms: Math.round(mid - start), v3ms: Math.round(end - mid),
    })
  }
  if (process.env.JSONT_SHARE_BENCH) console.table(results)
}, 30000)

// JSONT_SHARE_ABLATION=1 npm run test:unit -- tests/unit/share-v3.test.ts --disableConsoleIntercept
if (process.env.JSONT_SHARE_ABLATION === '1')
  it('reports complete fragment lengths by method and checks exact decoding', async () => {
    const { compareShareMethods } = await import('./share-ablation')
    compareShareMethods()
  }, 90000)
