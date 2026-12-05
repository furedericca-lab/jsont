import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'

const root = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../dist/', import.meta.url))
const variants = '__jsont_brotli'
const types = new Set(['.html', '.css', '.js', '.mjs', '.wasm', '.svg', '.xml', '.txt', '.json', '.webmanifest', '.rss', '.atom', '.csv', '.md'])
const compress = promisify(brotliCompress)
const options = {
  params: {
    [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
    [constants.BROTLI_PARAM_LGWIN]: constants.BROTLI_MAX_WINDOW_BITS,
  },
}

let count = 0
let originalBytes = 0
let brotliBytes = 0

async function walk(relative = '') {
  for (const entry of await readdir(join(root, relative), { withFileTypes: true })) {
    if (!relative && entry.name === variants) continue
    const path = join(relative, entry.name)
    if (entry.isDirectory()) {
      await walk(path)
    } else if (entry.isFile() && types.has(extname(entry.name).toLowerCase())) {
      const source = await readFile(join(root, path))
      const encoded = await compress(source, options)
      if (encoded.length >= source.length) continue
      const target = join(root, variants, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, encoded)
      count += 1
      originalBytes += source.length
      brotliBytes += encoded.length
    }
  }
}

await rm(join(root, variants), { recursive: true, force: true })
await walk()
console.log(`Brotli: ${count} files, ${originalBytes} → ${brotliBytes} bytes`)
