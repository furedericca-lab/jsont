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
tags: [architecture, static-site, privacy, nginx, vite]
decision_date: 2026-12-05
last_checked: 2026-12-05
updated: 2026-12-05T09:48:00Z
---

# Static browser workbench with no runtime service

## Decision

Build an independent static frontend with Vite, strict TypeScript, native DOM/CSS, and a focused CodeMirror 6 editor. The deployed artifact is a directory of files. There is no production Node process, database, network query execution, or dependency on the reference service. Use browser workers for expensive compute and lazy-load large feature code and WASM. The active scope specifies the measurable cost, feature, and release constraints.

Vite and TypeScript are already familiar in the Spica workspace (Astrolabe client, FitnessDog, and qq-bulk-sender); reuse the build/test conventions, not the full React runtime. This workbench has one shell, one document state model, and a small set of overlays. Reconsider the absence of a UI framework only if implementation evidence shows it meaningfully reduces maintenance without missing the performance budget.

## Alternatives

- Reverse proxy or copy deployed bundles: retains third-party outages, tracking/dependency coupling or unclear redistribution rights; rejected.
- Reproduce the full Vue/Vuetify/Monaco stack: reachable but more first-load runtime and CSS than this static workbench needs; rejected as the default.
- Use a backend for everything: exceeds the required runtime footprint and unnecessarily transmits JSON; rejected.
- Use a static core plus a separate service for public temporary endpoints or multi-device state: possible, but separate authorization and a threat model are required. A static preview must never advertise a public URL or pretend to authenticate users.

## Consequences

The editor, transforms, structured views, queries, local saves and supported sharing are local. A share link carries the document in its URL fragment; it is not encrypted, access-controlled or equivalent to an opaque expiring ID. Back it up by downloading when links are too large. Public mock GET/POST endpoints and cloud identity/sync are explicit gaps, not hidden substitutions. No deployment is part of the implementation scope.

See [the active scope](../../.scopes/jsont-static-workbench/jsont-static-workbench-contract.md) for the contract and [the field notes](../reference/reference-site-observations.md) for what the public site demonstrated. [Vite's static deployment guidance](https://vite.dev/guide/static-deploy.html) documents the artifact model.
