import { EXPANDED, MALFORMED, SHARE_MAX_BYTES } from './share-format'

// Versioned wire data, bundled once with the lazy worker. Never reorder or
// edit these 64-entry tables: a different mapping needs a new URL prefix.
const encoder = new TextEncoder()
function dictionary(words: string[]) {
  const index = new Map<string, { word: string; tag: number }[]>()
  words.forEach((word, i) => {
    const list = index.get(word[0]) ?? []
    list.push({ word, tag: 0x80 + i })
    index.set(word[0], list)
  })
  for (const list of index.values())
    list.sort((a, b) => b.word.length - a.word.length)
  return index
}

const tables = {
  textChinese: [
    ...'，。的了是在和有一不、：个这为中到来用对时可以要能将上出后我需下作发同也把请于们成分',
    ...'一个 我们 需要 可以 这个 用户 数据 文件 使用 时间 进行 设置 通过 如果 可能 系统 之后 已经 没有 其他 一些 如何'.split(' '),
  ],
  textEnglish: [
    '## Installation\n', '## Getting started\n', '## Configuration\n',
    '## Usage\n', '## License\n', '### Troubleshooting\n', '\n\n## ',
    '\n\n### ', '\n```\n\n', '```bash\n', '```sh\n', '```json\n',
    '```ts\n', '](https://', '](http://', 'https://', 'README.md',
    'npm install ', 'npm run ', 'For more information', 'for more information',
    'in the following ', 'the following command', 'make sure that ',
    'If you are using ', 'If you want to ', 'you can use ', 'you need to ',
    'to get started', 'in order to ', 'the project ', 'the default ',
    'the user ', 'the server ', 'the client ', 'the data ', 'the browser ',
    'the current ', 'the original ', 'the configuration ', 'the application ',
    'the file ', 'the same ', 'the command ', 'the system ', 'the directory ',
    'the output ', 'the input ', 'the result ', 'the first ', 'the next ',
    'the development ', 'the repository ', 'the documentation ', 'the request ',
    'the response ', 'the local ', 'the source ', 'the new ', 'the version ',
    'the value ', 'the name ', 'of the ', 'in the ',
  ],
}

// Reproduce the old encoder for compatibility fixtures and ablation only.
// The production writer no longer imports this function.
export function packPhrases(source: string, size: number) {
  if (size < 64) return
  const mode = /[\u4e00-\u9fff]/u.test(source) ? 'textChinese' : 'textEnglish'
  const index = dictionary(tables[mode])
  const out = new Uint8Array(size)
  let pos = 0, written = 0
  function literal(end: number) {
    if (end > pos)
      written += encoder.encodeInto(source.slice(pos, end), out.subarray(written)).written
  }
  for (let i = 0; i < source.length; i++) {
    const match = index.get(source[i])?.find(({ word }) => source.startsWith(word, i))
    if (!match) continue
    literal(i)
    out[written++] = match.tag
    pos = i + match.word.length
    i = pos - 1
  }
  if (!pos) return
  literal(source.length)
  if (size - written < Math.max(12, size / 128)) return
  return { mode, bytes: out.subarray(0, written) } as const
}

// A UTF-8 continuation byte cannot start a scalar. At scalar boundaries
// 0x80..0xbf therefore index the selected dictionary without escaping literals.
export function unpackPhrases(packed: Uint8Array, mode: keyof typeof tables) {
  const bytes = tables[mode].map((word) => encoder.encode(word))
  const out = new Uint8Array(SHARE_MAX_BYTES)
  let written = 0
  for (let i = 0; i < packed.length; ) {
    const tag = packed[i]
    if ((tag & 0xc0) === 0x80) {
      const word = bytes[tag - 0x80]
      if (written + word.length > out.length) throw Error(EXPANDED)
      out.set(word, written)
      written += word.length
      i++
    } else {
      // The caller's fatal TextDecoder also validates the literal bytes.
      const width = tag < 128 ? 1 : tag < 224 ? 2 : tag < 240 ? 3 : 4
      if (i + width > packed.length) throw Error(MALFORMED)
      if (written + width > out.length) throw Error(EXPANDED)
      for (let j = 0; j < width; j++) out[written++] = packed[i++]
    }
  }
  if (written <= packed.length) throw Error(MALFORMED)
  return out.subarray(0, written)
}
