# Desktop polish wave 249: attachment hardening follow-ups (`attach-hardening-follow-ups`)

Completion plan Task 6p, run 6073. Review 6021 of Task 6m (#4994) accepted that wave's head and left five minor findings.
The four-file boundary was already open before that wave. This wave pins each of them. No limit value, serve-table row,
header or disposition decision changes, and no product code changes. The one product-file edit is a comment. Each claim
below is labelled **measured** (a command was run and its result seen) or **sourced** (read from the code).

## What changed

- **Sourced.** The one-limit guard. `server/test/clip-hardening.test.ts`'s case "the upload and prompt routes compare
  against the shared limits, never a number of their own" still reads `server/src/server.ts` through the parse census
  and its syntax tree, never through a literal read. Within the two handler spans it now flags three things:
  - a number other than 0 or 1 anywhere inside either operand of a comparison, not only an operand that is wholly a
    number, so `Math.min(CLIP_MAX_BYTES, 8 * 1024 * 1024)` is caught;
  - a number other than 0 or 1 inside a binding's initialiser, such as `const cap = Math.min(CLIP_MAX_BYTES, 3)`;
  - any handler-local declaration of a `CLIP_MAX_*` name: a variable with or without an initialiser, a destructured
    name, a parameter, a function or a class. Such a declaration shadows a shared limit whatever it holds.

  The census lists only a plain name that has an initialiser, so the name rule reads the syntax tree. The guard is green
  on main's `server.ts`. Nothing had to be narrowed.
- **Sourced.** The four-file boundary. `server/test/clip-any-file.test.ts` adds "accepts a message naming exactly
  four files, the limit". It sits beside the existing five-file refusal, so the pair reads four accepted, five refused.
- **Sourced.** The 2048 px edge cap. `pwa/test/attach-hardening.test.tsx`'s bitmap stub takes the original's size and
  the re-encode's size. It defaults to 4000 by 3000 and 2048 by 1536, so the existing cases read as before. Two cases
  are added:
  - "a picture exactly 2048 px on its longest edge goes up as it arrived when its re-encode is not smaller";
  - "a tall picture over 2048 px, its short edge within it, goes up as its re-encode when that is not smaller", where
    the original is 1536 by 4000 and the re-encode is 1152 by 2048.
- **Sourced.** The words:
  - The clip serve route's comment in `server/src/server.ts` now says that its 413 comes from the agent's own base64
    read cap (`MAX_READ_B64_BYTES`), which bounds every base64 read the agent serves. That cap is kept apart from the
    shared upload limit and never falls below it. (Review 6077 F4: the cap bounds the agent's whole-file base64 read
    only; its windowed read returns base64 under its own smaller cap. The comment's wording is a follow-up candidate.)
    `localIO` has no cap and never answers 413.
  - The F3 describe title, and the F3 line in that file's header, now read "a re-encode no smaller than the original
    replaces it only over 2048 px".
  - The long-paste comment above "a session change in place while a save runs, then the upload succeeds" now says
    what the id-change mutant does. The save answers an empty table instead of null, because the store records a saved
    path only while the id is unchanged and the id effect empties the table. A send would find the paste unsaved and
    attach nothing. What goes red is the answer.

## Red first and mutation table

**Measured.** Each mutant was applied alone to the product file and its case was run. The file was then restored with
`git checkout`, and `git diff --stat` of the product folder was empty after each one. "Before" is the guard case or
the boundary's own file as it stood on main, and "after" is this branch.

**Correction at the ledger fold (review 6077 F1).** "Survived" in the guard rows means the mutant survived
`clip-hardening` alone. Main's own `clip-any-file` case "stores a file of exactly the limit and refuses one byte more"
already turns red for the upload-route mutants: the reviewer measured it on the `Math.min` row (`expected 413 to be
200`), and the review's refuter read the same case as killing the upload-route shadow rows too. Only the two
prompt-route rows survive both of main's suites. The guard still adds a named spelling check beside that behavioural
case, and the "after" column stands as measured.

| guard | mutant | before | after: the case that went red |
|---|---|---|---|
| one limit: a number inside a comparison | upload route `data.byteLength > Math.min(CLIP_MAX_BYTES, 8 * 1024 * 1024)` | survived (18/18 green) | "the upload and prompt routes compare against the shared limits, never a number of their own" (`… has 8 * 1024 * 1024 (8388608)`) |
| one limit: a number inside a comparison | prompt route `raw.length > Math.min(CLIP_MAX_PER_MESSAGE, 3)` | survived | the same case (`… has 3 (3)`) |
| one limit: a shadow carrying a number | upload route `const CLIP_MAX_BYTES = 8 * 1024 * 1024;` before the read | survived | the same case (`… binds 8 * 1024 * 1024 (8388608)`) |
| one limit: a shadow carrying a number | prompt route `const CLIP_MAX_PER_MESSAGE = 3;` before `raw` | survived | the same case (`… binds 3 (3)`) |
| one limit: a shadow by name alone | upload route `const CLIP_MAX_BYTES = Number(process.env['X']);` | survived (it carries no number) | the same case, its shadow assertion |
| one limit: a shadow with no initialiser | upload route `let CLIP_MAX_BYTES: number;` then `CLIP_MAX_BYTES = Number(process.env['X']);` | survived, and also survived this wave's first guard (found by its task review) | the same case, its shadow assertion |
| one limit: a function of the name | upload route `function CLIP_MAX_BYTES(): number { return 1; }`, called by the comparison | survived | the same case, its shadow assertion |
| four-file boundary | prompt route `raw.length >= CLIP_MAX_PER_MESSAGE` | survived (37/37 green) | "accepts a message naming exactly four files, the limit" (`expected 400 to be 200`) |
| edge cap boundary | `(await edgeOf(file)) >= MAX_EDGE` in `useAttachImage.ts` | survived (19/19 green) | "a picture exactly 2048 px on its longest edge goes up as it arrived …" (`toBe(original)`) |
| edge measure | `Math.min(bitmap.width, bitmap.height)` in `edgeOf` | survived (19/19 green) | "a tall picture over 2048 px, its short edge within it, goes up as its re-encode …" (`not.toBe(original)`) |
| id-change arm (comment check) | `if (idNow.current !== sid && failed.size > 0)` in `usePasteSave.ts` | — | "a session change in place while a save runs, then the upload succeeds …" at `resolves.toBeNull()`, received `Map {}`, which matches the rewritten comment |

**Measured.** With every product file restored: `clip-hardening` and `clip-any-file` pass 56 of 56, and
`attach-hardening` and `composer-long-paste` pass 67 of 67. The server's test typecheck and the console typecheck are
clean. `citations`, `anchors`, `file-split-pin`, `refusal-status` and `routes` pass with the comment edit.

## Left as they are (task review minors, for the ledger)

- The guard reports a comparison inside a binding's initialiser twice, once as each kind. The verdict is correct and
  only the list is noisy.
- Any number other than 0 or 1 inside a handler binding's initialiser is flagged, whatever it means: a radix
  (`parseInt(s, 10)`), a timeout (`{ timeoutMs: 15_000 }`), a `.slice(0, 80)`, a `toFixed(2)`, a numeric literal type, a
  numeric object key or a `reply.code(<n>)`. So is `=== -1` in a comparison, because the evaluator folds the minus.
  None exists in either handler today, so a future legitimate one needs the guard narrowed on purpose.
- The shadow rule's mutants cover a `const`, a `let` with no initialiser and a function. The destructured-name,
  parameter and class arms take the same path, but no mutant was run against them.
- A destructuring default (`const { a = 3 } = …`) and a module-level helper constant compared inside a handler are not
  flagged. Both are outside the plan's two shapes.
- The tall case's re-encode size (1152 by 2048) is arbitrary. It is not what the downscale would make: that scales by
  2048 over the longest edge, so 1536 by 4000 becomes about 786 by 2048 (corrected at the ledger fold, review 6077 F3).
  Nothing reads the short edge, so the case and its kill of the `Math.min` mutant are unaffected.

## Departures from the plan

None. The plan's step order put the words after the console cases. The `server.ts` comment came last, after
claim 10984's holder agreed to the comment-only edit (no claim was taken over theirs).
