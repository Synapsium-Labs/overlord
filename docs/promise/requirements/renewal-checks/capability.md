---
format: promise-capability@0.1.0
capability: renewal-checks
title: Fair renewal checks
id_prefix: RNCK
workspaces:
  - pwa
  - server
  - shared
manual: none - Turning renewal on stays the existing act of the operator, after release.
---
## Purpose

Check a renewed session only on what it was shown, report an unmeasured check as unmeasured, and let live renewal start with one named session.

## Out of scope

- Turning renewal on, renewing or restarting a live session, and clearing safeguards, account holds or past failures.
