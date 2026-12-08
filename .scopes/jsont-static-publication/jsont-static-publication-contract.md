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
