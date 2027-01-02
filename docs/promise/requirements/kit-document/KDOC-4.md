---
format: promise-requirement@0.1.0
id: KDOC-4
capability: kit-document
status: live
---
### Requirement: KDOC-4 - Refuse a kit document whole, naming each line

The server SHALL refuse a kit document in the order of the caller, the shape, the store, staleness, the plan, the moved preview and the step-up, writing nothing; SHALL name every line the plan refuses with its own word, a changed layer's being the layer door's; SHALL keep a layer the document leaves alone, showing it with the word a rule would refuse it by and never blocking another edit; and SHALL log no part of a document.

code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`

#### Scenario: OVD-S283 - Documents each breaking one rule, and an unedited document over a kept layer a rule would refuse
- WHEN Each is previewed and applied
- THEN Each is refused whole with its own word and its line named, and nothing is written; the unedited one plans as no change with the layer shown as kept
