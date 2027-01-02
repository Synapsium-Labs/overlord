---
format: promise-requirement@0.1.0
id: KDOC-1
capability: kit-document
status: live
---
### Requirement: KDOC-1 - Read the whole kit as one document

The server SHALL answer the whole kit store to a console session or the box token as one JSON document of version 1, with every stored source, package and layer, names and versions only, every package by its stored name, and a digest that ignores layer order and moves on every store fact; SHALL mask its string values and never its keys; and SHALL refuse `store-unreadable`, never answering a smaller document, when a stored row no longer parses. One reader SHALL refuse every text that is not a whole document of version 1, naming the path and the word, and SHALL refuse no field for holding the mask.

code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`, `server/src/kit/kitDocument.ts#composeKitDocument`, `shared/kitDocument.ts#readKitDocument`

#### Scenario: OVD-S229 - A seeded kit store with sources, packages and role and project layers
- WHEN The console or a box-token caller reads `GET /api/kit/document`
- THEN The answer is version 1 with every source, package and layer, names and versions only, every package by its stored name, and a digest that ignores layer order

#### Scenario: OVD-S230 - A stored kit row that no longer parses
- WHEN The document is read
- THEN The read answers `store-unreadable` and never a smaller document
