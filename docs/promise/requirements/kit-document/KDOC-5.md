---
format: promise-requirement@0.1.0
id: KDOC-5
capability: kit-document
status: live
---
### Requirement: KDOC-5 - Read a masked line as the stored row it stands for

The server SHALL read a line holding the mask as the one stored row it matches, comparing each field that holds the mask by its masked form and every other field exactly, apart from a source's `trusted`, which an apply may change, and rows one masked form makes alike in the order of the read; SHALL read a masked name in a layer list only as a package the stored layer already holds, and among packages one masked form makes alike only when the list holds as many as the stored layer does; SHALL refuse a line changed in any field but `trusted`, or a name added to a layer, that still holds the mask by name, saying to spell the value in full; and SHALL never write a masked value.

code: `server/src/kit/documentRoutes.ts#registerKitDocumentRoutes`

#### Scenario: OVD-S284 - A masked package name, source name and source location, in documents read from `GET`
- WHEN Each is applied unchanged, with a source distrusted, the masked one included, and with the name or version of a package line that holds the mask changed, the kind or location of a source line that holds it changed, or a masked name added to a layer
- THEN The first is no change, the second applies, and the third is refused, each changed line by name, with nothing written

#### Scenario: OVD-S285 - Two packages of one source whose names one masked form makes alike
- WHEN The document is applied unchanged, with an unrelated source distrusted, and with one of the two lines changed
- THEN Neither line is a duplicate, the first is no change, the second applies, and the third is refused by name with nothing written
