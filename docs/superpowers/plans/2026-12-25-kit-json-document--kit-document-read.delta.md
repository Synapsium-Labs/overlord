```promise-delta
item: none
cause: delivery
summary: Read the whole kit as one JSON document, in the console, with the box token or from a terminal.

capability: kit-document
title: Read and replace the kit as one document
id prefix: KDOC
workspaces: server, pwa, shared, ccd
purpose: The operator reads the whole kit as one JSON document and replaces it in the console or from a file, through one writer that keeps every kit rule.
out of scope:
 - The Overlord's kit acts, which are wave 27.
 - Deleting a stored package or source.
 - More than one install per apply.
### Requirements to add
- TBD-kit-read - Read the whole kit as one document
  Body: The server SHALL answer the whole kit store to a console session or the box token as one JSON document of version 1, with every stored source, package and layer, names and versions only, every package by its stored name, and a digest that ignores layer order and moves on every store fact; SHALL mask its string values and never its keys; and SHALL refuse `store-unreadable`, never answering a smaller document, when a stored row no longer parses. One reader SHALL refuse every text that is not a whole document of version 1, naming the path and the word, and SHALL refuse no field for holding the mask.
  code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`, `server/src/kit/kitDocument.ts#composeKitDocument`, `shared/kitDocument.ts#readKitDocument`
  Scenario: TBD-read - A seeded kit store with sources, packages and role and project layers
    - WHEN The console or a box-token caller reads `GET /api/kit/document`
    - THEN The answer is version 1 with every source, package and layer, names and versions only, every package by its stored name, and a digest that ignores layer order
  Scenario: TBD-unreadable - A stored kit row that no longer parses
    - WHEN The document is read
    - THEN The read answers `store-unreadable` and never a smaller document
- TBD-kit-show - Print the kit document in a terminal
  Body: `overlord kit show` SHALL print the same document the console reads, SHALL write nothing, and SHALL be open inside a session.
  code: `ccd/ccrc#cmd_kit`, `ccd/ccrc-api`
  Scenario: TBD-show - The same store, and a session in a fixture home
    - WHEN It runs `overlord kit show`
    - THEN The same document is printed and nothing is written; the verb is open inside a session
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- add: docs/promise/usage/kit-document/read.md
```
