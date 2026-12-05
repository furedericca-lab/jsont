---
title: Static browser workbench with no runtime service
type: decision
status: accepted
scope: jsont-static-workbench
related_scopes:
  - jsont-static-workbench
related_files:
  - README.md
  - .scopes/jsont-static-workbench/jsont-static-workbench-contract.md
tags: [architecture, static-site, privacy, nginx, react, vite, typescript]
decision_date: 2026-12-05
last_checked: 2026-12-05
updated: 2026-12-05T10:04:38Z
---

# Static browser workbench with no runtime service

## Decision

Build an independent static frontend with React, Vite, strict TypeScript and a focused CodeMirror 6 editor. React renders the shell and views in the browser; Vite builds two static entrypoints. The deployed artifact is a directory of files; no SSR, production Node process, database, network query execution, or dependency on the reference service is required. Use browser workers for expensive compute and lazy-load large feature code and WASM. The active scope specifies the measurable cost, feature, and release constraints.

The user chose the same frontend combination used by the Astrolabe client. This supersedes the initial suggestion of a framework-free shell: familiar React patterns are preferable for the shared state across tabs, modes and overlays. Reuse the stack and development conventions, not Astrolabe's domain components, dependencies, infrastructure or routing architecture. Keep document logic framework-independent; CodeMirror remains an imperative editor mounted only when needed. Include React in the measured first-load budget.

## Alternatives

- Reverse proxy or copy deployed bundles: retains third-party outages, tracking/dependency coupling or unclear redistribution rights; rejected.
- Build a framework-free shell: would avoid the React bundle but would require separate UI lifecycle conventions. Superseded by the user's explicit stack choice.
- Reproduce the full Vue/Vuetify/Monaco stack: reachable but more first-load runtime and CSS than this static workbench needs; rejected as the default.
- Use a backend for everything: exceeds the required runtime footprint and unnecessarily transmits JSON; rejected.
- Use a static core plus a separate service for public temporary endpoints or multi-device state: possible, but separate authorization and a threat model are required. A static preview must never advertise a public URL or pretend to authenticate users.

## Consequences

The editor, transforms, structured views, queries, local saves and supported sharing are local. A share link carries the document in its URL fragment; it is not encrypted, access-controlled or equivalent to an opaque expiring ID. Back it up by downloading when links are too large. Public mock GET/POST endpoints and cloud identity/sync are explicit gaps, not hidden substitutions. No deployment is part of the implementation scope.

See [the active scope](../../.scopes/jsont-static-workbench/jsont-static-workbench-contract.md) for the contract and [the field notes](../reference/reference-site-observations.md) for what the public site demonstrated. [Vite's static deployment guidance](https://vite.dev/guide/static-deploy.html) documents the artifact model.
