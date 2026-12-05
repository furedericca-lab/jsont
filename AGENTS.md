# JSONT Workbench Agent Guide

Read [the active scope](.scopes/jsont-static-workbench/jsont-static-workbench-contract.md) and [.wiki/index.md](.wiki/index.md) before implementing. The scope owns requirements, task state, and evidence; the wiki owns durable decisions and reference observations.

Use React + Vite + strict TypeScript for the browser app. Keep document operations independent of React and load CodeMirror 6 on demand. Do not add SSR or a production JavaScript server.

Implement in the documented sequence, keep evidence for each gate, leave the scope active, and hand the implementation back for review. Write repository documentation in English. Do not copy the reference site's bundled code, branding assets, remote fixtures, or services. Use synthetic fixtures only.

Do not deploy or change Seoul infrastructure, DNS, Hiddify, certificates, or the existing reverse proxy from this repository task. Do not add a backend, account integration, telemetry, or external service without a separate decision. Do not upload screenshots, browser traces, private payloads, or tokens.
