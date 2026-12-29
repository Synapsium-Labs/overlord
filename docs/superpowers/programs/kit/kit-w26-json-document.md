# Kit wave 26, slice 1: the kit read as one JSON document

**Task note** · 2026-12-29 · Run 6713 · Plan: `docs/superpowers/plans/2026-12-25-kit-json-document.md` (Task 1, slice
`kit-document-read`) · Spec: `docs/superpowers/specs/2026-12-25-kit-json-document-design.md` (§2, §4, §7)

## In short

The whole kit now reads as one JSON document: in the console (**Edit as JSON** on the Kit page, read only, with **Copy**), over
`GET /api/kit/document` with a session or the box token, and in a terminal as `overlord kit show`. Nothing writes a kit from a
document yet: preview, apply, install lines and the terminal's `kit apply` are slices 2 to 4.

**State:** the implementation pull request, a draft, refs #5211. The seven cases its tests pull request (#5901) pinned as strict
expected failures pass, with only their `.fails` markers removed.

## 1. What was built

| What | Where |
|---|---|
| The document's shape, its nine refusal words and `readKitDocument`, the one reader of its text on every side | `shared/kitDocument.ts` |
| The composer and the store digest, taken over the unmasked values | `server/src/kit/kitDocument.ts` |
| The door, a dual-credential read in the `GET /api/settings` shape, masked by the one answer hook | `server/src/kit/documentRoutes.ts`, `server/src/server.ts`, `server/src/auth/gate.ts` |
| Edit as JSON: read when opened, never polled; the answer goes through `readKitDocument` before it is shown | `pwa/src/kit/KitDocumentPanel.tsx`, `kitDocumentWords.ts`, `pwa/src/lib/api.ts` |
| `kit show` under both command names, and the client's `kit.show` row | `ccd/ccrc`, `ccd/ccrc-api` |
| The kit page of the manual and the usage page | `docs/manual/README.md`, `docs/promise/usage/kit-document/read.md` |

Beyond Task 1's file list: `pwa/src/kit/KitScreen.tsx` mounts the panel, and `pwa/src/kit/kit.css` keeps the document's scroll
inside its own box, so a 360 px phone never scrolls sideways.

## 2. Choices the spec left open, as ruled for this slice

- An absent required key is `missing-field` at its own path, at any level; a value of the wrong type is `bad-document` there.
- `version` is the exception: any value that is there and is not the number 1 is `document-version`, whatever its type, and
  nothing else of that document is judged.
- On a package line with an `install` object, `source` and `version` are `unknown-field`.
- "Holds the mask" is true for either of the masker's two notices, asked by `hasSecretMaskNotice` alone. A masked field of an
  install object is passed over, and its other fields are still judged by `readKitInstallSource`. Layer keys are never masked,
  so a key is always judged.
- `kit show` judges the answer, not the client's exit status, which is 0 for any answer. An older server is recognised by its
  answer to a door it lacks: `not-found`; the web framework's own 404 where no console bundle is served; or, with sign-in armed,
  the gate's 401, which carries no `detail`, while this door's own 401 carries one.

The programme's deviations for this wave are D-10020 to D-10024, defined in the plan. This slice adds none.

## 3. Proof against the real code

Each mutant below is one replacement in the shipped code, run against the suites and turned red by a named case.

| Group | Mutants | Killed |
|---|---|---|
| The reader: size, version, missing, unknown, types, lines, layers, masks, installs, duplicates | 20 | 20 |
| The composer and digest, the door, the mask, `kit show` | 18 | 18 |
| The panel and its reading of the answer, the gate row, the client row, the censuses | 15 | 15 |

## 4. Known limits

- A key given twice in the document's text is read as its last value, which is what the language's own JSON parser does. The
  read never writes such a text; slice 2's preview shows what a pasted one would change.
- A server older than this one shows the button until it is pressed, then says it is older: the page asks nothing before.

## 5. Owed elsewhere

- The closed client census (`server/test/ccrc-api-closed.test.ts`) is a rules file: its `kit.show` row lands in a pull request
  of its own, before this one.
- The rules file's census sentence for the new door lands in a pull request of its own, after this one. Until then the census
  accepts the paragraph with or without the document's door, and with no other name missing or extra.
