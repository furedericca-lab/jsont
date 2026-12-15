import { createRequire } from 'node:module'
import { brotliCompressSync } from 'node:zlib'
import type { BrotliWasmType } from 'brotli-wasm'
import { describe, expect, it } from 'vitest'
import {
  decimalDelta,
  packShare,
  unpackShare,
} from '../../src/io/share-codec'
import {
  decodeFragment,
  encodeFragment,
  fragmentLength,
  HASH_MAX,
  isTextFragment,
  MALFORMED,
  meetsShareSavings,
  SHARE_MAX_BYTES,
  type ShareMode,
} from '../../src/io/share-format'

// package "import" targets browsers; the pinned Node entry loads the same WASM.
const codec = createRequire(import.meta.url)('brotli-wasm') as BrotliWasmType
const bytes = (s: string) => new TextEncoder().encode(s)
const corpus = (n: number, item: (index: number) => string) =>
  Array.from({ length: n }, (_, i) => item(i)).join('\n')
function random() {
  let seed = 12345
  return (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed * max) / 2 ** 32)
  }
}

describe('share transport', () => {
  it('requires a full three percent of the complete reference fragment', () => {
    expect(meetsShareSavings(194, 200)).toBe(true)
    expect(meetsShareSavings(195, 200)).toBe(false)
    expect(meetsShareSavings(49, 50)).toBe(false)
    expect(meetsShareSavings(48, 50)).toBe(true)
  })

  it('inverts borrow, carry, changing widths, non-ASCII contexts and very long runs', () => {
    const sample = bytes('id=9id=10id=11id=0id=001id=992id=000')
    const delta = decimalDelta(sample)
    expect(new TextDecoder().decode(delta)).toBe('id=9id=01id=01id=9id=001id=991id=008')
    expect(decimalDelta(delta, true)).toEqual(sample)
    const rand = random()
    const mixed = bytes(
      corpus(700, () =>
        '雪😀' + rand(60) + ' / ' + rand(1e9) + ' / ' + rand(30),
      ) + '|' + '9'.repeat(50000) + '|' + '0'.repeat(50000),
    )
    expect(Buffer.from(decimalDelta(decimalDelta(mixed), true)).equals(mixed)).toBe(true)
  })

  it('restores source exactly, with no wrappers or JSON normalization', () => {
    const cases: [string, boolean][] = [
      ['{ "a": 9007199254740993, "a" : -0.00e+08, "\\u0062": 1 }\r\n', false],
      ['"a string"', false],
      ['null', false],
      ['\uFEFF代码\r\n\tif (n < 42) return "雪😀"\n', true],
      ['# 标题\r\n\r\n<script>oops()</script>\nhttps://example.test/#x?y=3&z=4', true],
      ['{ "invalid": 1, }', true],
      ['\r\n     ', true],
      ['\u0000\u0001\u000B', true],
    ]
    for (const [source, text] of cases) {
      const packet = packShare(source, codec)
      const hash = encodeFragment(packet.bytes, packet.mode)
      expect(isTextFragment(hash)).toBe(text)
      expect(unpackShare(decodeFragment(hash), codec)).toBe(source)
      expect(fragmentLength(packet.bytes, packet.mode)).toBe(hash.length)
    }
    expect(() => packShare('', codec)).toThrow('请先输入')
    expect(() => packShare('a\uD800!', codec)).toThrow('Unicode')
  })

  it('decodes old Brotli links strictly, including exact numeric spelling', () => {
    const original = '{ "foo": 1.000, "foo": 12345678901234567890 }'
    const legacy = '#s=v1.' + brotliCompressSync(original).toString('base64url')
    expect(unpackShare(decodeFragment(legacy), codec)).toBe(original)
    for (const data of [
      brotliCompressSync('not JSON'),
      brotliCompressSync(''),
      brotliCompressSync(Buffer.from([0xff])),
      brotliCompressSync(original).subarray(0, -1),
      Buffer.concat([brotliCompressSync(original), Buffer.from([0])]),
      Buffer.from('{}'),
    ]) {
      expect(() => unpackShare({ bytes: data, mode: 'json' }, codec)).toThrow(MALFORMED)
    }
  })

  it('checks every mode, including malformed UTF-16LE and noncanonical encodings', () => {
    const source = '\uFEFF測試😀 111111 111112 111113\r\n'
    const json = JSON.stringify({ source })
    for (const [mode, original] of [
      ['jsonDelta', json], ['textDelta', source],
      ['jsonWide', json], ['textWide', source],
    ] as const) {
      const body = mode.endsWith('Wide')
        ? Buffer.from(original, 'utf16le')
        : decimalDelta(bytes(original))
      const hash = encodeFragment(brotliCompressSync(body), mode)
      expect(unpackShare(decodeFragment(hash), codec)).toBe(original)
    }
    for (const data of [[0xff], [0x00, 0xd8], [0, 0xdc]]) {
      expect(() => unpackShare({
        bytes: brotliCompressSync(Buffer.from(data)), mode: 'textWide',
      }, codec)).toThrow(MALFORMED)
    }
    for (const bad of [
      '#s=v2.', '#s=v2.tu.', '#s=v2.jx.YQ', '#s=v2.ju.YQ',
      '#s=v2.tu.YR', '#s=v2.td.YQ=', '#s=v2.td.Y Q', '#s=v2.tw.%',
    ]) expect(() => decodeFragment(bad)).toThrow()
    const packet = new Uint8Array(5993)
    expect(encodeFragment(packet, 'textWide')).toHaveLength(HASH_MAX)
    expect(() => encodeFragment(new Uint8Array(5994), 'text')).toThrow('8,000')
  })

  it('bounds raw, intermediate and restored UTF-8 size independently', () => {
    const exact = '雪'.repeat(43690) + 'ab'
    expect(bytes(exact)).toHaveLength(SHARE_MAX_BYTES)
    expect(unpackShare(packShare(exact, codec), codec)).toBe(exact)
    expect(() => packShare(exact + '!', codec)).toThrow('128 KiB')
    const oversized = brotliCompressSync('x'.repeat(SHARE_MAX_BYTES + 1))
    for (const mode of ['json', 'text', 'jsonDelta', 'textDelta', 'textWide'] as const)
      expect(() => unpackShare({ bytes: oversized, mode }, codec)).toThrow('128 KiB')
    const wide = brotliCompressSync(Buffer.from(exact + '!', 'utf16le'))
    expect(() => unpackShare({ bytes: wide, mode: 'textWide' }, codec)).toThrow('128 KiB')
  })
})

function fixtures() {
  const rand = random()
  const product = Array.from({ length: 500 }, (_, i) => ({
    id: i + 1,
    name: '产品-' + (i + 1),
    status: ['已到货', '配送中', '未发货'][i % 3],
    category: 'F' + (i % 7),
    price: 1.25 * i,
    time: new Date(1748369800000 + i * 1000).toISOString(),
  }))
  const words = '计划 记录 数据 人员 项目 流程 系统 生产 范围 指标 方法 进度 任务 方案 设备 交付 评审 保养 条件 改善 能力 更新 日程 提案 材料 资源 维护 测试'.split(' ')
  const word = () => words[rand(words.length)]
  return {
    'product JSON': JSON.stringify(product),
    'indented JSON': JSON.stringify(product, null, 2),
    'number array': JSON.stringify(Array.from({ length: 10000 }, (_, i) => i)),
    'small JSON': '{"title":"雪","id":1}',
    'activity log': corpus(1000, (i) =>
      new Date(1748369800000 + i * 60000).toISOString() +
        ' level=info service=jsont worker=' + (i % 8) + ' task=' + (230000 + i) +
        ' batch=' + (i % 11) + ' duration=' + rand(500),
    ),
    'Chinese text': corpus(260, (i) =>
      '阶段' + (1 + i) + '：' + word() + word() + '应该按照' +
        word() + word() + '进行，以保证' + word() + word() + '。',
    ),
    'short text': '你好，世界。\r\n任务列表：一、打开文件；二、核对。',
    'random ASCII': Array.from({ length: SHARE_MAX_BYTES }, () =>
      String.fromCharCode(33 + rand(94))).join(''),
  }
}

// JSONT_SHARE_BENCH=1 npm run test:unit -- tests/unit/share-codec.test.ts
// Only lengths and timings are logged. For text the reference is a hypothetical
// untransformed Brotli stream in the new text envelope, not a working v1 link.
it('selects the shortest complete fragment and never truncates data', () => {
  const rows = []
  for (const [name, source] of Object.entries(fixtures())) {
    const original = bytes(source)
    const mode: ShareMode = /JSON|array/.test(name) ? 'json' : 'text'
    const t0 = performance.now()
    const baseline = codec.compress(original, { quality: 11 })
    const t1 = performance.now()
    const packet = packShare(source, codec)
    const t2 = performance.now()
    const before = fragmentLength(baseline, mode)
    const after = fragmentLength(packet.bytes, packet.mode)
    expect(after).toBeLessThanOrEqual(before)
    if (name === 'product JSON' || name === 'activity log')
      expect(after).toBeLessThan(before * 0.85)
    if (name === 'small JSON') expect(packet.mode).toBe('json')
    if (name === 'number array') {
      expect(before).toBeGreaterThan(HASH_MAX)
      expect(after).toBeLessThan(HASH_MAX)
    }
    if (name === 'random ASCII') {
      expect(() => encodeFragment(packet.bytes, packet.mode)).toThrow('8,000')
    } else {
      const hash = encodeFragment(packet.bytes, packet.mode)
      expect(unpackShare(decodeFragment(hash), codec)).toBe(source)
    }
    rows.push({ name, bytes: original.length, before, after, mode: packet.mode,
      q11ms: Math.round(t1 - t0), adaptiveMs: Math.round(t2 - t1) })
  }
  if (process.env.JSONT_SHARE_BENCH) console.table(rows)
}, 20000)
