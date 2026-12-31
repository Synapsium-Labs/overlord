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
| The document's shape, its nine refusal words and its one reader: `judgeKitDocument` for a parsed document, and `readKitDocument`, which limits a given text's size and then asks it | `shared/kitDocument.ts` |
| The composer and the store digest, taken over the unmasked values | `server/src/kit/kitDocument.ts` |
| The door, a dual-credential read in the `GET /api/settings` shape, masked by the one answer hook | `server/src/kit/documentRoutes.ts`, `server/src/server.ts`, `server/src/auth/gate.ts` |
| Edit as JSON: read when opened, never polled; the answer goes through `judgeKitDocument` before it is shown | `pwa/src/kit/KitDocumentPanel.tsx`, `kitDocumentWords.ts`, `pwa/src/lib/api.ts` |
| `kit show` under both command names, and the client's `kit.show` row | `ccd/ccrc`, `ccd/ccrc-api` |
| The kit page of the manual and the usage page | `docs/manual/README.md`, `docs/promise/usage/kit-document/read.md` |

Beyond Task 1's file list: `pwa/src/kit/KitScreen.tsx` mounts the panel, and `pwa/src/kit/kit.css` keeps the document's scroll
inside its own box, so a 360 px phone never scrolls sideways. `server/src/accounts/shapes.ts#walkStrings`, the walk every masked
answer goes through, now keeps a key named `__proto__`: before, such a project's layer was missing from the answer.

## 2. Choices the spec left open, as ruled for this slice

- An absent required key is `missing-field` at its own path, at any level; a value of the wrong type is `bad-document` there.
- `version` is the exception: any value that is there and is not the number 1 is `document-version`, whatever its type, and
  nothing else of that document is judged.
- On a package line with an `install` object, `source` and `version` are `unknown-field`.
- "Holds the mask" is true for either of the masker's two notices, asked by `hasSecretMaskNotice` alone. A masked field of an
  install object is passed over, and its other fields are still judged by `readKitInstallSource`. Layer keys are never masked,
  so a key is always judged.
- The 256 KiB limit is for a text a person gives, never for the server's own answer: the door, `kit show` and the console give
  the whole kit whatever its size (review 6718).
- `kit show` judges the answer, not the client's exit status, which is 0 for any answer. An older server is recognised by its
  answer to a door it lacks: `not-found`; the web framework's own 404 where no console bundle is served; or, with sign-in armed,
  the gate's 401, which carries no `detail`, while this door's own 401 carries one.

The programme's deviations for this wave are D-10020 to D-10024, defined in the plan. This slice adds none.

## 3. Proof against the real code

Each line below is one mutant: a change to the shipped code, or to the lists it is checked against, run alone, and the first case
that turned red. All 88 were killed: 53 from the first round, 31 (marked **R**) for the repairs of review 6718, and 4 (marked
**M**) for the census row this branch joined with main's. The test files are in `server/test/` and `pwa/test/`.

**The reader** (`shared/kitDocument.ts`), by `kit-document-reader`, the two marked *pinned* by `kit-document-read`:

| Mutant | First red case |
|---|---|
| the size counted in characters | counts bytes, not characters |
| the size off by one | counts bytes, not characters |
| **R** no size limit on a given text | counts bytes, not characters |
| `version` judged only when it is a number | a version of the text "1" is document-version |
| an absent `version` read as another version | version absent is missing-field there |
| missing keys not named | version absent is missing-field there |
| only the first missing key named | names every absent key of a line, not only the first |
| unknown keys accepted | a line with an install object takes no source and no version |
| an install line may carry `source` and `version` | a line with an install object takes no source and no version |
| types not judged | a source name that is no text is bad-document there |
| a line that is no object skipped | a source line that is text is bad-document there |
| a layer scope that is no object skipped | role layers that are a list is bad-document there |
| a list counts as an object | a package line that is a list is bad-document there |
| layer entries not judged | a project named as a member of every object is a key like any other, its list read |
| masked names count as duplicates | two lines whose names hold the masker's second notice are two names |
| a masked install field judged as it is | two lines whose names hold the masker's second notice are two names |
| **R** a masked `manifest` judged as it is | an install object whose manifest is masked is accepted |
| **R** a masked `plugin` judged as it is | an install object whose plugin is masked is accepted |
| **R** a masked `repo` judged as it is | an install object whose repository is masked is accepted |
| **R** a masked `path` judged as it is | an install object whose path is masked is accepted |
| any install object with a mask accepted | a malformed install object is refused: a masked ref beside a bad repository |
| the install object not judged | a malformed install object is refused: no object |
| a masked role key excused | a layer key is never masked by the read, so it is judged as any key |
| duplicates accepted (*pinned*) | reads a document whole, and refuses each malformed one |
| a layer that is no list accepted (*pinned*) | reads a document whole, and refuses each malformed one |

**The composer, the digest, the door and the mask** (`server/src/kit/`, `server.ts`, `accounts/shapes.ts`), by `kit-document-doors`:

| Mutant | First red case |
|---|---|
| the digest ignores sources | two stores that differ only under the mask print alike and differ in digest |
| the read not masked | two stores that differ only under the mask print alike and differ in digest |
| the digest keeps a layer's order | the digest of a document as read is its own storeDigest, whatever order a layer lists |
| a `__proto__` layer lost by the composer | a project named as a member of every object keeps its layer |
| **R** a `__proto__` layer lost by the masker | a project named as a member of every object is in the answer's own text, past the mask |
| a scope with no layer dropped | an empty store is a whole document, with both scopes and no layer |
| **R** sources in the store's order | every list is in name order, and a layer names a package once |
| **R** packages in the store's order | every list is in name order, and a layer names a package once |
| **R** a layer in the store's order | every list is in name order, and a layer names a package once |
| **R** a layer keeps a repeated name | every list is in name order, and a layer names a package once |
| the credential not asked | armed, a caller with neither credential is refused by the door itself |
| the box token refused | armed, a caller with neither credential is refused by the door itself |
| an empty kit for no store | a server with no store refuses store-unavailable, never an empty kit |
| the answer may be cached | answers while sign-in is dark, and is never cached |
| the document logged | logs no part of the document, read or refused |
| **R** the door refuses a large kit | a kit over the limit of a given text is answered whole |

**The terminal** (`ccd/ccrc`), by `kit-show`:

| Mutant | First red case |
|---|---|
| a refused read exits 0 | the store cannot be read |
| any answer printed | the store cannot be read |
| a refusal that carries a document printed | a refusal carries a document all the same |
| an older server, sign-in dark, not known | an older server, sign-in dark |
| an older server with no console bundle not known | an older server with no console bundle |
| an older server, sign-in armed, not known | an older server, sign-in armed |
| a refused box token read as an older server | the box token is refused |
| control bytes reach the terminal | a refusal's text reaches the terminal with no control byte |
| **R** a large kit refused | prints a kit over the limit of a given text whole |

**The console** (`pwa/src/kit/`, `pwa/src/lib/api.ts`), by `kit-document-panel`:

| Mutant | First red case |
|---|---|
| the read asked before the panel is opened | asks for nothing until it is opened |
| an older server keeps its buttons | a server from before the document is said to be older, with no button left |
| an older read lands over a newer one | opened again while the first read is out, it shows the newer read |
| **R** the old document stays while a read is out | a second read that is still out shows that it is reading |
| a refused copy said to be copied | a browser that refuses the copy, or has no clipboard, is said |
| the last copy's word kept | a browser that refuses the copy, or has no clipboard, is said |
| **R** a copy that lands late is said | a copy that lands after a newer read was asked for says nothing |
| the answer not judged | the limit is a given text's, never the server's own answer's |
| **R** the size limit on the server's answer | an answer over the limit of a given text is shown and copied whole |
| `ok` not asked | a 200 with not ok is unreadable |
| the raw refusal word shown | a read that failed (refused) is said |
| **R** opening takes no focus | opening holds the focus on the message, then gives it to the document |
| **R** the message cannot take the focus | opening holds the focus on the message, then gives it to the document |
| **R** the message never gets the focus | opening holds the focus on the message, then gives it to the document |
| **R** the document cannot take the focus | opening holds the focus on the message, then gives it to the document |
| **R** the document never gets the focus | opening holds the focus on the message, then gives it to the document |
| **R** a landing never moves the focus | opening holds the focus on the message, then gives it to the document |
| **R** the live region is replaced when the document comes | opening holds the focus on the message, then gives it to the document |
| **R** a landing always takes the focus | the first read that lands after the person moved on leaves the focus where it is |
| **R** Read again disabled while a read is out | Read again keeps the focus and stays pressable while its read is out |
| **R** a landing takes the focus from Read again | Read again keeps the focus and stays pressable while its read is out |
| **R** a read again that empties the panel drops the focus | a read again asked for without focusing its button never drops the focus |
| **R** Close drops the focus | Close gives the focus back to Edit as JSON |
| **R** the panel takes the focus as it is drawn | Close gives the focus back, and the panel takes none before it is opened |
| **R** the arrival is not said | the arrival is said in the live region that was already there |
| **R** the console asks another door | the console asks for the document at its own door |
| **R** the page does not mount the panel | the Kit page holds Edit as JSON as a section of its own |

**The hand-kept lists** (the gate, the client, the rules file's paragraph):

| Mutant | First red case |
|---|---|
| no gate row | `auth-gate`: every EXEMPT entry names a route this server really registers |
| the document's door gone from its file | `auth-gate`: every EXEMPT entry names a route this server really registers |
| a second door in the file | `auth-gate`: found all thirteen files, and exactly the route count |
| no client row | `ccrc-api`: kit,show -> GET /api/kit/document |
| another kit door missing from the rules file | `box-token-census`: the box-token bullet names every Kit door |
| an extra kit door in the rules file | `box-token-census`: the box-token bullet names every Kit door |
| an extra document door in the rules file | `box-token-census`: the box-token bullet names every Kit door |
| **M** the document's door named twice in the rules file | `box-token-census`: the box-token bullet names every Kit door |
| **M** the document's door not owed, and not named | `box-token-census`: the box-token bullet names every Kit door |
| **M** another kit door owed | `box-token-census`: the owed row holds the three staging doors and the document's read alone |
| **M** the door named, and its file left out of the comparison | `box-token-census`: the box-token bullet names every Kit door |

These eleven were run on the branch after it took main with #5913 and #5976. The other 77 were run before that.

In a real Chromium at 360 and 1440 px, by keyboard: the focus went from **Edit as JSON** to the message, to the document when it
came, and back on **Close**; **Read the document again** kept it; a person who had clicked elsewhere kept theirs; and a kit of
3,000 packages was shown whole with no sideways scroll. That probe is not a committed test.

The panel has no cleanup for when it goes away: React ignores a read that lands after that, so no test could turn red without one.

## 4. Known limits

- A key given twice in the document's text is read as its last value, which is what the language's own JSON parser does. The
  read never writes such a text; slice 2's preview shows what a pasted one would change.
- A server older than this one shows the button until it is pressed, then says it is older: the page asks nothing before.

## 5. Owed elsewhere

- The rules file's census sentence for the new door lands in a pull request of its own, after this one. Until then the door is a
  row of `KIT_PARAGRAPH_OWED` in `server/test/box-token-census.test.ts`, beside the three staging doors of wave 23 (#5976): the
  census accepts the paragraph with or without it, and with no other name missing or extra. The row's entry goes once the
  sentence stands.

The closed client census (`server/test/ccrc-api-closed.test.ts`) is a rules file too. It learned to expect the `kit.show` row in a
pull request of its own, #5913, which landed before this one.
