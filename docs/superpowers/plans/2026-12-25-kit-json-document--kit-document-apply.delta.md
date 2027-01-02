```promise-delta
item: none
cause: delivery
summary: Preview an edited kit document and apply it whole through one writer.

capability: kit-document
### Requirements to add
- TBD-kit-apply - Preview the kit document and apply it whole
  Body: The server SHALL preview an edited kit document as one line per change in plain words, writing nothing, and SHALL answer the preview while sign-in is dark and, with sign-in armed, to a console session or the box token only. `PUT /api/kit/document` SHALL be the only door that applies the document, for a console session only; SHALL write every layer and trust change in one transaction with one `layer` or `trust` event each and no other event, and nothing for an unedited document; SHALL ask the step-up once, before anything is written, only when a layer gains a name or a source becomes trusted; and SHALL refuse `store-moved` with the current digest, also when the store moves before its transaction begins, and `plan-moved` with the new preview. The console SHALL show the preview, take one confirm of exactly what was previewed, and keep the operator's own text when it offers the current kit.
  code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`, `server/src/kit/kitStore.ts#applyKitDocument`, `pwa/src/kit/KitDocumentPanel.tsx#KitDocumentPanel`
  Scenario: TBD-narrow - A document from `GET` that removes a name from a layer and distrusts a source
    - WHEN The operator previews and confirms it
    - THEN The preview shows both, no step-up is asked, both are written in one transaction with one `layer` and one `trust` event and no other, and the answer carries the new digest
  Scenario: TBD-widen - A document that adds a stored package to a layer and trusts a source
    - WHEN The operator confirms it
    - THEN The account gate asks the step-up once for the whole document before anything is written
  Scenario: TBD-stale - A document whose store, or whose preview's live facts, have moved since
    - WHEN The operator confirms it
    - THEN It is refused `store-moved` with the current digest or `plan-moved` with the new preview, and nothing is written, also when the store moves before the writer's transaction begins
- TBD-kit-refuse - Refuse a kit document whole, naming each line
  Body: The server SHALL refuse a kit document in the order of the caller, the shape, the store, staleness, the plan, the moved preview and the step-up, writing nothing; SHALL name every line the plan refuses with its own word, a changed layer's being the layer door's; SHALL keep a layer the document leaves alone, showing it with the word a rule would refuse it by and never blocking another edit; and SHALL log no part of a document.
  code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`
  Scenario: TBD-refusals - Documents each breaking one rule, and an unedited document over a kept layer a rule would refuse
    - WHEN Each is previewed and applied
    - THEN Each is refused whole with its own word and its line named, and nothing is written; the unedited one plans as no change with the layer shown as kept
- TBD-kit-masked - Read a masked line as the stored row it stands for
  Body: The server SHALL read a line holding the mask as the one stored row it matches, comparing each field that holds the mask by its masked form and every other field exactly, apart from a source's `trusted`, which an apply may change, and rows one masked form makes alike in the order of the read; SHALL read a masked name in a layer list only as a package the stored layer already holds, and among packages one masked form makes alike only when the list holds as many as the stored layer does; SHALL refuse a line changed in any field but `trusted`, or a name added to a layer, that still holds the mask by name, saying to spell the value in full; and SHALL never write a masked value.
  code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`
  Scenario: TBD-masked - A masked package name, source name and source location, in documents read from `GET`
    - WHEN Each is applied unchanged, with a source distrusted, the masked one included, and with the name or version of a package line that holds the mask changed, the kind or location of a source line that holds it changed, or a masked name added to a layer
    - THEN The first is no change, the second applies, and the third is refused, each changed line by name, with nothing written
  Scenario: TBD-masked-twins - Two packages of one source whose names one masked form makes alike
    - WHEN The document is applied unchanged, with an unrelated source distrusted, and with one of the two lines changed
    - THEN Neither line is a duplicate, the first is no change, the second applies, and the third is refused by name with nothing written
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- update: docs/promise/usage/kit-document/read.md
```
