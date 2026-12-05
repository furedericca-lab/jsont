---
title: JSONT public reference walkthrough
type: reference
status: current
scope: jsont-static-workbench
related_scopes:
  - jsont-static-workbench
related_files:
  - .scopes/jsont-static-workbench/jsont-static-workbench-contract.md
tags: [reference, json, ui, parity, browser]
last_checked: 2026-12-05
updated: 2026-12-05T09:48:00Z
---

# JSONT public reference walkthrough

## Method and confidence

Observed [the live reference](https://www.jsont.run/) in Chromium using a fresh Chinese-locale browser at 1440×900 and 390×844. Used a synthetic nested object, browser clipboard, and the public UI only; did not sign in or publish a document, create a temporary hosted endpoint, or rely on its private APIs. Controls and menu labels describe the observed product; no source distribution or account-level parity is implied.

Local comparison screenshots, when present on Spica, are in the ignored `output/reference/2026-12-05/` directory. They are intentionally absent from Git. A different machine can rerun the public observation with the synthetic fixture defined in the scope. These captures are baseline references, not acceptance results for an implementation.

## Stable visual grammar

- Full-height, white, mostly unframed work surface with approximately a 46 px header, 48 px mode rail, and 34 px status footer at the reference desktop viewport.
- Header: small independent mark location, tab picker, file actions on the left; auxiliary tools and overflow on the right. Footer: file/query on the left, settings/help on the right, ancillary state beside them. In the empty view the neutral mark and short caption center inside the editing pane, not the whole window.
- After paste, the default tree shows a path/header strip, line numbers, colored tokens, and disclosure controls. The text view has a four-space display in the sampled document. The split view had a structured path navigator plus a text editor; the table view presented structured values, expansion and density controls. These are distinct modes, not four skins for one text box.
- At 390 px the upstream header clipped actions; this is a recorded defect, not a behavior to reproduce. Preserve the feel and move actions into an accessible overflow on mobile.

## Feature inventory

| Surface | Observed | Limits of the observation |
| --- | --- | --- |
| Tabs and input | Tab chooser; new blank tab; upload/drag-and-drop invite; sample selectors; request entry; empty editor accepts paste. | Remote sample providers and every manual request field were not verified. |
| File actions | Save opens a local-file surface; download, clear, copy, copy-minified, copy-escaped are present. | Storage implementation, retention, and cross-device behavior were not inspected. |
| Views | Tree, code, column/split, table; tree controls for read-only state, expand and collapse; table density/zoom controls. | Implementations and complete editing semantics were not inspected. |
| Query | Query panel offers JS Function, JMESPath, JSONPath, and JQ Cmd. | No proprietary syntax or server contract was assumed. |
| Utilities | Overflow exposes conversion, JSON Schema validation, a second JSON input for diff, formatting and embed. The observed conversion options were JS Object, JSON5, JSON Schema, Query String, TypeScript, Postman Bulk, XML and YAML. Diagram exposes image download and copy. | See the scope for the required supported release matrix and claims. |
| Sharing, interface, identity | Share action; temporary mock interface advertises GET/POST and a 24-hour lifetime; login/registration surface exists. | Remote actions were not submitted. The static build will label replacements and omissions; it does not use the reference's account or API. |
| Settings | Dark mode, small/medium/large, Chinese/English; help and feedback entry. | Upstream persistence was not inspected. |

The reference document loads scripts/styles from an external object store and attempts analytics. Those dependencies are not part of visual or behavioral parity. The local implementation must own every runtime asset and must not copy the upstream branding, logo, demos, analytics, or bundled application code.

The public embed help documented presentation controls for view, language and theme, plus query-string JSON or a cloud record ID. Preserve the practical reader experience but follow the separate local fragment/data contract in the scope. Public query payloads would be sent to an ordinary static server and may enter its logs.
