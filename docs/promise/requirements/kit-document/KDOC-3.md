---
format: promise-requirement@0.1.0
id: KDOC-3
capability: kit-document
status: live
---
### Requirement: KDOC-3 - Preview the kit document and apply it whole

The server SHALL preview an edited kit document as one line per change in plain words, writing nothing, and SHALL answer the preview while sign-in is dark and, with sign-in armed, to a console session or the box token only. `PUT /api/kit/document` SHALL be the only door that applies the document, for a console session only; SHALL write every layer and trust change in one transaction with one `layer` or `trust` event each and no other event, and nothing for an unedited document; SHALL ask the step-up once, before anything is written, only when a layer gains a name or a source becomes trusted; and SHALL refuse `store-moved` with the current digest, also when the store moves before its transaction begins, and `plan-moved` with the new preview. The console SHALL show the preview, take one confirm of exactly what was previewed, and keep the operator's own text when it offers the current kit.

code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`, `server/src/kit/kitStore.ts#applyKitDocument`, `pwa/src/kit/KitDocumentPanel.tsx#KitDocumentPanel`

#### Scenario: OVD-S280 - A document from `GET` that removes a name from a layer and distrusts a source
- WHEN The operator previews and confirms it
- THEN The preview shows both, no step-up is asked, both are written in one transaction with one `layer` and one `trust` event and no other, and the answer carries the new digest

#### Scenario: OVD-S281 - A document that adds a stored package to a layer and trusts a source
- WHEN The operator confirms it
- THEN The account gate asks the step-up once for the whole document before anything is written

#### Scenario: OVD-S282 - A document whose store, or whose preview's live facts, have moved since
- WHEN The operator confirms it
- THEN It is refused `store-moved` with the current digest or `plan-moved` with the new preview, and nothing is written, also when the store moves before the writer's transaction begins
