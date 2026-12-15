import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { brotliCompressSync } from 'node:zlib'
import type { BrotliWasmType } from 'brotli-wasm'
import { expect, it } from 'vitest'
import { packShare, unpackShare } from '../../src/io/share-codec'
import { packLargePhrases, unpackLargePhrases } from '../../src/io/share-dictionary-v4'
import {
  decodeFragment, encodeFragment, EXPANDED, isTextFragment, MALFORMED, SHARE_MAX_BYTES,
} from '../../src/io/share-format'
import { chineseWords, englishWords } from '../../src/io/share-v4-words'
import { shareExamples } from './share-examples'

const codec = createRequire(import.meta.url)('brotli-wasm') as BrotliWasmType

it('freezes the ordered v4 vocabularies and decodes every tag independently', () => {
  // Handwritten IDs 0, 63, 64, 524 and 1023. The data bytes are identical;
  // the URL mode chooses the table, including literal spaces and newlines.
  const fixed = [
    ['#s=v4.c.iwOAgL_1IPiE_JcD', '，如何（初始密碼'],
    ['#s=v4.e.iwOAgL_1IPiE_JcD', 'of the The next ## Installation\na local you do not '],
  ]
  for (const [hash, source] of fixed)
    expect(unpackShare(decodeFragment(hash), codec)).toBe(source)

  const tags = Array.from({ length: 64 }, (_, i) => 0x80 + i)
  for (let hi = 0xf5; hi <= 0xfc; hi++)
    for (let lo = 0x20; lo <= 0x97; lo++) tags.push(hi, lo)
  for (const [mode, words, digest] of [
    ['textChinese1k', chineseWords, '3ab4cf9f5ea82ce31330e37266aafa5e004ec7c077645f4061d9920bfb137d54'],
    ['textEnglish1k', englishWords, 'e520442f10e40c6ea29a42e2e850f41498afb15c61b19ab690e03eb04d72de45'],
  ] as const) {
    expect(words).toHaveLength(1024)
    expect(new Set(words).size).toBe(1024)
    expect(words.every(w => Buffer.byteLength(w) > 2)).toBe(true)
    expect(createHash('sha256').update(JSON.stringify(words)).digest('hex')).toBe(digest)
    const all = unpackLargePhrases(Uint8Array.from(tags), mode)
    expect(new TextDecoder().decode(all)).toBe(words.join(''))
  }
})

it('preserves literal Unicode, controls and both selected v4 modes byte for byte', () => {
  const { zh, install } = shareExamples()
  for (const [source, mode] of [[zh, 'textChinese1k'], [install, 'textEnglish1k']] as const) {
    const packet = packShare(source, codec)
    expect(packet.mode).toBe(mode)
    const hash = encodeFragment(packet.bytes, packet.mode)
    expect(unpackShare(decodeFragment(hash), codec)).toBe(source)
    const noisy = ('\ufeff\r\n\0𝌆\u007f\u0080Ψéß\u0301🤷🏽‍♀️\t' + source + '\r\n😀').repeat(3)
    const raw = Buffer.from(noisy)
    const packed = packLargePhrases(noisy, raw.length)!
    expect(packed.mode).toBe(mode)
    expect(raw.equals(unpackLargePhrases(packed.bytes, packed.mode))).toBe(true)
  }
})

it('reuses the Chinese table for prose-heavy JSON without changing kind or spelling', () => {
  const source = '{ "说明": ' + JSON.stringify(shareExamples().zh) +
    ', "x":9007199254740993,"x":-0.000E+005 }\r\n'
  const packet = packShare(source, codec)
  const link = encodeFragment(packet.bytes, packet.mode)
  expect(link.startsWith('#s=v4.j.')).toBe(true)
  expect(isTextFragment(link)).toBe(false)
  expect(unpackShare(decodeFragment(link), codec)).toBe(source)
  expect(unpackShare({ ...packet, mode: 'textChinese1k' }, codec)).toBe(source)
  expect(() => unpackShare(decodeFragment('#s=v4.j.iwOAgL_1IPiE_JcD'), codec)).toThrow(MALFORMED)
  const ordinary = JSON.stringify({ text: '文件'.repeat(6), padding: 'a'.repeat(200) })
  expect(packLargePhrases(ordinary, Buffer.byteLength(ordinary), true)).toBeUndefined()
})

it('rejects truncated, reserved and malformed v4 bytes and enforces the restored limit', () => {
  for (const input of [
    [], [65], [0x80, 0xf5], [0xfc], [0xf6, 0x1f], [0xfc, 0x98],
    [0xfd, 0x20], [0xff, 0x80], [0xc0, 0x80], [0xc1, 0x80], [0x80, 0xe4],
    [0x80, 0xe4, 65, 0x80], [0x80, 0xf4, 0xbf, 0xbf, 0xbf],
  ]) {
    const bytes = brotliCompressSync(Buffer.from(input))
    expect(() => unpackShare({ mode: 'textEnglish1k', bytes }, codec)).toThrow(MALFORMED)
  }
  const exact = Buffer.concat([Buffer.alloc(43690, 0x80), Buffer.from('ab')])
  expect(unpackLargePhrases(exact, 'textChinese1k')).toHaveLength(SHARE_MAX_BYTES)
  expect(() => unpackLargePhrases(Buffer.concat([exact, Buffer.of(65)]), 'textChinese1k'))
    .toThrow(EXPANDED)
  // Two-byte tag 64 is a long Markdown heading in the English table.
  const bomb = brotliCompressSync(Buffer.alloc(20000, Buffer.of(0xf5, 0x20)))
  expect(() => unpackShare({ mode: 'textEnglish1k', bytes: bomb }, codec)).toThrow(EXPANDED)
})
