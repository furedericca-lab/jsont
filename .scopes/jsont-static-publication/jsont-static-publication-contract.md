---
description: Publish a pinned JSONT static build over SSH without reconfiguring the web server.
status: active
---

# Scope Contract: JSONT Static Publication

## Context

The owner requested a release command in this repository, with a portable Python implementation for Windows and Linux. The application scope remains separate; this contract owns operator tooling.

## Findings

Seoul currently serves one static root with precompressed Brotli siblings and gzip fallback. The older PowerShell transactions are pinned to individual artifacts. Seoul already has Python.

## Outcome

An operator can package a Git revision, preflight the saved destination, publish and verify over public HTTPS, or roll back an identified transaction.

## Goals / Non-goals

Add a manually invoked release command, not deployment on push. Preserve third-party notices, Brotli, gzip, and old cached HTML asset URLs. No change to Nginx configuration, certificates, DoH, Xray, or firewall.

## Target Files / Modules

- `scripts/deploy_seoul.py`: build and transport coordinator.
- `scripts/static_publish.py`: portable target-side file transaction.
- `tests/deploy/` and `README.md`: regression checks and operator commands.

## Constraints and Boundaries

Use existing saved SSH trust, a dedicated web root and separate transaction storage on the same filesystem. Do not delete old fingerprinted assets during a cutover. Only known HTML entrypoints and legal files are mutable. Changes to the active host require explicit invocation; the implementation task is not a production cutover.

## Decision Summary

Stage and validate a checksum-addressed archive. Add fingerprinted assets before atomically replacing individual stable files. The two independent HTML documents need not switch in the same filesystem operation: both revisions can load their assets at every step. Verify the exact public homepage and embed hashes; verify the configured Brotli/gzip boundary separately.

## Verification Surface

Exercise bundle corruption, asset collisions, rollback and drift locally. Build a pinned release with lockfile dependencies. Run read-only target preflight against the actual Seoul root.

## Escalation Triggers

Stop on unexpected web root, unknown remote write outcome, mutable-file hash drift, or a locked transaction. Inspect before retrying.

## Rollback

Restore the backed-up mutable files for the active transaction. Leave added fingerprinted assets available for any already loaded client.

## Open Questions

A real production publication is a separate acceptance step. Old asset retention can be addressed separately once a cache lifetime and release policy are chosen.

## Execution Log / Evidence

- The existing Windows site root, Brotli layout and Python availability were inspected read-only.
- A clean lockfile build of `634916ef607a04c46896055310f15466a395e17c` produced a 56-file ZIP (29 originals and 27 Brotli variants), matching the verified Seoul release baseline byte for byte.
- The Seoul read-only preflight matched both on-disk entrypoints to public TLS responses. A read-only SFTP download verified path mapping and the homepage hash. Public Brotli preference, gzip fallback and the internal-variant 404 also passed.
- Regression tests cover publication, rollback, interrupted replacement, immutable asset collisions, bad checksums, invalid archive paths, path redirection and drift.
- No production publication, commit or push was performed as part of this implementation.

### 2026-12-15 — Local release size check

- Holding the 56 files and manifest from the `f062995` baseline constant, replacing ZIP storage with level-9 DEFLATE for the manifest and originals reduced the archive from 4,654,117 to 2,525,244 bytes (45.74%). The Brotli variants were stored as-is. Both packages passed the existing validator and yielded identical file maps, including the notices. This saving applies to the operator's upload only.
- The isolated editor and query-loader build produced 50 release files: 4,611,512 bytes in a stored ZIP or 2,505,824 bytes with the same optimization. These comparisons used a fixed commit field for sizing, not a release revision. All nine publisher tests passed locally, including extraction and application in a temporary directory. No live host was contacted or changed.


### Ferron-HA publication profile

Seoul now uses both production and mesh Ferron-HA listeners pointing to the same
web root. Validate both root declarations, reject mutable-file sidecars, and
keep journal/rollback outside the web root. Install original files only;
Ferron negotiates response compression. Do not replace the Ferron service,
touch certificate or DoH settings, or publish additional legacy variants.
Check both public entrypoint hashes and negotiated asset bytes; new variant
paths must return 404. Retain old fingerprinted assets and legacy bytes.


The 2026-12-17 Seoul deployment used a staged Ferron release after in-place
updates failed validation and rolled back. Both Windows listeners switched to
the independently verified `ccfcf06` release with about 3.3 seconds of service
transition. The former site root is retained as the previous slot. Both
public entrypoint hashes matched after targeted EdgeOne cache invalidation,
and Brotli, gzip and anonymous DoH denial passed. Authenticated DoH and XHTTP
were not retested. No changes were made to TLS material or DNS.
