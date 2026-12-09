---
description: Implement and verify a self-hosted static JSON workbench with reference-aligned visuals and explicit cloud-feature boundaries.
status: active
---

# Scope Contract: JSONT Static Workbench

## Context

- **Scope:** `jsont-static-workbench`. **State:** implementation candidate prepared for independent owner review. **Owner:** this contract is canonical. Dot implements directly and returns the branch, commit and evidence to the owner.
- User intent: stop relying on a reverse-proxied UI eventually; reproduce the public [JSONT workbench](https://www.jsont.run/) desktop appearance and functional effects where feasible; prefer lower cost and familiar technology. The approved planning handoff does not authorize production deployment.
- Origin: [furedericca-lab/jsont](https://github.com/furedericca-lab/jsont). Implementation is isolated on the feat/static-workbench branch. The owner authorized committing and pushing the candidate, not merging or deploying it.
- Read [reference observations](../../.wiki/reference/reference-site-observations.md) and [the architectural decision](../../.wiki/decisions/0001-static-browser-workbench.md). They are facts and rationale, not another plan.

## Findings

- The clean Chromium baseline at 1440×900 is a full-height workspace: command bar ~46 px, rail ~48 px, footer ~34 px, central editing canvas. The empty mark is center-aligned within the content area. The populated tree, text, column/split, and table are distinct. At 390×844 the upstream clips header actions; fix that rather than reproducing the defect.
- The reference exposes tabs, input and transforms, local file flows, four query engines, conversion, schema validation, diff, formatting, embedding, diagram output, language/theme/font settings, and remote-facing account/share/API features. Menu observation is not full behavioral evidence; cloud writes/authentication were deliberately not attempted.
- This is an empty application baseline, not a fork. The user selected React + Vite + TypeScript to align with Astrolabe's client. Reuse familiar conventions, not unrelated project components, runtime services or architecture. The external bundles, analytics and origin are not build inputs.
- No photos, reference screenshots, or page downloads are required at runtime. Local screenshot evidence, if available on Spica, is in the ignored `output/reference/2026-12-05/`. Re-capture the same public states on another machine if needed.

## Outcome

A checked-in, independently built browser tool plus tests, build/review instructions, and reviewed proof. `npm ci && npm run build` from a clean checkout produces `dist/`, served by an ordinary static server. The browser works without reaching the reference domain. No implementation phase is complete until its gates pass, and no claim of identical cloud functionality is allowed for this static release.

## Goals / Non-goals

- **P0:** familiar shell, tabs, file operations, real editable JSON, safe transforms, and four operating views; EN/zh-CN, theme, font scale, mobile overflow, and accessible keyboard paths.
- **P1 required:** full query engine selectors, format/validate/diff/convert utilities, local share/embedded viewer, diagram output, and transparent local alternatives for the cloud entrypoints. P1 is not optional or a series of inert buttons.
- **Outside this scope:** an account provider, authentication forms that resemble the reference or submit credentials, cloud history/sync, remote payload store, opaque or expiring hosted shares, anonymous 24h public mock GET/POST, external telemetry, server-side URL proxying, promotional pages, and runtime fetches to the reference domains. No promised compatibility with original proprietary URLs or IDs.
- **No infrastructure:** no Nginx, SSH, Cloudflare, DNS, firewall, REALITY, DoH, or certificate changes. Do not install a service, expose a port beyond a loopback dev/QA server, add deploy workflows, or publish a release artifact. Any Seoul static cutover is a follow-up scope with its own authorization and smoke tests.
- **Original work only:** independently authored UI, icons and fixture data; small standard control names are acceptable. Do not copy the target's assets, implementation, CSS, hosted samples, remotely issued IDs, or branding marks. Identify this as an independent workbench in About/README.

## Target files / modules

| Owner paths (to be created) | Responsibility |
| --- | --- |
| `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts` | React/React DOM, Vite's React plugin, strict TypeScript with JSX, pinned dependencies, relative production assets, and separate workbench/embed HTML entrypoints. Node 22.12+ on a supported LTS line, or a documented compatible newer version; verify the effective Vite engine constraint. |
| `index.html`, `embed/index.html`, `src/main.tsx`, `src/embed.tsx` | Separate React roots for the workbench and minimal embedded reader; the reader must not mount the workbench. No inline dynamic scripts or template HTML derived from payloads. |
| `src/app/state.ts`, `src/ui/shell.tsx` | Explicit store, per-tab source and revisions, reducer/action ownership, error routing, close/export guards; no globals as source of truth. |
| `src/ui/shell.tsx`, `src/ui/styles.css`, `src/ui/i18n.ts` | React toolbar/overflow/rail/footer, responsive sizing, shared tokens and localized labels, dialogs and announcements. |
| `src/views/structured.tsx`, `src/views/text.tsx` | Distinct React views over one document model; lazy import CodeMirror 6 and heavy renderers when appropriate. |
| `src/json/syntax.ts`, `src/json/format.ts`, `src/json/tools.ts`, `src/tools/schema.ts` | AST/lexeme preservation, validation and deterministic transformations; pure operations available for unit tests. |
| `src/io/files.ts`, `src/io/persistence.ts`, `src/io/share.ts` | Imports, downloads, clipboard, settings/doc persistence, bounded URL fragment transport and explicit browser-only HTTPS request path. |
| `src/tools/protocol.ts`, `src/tools/query.ts`, `src/tools/query.worker.ts`, `src/tools/diagram.ts`, `src/ui/panels.tsx` | Query protocols and engines, graph/snapshot, embed generator, local/mock export. Other compute can share a separate worker if the main-thread budget requires it. |
| `tests/unit/`, `tests/e2e/`, `tests/static-server.mjs`, `playwright.config.ts` | Synthetic data, unit/negative tests, production-dist browser suite, reproducible measurements. |
| `README.md`, `.wiki/`, this scope | Usage, observed limitations, design decisions and current verification. Keep generated evidence out of source. |

Refine file names only where ownership stays clear; record a mapping in the execution log if changed. Use React for the shell, views and overlays, plain CSS for styling, CodeMirror 6 for the editor, and focused libraries for other jobs. Keep browser entrypoints static; routing middleware, a general UI suite, an external state library and server rendering are not defaults.

## Constraints

### Runtime and data integrity

- One canonical source text per tab, never separate tree/text documents. State minimum: `id, title, source, revision, lastSavedRevision, view, selectionPath`. Derived parse state is empty / valid / invalid with diagnostics; stale async parse messages may not overwrite a newer revision. Arbitrary paste and CodeMirror keystrokes must not auto-format or erase invalid input. Tree action writes a single validated transaction and provides undo for destructive operations.
- React owns the UI lifecycle, while typed document reducers, JSON operations and worker protocols stay framework-independent. Use a single app-level store or reducer for document state; do not mirror document text in independent component or editor state. Bridge CodeMirror through a ref and an effect: distinguish programmatic updates from user edits, preserve selection and per-tab history where appropriate, and destroy the editor, observers and owning subscriptions on unmount. Verify tab/view toggles and the development Strict Mode remount do not duplicate listeners, stale writes or worker jobs.
- Strict JSON default: comments/trailing commas fail; primitive roots are allowed. Show the first useful diagnostic with line/column, and preserve source. Use a tested token/AST parser that preserves key order, duplicate members and original number lexemes. Beautify, minify, download, and passive display must never turn a large number into a different value or drop duplicate members. Expose duplicate-member diagnostics when actions need unique keys. Operations that cannot represent a value faithfully (for example JS queries over unsafe integers) explicitly reject or require an explicit, accurately labeled lossy export. No silent `JSON.parse → JSON.stringify` on the preserve-mode path.
- Structured paths use RFC 6901 JSON Pointer over AST nodes; escape `~` and `/` with tests. Treat __proto__, constructor and prototype as data; use AST nodes, Map or safe dictionaries and avoid merging imported values into settings, options or HTML. Internal node identity may include member position so duplicate nodes can be presented and edited deliberately.
- Store preferences and explicitly saved files locally, with versioned IndexedDB for documents and small settings in localStorage (or IndexedDB if simpler). No persistence of clipboard/request headers or payload drafts by default. Draft recovery, if added, is explicit opt-in and independently clearable. Storage denial, invalid metadata, quota failure, and migration failure leave current data intact and present a useful message. Confirmation for destructive clear or close of unsaved tabs and delete of saved files; no hidden autosaves.
- Parse/render is demand-driven and debounced; parse huge visible trees with bounded expansion or virtualized/batched rows. Bound import to 5 MiB UTF-8, depth to 128 for operations, share/embedded payload to 8,000 fragment characters and 128 KiB of UTF-8 before compression or after decompression, query output to 1 MiB / 10,000 rows, and query execution to 2 s. Limits are proposed initial gates; adjust only with evidence and update the scope before marking complete. Errors remain actionable; never truncate a document silently.

### Data boundaries and browser security

- No telemetry, external fonts/assets, network validation, service worker for fake public endpoints, external requests on startup or while editing, or default CDN imports. Production resources load same-origin. The sole optional cross-origin action in this scope is an explicit, user-entered HTTPS import; use CORS, omit credentials, reject URL userinfo and redirects, apply abort/time/size bounds, do not proxy or persist headers. Browser policy may reject an otherwise reachable URL. Test that mock requests never go to any external service.
- Treat paste/files/hash/schema/query/remote responses as untrusted. Render text via normal React interpolation or DOM text APIs; do not use `dangerouslySetInnerHTML`, `innerHTML`, or dynamic links from user payload. Imported URLs are never fetched just because text, fixtures, query options, or an embed link contains them. Never log user payloads, query contents, validation inputs, or encoded share fragments in telemetry, test reports or error details; use synthetic inputs for testing.
- Queries: use true engines for JSONPath, JMESPath and jq, loaded lazily and pinned. JS Function uses an isolated JS engine (for example a QuickJS WASM VM in a worker), no injected DOM/network/clipboard/storage/host callbacks, no main-thread `eval` or `new Function`. A plain worker alone is not a sandbox. Parent verifies message shape and current revision, kills/recreates stuck workers, caps payloads/result serialization, and handles engine failure. jq and schema must not import resources off-origin. Validate compatibility with an ordinary strict script CSP; a narrow `wasm-unsafe-eval` allowance may be documented for a proven WASM engine requirement, never `unsafe-eval` for host JS.
- Fragment sharing is opt-in and self-contained; before copying, show a short warning that anyone with the link can read the JSON and that the link never expires and cannot be revoked. Document browser and chat retention in the README. Version the encoding (`#s=v1.…`) with Brotli quality 11 and Base64URL on a lazy browser worker. Reject previous formats and malformed data, cap decompressed output before parsing, and verify the browser round trip. No embedded credentials, URI queries containing JSON, or auto-submit. Embeds allow only enumerated presentation settings; use no referrer and a restrictive, documented iframe sandbox. No original-site ID fallback.
- Show local capability boundaries in the UI rather than faking actions. Use local mock response preview and export (JSON response + reproducible GET/POST fixture) instead of a public endpoint. Surface independent local files/help instead of an imitation sign-in. Public URL creation, credential collection and sync are blocked by the scope.

## Boundaries

### Functional acceptance matrix

Every row below is required unless labeled out of scope; verify both normal and failure paths. The reviewer will reject screenshots without functional evidence. Use the generated synthetic fixture, not third-party sample contents.

| ID | Surface and minimum result | Acceptance edge |
| --- | --- | --- |
| F01 | Tab picker; new/imported tab, rename/switch/close; stable independent content. Bootstrap empty in tree mode. | A and B survive switching; unsaved close explicitly confirms; final tab close leaves a new empty workspace. |
| F02 | Paste whole JSON, keyboard edit, single-file chooser/drop, sample actions inserting independent built-in data, and explicit HTTPS JSON import. | Invalid text stays editable with location; MIME is advisory, BOM is accepted, binary/oversize/blocked CORS yields actionable errors. |
| F03 | Save/save-as and reopen locally; list/rename/delete saved items; export valid JSON with safe filename; raw export of invalid input is explicit and separate. | Reload sees saved items/preferences, not unapproved transient drafts. Failure cannot clear the active document. |
| F04 | Copy current, minified and escaped representations; clear with confirmation; clipboard fallback is selectable text. | Escaping roundtrips via JSON string decoding; minify preserves original number lexemes/duplicate entries; denied clipboard is not success. |
| F05 | Tree with path, line numbers, typed tokens, expansion, collapse, read-only/edit mode; edit values, rename keys, add/remove members and array entries. | Escaped paths and duplicate selection are deterministic; add/remove/rename roundtrip into text/download; undo a destructive transform. |
| F06 | CodeMirror text view with editing/selection, highlighting and useful syntax diagnostics; column view with separate navigation and synchronized text; table with key/value and array-of-object traversal, summary/expand and sensible scale. | Switching doesn't mutate text; navigation selects the same source node; heterogeneous arrays and primitive roots never crash. |
| F07 | Format preview/action with spaces 2/4, tabs/no line breaks, newline control, canonical valid mode, customizable JS-looking quoting as export-only. Strict validation and one locally supplied JSON Schema validation with supported dialect documented. | Invalid document and invalid schema are separate; a legitimate internal reference works; external refs cannot cause network requests; no arbitrary code compilation in the page. |
| F08 | Structural diff against another tab or pasted/uploaded document; show added, removed and changed JSON pointers with values. | Equal semantics despite formatting/member reorder; detect array reorder; bad comparisons report target error without modifying either source. Duplicate keys must be represented explicitly or rejected with a reason. |
| F09 | Convert a valid JSON document to JS Object, JSON5, inferred JSON Schema, Query String, TypeScript, Postman Bulk, XML and YAML. Download/copy results without replacing the source. | Have one golden fixture per format plus missing/invalid/empty/root-type cases. TypeScript has a stable root name and valid quoted keys; schemas describe observed sample shapes, not invented requirements; URL parameters encode delimiters and Unicode; XML escapes markup and represents non-name keys safely. |
| F10 | Query panel supports JS Function, JMESPath, JSONPath and JQ Cmd. Display formatted result and error independently; no mutation without explicit use-as-new-tab. | Synthetic checks: `data.rows.map(r => r.n)`, `rows[].n`, `$.rows[*].n` and `[.rows[].n]` each give `[42,9]`; document the supported JS calling convention. Verify cancellation, invalid grammar, loop watchdog, blocked host access, and rapid edit/query race. |
| F11 | Share fragment opens the same document in a clean browser without write/send API; standalone `/embed/` reader with theme/language/view options and generated iframe snippet. | Invalid and oversize links recover safely; Unicode and literal markup survive; iframe works with enumerated controls only and does not navigate top-level or read outside data. No legacy server-logged `?data=` import. |
| F12 | Diagram is a structured object/array visualization with fit/zoom, local SVG/PNG download and clipboard output (image when supported; meaningful fallback otherwise). | Limit diagram nodes with clear explanation. Persist nothing; malicious string content must be escaped in SVG and when the export is reopened. |
| F13 | Local mock preview displays deterministic GET/POST sample response and exports a test fixture/body. Help/settings are working; dark, light, font scales and EN/zh-CN persist independently. | Mock never advertises a public endpoint or a link that will 404 as working; displayed code is copyable and explicitly local. No fake login; no references to paid or proprietary services. |
| F14 | Responsive and keyboard-accessible shell: accessible toolbar names, visible focus, modal focus restoration, Esc, keyboard import editing, dark contrast, mobile overflow, tap targets and no page-level horizontal scroll. | 1440×900 and 390×844 plus one mid-width; all features still reachable without hover, modal or tool panel cannot trap the user. |

### Edge semantics to freeze before coding

- **Conversions:** JS Object and JSON5 are text exports, never evaluated. For inferred Schema/TypeScript, use stable source order, a named root, deduplicated unions for mixed arrays, and document empty-array behavior. Query String: root objects only, scalar arrays use repeated keys, nested objects use visible bracket paths and proper URL encoding. Postman Bulk: root objects only, one key/value per line, with explicit treatment of line breaks, delimiters and nested values; reject nonrepresentable keys. XML uses a defined root wrapper and a safe fallback element for arbitrary keys. YAML emits data only, without executable tags; quote ambiguous strings. If an exporter cannot preserve supported numeric or duplicate data, report that before producing output rather than silently erasing precision.
- **Import and editing:** request import can only change state after a user confirms the destination origin; default apply is a new tab. A share link opens a new unsaved document, not a mutation of stored files. Reopening a saved snapshot preserves its original bytes except an explicitly documented UTF-8 BOM handling rule. Query results, format previews and conversions never change the source until the user invokes an explicit apply/create action.
- **Embedded viewer:** accept allow-listed `view=tree|text|column|table`, `lang=zh|en`, and `theme=light|dark` as presentation inputs. Default read-only and a small working control set (such as copy, download and view selection). If supporting layout knobs, validate them against a small control enum; do not pass them to HTML/CSS unchanged. Data uses the versioned fragment. Upstream query payloads and cloud IDs are intentionally not compatible. Verify the actual production module script loads inside the generated sandbox on a different-origin parent; do not assume an opaque iframe origin can load modules without CORS. If the snippet needs both scripts and same-origin, explain it is for a cross-origin parent, never claim same-origin isolation, and do not request forms, popups or top-navigation permissions.
- **Query and schema:** document supported JSONPath dialect and JS expression/function wrapper. Pin and test the supported jq, JMESPath, and JSONPath engines against normal selectors and relevant injection cases. Schema MVP has one explicitly named standard draft, validates a supplied schema independently, uses only supplied local fragment/ref registrations, and reports stable pointers. No remote resolution or automatic publish side effects.

### Visual acceptance

- Use the observed geometry as a baseline at 1440×900: header 46±4 px, rail 48±4 px, footer 34±4 px; compare toolbar grouping/order, edit canvas insets, empty centering and thin separators. Dark values should be tested for contrast, not merely inverted. Keep original asset/mark and slightly different identifying copy; the layout, state hierarchy and interaction fidelity are what matter.
- Capture empty, populated tree, code, column, table, query, settings and diff on desktop; capture empty and populated, overflow and one modal at 390×844. Show expected populated/invalid states and mobile overflow fixes. Include the two URLs, viewport and screenshot paths in the log. Target equivalent visual structure, not impossible pixel equality across fonts, localization, accessibility improvements, or independent branding. Any remaining material difference must be listed before requesting review.

## Decision Summary

| Decision | Choice and why |
| --- | --- |
| D1 Build/runtime | React + Vite + strict TypeScript, aligned with Astrolabe's frontend stack. Vite emits two static entrypoints; neither requires SSR, a production Node process, or router middleware. |
| D2 UI cost | React and plain CSS for the shell; lazy-load CodeMirror, heavy panels and query engines. Keep the reader independent of workbench-only imports. Use supported stable dependency versions rather than copying a version from another project blindly. |
| D3 Source integrity | Text + lexeme-preserving AST; never silently round-trip into a narrower JS object representation. |
| D4 Expensive and untrusted compute | Isolated worker engines with time/budget guards. Dependency audit and primary-source verification before integrating JS/JQ/schema engines. No bespoke partial engine advertised as an equivalent interpreter. |
| D5 Cloud parity | Opt-in static share/reader and local fixtures give useful results without a database or remote account. Record exactly what the static release cannot do. Backend behavior is a separate scope only if explicitly requested. |
| D6 Serving | Only audit candidates for a future static Nginx deployment; existing connectivity, local REALITY handshake targets and DoH are untouched by this scope. |

## Execution sequence

- [x] **E1 — Foundation and test harness.** Scaffold the two React/Vite/TypeScript entrypoints, project metadata/lockfile, unit/browser runners, typed state, test fixture, reproducible build and output hygiene. Pin dependencies; add a production-dist loopback test server. Gate: install, typecheck and build; test config cannot accidentally hit the reference site.
- [x] **E2 — Document correctness and shell.** Land parser/format/import/clipboard/persistence correctness tests before wiring UI. Implement responsive shell, explicit locale/theme/fonts, four views, tab lifecycle, safe transaction and Undo; demonstrate F01–F06 plus layout on both sizes.
- [x] **E3 — Tool panels.** Implement real transforms/diff/schema/query and local sharing/embedding/diagram/mock. Each panel comes with tests for the primary path plus its security/resource boundary; finish F07–F13. Capture baseline-vs-candidate changes without persisting reference assets in Git.
- [x] **E4 — Resource, privacy and accessibility gates.** Exercise network isolation, locked storage, size/depth/query boundaries and error recovery. Produce browser and resource evidence; satisfy F14. No dormant aliases/buttons. Any deviation must be explicit and reviewed.
- [x] **E5 — Documentation and audit handoff.** Update README run instructions and wiki only where durable decisions changed. Record commands/results, bundle size, screenshot paths, exact candidate SHA when committed, unresolved differences and limitations. Leave scope active and return the remote candidate SHA for the owner’s independent audit.

## Verification surface

- Required commands from repo root after implementation: `npm ci`, `npm run typecheck`, `npm run test:unit`, `npm run build`, `npm run test:e2e`, `git diff --check`. Document browser installation only for development/CI; use Playwright Chromium for the required audit, and Firefox/WebKit if installed or report them untested. Build production HTML, not just Vite dev preview. Assert app and embed routes return usable content on a static server; test a second HTTP base path if advertising portable subpath serving.
- Reference fixture: `{"message":"hello","rows":[{"n":42},{"n":9}],"ok":true}`. Add an attack-looking text fixture containing HTML/attribute fragments, a path with `~` and `/`, NFC/non-ASCII text, duplicate keys, `9007199254740993`, an extreme exponent, `-0`, scrambled/malformed input, and boundary-size/depth generated inputs. Use fixtures that exercise error cases without bulk files or user data.
- Network evidence: capture all Playwright requests. Cold start and all local editing/tools create zero off-origin requests. Explicit import: a test-only loopback HTTPS fixture or Playwright interception asserts expected single request, no credential/redirect replay and sensible denial; never use an external service for test. With external traffic blocked, local features (including lazy chunks served same-origin) still operate. State clearly that a cold start still needs the static host; do not claim PWA/offline-first installability.
- Resource budget: report uncompressed and gzip build outputs by entry and classify lazy chunks; new cold workspace startup <= 150 KiB gzip of JS+CSS measured over fetched assets, including React and React DOM, HTML <= 20 KiB gzip, no WASM/query engine on startup, and explicitly record first lazy editor/query cost. If P0 performance justifies a different cap, provide measured evidence before requesting audit. In Playwright, demonstrate typing remains usable during a bounded 1 MiB fixture parse/query on normal CI-class hardware and query cancellation under 2.5 s including worker termination; report machine/browser and timings instead of claiming universal performance.
- Security negative suite: malicious import becomes inert text in views/exports, JS engine sees no host capabilities and cannot hang the page, schema cannot fetch external refs, dangerous keys do not pollute app state, wrong format never overwrites current source, bad or unsupported share fails into a safe state, downloads and browser storage stay local, and disabled browser permissions have honest fallbacks.
- Acceptance evidence row format: `Fxx | command/viewport/state | expected | actual evidence path | pass/fail/not run`. Mark fail/not run truthfully. Store private traces/screenshots only in ignored `output/`, commit only reproducible synthetic test code. Re-run independent review from a clean checkout/production build, with no network to the reference.
- Distribution gate: show a clean repository status except explicit authorized work, no telemetry endpoint references in built assets, no credentials/production configs, and no dependency installer or node service required on the serving host. **No deployment in this scope.**

## Escalation triggers

- Stop and seek a separate user decision if public 24-hour endpoints, login/cloud sync, arbitrary remote embed URLs, copied branding/assets, or an active Seoul cutover become required. Do not silently replace them or expand external privileges.
- If an engine cannot be pinned with a verifiable license or safely isolated within the budgets, record dependency evidence and propose a named fallback; never ship an unsafe or fake equivalent to meet a checkbox.
- If acceptance is incompatible with user intent, surface the exact missing behavior and options. Routine library, CSS and module choices stay with the implementing model.

## Rollback

No infrastructure is changed by this scope. For uncommitted work preserve unrelated edits and revert only owned changes. For shared history, use a normal revert of identifiable implementation commits, never force-push. Saved browser schema migrations must be non-destructive or recoverable through export. A future deploy scope must preserve the current site's exact reverse-proxy and TLS configuration plus the previous static release pointer; those actions are not authorized here.

## Open questions

- **Deferred, not blocking:** whether to add a separately governed service for hosted mock endpoints or cloud accounts. Until explicitly requested, ship the local alternatives and disclose the external capability difference.
- **At implementation:** confirm pinned library licenses, worker/CSP fit, and verify any additional reference sub-options before freezing the corresponding tests. Mark genuinely unobserved behavior as a product design decision, not reference parity. Confirm feature behavior before choosing dependencies.
- **At audit:** list any residual differences, target browser exclusions, first-use lazy engine sizes, and evidence of mobile no-clipping. Production cutover remains a separate explicit request.

## Execution log / evidence updates

- 2026-12-05 — Created documentation-only baseline on Spica. Read the public website in real Chromium; verified desktop and mobile empty layout, populated view modes, core menus/tool panels and cloud boundary labels. No product code, package installation, app build, or candidate acceptance test performed.
- 2026-12-05 — User selected React + Vite + TypeScript for familiarity with Astrolabe. Updated the implementation contract, React/CodeMirror ownership, and startup accounting; no product code or deployment authorized by this adjustment.
- Implementation owner: append dated entries for E1–E5, exact commands/results and failure follow-up. Audit owner: append independent findings, then revisit status/closeout only after agreed gates pass.

### 2026-12-05 implementation verification

The handoff baseline was cf6f893, with the implementation isolated on feat/static-workbench. The application and reader build to static files; the two loopback HTTP servers and Vite development server are verification fixtures only. The owner’s independent audit remains open.

| Requirement | Reproduce / inspect | Expected and observed evidence | Result |
| --- | --- | --- | --- |
| F01 | Workbench browser tab lifecycle test | Independent edits, rename, dirty-close confirmation, and empty replacement for the last tab. | Pass |
| F02 | Import browser tests and core UTF-8 tests | Paste, keyboard editing, chooser/drop and sample work. BOM accepted; invalid input, binary, oversized and blocked/redirected HTTPS retain source. Single explicit credential-free fetch verified by interception. | Pass |
| F03 | Local-file browser tests | Save, save-as, reopen, rename, delete and exact valid/raw downloads. Reload restores saved files but not drafts. Storage denial leaves current content intact. | Pass |
| F04 | Clipboard and lexical browser tests, core formatter tests | Compact and escaped text retain duplicates and unsafe lexemes. Denied clipboard displays selectable text; clear confirms and can be undone. | Pass |
| F05 | Tree browser and core patch tests | Key/array add, rename, replace, remove and undo; stable duplicate identity, RFC 6901 path escapes, source line numbers, collapse and expansion. | Pass |
| F06 | Four-mode browser tests and desktop captures | CodeMirror edit/diagnostics; selection-linked Column and drill-down Table including heterogeneous/primitive roots. Mode switching preserves source and exact download bytes. | Pass |
| F07 | Format/schema browser and core tests | Strict formatting preserves lexemes; export-only quoting controls; draft-07 local references pass; malformed/external refs fail without fetching. | Pass |
| F08 | Diff browser/core tests and desktop diff capture | Pointer change and value positions; order-insensitive objects, ordered arrays, and explicit duplicate/invalid-target rejection. No source modification. | Pass |
| F09 | Format-selector browser test and eight unit golden cases | JS Object, JSON5, Schema, Query String, TypeScript, Postman Bulk, XML and YAML; tests cover malformed/empty/inapplicable data and escaped output. | Pass |
| F10 | Engine, worker and race browser tests | JS, JMESPath, JSONPath and jq return [42, 9] under production CSP; no host fetch/storage/window, script filters blocked, invalid/oversized queries denied, watchdog/cancel effective, and stale revisions dropped. | Pass |
| F11 | Subpath, link and cross-origin browser test | Unicode/source round trip, malformed link recovery and real generated sandboxed iframe loaded from a separate loopback origin; theme/language/view applied, parent unable to read frame document, payload stays in fragment. | Pass |
| F12 | Diagram browser and unit tests | Bounded graph preview, fit/zoom and sanitized SVG, valid PNG download; clipboard image support has a PNG fallback. | Pass |
| F13 | Mock/settings browser tests | Local GET/POST fixtures return 200/201, with no public URL or request. Theme, font and simplified-Chinese settings persist; dark text contrast verified. | Pass |
| F14 | Viewport, accessibility and screenshots browser test | 1440×900 desktop; 768, 540, 390 and 320 widths. Desktop chrome 46/48/34 px; no page-level horizontal scroll, mobile overflow reachable, modal Escape and focus restoration verified. | Pass |

**Visual review.** Public reference: https://www.jsont.run/. The live desktop reference was opened in Chromium and populated with the same synthetic values; live Tree and the right-side Query dock were compared. For the other reference modes and the original 390×844 clipping, use the earlier Chromium observations in the wiki. Candidate: http://127.0.0.1:4178/. I reviewed the desktop Tree/Query and mobile menu/modal captures after aligning toolbar grouping, moving Tree edit controls beside the path, and docking Query on wide screens. The independent mark/colors, original-source line numbers, bordered mobile tool menu, and local mock/identity boundaries are intentional differences. Candidate screenshots and JSON test reports are generated locally under output; they are ignored and were not committed or uploaded. The browser suite reproduces desktop empty/tree/text/column/table/query/settings/diff/invalid and mobile empty/tree/overflow/modal states.

**Implementation boundaries.** Document operations live in src/json, storage/network/share in src/io, isolated query/schema engines in src/tools, and React render/interaction in src/ui and src/views. The reader has a separate entry point and does not mount the editor shell. JSONPath script filters and external schema IDs/references are disabled; CodeMirror in-editor history lasts for the mounted editor, while destructive workbench changes have per-tab Undo. No cloud service, login, telemetry, reference asset/runtime dependency, deployment, or Seoul change was made. Firefox, WebKit and physical mobile hardware were not exercised; the touch-sized layouts were tested in Chromium. No independent owner approval is claimed.

**Clean source verification.** Exported implementation commit c636aa557550c9454bb15cc8191cda4886921e79 into a fresh directory and ran npm ci, npm run typecheck, npm run test:unit (18 passed), npm run build, and npm run test:e2e (20 passed: 19 production checks, one Vite-development Strict Mode check). Node v24.22.3, Linux x86_64, Chromium 158.0.8127.0, two Playwright workers. The development run switched views repeatedly and ran all four engines, observing a single live editor and one worker per query. Production checks loaded both entrypoints from ordinary static serving, including jq on a nested base path and the cross-origin embed. Dependency audit at this revision reported zero known production advisories. The production JS scan found no reference-origin or analytics endpoints.

**Measured on that run.** Fresh workspace fetched 91,123 bytes of JS+CSS gzip and 327 bytes of HTML gzip, against limits of 150 and 20 KiB respectively. No worker or WASM was fetched at startup. First editor load added 133,538 gzip bytes; first JS query added 263,714 gzip bytes including the QuickJS engine and worker assets. The two-key edit took 36 ms with the 1 MiB fixture; watchdog failure surfaced after 1,854 ms, below the 2.5 s gate. The controlled network test saw no off-origin requests during startup, editing or querying. A separate interception test exercised the only deliberate HTTPS import path, with redirect and CORS failure cases.

This evidence is reported by the implementer for the owner to reproduce independently. The evidence-only follow-up commit does not alter app, dependency, or test code.

### 2026-12-05 independent audit

**Disposition: changes requested.** Audited the remote `feat/static-workbench` head `5a94b681c0281cb2309c78c4bd326738222e99c0` in an isolated Spica worktree. The main checkout was not switched or modified. Keep the scope open; passing the existing suite is not independent acceptance of every gate. No source changes, merge, push, deployment, or infrastructure work were performed.

| Priority | Gate | Independent evidence | Release criterion |
| --- | --- | --- | --- |
| P2 | F10 | In Chromium on the production build, JMESPath `rows[0]` returns the first sample object, but `rows[0] \|\| rows[1]` reports `Invalid JMESPath selector.` The same expression against ordinary JSON objects succeeds in the pinned engine. `src/tools/query.worker.ts:103` passes null-prototype objects to an engine whose object truthiness check calls `obj.hasOwnProperty` directly. | Keep prototype-key isolation while making ordinary objects usable in logical and filter expressions. Add a production-build regression covering object truthiness. |
| P2 | F09 | XML conversion of JSON `{"message":"a\rb","a\tb":"sample"}` produces well-formed XML, but parsing the exported text in Chromium yields `a\nb` in the element and `a b` in the fallback key attribute. `src/json/tools.ts:74` and `:102` escape markup but emit literal whitespace subject to XML normalization. | Preserve representable characters via context-aware escaping and verify parsed element text and key attributes, not just XML string shape. |
| P2 | F02 | Intercept and hold a successful HTTPS import, confirm it, click Cancel, open Settings, then release the response. The cancelled import opens a new active tab and closes Settings. `src/ui/shell.tsx:439` closes only the dialog; the completion at `:646` still calls `add`. | Cancel the pending request and prevent success/error callbacks from mutating state after the dialog is dismissed. Test a delayed intercepted response. |
| P2 | F06 | For an imported object with 2,001 fields, Column path search finds field 2,000 but shows zero rows with no limit indication for a unique field at position 2,001. `src/views/structured.tsx:83` caps visited nodes and `:101` caps children per branch during search. Table also shows only 24 column headers without indicating truncation; the fields are still reachable by drilling into the row. | Preserve bounded rendering without a silent false negative in path search. Provide an explicit table overflow indicator or a way to reach additional columns, and add a wide-document regression. |
| P2 | E1/F10 test harness | First clean-worktree Chromium run was 19/20: `tests/e2e/workbench.spec.ts:392` tried to write `output/query-watchdog.json` before the unrelated screenshot test created the directory at `:542`. Precreating `output/` made the full suite pass. | Each artifact-producing test must work independently on an empty checkout. Make the directory setup deterministic and rerun the standalone watchdog test and the complete parallel suite without manual preparation. |

**Verified baseline.** Locked install, typecheck, 18/18 unit tests, production build, and `git diff --check origin/main...HEAD` succeeded. With `mkdir -p output`, `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e` passed 20/20 (19 production checks and one development Strict Mode check). Chromium 156.0.8078.108, Node v26.13.1. `npm audit --omit=dev` reported no known production advisories at audit time. The suite exercised both static entry points, the cross-origin iframe, all four baseline query paths, and 1440, 768, 540, 390 and 320 CSS-pixel widths. No Firefox, WebKit or physical mobile test was performed.

**Local evidence (not uploaded).** `output/playwright-results.json`, `output/browser-budget.json`, `output/query-watchdog.json`, `output/screens/`, and `output/audit-visual.png`. Reviewed the local reference snapshot against the built desktop tree and inspected the built query dock and mobile overflow. The layout is recognizably equivalent, not pixel-identical; independent branding, tree gutters and controls differ. Verified 91,123 gzip bytes of cold JS and CSS (89.0 KiB, budget 150 KiB); no worker/WASM on startup. First editor load added 133,538 gzip bytes; first JS query added 263,714 gzip bytes including its worker and WASM. The 1 MiB typing fixture took 36 ms and the watchdog surfaced after 1,846 ms on the passing run.

### 2026-12-05 audit repairs

This repair follows audit commit fc36532. The independent disposition above is preserved; this is implementer evidence for a new candidate, not owner sign-off.

| Gate | Change | Browser or harness evidence |
| --- | --- | --- |
| F10 | Pin JMESPath Community 1.6.0. Keep null-prototype input data and use the engine's own-property lookup and key-count truthiness. | Production logical OR over non-empty/empty objects and truthy-object filters pass. Fields named hasOwnProperty, __proto__, constructor and prototype survive as data; an absent constructor is null. |
| F09 | Escape CR in XML text, and CR, LF and Tab in key attributes as numeric references after escaping markup. | Chromium DOMParser preserved both element text and the fallback key attribute exactly, with no parser error. |
| F02 | Associate an AbortController with the active confirmation dialog and ignore completion callbacks after ownership is lost. | A held successful response aborts on Cancel; it cannot create a tab, close the subsequently opened Settings dialog, or replace its state. |
| F06 | Traverse siblings against the overall 4,000-node search budget rather than silently stopping at 2,000 per branch; disclose incomplete search. Disclose the 24-column preview and retain row drill-down. | Found and selected field 2,001, received an explicit limit message for an out-of-budget path, and reached field 40 through a row. |
| E1/F10 | Create the artifact directory in a per-worker suite hook rather than relying on the screenshot test. | Standalone watchdog and the full parallel suite each started without an output directory and wrote reports without manual setup. |

**Repeatable checks:** fresh archive of staged source tree 450de084794a8163e0070cbc68b4759fb53c4ca2 (before this evidence-only addition); locked install, typecheck, production build, 18 unit tests, standalone watchdog 1/1, and full Playwright Chromium suite 24/24. Node v24.22.3, Chromium 158.0.8127.0. Production npm audit reported 0 known advisories. Cold JS and CSS were 91,631 gzip bytes; no off-origin request in the controlled startup/edit/query test. Firefox, WebKit and physical mobile hardware remain untested. No merge, deployment, or infrastructure changes.

### 2026-12-05 single-format Brotli sharing

The owner chose an 8,000-character fragment and no legacy format. The only accepted fragment is `#s=v1.` plus unpadded Base64URL of a Brotli stream (at most 5,995 compressed bytes). Both entry points load the same static WASM codec on demand. A browser worker compresses at quality 11 and enforces a 128 KiB UTF-8 limit before compression and after bounded decompression. The main page terminates the worker on cancellation or after five seconds. Ordinary page loads do not fetch the codec. The build emits about 563 KiB of gzip-compressed WASM for the first use; actual transfer depends on hosting headers and caching.

Local verification: typecheck and production build passed, 18 unit tests and 26 Chromium tests passed, and npm reported no known production advisories. Tests cover an exact 8,000-character encoded boundary, rejection of old/malformed/oversize fragments, browser and cross-origin reader round trips, and acceptance at exactly 128 KiB with rejection one byte above on both the UTF-8 input and decoded output. Browser-engine and chat-app transport compatibility beyond Chromium were not tested. This change does not deploy the application.

### 2026-12-05 cold query startup repair

On `3c4dea9`, delaying the first QuickJS WASM response by 2,300 ms caused the two-second query watchdog to cancel a valid query before it could run. The worker now prepares exactly the chosen engine under a separate 20-second loading deadline. The caller verifies readiness for the current job and revision, arms the unchanged two-second execution watchdog, and only then authorizes computation. Cancellation and revision changes terminate the worker during either phase; the QuickJS sandbox, internal deadline, memory limit and output bounds stay unchanged. No query engine is fetched by an idle page.

Typecheck, production build, 21 unit tests and all 28 Chromium tests passed, including uncached first downloads for both QuickJS and jq delayed by 2,300 ms. The unit suite checks the independent deadlines and late readiness after cancellation. The separately authorized Seoul cutover still requires public browser, TLS, asset integrity and existing DNS checks; the local checks alone do not prove deployment.

### 2026-12-05 cold share startup repair

The first Seoul candidate could run all four queries on the real Nginx website listener, but an uncached Brotli transfer used up the share worker's five-second computation limit before the codec was ready. Share encoding and decoding now allow up to 20 seconds for the lazy codec to load and initialize. The original five-second operation deadline starts at worker readiness; cancellation, the 128 KiB limits, the 8,000-character link limit and the single Brotli v1 format remain unchanged.

Typecheck, production build, 21 unit tests and 29 Chromium tests passed. The new production-build regression delays the uncached Brotli transfer by 5,300 ms on both link creation and embed reading, then verifies the original JSON is readable. The earlier candidate was rolled back; these local checks are not a Seoul release sign-off.

### 2026-12-06 static HTTP Brotli variants

The production build emits smaller Brotli representations using quality 11 and the maximum standard Brotli window (16 MiB). Vite's original files and cache-busting names are unchanged. Serve a Brotli variant only when the client accepts it, prefer it to gzip when both are accepted, send `Content-Encoding: br` and `Vary: Accept-Encoding`, and retain the original representation for gzip or identity fallback. The hosting layer must prevent direct requests to the internal variants directory. This change neither alters the share-link codec nor adds any runtime dependency.

Typecheck, production build, 22 unit tests, and 29 Chromium tests passed. The build produced 24 smaller variants, reducing their combined size from 3,461,445 to 1,110,451 bytes. The unit test verifies decoded byte equality, omission of non-compressible and out-of-scope files, and cleanup of stale variants.

### 2026-12-08 editor selection, status bar and sharing copy

Keep the active editor selection blue and matching occurrences green in both themes. The active line uses a translucent background so it does not hide CodeMirror's selection layer. Successful document and preference saves no longer override the validation status; storage failures are still displayed in the chosen locale. The short share warning retains readability, non-expiry and non-revocability. The footer dot no longer shares the empty workspace's layout class, which had expanded it from 6 to 32 pixels on desktop and pushed the label out of line.

Verified the selection visually in Chromium in both themes and the footer geometry for empty, valid and invalid documents at desktop and 320-pixel mobile widths. Typecheck, production build, 22 unit tests and 32 Chromium tests passed. No deployment was performed.
