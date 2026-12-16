# Wave 258: the heavy vertical bar, read where decoration joins rows

Task note for desktop-polish wave 258, ticket `frames-decoration-heavy-bar`. The plan is
`docs/superpowers/plans/2026-12-16-frames-decoration-heavy-bar.md`; the recipe it amends is
`docs/superpowers/plans/2026-11-26-box-frames-recipe.md` (section 5.2) with its note
`docs/superpowers/programs/desktop-polish/box-frames-recipe.md`. The coordinator ruled the plan (call 5960) and the cost
(call 5996). Claims are labelled **measured**, **read** (from the code) or **inferred**. Nothing here ran Claude Code and
nothing reached a real box: every figure comes from the reducer driven on made-up frames and on the recorded panes. Every
value in a case or a table is made up.

## 1. In short

- **The defect (measured on main).** A card drawn with the heavy vertical bar (U+2503) hid a wrapped string from the
  frames reducer. A two-row heavy card holding a 32-hex id, an address, an account word or a model row's path tail split
  across its rows was kept on the box and cleared by the server's check, so it would have been stored. The same card
  drawn with the light bar was refused. A key so split was kept on the box and refused `masked` only by the server's live
  masker.
- **Why.** `cardWrapsInto` spelled the light bar, and `spans`, the one reader of a row's edges, reads
  `FRAMES_DECORATION`, which holds only the light bar. So heavy-card rows were never chained, and no chain reading
  stripped the bar at a break.
- **The cure.** A second set, `FRAMES_JOIN_DECORATION` (the decoration list plus the heavy bar, derived, defined once
  beside the list), and a join reading beside main's in every reader where decoration joins rows or strips a break and
  where it can change an answer. A reader refuses when either reading hits. The readers where decoration keeps text
  stay on main's reading. The shape rule is untouched.
- **It only tightens (measured).** Over 282,000 generated frames in 8 configurations: no frame main refuses is kept at the
  tip, and no frame both keep stores a different text. 0 of the recorded panes differ.
- **The recipe version moved once**, `f8fec5d143bee0ed` to `398707bad9712e6e`, by seven probes added in one commit. The
  shape version did not move.
- **Ruling: accepted** (call 5996). The measured cost stands and the design lands unchanged (section 6).

## 2. The readers of the list, as built

All in `shared/framesReduce.ts`. "Union" means the reader answers as main does or as it does with the join reading, and
refuses or chains when either does. This is the plan's section 2, as built.

| Reader | What decoration does there | As built |
|---|---|---|
| `cardWrapsInto` (the card arm) | joins two rows into a chain | union: a heavy arm beside the light one |
| `joinedReadings` (chains, the matcher on mixed chains) | strips the breaks | union: main's two readings, then the same two built from `joinSpans` |
| `straddlesTheChain` (the replaced row's straddle) | strips the breaks | union: its loop runs once with `spans`, once with `joinSpans` |
| `privateFrom`'s strip reading (the box-string wrap rule) | strips the break | union: a third strip mode; its empty-row stop keeps main's reading |
| the next row in `runsToTheEdge`'s and `tokenRowAtTheEdge`'s straddle tests | strips the next row's lead | union at each of the two sites, through `nextRowContents` |
| `pathTail` | strips the next row's lead | union |
| `endsInToken` | strips a row's tail | union; answers only on the server's check |
| `pathOffTheEdge` (tail and full-row arm), the token-row arm's slash test | strips the next row's lead | main's reading (`nextRowContent` alone) |
| `rowIsOurs` (rule 2) | KEEPS a row byte for byte | main's reading |
| `runsToTheEdge`'s last-character test | a decoration last character means "not at the edge" | main's reading |
| `tokenRowAtTheEdge`'s last-character test | likewise | main's reading |
| `replaced` | changes the stored text | main's reading |
| `shared/framesShape.ts` | the shape's tokens | untouched |

**Why a second set is legitimately different (the consolidation rule).** The two readings point in opposite safety
directions. Rule 2's reading of decoration KEEPS text, so a bar added to that list keeps more. These readings JOIN rows
only to refuse more. The light bar sits on the keeping list since the owner's corrected rule 2, and moving the heavy bar
onto it would loosen: measured on main, it keeps three frames main refuses (Review Focus 4 and 5 of the plan, and the token
row padded to the edge that ends in the bar). Those three are cases at the tip, so a later move of the bar onto the shared
list goes red (the `naiveList` mutant, section 4). The set is derived from the list, never a second hand-kept list, and
the bar has one spelling, `HEAVY_BAR`.

**Where a union can change no answer (read).** `joinSpans` strips a superset of what `spans` strips, so a row's join
content is always a substring of its main content. A `/` found in the join content is therefore found in main's. That is
why `pathOffTheEdge` and the token-row arm's slash test keep main's single reading. `pathTail` is different: it reads the
content's FIRST run, and stripping the bar can bring a `/` into it, so its union stays.

**No hit is lost when a chain lengthens (read, then measured).** A heavy link can extend or merge one of main's chains.
A heavy-arm link needs the row to end in the bar, so main's tail there is empty and main's reading of the row is
unchanged, and the next row's main content starts with the bar, so no boundary main read at that row's start is affected.
The cost run measured it: (a) is 0 in every configuration (section 5).

**The comment carry.** Task 2 added `nextRowContents`, used in the straddle tests of `runsToTheEdge` and
`tokenRowAtTheEdge`. The doc comments on `nextRowContent`, `runsToTheEdge` and `tokenRowAtTheEdge` no longer say they have
one reader or are read one way; this task made them say what the code does (a comment-only change).

## 3. The red-first counts

| Step | Command (from `server/`, through `ccrc test --`) | Red before | Green after |
|---|---|---|---|
| Task 1, the heavy card arm and the chain readings | `vitest run test/frames-reduce.test.ts` | 6 failed, 226 passed | 232 passed |
| Task 2, the other readers that strip | same | 5 failed, 235 passed (the light control then split into its own case) | 241 passed; the 8 frames files, 406 tests |
| Task 4, the probes | same | probe table: length 61, wanted 68; the recipe version's literal pin in `recipe-hash.test.ts` | 241 passed |

Task 1's six: the heavy card arm refusal at 20 and at 220 columns (the key card answered `reduced`), the heavy card as
wide as the pane at 20, the path-in-a-card heavy twin at 20 and 220, and the join decoration pin (no export). Task 2's
five: the wrap rule (both heavy-card shapes), the edge straddle, the token-row straddle, the path tail after a token row,
and `endsInToken` on the server's check. The light-bar controls and the three pinned frames passed on main in both tasks.

## 4. The mutants (measured, in a scratch clone)

**D-9850.** The plan's Task 3 Step 1 names the shared mutation runner, which mutates Python modules only and cannot edit
`shared/framesReduce.ts`. So the mutants ran in a scratch clone of the tip in the session's temp root, one exact-text
edit at a time (asserted to occur once), the reducer's test file run once for each, the file restored and the clone's
status checked clean after each. This is the box frames note's own precedent (its scratch-clone mutants). The same 21
mutants and the same named cases as the plan.

**21 mutants: 20 killed, 0 survived, 1 equivalent.** The baseline is 241 of 241 passing.

| Mutant (the edit) | Red | Killed by |
|---|---|---|
| `noJoinBar` (the bar left out of the join set) | 11 | the heavy straddle, edge and path-tail cases |
| `noHeavyArm` (the heavy card arm returns false) | 3 | the heavy card arm's refusals |
| `hvFirstLead`, `hvNextLead` (an arm condition dropped) | 2 each | `the heavy card arm's conditions, each alone` |
| `hvFirstTail` (the end pattern loosened to any spaces) | 2 | the same case, the two-space frame |
| `hvFirstHeavyInside`, `hvNextHeavyInside`, `hvFirstLightInside`, `hvNextLightInside` | 2 each | the same case, each its own frame |
| `noJoinReadings` (`joinedReadings`' join readings dropped) | 3 | the heavy card refusals |
| `noJoinStraddle` (`straddlesTheChain`'s join loop dropped) | 2 | the heavy path-in-a-card straddle |
| `noJoinWrap` (`privateFrom`'s join mode dropped) | 1 | the heavy-card box-string wrap |
| `joinStop` (the wrap rule's empty-row stop reads `joinSpans`) | 1 | the border-only heavy middle row |
| `nextJoinEdge` (`runsToTheEdge` back to `nextRowContent`) | 1 | the edge straddle |
| `nextJoinToken` (`tokenRowAtTheEdge` back to `nextRowContent`) | 1 | the token-row straddle |
| `noJoinPathTail`, `noJoinEndsInToken` | 1 each | the path tail after a token row; the check's `endsInToken` case |
| `oursJoin` (rule 2 reads the join set) | 1 | Review Focus 4 (a full row, then a heavy row of ours) |
| `edgeLastJoin` (`runsToTheEdge`'s last character reads the join set) | 2 | Review Focus 5 (a full row ending in the bar) |
| `naiveList` (the bar added to the decoration list) | 7 | the three pinned keeping-reader frames, the list's pin, the join pin, the border-only middle row, the 20-column pane-wide heavy card |
| `tokenLastJoin` (`tokenRowAtTheEdge`'s last character reads the join set) | 0 | none: equivalent, argued below |

The `hv*` mutants each fail on the first frame the plan names for them: the loop of the conditions case stops at its first
failing frame, and each mutant's first failing frame is its own. `noJoinReadings` fails the key card first, so the address,
hex, model and account heavy cards were run singly through it as well: under `noJoinReadings`, `noHeavyArm` and `noJoinBar`
each of the five is KEPT, and at the tip each is refused (the key `masked`, the other four `private-shape`).

**`tokenLastJoin` is equivalent (read, plan review S2).** The test asks whether a token row's last character is a
decoration other than a space, to say a border closes the row. Read it with the join set and the only new character it
adds is the heavy bar. But `replaced` keeps only `spans`' lead and tail, and the heavy bar is content to `spans`, so on
the box a replaced token row never ends in the bar. On the server's check, main's `endsInToken` is false for a row that
ends in the bar, so such a row never reaches the arm. The join reading's last character is then always a character the
main reading also sees, so the test's keep or refuse answer cannot differ and no frame separates the two. The frame first
measured for this reader (a token row padded to the edge ending in the bar, then `'ne Doe/pro rest'`) is refused by
`pathOffTheEdge` first. It stays a case because the naive list move keeps it, but it does not separate the two. The
mutant reds nothing, as the plan expected.

## 5. The cost against main (measured)

282,000 generated frames, each run by main's reducer (base `41dff24c9f`) and the tip, in 8 configurations: the mask
(the default, or the server's live masker) by the scan (none, or the committed matcher) by the box list (none, or five
strings). A seeded generator (seed 258) at 20, 24, 40, 80 and 220 columns, each drawing hard wrapped and word wrapped.

- **Fuzz, 162,000 frames:** 9 drawings (bare, light card, heavy card, a card light on one side and heavy on the other
  both ways, a pane-wide light and a pane-wide heavy card, and two chains mixing a heavy break with an edge and a light
  break), rows drawn from made-up keys, hex runs, a JWT, credential fields, addresses, hosts, an email, model and account
  words, paths and the box strings.
- **Prose, 120,000 frames:** 2,400 paragraphs sampled from this repository's own docs, drawn bare, in a light card, a
  heavy card, a pane-wide light card and a pane-wide heavy card.

| Count | Result, all 8 configurations |
|---|---|
| (a) main refuses, the tip keeps | **0** |
| (b) both keep, the stored text differs | **0** |
| (d) the tip keeps, its check with the live masker refuses | 0 under the live masker; under the default masker see below |
| (c) new refusals (main keeps, the tip refuses) | by word, only `private-shape` and `masked`; no `private-name`, `not-a-frame` or `status-row` |

**(d) under the default masker.** 4,065 to 4,490 a configuration, all in the fuzz drawings with a card light on one side
and heavy on the other (and the chains carrying such a break). The tip, like main, does not chain such a card (a stated
limit, section 8), so a key wrapped in one is kept by the box's default masker and refused `masked` by the server's live
masker. For every one of them main keeps the same text and main's own check refuses it too (0 where main's check accepts),
so it is the documented difference between the box's and the server's maskers, not this change.

**The share of prose that main keeps and the tip newly refuses** (default mask, no scan, no box list; the other
configurations are within 0.1 point):

| Drawing | New refusals / main kept | Share |
|---|---|---|
| bare | 0 / 18,407 | 0.00% |
| light card | 0 / 20,827 | 0.00% |
| pane-wide light card | 0 / 21,502 | 0.00% |
| heavy card (narrower than the pane) | 1,596 / 22,711 | 7.03% |
| pane-wide heavy card | 316 / 16,700 | 1.89% |
| **all prose** | **1,912 / 100,147** | **1.91%** |

Under the live masker the same rows are 7.02% (heavy), 1.89% (pane-wide heavy) and 1.90% (all prose). The new prose
refusals are almost all `private-shape` (1,893 of 1,915 in the first configuration), with 22 `masked`; under the live masker
`masked` is 3. The bare, light and pane-wide light controls change by exactly 0 frames.

The final review's own fuzz (160,000 frames, two seeds) agreed with (a) 0 and (b) 0, and found that about 0.3% of the
frames both main and the tip refuse now carry a different refusal word, because an earlier rule (for example `pathTail`)
now fires first. Only-tighten counts keep and refuse, so a word change is not a loosening, but a reader that counts
refusals by word will see it.

**This passed the plan's 1% line**, so the figures went to the coordinator for a ruling before any push. **Parity
argument:** a card in prose is refused at a rate that does not depend on the bar. Main already refuses 13.2% of the prose
frames it draws in a light card (20,827 of 24,000 kept), and the tip refuses 12.0% of the prose frames drawn in a heavy
card (21,115 of 24,000 kept). The heavy card now costs about what the light card already does. The fuzz drawings are
shapes deliberately wrapped across a heavy break, so their high shares (65.1% for the heavy card, 53.2% pane-wide, 3.4% for
mixed sides, 14.2% for the chains) are the rule firing where main did not, not a measure of real text.

**Ruling: accepted (call 5996).** The measured cost stands and the design lands unchanged: only-tighten holds at (a) 0 and
(b) 0 in all 8 configurations, the 20 non-equivalent mutants are killed, every new prose refusal is `private-shape` or
`masked`, and a heavy card costs about what a light card already does on main.

## 6. The recorded panes (measured)

160 files under the panes' fixture folder (any depth), 143 met by the recipe (a file with no rule row under its top row
is not a frame the recipe meets; 17 skipped). The harness reproduces the existing test's pinned figures on that test's file
set (132 checked, 128 reduced). Each file ran through main and the tip in the same 8 configurations: **0 files differ**,
in all 1,144 runs. 0 of the files hold the heavy bar, so the panes do not exercise the change; the zero is the cost-free
half of the claim, and the generated frames are the other half.

## 7. The probes and the versions

One probe per changed rule (review S4), each kept by main's reducer and refused at the tip, all in one commit so the
recipe version moves once. Run as `reducerFingerprint` runs a probe (pane 40x6, the frame boxed between two rules with the
capture's status row, the box list of six strings, scan none, default mask). **Measured on main and the tip:** all seven
separate as stated, so none was redrawn.

| # in the table | Rule | Frame (as given) | Main | Tip |
|---|---|---|---|---|
| 58 | the heavy card arm | `┃ key sk-ant-ap ┃` over `┃ i03-abcdefgh  ┃` | kept | `masked` |
| 59 | the chain's join readings | 36 x's, ` Son`, then `┃net 4 here` | kept | `private-shape` |
| 60 | the straddle's join loop | a model row's path head at a heavy card's border, its tail in the next card row | kept | `private-shape` |
| 61 | the wrap rule's join mode | `seen Ann ┃` over `┃ Lee here` | kept | `private-shape` |
| 62 | the edge test's next row | 35 x's, ` /pr`, then the bar, a wide character, `ject rest` | kept | `private-shape` |
| 63 | the token-row test's next row | `Haiku 9` padded to the edge, then the bar, a wide character, `ne Doe/pro rest` | kept | `private-shape` |
| 64 | `pathTail`'s join half | `Haiku 9 here` over `┃ /x tail` | kept | `private-shape` |

Each probe returns to KEPT under its own rule's mutant (probe 1 under `noJoinBar`, `noHeavyArm` and `noJoinReadings`; 2
under `noJoinBar` and `noJoinReadings`; 3 under `noJoinBar`, `noHeavyArm` and `noJoinStraddle`; 4 under `noJoinBar` and
`noJoinWrap`; 5 under `nextJoinEdge`; 6 under `nextJoinToken`; 7 under `noJoinPathTail`), so no probe is held by another's
rule alone. `endsInToken`'s join half answers only on the server's check of a received text, so the table cannot hold it
and its case does, as the table's comment says.

- **The recipe version moved once.** `FRAMES_RECIPE_VERSION` is computed from `reducerFingerprint()`: **before the first
  edit `f8fec5d143bee0ed`, after the last `398707bad9712e6e`** (the table grew from 61 answers to 68, the seven new ones
  before the three status answers). `server/test/frames-capture.test.ts` holds that it equals `framesRecipeVersionOf` of
  the fingerprint. `server/test/recipe-hash.test.ts` also pins the literal, and its pin moved with it in this commit (the
  plan did not name that file; it is the one place the value is spelled).
- **The shape version did not move.** `FRAME_SHAPE_VERSION` keeps its existing pin, `0c5ce52bcb608c17`, in
  `server/test/frames-shape.test.ts`; `shared/framesShape.ts` is untouched and no second literal was added.
- **What a version move means.** Frames stored under the old recipe version compare against nothing at the new one, as at
  every earlier recipe move. No stored text changes: (b) is 0.

## 8. Stated limits (pinned by cases, each kept or refused as stated)

- **A card with two borders either way round** (light on one side, heavy on the other): chained by neither arm, each of
  which asks one border on both rows. Pinned kept both ways. A key wrapped in one is kept by the box's default masker and
  refused `masked` by the server's live masker (section 5's (d)); main shares this.
- **A heavy card of several columns** (a bar inside the content): not chained by the heavy arm, as the light arm does not
  chain one. Pinned kept, one frame per condition of the arm.
- **The one-space card end.** The heavy arm's end pattern is one optional space, then the bar. A card row whose tail is
  longer (a row padded two spaces past its content) is not chained. Pinned kept, and the `hvFirstTail` mutant (loosened to
  any spaces) is killed by it. The plan review measured that at an inner width of 13 the address and account cards are kept
  for this reason.
- **A heavy card as wide as the pane.** The EDGE arm chains it whatever its padding (the bar is not decoration to the edge
  test), and the join reading then refuses what it holds where the same light card is kept. It only tightens; pinned at 20
  columns, with its light twin kept. This is the 1.89% pane-wide share of section 5.
- **A decoration on the keeping readers is still main's reading.** A row of ours drawn inside heavy bars after a row at the
  edge is read by rules 3 to 9 as on main (Review Focus 4), and a full-width row ending in the bar is at the edge (Review
  Focus 5). Pinned refused, as main refuses them.

## 9. Departures

- **D-9850:** the mutants ran in a scratch clone, one exact edit at a time, because the shared mutation runner mutates
  Python modules only (section 4). It is the one entry in the plan's `## Deviations found`.
- **The probe table's literal pin.** The plan did not name `server/test/recipe-hash.test.ts`, which pins the recipe
  version as a literal, so the pin moved in the same commit as the probes (section 7). Not a deviation of the design.
