// Optional, offline microbenchmark. All samples are synthetic or independently
// authored; do not use these documents to train the dictionaries.
import { createRequire } from 'node:module'
import type { BrotliWasmType } from 'brotli-wasm'
import { expect } from 'vitest'
import { decimalDelta, packShare, unpackShare } from '../../src/io/share-codec'
import { packPhrases } from '../../src/io/share-dictionary'
import { packLargePhrases } from '../../src/io/share-dictionary-v4'
import {
  decodeFragment, encodeFragment, fragmentLength, HASH_MAX, type ShareMode,
} from '../../src/io/share-format'
import { packTokens } from '../../src/io/share-tokens'
import { parse } from '../../src/json/syntax'
import { shareExamples } from './share-examples'
import prose from './share-prose.json'

const codec = createRequire(import.meta.url)('brotli-wasm') as BrotliWasmType
const clears = (length: number, base: number) => 100 * length <= 97 * base

function measure(name: string, source: string) {
  const raw = Buffer.from(source)
  const kind = parse(source).kind === 'valid' ? 'json' : 'text'
  const trial = (data: Uint8Array, mode: ShareMode) => {
    const bytes = codec.compress(data, { quality: 11 })
    const length = fragmentLength(bytes, mode)
    if (length > HASH_MAX) {
      expect(() => encodeFragment(bytes, mode)).toThrow('8,000')
      expect(unpackShare({ mode, bytes }, codec)).toBe(source)
    } else {
      const hash = encodeFragment(bytes, mode)
      expect(hash).toHaveLength(length)
      expect(unpackShare(decodeFragment(hash), codec)).toBe(source)
    }
    return length
  }
  const plain = trial(raw, kind)
  const d = decimalDelta(raw)
  const delta = raw.equals(d) ? undefined : trial(d, kind === 'json' ? 'jsonDelta' : 'textDelta')
  const wide = 2 * source.length < raw.length
    ? trial(Buffer.from(source, 'utf16le'), kind === 'json' ? 'jsonWide' : 'textWide')
    : undefined
  // Product records only have decimals; the ID list only has UUIDs. Mixed
  // documents exercise both lanes. Delta + tokens is a separate trial.
  const tokens = (input: Uint8Array, changed: boolean) => {
    const packed = packTokens(input, changed)
    return packed && trial(packed, kind === 'json' ? 'jsonTokens' : 'textTokens')
  }
  const packed = tokens(raw, false)
  const deltaPacked = delta === undefined ? undefined : tokens(d, true)
  const old = kind === 'text' && packPhrases(source, raw.length)
  const large = packLargePhrases(source, raw.length, kind === 'json')
  const table64 = old ? trial(old.bytes, old.mode) : undefined
  const table1k = large ? trial(large.bytes, large.mode) : undefined

  // Compare the real selector with the verified eligible fallback. No gain
  // is required when raw wins or an optional trial is skipped on a slow host.
  // The old wide transform is measured for comparison, not eligible to win.
  const fallback = delta !== undefined && clears(delta, plain) ? delta : plain
  const result = packShare(source, codec)
  const final = fragmentLength(result.bytes, result.mode)
  expect(unpackShare(result, codec)).toBe(source)
  expect(result.mode.endsWith('Wide')).toBe(false)
  expect(final === fallback || clears(final, fallback)).toBe(true)
  return {
    name, plain, delta, wide, packed, deltaPacked, table64, table1k, fallback,
    final, mode: result.mode, gainVsPlain: (100 * (1 - final / plain)).toFixed(2) + '%',
  }
}

export function compareShareMethods() {
  const examples = shareExamples()
  const inputs = {
    ...examples,
    ...Object.fromEntries(Object.entries(prose).map(([k, lines]) => [k, lines.join('\n\n')])),
    // A repetitive CJK control exercises the wide candidate independently
    // of the natural prose. The sample is intentionally not random Unicode.
    notes: Array.from({ length: 180 }, (_, i) =>
      '設備' + '甲乙丙丁戊己庚辛壬癸'[i % 10] + '：' +
      ['檢查','清潔','保養','維修','交接','復歸'][i % 6] +
      ['軸承','線束','水管','外殼','機架','傳感器','燈號'][i % 7] + '。').join('\n'),
    jsonNotes: JSON.stringify({ 说明: examples.zh }),
    sensorCsv: Array.from({ length: 390 }, (_, i) => [
      i + 10, new Date(1763300000000 + i * 500).toISOString(),
      Math.round(100 * Math.cos(i / 21)) / 100, 190 + i % 33, i % 2,
    ].join(',')).join('\r\n'),
  }
  console.table(Object.entries(inputs).map(([key, text]) => measure(key, text)))
}
