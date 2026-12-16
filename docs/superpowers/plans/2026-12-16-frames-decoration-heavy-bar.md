# Frames decoration: the heavy vertical bar, read where decoration joins rows

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Desktop polish wave 258**, a closing wave, ticket `frames-decoration-heavy-bar`
> (`docs/superpowers/programs/desktop-polish/closeout-carries.md`, the "frames" rows; history: the ledger row
> `frames-reducer-review-4217-carries`, review 4225's item A8, carried by wave 203).

**Goal:** a card drawn with the heavy vertical bar (U+2503) no longer hides a wrapped string from the frames reducer: its
rows are chained and read joined as a light-bar card's are, so a wrapped hex id, address, model or account word, key,
path tail or box string inside it refuses the frame.

**Architecture:** the decoration list (`FRAMES_DECORATION`) is unchanged. Beside it, a JOIN reading treats the heavy bar
as decoration too, and every reader where decoration JOINS rows or STRIPS a break reads both ways: main's reading, and
the join reading, refusing when either hits. The readers where decoration KEEPS text keep main's reading. So nothing main
reduces or refuses can be kept at the tip, by construction, and a generated-frames measurement checks it. The shape rule
(`shared/framesShape.ts`) is untouched, so the shape version does not move; the recipe version moves once, at the end,
through one new reducer probe.

**Tech stack:** TypeScript, vitest. `shared/framesReduce.ts` (L0, pure) and its cases in `server/test/frames-reduce.test.ts`.

**Spec:** the brief of run 6167 (delivery 64734) and the measured report (mail 64748). There is no spec document: the
frames recipe's design is `docs/superpowers/plans/2026-11-26-box-frames-recipe.md` section 5.2, and its task note
`docs/superpowers/programs/desktop-polish/box-frames-recipe.md`.

Claims below are labelled **read** (from the code at `origin/main` 41dff24c9f) or **measured** (by the scratch run of
mail 64748, or a named case).

## Global Constraints

- Only tighten: no frame `main` refuses may be kept at the tip, and no frame both keep may store a different text.
- No change to the capture lane, its routes or its store; no change to `shared/framesShape.ts` or `shared/framesCapture.ts`.
- The build capture lane file (`server/src/buildCaptureLane.ts`) is another programme's: not edited.
- The frames recipe version moves once, at the end (Task 4); the shape version does not move.
- Fixtures: made-up values only, never a real key, token or account name; neutral names such as `lane-a`.
- Tests and typechecks run only through `ccrc test -- <command>` from inside `server/`, vitest with `--maxWorkers=2`, in the
  foreground.
- The repository is public: no private names, hosts, absolute paths or tracker ids in code, commits, notes or the PR.
- A departure from this plan is written in the task note as `D-TBD-<short-slug>` with its reason; the coordinator
  allocates numbers.

## Review Focus

1. A heavy-bar card of SEVERAL columns (a bar inside the content): not chained by the heavy card arm, as the light arm
   does not chain one; it stays a stated limit, pinned by a case (Task 1).
2. A card drawn with the light bar on one side and the heavy bar on the other: chained by neither arm (each arm asks one
   border on both rows); a stated limit, pinned kept (Task 1).
3. A border-only heavy row in the middle of a box-string wrap ("bar, blanks, bar"): the wrap rule's empty-row stop keeps
   main's reading (main reads through such a row, since the bar is content to it), so the join reading never stops
   earlier than main; a case pins the string refused across it (Task 2).
4. A row of our own text drawn inside heavy bars: rule 2 keeps main's reading (the row is not ours), so it is read by
   rules 3 to 9 as on main; a case pins main's answer (Task 2).
5. A full-width row ending in the heavy bar: the edge test keeps main's reading (the bar is content, so the row is at the
   edge), so a path's head before it still refuses; a case pins it (Task 2).

## 1. In short

- **Measured on main (mail 64748):** a two-row heavy-bar card holding a 32-hex id, an address, an account word or a
  model row's path tail split across its rows is kept on the box and cleared by the server's check, so it is stored; the
  same card with the light bar is refused. A key so split is kept on the box and refused `masked` by the server's live
  masker, whose row patterns already accept the heavy bar.
- **Why:** `cardWrapsInto` spells the light bar; `spans`, the one reader of a row's edges, reads `FRAMES_DECORATION`, which
  holds only the light bar. So the rows are never chained, and no chain reading strips the heavy bar at a break.
- **Why not simply add it to the list (measured):** in three readers decoration keeps text, and adding the bar there keeps
  three frames main refuses (section 2). And the shape rule reads the list, so its version would move.
- **The cure:** a join reading beside main's, in every reader that joins or strips (section 2). Union by construction.

## 2. Every reader of the list, and what this wave does with it

All in `shared/framesReduce.ts` unless named. "Union" means: the reader answers as main does, OR as it does with the
join reading, and refuses or chains when either does.

| Reader | What decoration does there | This wave |
|---|---|---|
| `cardWrapsInto` (the card arm), `CARD_END` | joins two rows into a chain | union: a heavy arm beside the light one (Task 1) |
| `joinedReadings` (chains, the matcher on mixed chains) | strips the breaks | union: two more readings (Task 1) |
| `straddlesTheChain` (the replaced row's straddle) | strips the breaks | union: a second spans reading (Task 1) |
| `privateFrom`'s strip reading (the box-string wrap rule) | strips the break | union: a third strip mode; the empty-row stop keeps main's (Task 2) |
| `nextRowContent`: `firstCells` (straddle), `pathOffTheEdge` tail and full-row arm, the token-row arm | strips the next row's lead | union: `nextRowContents` answers both (Task 2) |
| `pathTail` | strips the next row's lead | union (Task 2) |
| `endsInToken` (`lessTail`) | strips a row's tail | union (Task 2) |
| `rowIsOurs` (rule 2) | KEEPS a row byte for byte | main's reading (measured: the join reading keeps a frame main refuses) |
| `runsToTheEdge`'s last-character test | a decoration last character means "not at the edge" | main's reading (measured: likewise) |
| `tokenRowAtTheEdge`'s last-character test | likewise | main's reading (measured: likewise) |
| `replaced` (the token row keeps its lead and tail) | changes the stored text | main's reading: the stored text of every frame both keep stays main's |
| `shared/framesShape.ts`: `rowIsDim`, the X token (`spans`), `FRAME_BORDERS`, `SIDE`, `startsWithGlyph` | the shape's tokens | untouched: the shape version does not move |
| `server/src/accounts/shapes.ts` and `mask.ts` row patterns | the live masker's row joins | already accept the heavy bar: nothing to do |

**The second list, and why it is legitimately different** (the consolidation rule): `FRAMES_JOIN_DECORATION` is derived
from `FRAMES_DECORATION` plus the heavy bar, never a second hand-kept list. It exists because the two readings point in
opposite safety directions: rule 2's reading of decoration KEEPS text, and these readings JOIN rows only to refuse more.
The light bar sits on the keeping list since the owner's corrected rule 2; moving the heavy bar onto it would loosen.

---

### Task 1: the heavy card arm and the chain readings

**Files:**
- Modify: `shared/framesReduce.ts` (the list's neighbourhood, `spans`, the wrapped-shape reading's block comment,
  `CARD_END`, `cardWrapsInto`, `joinedReadings`, `straddlesTheChain`)
- Test: `server/test/frames-reduce.test.ts` (the `describe` of the wrapped-shape reading, the card cases)

**Interfaces:**
- Produces: `export const FRAMES_JOIN_DECORATION: readonly string[]` (frozen: `FRAMES_DECORATION` then `'┃'`);
  `function spansBy(row: string, decor: ReadonlySet<string>): { lead: string; content: string; tail: string }`
  (module-private; `spans(row)` becomes `spansBy(row, DECOR)`, its export and answers unchanged);
  `const joinSpans = (row: string) => spansBy(row, JOIN_DECOR)` (module-private). Tasks 2 and 4 use `joinSpans`.

- [ ] **Step 1: write the failing cases** in the wrapped-shape `describe`, at both of its widths (20 and 220), using its
  `at`, `card` and `both` helpers, with a `heavy` helper that draws `┃ ${c.padEnd(inner)} ┃`:
  - `the heavy card arm: a key, a 32-hex id, an address, a model word and an account word wrapped inside a card drawn with the heavy bar refuse on both hosts`:
    `both(at(...heavy(13, 'key sk-ant-ap', 'i03-abcdefgh')), NONE, MASKED)`; a hex run over three card rows, 36 hex
    joined, none of 32 in one row (`'id 0123456789'`, `'abcdef0123456'`, `'789abcdef0123'`; a card row must fit the
    20-column pane) → `PRIVATE_SHAPE`; `'host 10.20.'`, `'30.40 rest'` → `PRIVATE_SHAPE`;
    `'the model Son'`, `'net 4 here'` → `PRIVATE_SHAPE`; `'with Claude'`, `'Max tier'` → `PRIVATE_SHAPE`; and the key
    card indented by two spaces → `MASKED`.
  - `the heavy card arm's bounds, pinned kept`: a heavy card of two columns (`'┃ a ┃ sk-ant-ap ┃'`, `'┃ b ┃ i03-abcdefgh ┃'`),
    a heavy card whose cell holds a light inner line (`'┃ a │ sk-ant-ap ┃'`, `'┃ b │ i03-abcdefgh ┃'`), a card light on
    the left and heavy on the right (`'│ key sk-ant-ap ┃'`, `'│ i03-abcdefgh  ┃'`), a heavy row short of its border
    (content padded two past the key), and a heavy card row over a row with no border: each `toEqual(KEPT(f))`.
  - Move the heavy card out of the existing case `… a card of several columns is not chained by the card arm …` (its
    third frame, `'┃ key sk-ant-ap ┃'`): that frame is the defect, now in the first case above. Retitle that case so it
    no longer names a border off the decoration list.
  - In the `describe` of the replaced row's straddle (wave 211's fix round 1, the path in a card): the same frame as its
    card-arm path case, drawn with the heavy bar (a model row's path head at its border, the tail in the next row) →
    `{ kind: 'refused', refusal: 'private-shape' }` on the box.
- [ ] **Step 2: run them red on main**:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/frames-reduce.test.ts`. Expected: the new refusing
  cases FAIL (each answers kept), the bounds case passes.
- [ ] **Step 3: implement.** `FRAMES_JOIN_DECORATION` and `JOIN_DECOR` beside the list, with the section-2 reason in its
  comment. `cardWrapsInto(a, b)` = the light arm as on main OR the heavy arm: `joinSpans` of both rows; the first row's
  lead holds `┃`; its tail matches `/^ ?┃$/`; the next row's lead holds `┃`; neither content holds `┃` or `│`.
  `joinedReadings(rows)` answers main's two readings then the same two built from `joinSpans`, duplicates dropped.
  `straddlesTheChain` loops its existing readings once with `spans` and once with `joinSpans` (the `owner` map built per
  reading), answering true on either. Rewrite the block comment's stated limit (U+2503) to say the heavy bar is a card
  border for these readings, and that a card light on one side and heavy on the other is not chained (a stated limit).
- [ ] **Step 4: run green**: the same command; every case in the file passes.
- [ ] **Step 5: commit** `fix(frames): chain a card drawn with the heavy bar, and read its breaks stripped (wave 258)`.

### Task 2: the other readers that strip

**Files:**
- Modify: `shared/framesReduce.ts` (`privateFrom`, `lessTail`/`lessLead`, `pathTail`, `nextRowContent`, `firstCells`'s
  callers `runsToTheEdge` and `tokenRowAtTheEdge`, `pathOffTheEdge`, the token-row arm in `reduceOnce`, `endsInToken`)
- Test: `server/test/frames-reduce.test.ts`

**Interfaces:**
- Consumes: `joinSpans` (Task 1).
- Produces: `const nextRowContents = (next: string): string[]` (module-private): `[spans(next).content,
  joinSpans(next).content]`, duplicates dropped. It replaces `nextRowContent` as THE ONE READER OF THE NEXT ROW, so the
  straddle test and the tail still read the same rows (the coordinator's ruling on review 4133's F1).

- [ ] **Step 1: write the failing cases**, each in the `describe` its rule's cases live in, pane 40 columns:
  - the wrap rule: a box string `'Ann Lee'` wrapped inside a heavy card (`'┃ seen Ann ┃'`, `'┃ Lee here ┃'`, box list
    `['Ann Lee']`) → `private-shape`; and across a border-only heavy middle row (`'┃ seen Ann ┃'`, `'┃          ┃'`,
    `'┃ Lee here ┃'`) → `private-shape` (Review Focus 3).
  - the straddle: `'x'.repeat(35) + ' /pr'` then `'┃' + '漢' + 'ject rest'` (U+6F22) → `private-shape`; the same with the
    light bar refuses on main already (assert it, as the control).
  - the path tail after a token row: a model row (`'Haiku 9 here'`) then `'┃ /x tail'` → `private-shape`.
  - `endsInToken`, on the server's check: a text whose row is `'┃ ‹model›       ┃'` then `'/x tail'`, given to
    `checkReducedFrame` → `{ ok: false, refusal: 'private-shape' }`.
  - main's keeping readers, pinned (Review Focus 4 and 5): a full-width row `'x'.repeat(35) + ' /pr┃'` then
    `'oject rest'` → `private-shape`; a token row padded to the edge ending in `┃` then `'ne Doe/pro rest'` →
    `private-shape`; a full row ending `' /pr'` then `'┃ ours text here ┃'` with `ours = ['ours text here']` →
    `private-shape`. These pass on main and must stay so.
- [ ] **Step 2: run red on main** (the command of Task 1): the refusing cases above FAIL, the pinned ones pass.
- [ ] **Step 3: implement.** `privateFrom` reads three strip modes, none, `spans` and `joinSpans` (`lessTail`/`lessLead` take
  the spans function), each with its existing bare and squashed readings; its empty or border-only stop keeps reading
  `spans(rows[j]).content` (main's), so it never stops earlier than main. `runsToTheEdge` and `tokenRowAtTheEdge` ask
  `nextRowContents(next).some((c) => firstCells(c) === 2)`; their last-character tests keep `DECOR`. `pathOffTheEdge` takes
  the tail from each content and answers true on either, and its full-row arm on any content holding `/`. The token-row
  arm in `reduceOnce` reads `nextRowContents(b).some((c) => c.includes('/'))`. `pathTail(row)` is true when either
  `spans` or `joinSpans` content's first run holds `/`. `endsInToken(row)` is true when either reading less its tail
  ends in a token. `rowIsOurs`, `replaced` and `spans` itself are not touched.
- [ ] **Step 4: run green**: the reducer file, then every frames file:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/frames-reduce.test.ts test/frames-shape.test.ts test/frames-capture.test.ts test/frames-standing.test.ts test/frames-lane-capture.test.ts test/frames-lane-store.test.ts test/box-frame-fixtures.test.ts test/recipe-hash.test.ts`.
  Expected: all pass (the recipe version has not moved yet: no probe holds the bar).
- [ ] **Step 5: commit** `fix(frames): read the heavy bar off a row's edge wherever the reducer strips one (wave 258)`.

### Task 3: the proofs (scratch, never committed; results go in the task note)

**Files:**
- Scratch only, removed by literal path before the push: `server/test/scratch-hb-cost.test.ts`,
  `shared/framesReduceMain.scratch.ts` (main's reducer, `git show origin/main:shared/framesReduce.ts`).

- [ ] **Step 1: mutation proof.** With `../ccrc-coordinator/references/mutation-run.py` (in memory, its own temp dirs),
  mutants: drop `'┃'` from `FRAMES_JOIN_DECORATION`; drop the heavy card arm; drop the join readings from
  `joinedReadings`; drop the `joinSpans` loop in `straddlesTheChain`; drop each of `privateFrom`'s join mode,
  `nextRowContents`' join content, `pathTail`'s and `endsInToken`'s join halves. Expected: each mutant reds a case named
  in Tasks 1 and 2; the first reds the heavy key card case. An equivalent mutant is argued in the note, never left silent.
- [ ] **Step 2: cost against main, over generated frames.** A seeded generator (seed 258) of frames at 20, 40, 80 and 220
  columns, bare, in a light card and in a heavy card, hard and word wrapped, rows drawn from prose and from the shapes
  wave 211's fuzz drew (keys, hex runs, a JWT, a credential field, addresses, hosts, an email, model and account words,
  paths, box strings with and without a box list, the committed matcher on and off); at least 150,000 fuzz frames and a
  prose corpus of at least 100,000. Count, against `framesReduceMain.scratch.ts`: (a) frames main refuses that the tip
  keeps (must be 0); (b) frames both keep whose stored text differs (must be 0); (c) new refusals, by refusal word and by
  arm (card, chain readings, wrap rule, next row, token end), and their share of the prose frames main keeps; (d) every
  frame the tip keeps passes `checkReducedFrame`.
- [ ] **Step 3: the recorded panes**, all of `server/test/fixtures/panes`, with no box list and with the stand-ins, with
  no matcher and with the committed one: 0 differ from main (none holds the heavy bar; measured 0 of 117 files).
- [ ] **Step 4: past 1%** of the prose frames main keeps, mail the coordinator the figures before any push, and wait for a
  ruling. At or under 1%, go on.

### Task 4: the probe, the version, the note

**Files:**
- Modify: `shared/framesReduce.ts` (`reducerFingerprint`'s probe table)
- Test: `server/test/frames-reduce.test.ts` (`rule 10, and the receiver's check`)
- Create: `docs/superpowers/programs/desktop-polish/frames-decoration-heavy-bar.md`

- [ ] **Step 1: write the failing case**: in the probe-table case, `expect(answers).toHaveLength(62)` and
  `expect(answers[58]).toEqual({ kind: 'refused', refusal: 'masked' })`, with a comment naming wave 258; and a case
  `the shape version does not move for the heavy bar (wave 258)`: `expect(FRAME_SHAPE_VERSION).toBe('0c5ce52bcb608c17')`
  (measured on main, mail 64748).
- [ ] **Step 2: run red**: the length is 61.
- [ ] **Step 3: add the probe** at the end of the probe list: `'┃ key sk-ant-ap ┃\n┃ i03-abcdefgh  ┃'`, with a comment
  (wave 258: the heavy card arm). The recipe version moves with it, once.
- [ ] **Step 4: run green**, then every frames file (Task 2's command) and the guards that read the tree:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/single-definition test/anchors.test.ts test/citations.test.ts test/deviation-refs.test.ts`,
  and `ccrc test -- npx tsc --noEmit -p .` in `server/`.
- [ ] **Step 5: the task note**: the measured defect (main's answers), the readers table (section 2) as built, the red
  first count, the mutants and their killing cases, the cost table of Task 3, the recorded panes, the versions (recipe
  moved once: old and new value; shape unchanged), the stated limits (a card of two borders, a several-column heavy card,
  the one-space card end), and any `D-TBD-<slug>`.
- [ ] **Step 6: commit** the probe and the note; remove the scratch files by literal path; push once; open the draft PR
  naming the ticket key in words; measure the fingerprint; send `wave-done`.

## Deviations found

None yet.
