import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
const root = resolve('dist')
const content = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
}
const csp =
  "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self' https:; object-src 'none'; base-uri 'none'; form-action 'none'"
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(
      new URL(req.url, 'http://127.0.0.1').pathname,
    ).replace(/^\/nested(?=\/|$)/, '')
    const p = resolve(
      root,
      '.' + (path.endsWith('/') ? path + 'index.html' : path),
    )
    if (!p.startsWith(root + sep)) throw Error()
    const data = await readFile(p)
    res.writeHead(200, {
      'Content-Type': content[extname(p)] || 'application/octet-stream',
      'Content-Security-Policy': csp,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
}).listen(4178, '127.0.0.1')
createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end('<!doctype html><title>Independent embed test parent</title>')
}).listen(4179, '127.0.0.1')
