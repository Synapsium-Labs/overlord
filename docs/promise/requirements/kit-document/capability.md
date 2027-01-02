---
format: promise-capability@0.1.0
capability: kit-document
title: Read and replace the kit as one document
id_prefix: KDOC
workspaces:
  - ccd
  - pwa
  - server
  - shared
manual: usage
---
## Purpose

The operator reads the whole kit as one JSON document and replaces it in the console or from a file, through one writer that keeps every kit rule.

## Out of scope

- The Overlord's kit acts, which are wave 27.
- Deleting a stored package or source.
- More than one install per apply.
