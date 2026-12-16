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

Measure startup separately from disk usage. `npm run test:e2e` records the workbench's fetched assets and the incremental cost of the editor and first JS query in `output/browser-budget.json`. The reader and workbench share a lazy editor with bracket pairing, folding, search, and history. Neither JSON nor plain text supplies completion candidates, so the suggestion UI is omitted. QuickJS and jq still fetch their respective WASM binaries only when selected.

## Publish a static release

### Seoul Windows, Ferron-HA

Use `scripts/ferron_windows_release.py` for production site cutovers. Build a
pinned originals-only ZIP with `deploy_seoul.py build --profile ferron-dynamic`.
From Spica, create a fresh private transaction, then transfer that ZIP
as `site.zip` and the Windows helper and `static_publish.py` together.
Verify the helper hashes after SFTP. Run these on the saved Seoul target,
with the helper installed inside that transaction:

```text
python -B ferron_windows_release.py stage <tx> --sha256 <zip-sha256>
python -B ferron_windows_release.py activate <tx>
python -B ferron_windows_release.py status <tx>
python -B ferron_windows_release.py confirm <tx>
```

Stage while live; native Ferron validation and candidate hashes must pass.
Approve the short shared-ingress outage, arm a SYSTEM scheduled `restore` guard,
then launch `activate` detached under Task Scheduler. Validate both listeners
and run `deploy_seoul.py verify --archive <zip> --sha256 <zip-sha256>
--fresh --spica-public-proxy` from Spica before `confirm`. This checks both HTML
hashes, Brotli/gzip asset hashes, and the expected 404s. Invalidate only the
homepage and embed CDN URLs, then repeat without `--fresh` to verify the
ordinary cached URL path. Cancel the guard only after reading back the confirmed state.
`restore` handles an unconfirmed switch and leaves a confirmed release alone.
`rollback` is an explicit operator action for the confirmed active transaction;
it briefly restarts the same listeners, so obtain the same outage approval.
The current and previous slots are recorded separately; do not prune unknown
directories or touch certificate, DNS, or Xray configuration.

### In-place and legacy publishing


Run the Python publisher from the operator machine (Python 3.12+, Git, Node/npm, curl with Brotli support, and the configured `ok-skill spica-remote` SSH/SFTP target). The serving host needs only Python 3.11+ for publication and its existing static web server. This in-place path is for legacy or custom targets only. The staged Ferron process above uses private transaction storage under `C:/ProgramData/FerronHA/jsont-publications`. The publisher does not use PowerShell or reload Nginx.

~~~sh
python3 scripts/deploy_seoul.py preflight --profile legacy-nginx
python3 scripts/deploy_seoul.py build --commit <full-sha> --output /tmp/jsont.zip
python3 scripts/deploy_seoul.py deploy --profile legacy-nginx --commit <full-sha> --apply
python3 scripts/deploy_seoul.py status --profile legacy-nginx --tx <transaction-id>
python3 scripts/deploy_seoul.py rollback --profile legacy-nginx --tx <transaction-id> --apply
~~~

`preflight` is read-only. `build` packages locally; `deploy` builds the selected commit from a fresh Git archive using `npm ci`, so uncommitted edits are not published. The ZIP deflates the manifest, originals and license notices, and stores the precompressed Brotli variants unchanged. This reduces release transfer size without changing HTTP negotiation or the files served. An explicit deployment validates the archive checksum and every file before it writes to the site. It adds fingerprinted assets first, then atomically replaces each changed entrypoint or notice. It verifies the homepage and embed over public HTTPS and, on Seoul, verifies Brotli preference, gzip fallback, and that no internal variant of the new asset is reachable. A failed public check triggers rollback. Use the transaction and commit to identify the deployment, not the static folder's historical name.

Add `--spica-public-proxy` to use Spica’s verified loopback proxy for the public checks when its direct DNS path is unavailable. The historical Nginx layout is opt-in with `--profile legacy-nginx`.

For a Linux destination, use the same command with a saved `--target`, platform paths for `--site-root` and `--transactions`, `--remote-python python3`, and the site's HTTPS `--url`. Add `--nginx-conf` to require the configured static root and `--expect-compression` to require the same Brotli/gzip policy. The roots must already exist on the same filesystem and must not overlap. The web root must already serve both entrypoints. Use dedicated private transaction storage outside the web root. Pass the same target options for status and rollback.

Record the transaction ID. If an SSH write times out or its outcome is unknown, inspect `status` before retrying. If the transaction lock remains, verify no publisher is still running before removing the stale lock and using the rollback command. Keep old fingerprinted assets for clients with cached entrypoints; this tool does not prune them.

Publisher regression tests: `python3 -B -m unittest discover -s tests/deploy -v`.

## Behavior and boundaries

- The source text belongs to each tab. Tree, CodeMirror, Column, and Table read it; destructive tree operations are transactions with Undo. Formatting and valid JSON download retain duplicate members, key order, and number lexemes. Do not use a parsed JavaScript object as the document of record. CodeMirror edits use its text history while mounted; the workbench's per-tab Undo covers tree operations, programmatic paste, format, and clear. Syntax line numbers follow the original source, so multiple tree rows can point to a single compact source line.
- The workbench and its standalone reader use Simplified Chinese. Theme and font preferences and existing saved files remain browser-local. Saved files are explicit IndexedDB snapshots. Draft tabs are not restored on reload. Invalid text remains editable and can be exported separately as raw text. In Tree/Table, very long cell text is abbreviated, but Text and downloads retain it.
- JSON Schema accepts draft-07 with local fragment references; schema $id and cross-resource resolution are excluded. Invalid schema and invalid JSON are distinct. The draft-07 meta-schema is vendored verbatim from Ajv 8.17.1 under the accompanying MIT notice; Ajv's code generator is not used.
- JSONPath uses JSONPath Plus selectors with script/filter evaluation disabled. JMESPath uses the pinned [JMESPath Community engine](https://www.npmjs.com/package/@jmespath-community/jmespath/v/1.6.0) (MPL-2.0; source at [the upstream repository](https://github.com/jmespath-community/typescript-jmespath)), and JQ Cmd uses jq WASM. JS Function accepts a JavaScript expression involving data, or a function receiving data, in an isolated QuickJS WASM context. Results are separate until explicitly opened as a new tab. Tools that require ordinary JavaScript values reject duplicates and unsupported numeric values rather than silently coercing them. Tree display, strict formatting, and JSON export remain lossless.
- Select **分享 → 生成链接** to share JSON, logs, Markdown source, or other UTF-8 text. No JSON wrapper or conversion is needed. The link restores the original source in an independent browser tab; the standalone reader displays non-JSON as inert text. The content is carried entirely inside the URL fragment, with no upload. Anyone holding the link can read it; it may persist in chat or browser history and cannot expire or be revoked. Do not include secrets. The encoder uses Brotli quality 11 and three optional optimizations: lossless decimal prediction, v3 decimal/UUID/hexadecimal lanes, and v4 dictionaries (1,024 Chinese and 1,024 English entries). Numeric tables can keep short timestamp fields inline. Chinese prose in JSON can use the same dictionary as plain text while keeping its JSON type and exact original spelling. All earlier formats remain readable, including v1 JSON, the retired v2 UTF-16LE modes and both retired v3 phrase tables. Both sides use the website-bundled dictionaries, so dictionary data is never carried in the link. A transform must save at least 3% against its eligible fallback, including the version header and Base64URL overhead. The writer picks the shortest eligible fragment among the candidates it runs. There is no additional runtime package. Export a file if the text or resulting link exceeds the limits below. Generated iframes are intended for a **different-origin** embedding page: allow-scripts and allow-same-origin are both necessary to run same-origin static modules inside the reader; allow-downloads permits its user-triggered Export button. The iframe adds no top-level navigation or clipboard permission; when clipboard access is blocked, use manual copy. These flags are not isolation on a same-origin parent.
- Local Mock produces reproducible GET/POST response fixtures without creating a public endpoint. There is no login, cloud history/sync, telemetry, server URL proxy, or runtime dependency on the reference site.
- Limits: 5 MiB UTF-8 import, 128 JSON nesting levels, 8,000-character share fragment and 128 KiB of UTF-8 before compression / after decompression, 160 diagram nodes, 2 seconds per tool worker, and bounded query output (1 MiB and 10,000 values). HTTPS import requires origin confirmation and CORS; credentials and redirects are disabled. Third-party selector dialects and browser permission policies remain different from the reference.

See the [workbench scope](.scopes/jsont-static-workbench/jsont-static-workbench-contract.md), [publication scope](.scopes/jsont-static-publication/jsont-static-publication-contract.md), and [project wiki](.wiki/index.md).
