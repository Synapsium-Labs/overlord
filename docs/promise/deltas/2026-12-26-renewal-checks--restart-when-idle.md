---
format: promise-change@0.11.0
cause: delivery
spec: docs/superpowers/specs/2026-12-26-renewal-checks-design.md
slice: restart-when-idle
added: [RNCK-6, RNCK-7]
modified: []
retired: []
docs: []
---
A restart refused because the session is busy, usually in a reply, waits until it is next idle, for at most 10 minutes, and nothing is lost.
