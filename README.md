# JSONT Workbench

An independent, browser-only JSON workbench inspired by the public JSONT interface. It uses React, Vite, strict TypeScript, and CodeMirror 6. Node is needed only to develop, build, or test; the serving host only needs the built files.

## Run and review

Use Node 22.12+ on the Node 22 line, or a supported Node 24+ version.

~~~sh
npm ci
npm run dev             # local development, 127.0.0.1
npm run typecheck
npm run test:unit
npm run build
npx playwright install chromium --only-shell
npm run test:e2e        # loopback production and development checks only
git diff --check
~~~

Use CHROMIUM_PATH=/path/to/chromium if using a separately installed compatible browser. For a manual check against production assets, run node tests/static-server.mjs and open http://127.0.0.1:4178/. Production output has separate workbench and embed entrypoints and also supports ordinary static subpaths (with a trailing slash). Use HTTPS for normal hosted clipboard and secure-context features. Do not use file:// to serve modules.

The test server illustrates an appropriate Content Security Policy. Keep same-origin scripts and workers, permit **wasm-unsafe-eval** for QuickJS and jq, and do not grant host JavaScript unsafe-eval. CodeMirror/style attributes require inline style support. Use same-origin connect only if HTTPS import is deliberately disabled at the serving layer; otherwise allow HTTPS connect for that explicit user action. The workbench does not require outbound connections on startup, for editing, or for any local tool. Enable normal static MIME types, including application/wasm.

The build adds smaller Brotli variants under `dist/__jsont_brotli/` at quality 11 with the maximum standard window. These files retain the original relative paths and extensions for MIME detection, but contain encoded bytes. When serving negotiated variants, keep that directory internal, serve a variant only to clients that accept Brotli, and send `Content-Encoding: br` and `Vary: Accept-Encoding`. Keep the original files for gzip or identity fallback. The variants are independent of the browser's share-link format.

## Behavior and boundaries

- The source text belongs to each tab. Tree, CodeMirror, Column, and Table read it; destructive tree operations are transactions with Undo. Formatting and valid JSON download retain duplicate members, key order, and number lexemes. Do not use a parsed JavaScript object as the document of record. CodeMirror edits use its text history while mounted; the workbench's per-tab Undo covers tree operations, programmatic paste, format, and clear. Syntax line numbers follow the original source, so multiple tree rows can point to a single compact source line.
- Saved files are explicit browser-local IndexedDB snapshots. Settings are browser-local. Draft tabs are not restored on reload. Invalid text remains editable and can be exported separately as raw text. In Tree/Table, very long cell text is abbreviated, but Text and downloads retain it.
- JSON Schema accepts draft-07 with local fragment references; schema $id and cross-resource resolution are excluded. Invalid schema and invalid JSON are distinct. The draft-07 meta-schema is vendored verbatim from Ajv 8.17.1 under the accompanying MIT notice; Ajv's code generator is not used.
- JSONPath uses JSONPath Plus selectors with script/filter evaluation disabled. JMESPath uses the pinned [JMESPath Community engine](https://www.npmjs.com/package/@jmespath-community/jmespath/v/1.6.0) (MPL-2.0; source at [the upstream repository](https://github.com/jmespath-community/typescript-jmespath)), and JQ Cmd uses jq WASM. JS Function accepts a JavaScript expression involving data, or a function receiving data, in an isolated QuickJS WASM context. Results are separate until explicitly opened as a new tab. Tools that require ordinary JavaScript values reject duplicates and unsupported numeric values rather than silently coercing them. Tree display, strict formatting, and JSON export remain lossless.
- Share links carry a Brotli (quality 11) + Base64URL UTF-8 fragment, encoded and decoded by a lazy browser worker. Anyone with the link can read it, it may survive in history, and it cannot expire or be revoked. Only `#s=v1.…` is supported; old uncompressed links are not accepted. Use file export if either size limit is exceeded. Generated iframes are intended for a **different-origin** embedding page: allow-scripts and allow-same-origin are both necessary to run same-origin static modules inside the reader; these flags are not isolation on a same-origin parent.
- Local Mock produces reproducible GET/POST response fixtures without creating a public endpoint. There is no login, cloud history/sync, telemetry, server URL proxy, or runtime dependency on the reference site.
- Limits: 5 MiB UTF-8 import, 128 JSON nesting levels, 8,000-character share fragment and 128 KiB of UTF-8 before compression / after decompression, 160 diagram nodes, 2 seconds per tool worker, and bounded query output (1 MiB and 10,000 values). HTTPS import requires origin confirmation and CORS; credentials and redirects are disabled. Third-party selector dialects and browser permission policies remain different from the reference.

See the [Scope and review evidence](.scopes/jsont-static-workbench/jsont-static-workbench-contract.md) and [project wiki](.wiki/index.md). This branch is an implementation candidate, not a deployment.
