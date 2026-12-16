# Frames decoration: the heavy vertical bar, read where decoration joins rows

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Desktop polish wave 258**, a closing wave, ticket `frames-decoration-heavy-bar`
> (`docs/superpowers/programs/desktop-polish/closeout-carries.md`, the "frames" rows; history: the ledger row
> `frames-reducer-review-4217-carries`, review 4225's item A8, carried by wave 203).
> **Amended** for the coordinator's go with changes (call 5960) on the plan review of commit 2213cef57e: M1 to M3 and
> S1 to S8 of that review are folded in below. The amendment also made four changes of its own:
> - it dropped Task 4's planned case "the shape version does not move" and cites the existing pin in
>   `server/test/frames-shape.test.ts` instead;
> - it moved the scratch files from the work tree to the session's temp root;
> - it runs the package's own `tsc` binary instead of `npx tsc`;
> - it added a 24-column width to Task 3's generator.
>
> **Fix round 1** (call 6016, on review 6190) corrected Review Focus 2, sections 1 and 2 and Task 4's Files, as the task
> note's section 10 lists.

**Goal:** a card drawn with the heavy vertical bar (U+2503) no longer hides a wrapped string from the frames reducer: its
rows are chained and read joined as a light-bar card's are, so a wrapped hex id, address, model or account word, key,
path tail or box string inside it refuses the frame.

**Architecture:** the decoration list (`FRAMES_DECORATION`) is unchanged. Beside it, a JOIN set treats the heavy bar as
decoration too, and every reader where decoration JOINS rows or STRIPS a break, and where the join set can change an
answer, reads both ways: main's reading and the join reading, refusing when either hits. The readers where decoration
KEEPS text keep main's reading. A new link can lengthen or merge one of main's chains, so the union is not literal; the
argument that no hit is lost is in section 2, and Task 3 measures it against main, the live masker included. The shape
rule (`shared/framesShape.ts`) is untouched, so the shape version does not move; the recipe version moves once, at the
end, through one new reducer probe per changed rule, all added in one commit.

**Tech stack:** TypeScript, vitest. `shared/framesReduce.ts` (L0, pure) and its cases in `server/test/frames-reduce.test.ts`.

**Spec:** the brief of run 6167 (delivery 64734), the measured report (mail 64748), the coordinator's ruling on it (call
5948) and the go with changes on this plan (call 5960, with the plan review's report). There is no spec document: the
frames recipe's design is `docs/superpowers/plans/2026-11-26-box-frames-recipe.md` section 5.2, and its task note
`docs/superpowers/programs/desktop-polish/box-frames-recipe.md`.

Claims below are labelled **read** (from the code at `origin/main` 41dff24c9f) or **measured** (by the scratch run of
mail 64748, by the plan review's prototype, or by a named case).

## Global Constraints

- Only tighten: no frame `main` refuses may be kept at the tip, and no frame both keep may store a different text.
- No change to the capture lane, its routes or its store; no change to `shared/framesShape.ts` or `shared/framesCapture.ts`.
- The build capture lane file (`server/src/buildCaptureLane.ts`) is another programme's: not edited.
- The frames recipe version moves once, at the end (Task 4); the shape version does not move.
- Fixtures: made-up values only, never a real key, token or account name; neutral names such as `lane-a`.
- Tests and typechecks run only through `ccrc test -- <command>` from inside `server/`, with the package's own binaries
  (`./node_modules/.bin/vitest`, `./node_modules/.bin/tsc`, `./node_modules/.bin/tsx`), vitest with `--maxWorkers=2`, in
  the foreground.
- Scratch files live in the session's temp root, never in the work tree.
- The repository is public: no private names, hosts, absolute paths or tracker ids in code, commits, notes or the PR.
- A departure from this plan is written in the task note as `D-TBD-<short-slug>` with its reason; the coordinator
  allocates numbers.

## Review Focus

1. A heavy-bar card of SEVERAL columns (a bar inside the content): not chained by the heavy card arm, as the light arm
   does not chain one; a stated limit, pinned by cases, one per condition of the arm (Task 1).
2. Each card arm reads the first row's two borders and the next row's lead only, never the next row's closing border.
   A first row drawn with the light bar on one side and the heavy bar on the other, either way round, is chained by
   neither arm: a stated limit, pinned kept both ways (Task 1). A next row closed with the other weight than its first
   row is chained, refused more, the safe direction: pinned refused both ways (fix round 1, review 6190's F2).
3. A border-only heavy row in the middle of a box-string wrap ("bar, blanks, bar"): the wrap rule's empty-row stop keeps
   main's reading (main reads through such a row, since the bar is content to it), so the join reading never stops
   earlier than main; a case pins the string refused across it, and kills the stop's join mutant (Task 2).
4. A row of our own text drawn inside heavy bars, after a row at the edge: rule 2 keeps main's reading (the row is not
   ours), so it is read by rules 3 to 9 as on main. The case is `'x'.repeat(36) + ' /pr'` (40 cells, at the edge of the
   40-column pane) then `'┃ ours text here ┃'`, refused on main and at the tip; a mutant giving rule 2 the join reading
   keeps it (measured by the plan review). The earlier draft's 35 x's left the row one cell short of the edge and pinned
   nothing (review M3).
5. A full-width row ending in the heavy bar: the edge test keeps main's reading (the bar is content, so the row is at the
   edge), so a path's head before it still refuses; a case pins it, and kills the edge test's last-character join mutant
   (Task 2).

## 1. In short

- **Measured on main (mail 64748):** a two-row heavy-bar card holding a 32-hex id, an address, an account word or a
  model row's path tail split across its rows is kept on the box and cleared by the server's check, so it is stored; the
  same card with the light bar is refused. A key so split is kept on the box and refused `masked` by the server's live
  masker, whose row patterns already accept the heavy bar.
- **Why:** `cardWrapsInto` spells the light bar; `spans`, the one reader of a row's edges, reads `FRAMES_DECORATION`, which
  holds only the light bar. So the rows are never chained, and no chain reading strips the heavy bar at a break.
- **Why not simply add it to the list (measured):** in the readers where decoration keeps text, adding the bar keeps
  three frames main refuses (section 2). Those three frames are cases at the tip (Task 2), so a later move of the bar
  onto the shared list goes red. Only the cases stop that move: adding the bar to the list leaves the shape version
  unmoved (measured by review 6190 on main and on the tip; an earlier draft said it would move).
- **The cure:** a join reading beside main's, in every reader that joins or strips and where it can change an answer
  (section 2).
- **A new limit, stated:** a heavy card as wide as the pane is chained by the EDGE arm whatever its padding (the bar is
  not decoration to the edge test), and the join reading then refuses what it holds where the same light card is kept.
  It only tightens; Task 1 pins it and Task 3 costs it.

## 2. Every reader of the list, and what this wave does with it

All in `shared/framesReduce.ts` unless named. "Union" means: the reader answers as main does, OR as it does with the
join reading, and refuses or chains when either does.

| Reader | What decoration does there | This wave |
|---|---|---|
| `cardWrapsInto` (the card arm), `CARD_END` | joins two rows into a chain | union: a heavy arm beside the light one (Task 1) |
| `joinedReadings` (chains, the matcher on mixed chains) | strips the breaks | union: two more readings (Task 1) |
| `straddlesTheChain` (the replaced row's straddle) | strips the breaks | union: a second spans reading (Task 1) |
| `privateFrom`'s strip reading (the box-string wrap rule) | strips the break | union: a third strip mode; the empty-row stop keeps main's (Task 2) |
| `nextRowContent` in `runsToTheEdge`'s and `tokenRowAtTheEdge`'s straddle tests (`firstCells`) | strips the next row's lead | union at each of the two call sites (Task 2) |
| `pathTail` | strips the next row's lead | union (Task 2) |
| `endsInToken` (`lessTail`) | strips a row's tail | union (Task 2); answers only on the server's check, see below |
| `nextRowContent` in `pathOffTheEdge` (its tail and its full-row arm) and in the token-row arm's slash test | strips the next row's lead | main's reading: a union there can change no answer, see below |
| `rowIsOurs` (rule 2) | KEEPS a row byte for byte | main's reading (measured: the join reading keeps a frame main refuses; Review Focus 4) |
| `runsToTheEdge`'s last-character test | a decoration last character means "not at the edge" | main's reading (measured: the join reading keeps a frame main refuses; Review Focus 5) |
| `tokenRowAtTheEdge`'s last-character test | likewise | main's reading; a join mutant there is equivalent, see below |
| `replaced` (the token row keeps its lead and tail) | changes the stored text | main's reading: the stored text of every frame both keep stays main's |
| `shared/framesShape.ts`: `rowIsDim`, the X token (`spans`), `FRAME_BORDERS`, `SIDE`, `startsWithGlyph` | the shape's tokens | untouched: the shape version does not move |
| `server/src/accounts/shapes.ts` and `mask.ts` row patterns | the live masker's row joins | already accept the heavy bar: nothing to do |

**The second set, and why it is legitimately different** (the consolidation rule): `FRAMES_JOIN_DECORATION` is derived
from `FRAMES_DECORATION` plus the heavy bar, never a second hand-kept list, and is defined once, beside the list; the bar
itself is held in one constant, read by the set, the heavy card arm and its end pattern. It exists because the two
readings point in opposite safety directions: rule 2's reading of decoration KEEPS text, and these readings JOIN rows
only to refuse more. The light bar sits on the keeping list since the owner's corrected rule 2; moving the heavy bar onto
it would loosen.

**Where a union can change no answer (review S1, read).** `joinSpans` strips a superset of what `spans` strips, so a
row's join content is always a substring of its main content. Hence: the token-row arm's `.includes('/')` and
`pathOffTheEdge`'s full-row arm hold on the join content only if they hold on main's; and `pathOffTheEdge`'s tail holds a
`/` on the join content only if main's content holds one, which its full-row arm already refuses. These three keep main's
single reading. `pathTail` is different: it reads the content's FIRST run, and stripping the bar can bring a `/` into it
(`'┃ /x tail'`), so its union stays.

**`tokenRowAtTheEdge`'s last character (review S2, read and measured; reason corrected in fix round 1).** A join mutant
of that last-character test differs only on a token row whose last character is the bar. Such a row can reach the
token-row arm: on the server's check, `endsInToken`'s join half finds the token once the bar is stripped. But the
full-width rule (`pathOffTheEdge`) runs first and refuses the same frame. On a row ending in the bar, the bar is content
to the edge test, so the token-row arm's edge test equals `runsToTheEdge`'s, and its slash test equals the full-row
arm's, on the same rows. So the mutant is equivalent (argued in the note). An earlier draft said such a row never reaches
the arm, which is false at the tip. The frame first measured for this reader (a token row padded to the edge ending in
the bar, then `'ne Doe/pro rest'`) is refused by `pathOffTheEdge` first. It stays a case because the naive move of the bar
onto the shared list keeps it (measured, mail 64748), but it does not separate the last-character mutants.

**`endsInToken` (read).** For the same reason, on the box a token row never ends in the bar, so `endsInToken`'s join half
answers only on the server's check of a received text. The probe table answers the box, so this reader is held by its
case only, as the table's comments already do for the committed matcher.

**Chains lengthen, and no hit is lost (review S6, argued; Task 3 measures).** A heavy link can extend or merge one of
main's chains, which moves a window's ends and which row reads as first or last. No hit is lost.
- A heavy-arm link needs the row to end in the bar, so main's tail there is empty and main's reading of the row is
  unchanged. The next row's main content starts with the bar, so no shape or word boundary main read at that row's start
  is affected.
- An edge-arm link through the next row's join content (`nextRowContents`) is new only where that row's main content
  starts with the bar. Its upper row can carry a trailing blank cell, which is dropped when it becomes a middle row. A
  match ending in that blank would need trailing whitespace inside it, which no shape asks. A match ending at the row's
  content still ends at a boundary: a space in the spaced reading, the next row's bar in the plain one.

This bullet was added in fix round 1 (review 6190's F9). The argument is the task note's section 2, and the review's
targeted generator measured it.

---

### Task 1: the heavy card arm and the chain readings

**Files:**
- Modify: `shared/framesReduce.ts` (the list's neighbourhood, `spans`, the wrapped-shape reading's block comment,
  `CARD_END`, `cardWrapsInto`, `joinedReadings`, `straddlesTheChain`)
- Test: `server/test/frames-reduce.test.ts` (the `describe` of the wrapped-shape reading, the card cases, the decoration
  list's pin)

**Interfaces:**
- Produces: `export const FRAMES_JOIN_DECORATION: readonly string[]` (frozen: `FRAMES_DECORATION` then the heavy bar);
  `const HEAVY_BAR = '┃'` (module-private, the one spelling of the bar); `function spansBy(row: string, decor:
  ReadonlySet<string>): { lead: string; content: string; tail: string }` (module-private; `spans(row)` becomes
  `spansBy(row, DECOR)`, its export and answers unchanged); `const joinSpans = (row: string) => spansBy(row, JOIN_DECOR)`
  (module-private). Tasks 2 and 4 use `joinSpans`.

- [ ] **Step 1: write the failing cases** in the wrapped-shape `describe`, at both of its widths (20 and 220), using its
  `at`, `card` and `both` helpers, with a `heavy(inner, ...rows)` helper that draws `┃ ${c.padEnd(inner)} ┃`. Each heavy
  card's inner width is its first row's length, so the first row fills it and its tail is `' ┃'`:
  - `the heavy card arm: a key, a 32-hex id, an address, a model word and an account word wrapped inside a card drawn with the heavy bar refuse on both hosts`:
    the key, inner 13: `both(at(...heavy(13, 'key sk-ant-ap', 'i03-abcdefgh')), NONE, MASKED)` (its head and tail split
    across the rows); a hex run over three card rows, inner 13, 36 hex joined, none of 32 in one row (`'id 0123456789'`,
    `'abcdef0123456'`, `'789abcdef0123'`) → `PRIVATE_SHAPE`; the address, inner 11: `'host 10.20.'`, `'30.40 rest'` →
    `PRIVATE_SHAPE`; the model word, inner 13: `'the model Son'`, `'net 4 here'` → `PRIVATE_SHAPE`; the account word,
    inner 11: `'with Claude'`, `'Max tier'` → `PRIVATE_SHAPE`; and the key card indented by two spaces → `MASKED`. (At
    inner 13 the address and account cards are kept, their tail being `'   ┃'`: measured by the plan review.)
  - `the heavy card arm's conditions, each alone, pinned kept` (review M1; each is kept on main and at the tip, and is
    refused `masked` under its own mutant only, measured): `'┃ a ┃ sk-ant-ap ┃'`/`'┃ i03-abcdefgh  ┃'` (the first row's
    content holds the heavy bar); `'┃ key sk-ant-ap ┃'`/`'┃ i03-abcdefgh ┃ y┃'` (the next row's content holds it);
    `'┃ a │ sk-ant-ap ┃'`/`'┃ i03-abcdefgh  ┃'` (the first row's content holds the light bar);
    `'┃ key sk-ant-ap ┃'`/`'┃ i03-abcdefgh │ y┃'` (the next row's content holds it); `'key sk-ant-ap ┃'`/`'┃ i03-abcdefgh  ┃'`
    (the first row's lead lacks the bar); a heavy card row over a row with no border (the next row's lead lacks it); and
    a heavy row short of its border, its content padded two past the key (the first row's tail is not one space and the
    bar). Each `toEqual(KEPT(f))`.
  - `the heavy card arm's bounds, pinned kept`: a heavy card of two columns (`'┃ a ┃ sk-ant-ap ┃'`,
    `'┃ b ┃ i03-abcdefgh ┃'`), a heavy card whose cells hold a light inner line (`'┃ a │ sk-ant-ap ┃'`,
    `'┃ b │ i03-abcdefgh ┃'`), a card light on the left and heavy on the right (`'│ key sk-ant-ap ┃'`,
    `'│ i03-abcdefgh  ┃'`) and its mirror, heavy on the left and light on the right (`'┃ key sk-ant-ap │'`,
    `'┃ i03-abcdefgh  │'`): each `toEqual(KEPT(f))`.
  - `a heavy card as wide as the pane is chained by the edge arm, a stated limit` (review S7), at 20 columns only:
    `'┃ on Claude        ┃'`, `'┃ Max tier now     ┃'` → `PRIVATE_SHAPE`, and the same card drawn with the light bar →
    `KEPT` (both measured by the plan review).
  - Move the heavy card out of the existing case `… a card of several columns is not chained by the card arm …` (its
    third frame, `'┃ key sk-ant-ap ┃'`): that frame is the defect, now in the first case above. Retitle that case so it
    no longer names a border off the decoration list.
  - In the `describe` of the replaced row's straddle (wave 211's fix round 1, the path in a card): the same frame as its
    card-arm path case, drawn with the heavy bar (a model row's path head at its border, the tail in the next row) →
    `{ kind: 'refused', refusal: 'private-shape' }` on the box.
  - Beside the decoration list's pin (`the decoration list is closed …`): `expect(FRAMES_JOIN_DECORATION).toEqual([...the
    twelve of FRAMES_DECORATION as that case spells them, '┃'])`, by value.
- [ ] **Step 2: run them red on main**:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/frames-reduce.test.ts`. Expected: the new refusing
  cases FAIL (each answers kept), the pinned-kept cases and the light control pass, the join set's pin fails (no export).
- [ ] **Step 3: implement.** `HEAVY_BAR`, `FRAMES_JOIN_DECORATION` and `JOIN_DECOR` beside the list, with section 2's
  reason in the set's comment. `cardWrapsInto(a, b)` = the light arm as on main OR the heavy arm: `joinSpans` of both
  rows; the first row's lead holds the bar; its tail matches the heavy end pattern (one optional space, then the bar,
  built from `HEAVY_BAR`); the next row's lead holds the bar; neither content holds the heavy or the light bar.
  `joinedReadings(rows)` answers main's two readings then the same two built from `joinSpans`, duplicates dropped.
  `straddlesTheChain` loops its existing readings once with `spans` and once with `joinSpans` (the `owner` map built per
  reading), answering true on either. Rewrite the block comment's stated limit (U+2503) to say the heavy bar is a card
  border for these readings, that a card light on one side and heavy on the other is not chained, and that a heavy card
  as wide as the pane is chained by the edge arm (stated limits).
- [ ] **Step 4: run green**: the same command; every case in the file passes.
- [ ] **Step 5: commit** `fix(frames): chain a card drawn with the heavy bar, and read its breaks stripped (wave 258)`.

### Task 2: the other readers that strip

**Files:**
- Modify: `shared/framesReduce.ts` (`privateFrom`, `lessTail`/`lessLead`, `pathTail`, `runsToTheEdge`,
  `tokenRowAtTheEdge`, `endsInToken`)
- Test: `server/test/frames-reduce.test.ts`

**Interfaces:**
- Consumes: `joinSpans` (Task 1).
- Produces: `const nextRowContents = (next: string): string[]` (module-private): `[nextRowContent(next),
  joinSpans(next).content]`, duplicates dropped. `nextRowContent` stays the one reader of main's next-row content (the
  coordinator's ruling on review 4133's F1: the straddle test and the tail read the same row), and `pathOffTheEdge` and
  the token-row arm keep reading it (section 2).

- [ ] **Step 1: write the failing cases**, each in the `describe` its rule's cases live in, pane 40 columns:
  - the wrap rule: a box string `'Ann Lee'` wrapped inside a heavy card (`'┃ seen Ann ┃'`, `'┃ Lee here ┃'`, box list
    `['Ann Lee']`) → `private-shape`; and across a border-only heavy middle row (`'┃ seen Ann ┃'`, `'┃          ┃'`,
    `'┃ Lee here ┃'`) → `private-shape` (Review Focus 3).
  - the straddle at the edge test: `'x'.repeat(35) + ' /pr'` then `'┃' + '漢' + 'ject rest'` (U+6F22) → `private-shape`;
    the same with the light bar refuses on main already (assert it, as the control).
  - the straddle at the token-row test (review M2): `'Haiku 9' + ' '.repeat(32)` then `'┃' + '漢' + 'ne Doe/pro rest'` →
    `private-shape` (main keeps it: measured by the plan review).
  - the path tail after a token row: a model row (`'Haiku 9 here'`) then `'┃ /x tail'` → `private-shape`.
  - `endsInToken`, on the server's check: a text whose row is `'┃ ‹model›       ┃'` then `'/x tail'`, given to
    `checkReducedFrame` → `{ ok: false, refusal: 'private-shape' }`.
  - main's keeping readers, pinned: Review Focus 5, a full-width row `'x'.repeat(35) + ' /pr┃'` then `'oject rest'` →
    `private-shape`; Review Focus 4, `'x'.repeat(36) + ' /pr'` then `'┃ ours text here ┃'` with
    `ours = ['ours text here']` → `private-shape`; and the token row padded to the edge ending in the bar
    (`'Haiku 9' + ' '.repeat(32) + '┃'`) then `'ne Doe/pro rest'` → `private-shape`, whose title says it holds the
    shared list, not the last-character test (section 2). These pass on main and must stay so.
- [ ] **Step 2: run red on main** (the command of Task 1): the five refusing cases FAIL, the control and the three
  pinned ones pass.
- [ ] **Step 3: implement.** `privateFrom` reads three strip modes, none, `spans` and `joinSpans` (`lessTail`/`lessLead`
  take the spans function), each with its existing bare and squashed readings; its empty or border-only stop keeps
  reading `spans(rows[j]).content` (main's), so it never stops earlier than main. `runsToTheEdge` and `tokenRowAtTheEdge`
  ask `nextRowContents(next).some((c) => firstCells(c) === 2)` at their straddle test; their last-character tests keep
  `DECOR`. `pathTail(row)` is true when either `spans` or `joinSpans` content's first run holds `/`. `endsInToken(row)` is
  true when either reading less its tail ends in a token. `pathOffTheEdge`, the token-row arm, `rowIsOurs`, `replaced`
  and `spans` itself are not touched.
- [ ] **Step 4: run green**: the reducer file, then every frames file:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/frames-reduce.test.ts test/frames-shape.test.ts test/frames-capture.test.ts test/frames-standing.test.ts test/frames-lane-capture.test.ts test/frames-lane-store.test.ts test/box-frame-fixtures.test.ts test/recipe-hash.test.ts`.
  Expected: all pass (the recipe version has not moved yet: no probe holds the bar).
- [ ] **Step 5: commit** `fix(frames): read the heavy bar off a row's edge wherever the reducer strips one (wave 258)`.

### Task 3: the proofs (scratch in the session's temp root, never committed; results go in the task note)

Scratch: main's `shared/` exported from `origin/main` into the temp root, and the proof scripts beside it, run with
`ccrc test -- ./node_modules/.bin/tsx <script>` from `server/`, importing the tip's modules and main's copy by path.

- [ ] **Step 1: mutation proof.** With `../ccrc-coordinator/references/mutation-run.py` (in memory, its own temp dirs),
  mutants and the case each must red:
  - `noJoinBar` (the bar dropped from the join set): the heavy key card.
  - `noHeavyArm` (the heavy card arm dropped): the heavy key card.
  - one per condition of the heavy arm (review M1): `hvFirstLead`, `hvNextLead`, `hvFirstTail` (the end pattern loosened
    to any spaces), `hvFirstHeavyInside`, `hvNextHeavyInside`, `hvFirstLightInside`, `hvNextLightInside`: each its own
    frame of `the heavy card arm's conditions, each alone`.
  - `noJoinReadings` (`joinedReadings`' join readings dropped): the heavy address card.
  - `noJoinStraddle` (`straddlesTheChain`'s join loop dropped): the heavy card path straddle.
  - `noJoinWrap` (`privateFrom`'s join mode dropped): the `'Ann Lee'` heavy card; `joinStop` (the wrap rule's stop reads
    `joinSpans`): the border-only middle row case (review S8, measured).
  - one per next-row call site (review M2): `nextJoinEdge` (`runsToTheEdge` back to `nextRowContent`): the edge
    straddle; `nextJoinToken` (`tokenRowAtTheEdge` back to `nextRowContent`): the token-row straddle.
  - `noJoinPathTail`, `noJoinEndsInToken`: the path tail case and the check's case.
  - the keeping readers: `oursJoin` (rule 2 reads the join set): Review Focus 4; `edgeLastJoin` (`runsToTheEdge`'s last
    character reads the join set): Review Focus 5; `tokenLastJoin`: equivalent (section 2), argued in the note;
    `naiveList` (the bar added to `FRAMES_DECORATION`): the three pinned frames of Task 2.
  Expected: each non-equivalent mutant reds its named case. An equivalent mutant is argued in the note, never left silent.
- [ ] **Step 2: cost against main, over generated frames.** A seeded generator (seed 258) at 20, 24, 40, 80 and 220
  columns: bare frames, light cards, heavy cards, cards light on one side and heavy on the other, heavy cards as wide as
  the pane, and chains that mix a heavy break with an edge break and a light break inside one frame; hard and word
  wrapped; rows drawn from prose and from the shapes wave 211's fuzz drew (keys, hex runs, a JWT, a credential field,
  addresses, hosts, an email, model and account words, paths, box strings with and without a box list, the committed
  matcher on and off); at least 150,000 fuzz frames and a prose corpus of at least 100,000. Run each frame against main's
  copy and the tip, once with the default mask and once with the server's live masker (`maskText(t, { rows: true })`
  from `server/src/accounts/mask.ts`) as the mask. Count: (a) frames main refuses that the tip keeps (must be 0, with
  either mask); (b) frames both keep whose stored text differs (must be 0); (c) new refusals, by refusal word and by
  arm (card, chain readings, wrap rule, next row, token end, pane-wide heavy card), and their share of the prose frames
  main keeps; (d) every frame the tip keeps passes `checkReducedFrame` with the live masker.
- [ ] **Step 3: the recorded panes**, all of `server/test/fixtures/panes`, with no box list and with the stand-ins, with
  no matcher and with the committed one: 0 differ from main (none holds the heavy bar; measured by the plan review).
- [ ] **Step 4: past 1%** of the prose frames main keeps, mail the coordinator the figures before any push, and wait for a
  ruling. At or under 1%, go on.

### Task 4: the probes, the version, the note

**Files:**
- Modify: `shared/framesReduce.ts` (`reducerFingerprint`'s probe table)
- Test: `server/test/frames-reduce.test.ts` (`rule 10, and the receiver's check`)
- Modify: `server/test/recipe-hash.test.ts` (the recipe version's literal pin; named in fix round 1, review 6190's F10)
- Create: `docs/superpowers/programs/desktop-polish/frames-decoration-heavy-bar.md`

One probe per changed rule (review S4), each kept by main's reducer and refused at the tip, all added in one commit so the
recipe version moves once:

| Rule | Probe | Tip answers |
|---|---|---|
| the heavy card arm | `'┃ key sk-ant-ap ┃\n┃ i03-abcdefgh  ┃'` | `masked` |
| the chain's join readings | `'x'.repeat(36) + ' Son\n┃net 4 here'` | `private-shape` |
| the straddle's join loop | `'┃ ' + 'opus 4 /home/'.padStart(20) + ' ┃\n┃ ' + 'annlee rest'.padEnd(20) + ' ┃'` | `private-shape` |
| the wrap rule's join mode | `'seen Ann ┃\n┃ Lee here'` | `private-shape` |
| the edge test's next row | `'x'.repeat(35) + ' /pr\n┃' + '漢' + 'ject rest'` | `private-shape` |
| the token-row test's next row | `'Haiku 9' + ' '.repeat(32) + '\n┃' + '漢' + 'ne Doe/pro rest'` | `private-shape` |
| `pathTail`'s join half | `'Haiku 9 here\n┃ /x tail'` | `private-shape` |

`endsInToken`'s join half answers only on the server's check (section 2), so it is held by its case, and the table's
comment says so.

- [ ] **Step 1: write the failing case**: in the probe-table case, `expect(answers).toHaveLength(68)` and each new answer
  at indices 58 to 64 as the table above, with a comment naming wave 258. The shape version keeps its existing pin, the
  `FRAME_SHAPE_VERSION` case of `server/test/frames-shape.test.ts` (`0c5ce52bcb608c17`): no second literal is added; the
  note cites that pin.
- [ ] **Step 2: run red**: the length is 61. Before adding them, run each probe against main's copy in scratch (Task 3)
  and the tip: a probe main does not keep, or the tip does not refuse, is redrawn, and the note says so.
- [ ] **Step 3: add the probes** at the end of the probe list, with a comment in the table's style (wave 258, one probe
  per changed rule, none asking the engine). The recipe version moves with them, once.
- [ ] **Step 4: run green**, then every frames file (Task 2's command) and the guards that read the tree:
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/single-definition test/anchors.test.ts test/citations.test.ts test/deviation-refs.test.ts`,
  and `ccrc test -- ./node_modules/.bin/tsc --noEmit -p .` in `server/`.
- [ ] **Step 5: the task note**: the measured defect (main's answers), the readers table (section 2) as built with the
  legitimately-different reason, the red-first count, the mutants and their killing cases with the equivalent ones
  argued, the cost table of Task 3 (both masks, the pane-wide heavy card's share), the recorded panes, the versions (recipe
  moved once: old and new value; shape unchanged, citing its existing pin), the stated limits (a card of two borders
  either way round, a several-column heavy card, the one-space card end, a heavy card as wide as the pane), and any
  `D-TBD-<slug>`.
- [ ] **Step 6: commit** the probes and the note; push once; open the draft PR naming the ticket key in words; measure
  the fingerprint; send `wave-done`.

## Deviations found

- **D-9850** (Task 3, Step 1): the mutants ran in a scratch clone, one exact edit at a time, because the shared mutation
  runner mutates Python modules only and cannot edit `shared/framesReduce.ts` (precedent: the scratch-clone mutants of
  `docs/superpowers/programs/desktop-polish/box-frames-recipe.md`). The same 21 mutants and the same named cases; the
  task note holds the table.
