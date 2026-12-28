---
format: promise-capability@0.1.0
capability: launch-check-diagnosis
title: Explain a failed Overlord start
id_prefix: OLCD
workspaces:
  - pwa
  - server
manual: none - The words are the console's own and add no new operator act.
---
## Purpose

Show which launch check failed, when, and whether it would still fail, without revealing secrets.

## Out of scope

- Clearing holds, the launch profile and its policy, accounts and credentials, and capturing Claude Code builds.
