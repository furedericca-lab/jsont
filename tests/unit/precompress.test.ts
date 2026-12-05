import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'
import { expect, it } from 'vitest'

it('writes smaller, lossless Brotli variants without replacing the originals', () => {
  const root = mkdtempSync(join(tmpdir(), 'jsont-compression-'))
  const script = fileURLToPath(new URL('../../scripts/precompress.mjs', import.meta.url))
  const source = Buffer.from('export const message = "Hello, workbench"\n'.repeat(40))
  const asset = join(root, 'assets', 'entry.js')
  const variant = join(root, '__jsont_brotli', 'assets', 'entry.js')
  try {
    mkdirSync(join(root, 'assets'))
    writeFileSync(asset, source)
    writeFileSync(join(root, 'icon.png'), source)
    writeFileSync(join(root, 'tiny.js'), ';')
    execFileSync(process.execPath, [script, root])

    const encoded = readFileSync(variant)
    expect(encoded.length).toBeLessThan(source.length)
    expect(brotliDecompressSync(encoded)).toEqual(source)
    expect(readFileSync(asset)).toEqual(source)
    expect(existsSync(join(root, '__jsont_brotli', 'icon.png'))).toBe(false)
    expect(existsSync(join(root, '__jsont_brotli', 'tiny.js'))).toBe(false)

    rmSync(asset)
    execFileSync(process.execPath, [script, root])
    expect(existsSync(variant)).toBe(false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
