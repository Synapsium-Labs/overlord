# Console spacing carries: the task note (desktop polish wave 263, run 6196)

The note for wave 263, a closing wave of the desktop-polish close-out (the operator's decision of 2026-12-16: build the
defects in closing waves, each re-measured on main first). Its row in `closeout-carries.md` is "console spacing": four
spacing slips left by wave 182 (`console-spacing.md`), and five follow-ups from reviews 4057 and 4146. The worker wrote it
for the coordinator to fold into the ledger; nothing under the programme's existing notes or plans was edited.

Every claim says whether it was **measured** (read in a real Chrome on the sealed production build, or in a test run by
this wave) or **inferred**. Figures are CSS px. L/R is the pane's edge to the text's edge.

## 1. In short

| Item | On main | At the tip | How |
|---|---|---|---|
| 1. The digest's phone inset | 8 at 360 and 390, both skins | `--gutter`: 12 Instrument, 16 Refined | `digest.css`: the side pad is `--gutter` at every width |
| 2. The panes' first lines, Instrument, a desk, a mouse | the list's 44, a detail screen's 48 | 48 and 48; touch 52 and 52, unchanged | `instrument.css`: the list's first line sits `--sp-2` under the head band |
| 3. Refined above 1440 | Runs 72 and Waiting on you 56 at 1600; 232 and 216 at 1920 | 72 and 72; 232 and 232 | `refined.css`: Waiting on you takes the wide measure in Refined |
| 4. The run pages' Back strip | borrowed the item strip's class; excluded by `:not()` | its own class (`rd-strip`); no `:not()` | one shell in `ledgers.css`, each strip's own role values |
| 5(a), 5(e) | wording | this note, §6 | |
| 5(b), 5(d) | unpinned; a copied probe | pinned; a clone of the control | `console-spacing.browser.test.ts` |
| 5(c) | the steps' scope could not be observed | structural: the run strip has no `wi-nav` | item 4's split |

Kept, as wave 182 settled them (measured by the whole browser file and the gate, §5): the agreed scale, the item strip on
one line at 390 for a one-digit position, every phone control at least 44, the contrast gate's pass.

## 2. The measured base

Measured on main 7a330d6fd2, in Chrome (the shared build), both skins, both PHOSPHOR and light (identical figures in every
cell, diffed: spacing reads no colour), at 360, 390, 900, 1280, 1440, 1600 and 1920. The after figures are the same scratch
measure re-run at the tip of Task 4 (0fadaf9a9a) at 390, 900, 1280, 1440, 1600 and 1920 (its width set has no 360), and
every figure that moved is one of the three cures below; nothing else moved (the session screen's working clock aside).
At 360 the after figures are the browser cases' (the digest's phone case, and the run strip's and item strip's phone
cases, at 360 and 390 in both skins), not the scratch measure's.

The scratch measure and its baseline live in the worker session's temp root (its scratchpad's `measure/` folder:
`measure.config.ts`, `spacing.measure.test.ts`, `extra.measure.test.ts`, `digest.measure.test.ts`, `report.mjs`, the
`main*.jsonl` and `tip.jsonl` figures and `shots/`). They are throwaway and not committed.

## 3. Before and after, per item

### 3.1 Item 1: the digest's phone inset (measured)

| Skin, width | Digest head, day line, totals, rows: L/R, main | At the tip | Accounts body (the scaffold's `--gutter`) |
|---|---|---|---|
| Instrument 360, 390 | 8/8 | 12/12 | 12/12 |
| Refined 360, 390 | 8/8 | 16/16 | 16/16 |
| Both, 900 and wider | `--gutter` | unchanged | `--gutter` |

`.digest-screen` padded `--sp-2` and took `--gutter` only at a desk; its side pad is now `--gutter` at every width, as the
ledger roots' did in wave 182's fix round 1. No token moved.

### 3.2 Item 2: the 4 px between the panes' first lines (measured)

Instrument, every desk width from 900 to 1920, both palettes, the list in Status and Project mode, with and without the
lag line:

| Pointer | List column head row | List's first line, main | At the tip | A detail screen's first line |
|---|---|---|---|---|
| Mouse | a `--row-h` 32 box centred in the `--head-h` 40 band (4 to 36) | 44 | 48 | 48 |
| Touch | 0 to 44 | 52 | 52 | 52 |

Direction A (call 6037): the list's first line moves 4 down to 48, in the Instrument stylesheet alone; no detail screen
moves. The band's lower half is a named term, `--ins-band-inset: calc((var(--head-h) - var(--row-h)) / 2)`, set once on
Instrument's list column at a desk: 4 under a mouse, 0 under touch. The head row keeps its 4 above (the `.fleet` pad
is now that term), and the first line under it takes `--sp-2` plus the term. Under a banner the head row sits under the
banner's own gap, not in a head band, so there the old reading holds and the first line stays `--sp-2` under the row
(measured at 1280 under a disk-pressure banner, in Status and Project mode). Refined has no list head row of its own
(kept, as ruled), so the item is Instrument's alone.

### 3.3 Item 3: Refined above 1440 (measured)

Text start from the detail pane, Refined, both palettes:

| Width | Runs (`--page-max-wide` 1120) | Waiting on you, main (`--wl-measure` 72rem, 1152) | Waiting on you, tip |
|---|---|---|---|
| 1280 | 24 | 24 | 24 |
| 1440 | 24 | 24 | 24 |
| 1600 | 72 | 56 | 72 |
| 1920 | 232 | 216 | 232 |

Waiting on you's own list (the `.wl` that holds its `.wl-head`) takes the skin's wide measure in Refined's desk block, so
its column is Runs' 1120 and the two wide screens share one edge at every desk width. Instrument is unchanged: its
`--page-max-wide` is `none`, so Waiting keeps the ledgers' 72rem and starts at `--gutter`. Refined's `--gutter` steps from
24 to 32 at 1600 (`tokens.css`'s own step, which wave 182's scale table does not name); it is unchanged by this wave and
named here so the table's reader knows it.

### 3.4 Item 4 with 5(c): the run pages' Back strip (measured: no visible change)

The run pages' `WayStrip` is `<nav class="rd-strip">` (it was `wi-nav rd-strip`). The strip shell is written once in
`ledgers.css`, one selector list naming both strips (`.wi-nav, .rd-strip`), and the three places the strips differ are role
values each sets on itself: `--strip-inline` (the side pad), `--strip-max` (the cap) and `--strip-desk-top` (the pad above
at a desk). The item strip's are `--gutter`, `--wl-measure` and `--sp-2`; the run strip's (`run-detail.css`) are 0, `none`
and 0. Setting a property contends with no shell rule, so neither sheet's load order matters. At a desk both strips take
`margin-inline: var(--page-margin-inline)`; on the run strip, whose cap is `none` and whose width is the column's, it
computes to 0 in both skins (pinned). Back's own rules (its gap, its name's wrap) moved onto its own classes, written
once; the steps' rules stay the item strip's. The phone rule that gives the item strip's controls `--sp-2` side padding
names `.wi-nav` alone, so the `:not(.rd-strip)` is gone and the steps' scope is structural (5(c)).

Re-measured at the tip at 390, 900, 1280, 1440, 1600 and 1920, both skins and palettes: the run strip's box and its Back
button's box are equal to main's in all 376 figures (0 differ).

## 4. The cases and their mutants (measured)

All in `pwa/browser/console-spacing.browser.test.ts`. Each defect's case was red on main and green at the tip; each guard
has a mutant its assertion kills. Mutants were made with the edit tools and restored; nothing of them is committed.

| Item | Case (red on main) | Mutant | Its red |
|---|---|---|---|
| 1 | the phone: every ledger root, now the coordinator digest too (360, 390, both skins): 4 red, "starts 8 from the edge, against --gutter" | M1: the side pad back inside the desk block | the same 4 |
| 2 | Instrument at a desk, the list column read from the pane's top as `--head-h` then `--sp-2`, equal to Waiting's first line: 8 red, "expected 44 to be close to 48" | M2a: the band term dropped from the first line | 8 red, 44 against 48 |
| 2 | under a banner (1280; the banner drawn, then Status and Project mode): green on main, a pin | M2b: the banner rule dropped | "the head row to the first group: --sp-2: expected 12 to be close to 8" |
| 2 | under touch, 52 (4 cases): green on main, a pin | M2c: the term replaced by a literal 4px | "expected 56 to be close to 52" |
| 3 | Refined above 1440 (1600, 1920, both themes): Runs' and Waiting's left and right edges equal: 4 red, "left: Runs 472, Waiting on you 456" | M3a: the Refined rule deleted | the same 4 |
| 3 | Instrument above 1440: Waiting's max-width is 72rem and its left is `--gutter`: green on main, a pin | M3b: the rule unscoped into `ledgers.css` | "Waiting on you's max-width against 72rem: expected 'none' to be '1152px'" |
| 4 | the run strip no longer carries the item strip's class: 8 red on main, "expected 1 to be +0"; every other strip figure green on main | M4a: `wi-nav` back on the run strip | 12 red (the class, and Back's side padding 8 against 12) |
| 4 | the run strip is sticky on the phone | M4b: `.rd-strip` out of the phone list | "expected 'static' to be 'sticky'" |
| 4 | the run strip is a flex row | M4c: `.rd-strip` out of the shell list | "expected 'block' to be 'flex'" |
| 4 | the item strip's controls take `--sp-2` on the phone | M4d: `.wi-step` out of the phone rule | "expected [ 12, 12 ] to deeply equal [ 8, 8 ]" |
| 4 | the run strip has no side pad | M4e: `.rd-strip { --strip-inline: var(--gutter) }` | "expected [ 16, 16 ] to deeply equal [ +0, +0 ]" |
| 4 | Back's gap is `--sp-1`, on both strips | M4f: `.wi-back { gap }` deleted | 12 red, "Back's gap is --sp-1 4: expected NaN" |
| 5(b) | at a desk the item strip's pad above is `--sp-2` (1280, 1440, both skins): a pin | M5b-1: `.wi-nav { --strip-desk-top: var(--sp-3) }` | "expected 12 to be close to 8" |
| 5(b) | the same | M5b-2: `.wi-nav { --strip-desk-top: 0 }` | "expected +0 to be close to 8" |
| 5(b) | Back's top is `--sp-2` under the strip's top | M5b-3: at a desk, `.wi-nav .wi-back { margin-top: var(--sp-1) }` | "Back's top is 12 under the strip's top, against --sp-2 8" |
| 5(d) | the padding probe reads a hidden clone of each control placed outside both strips, and each control's pads are compared with its own clone's | M5d: the button's `fit` size `px-4` in the design system, with `.rd-strip .wi-back { padding-inline: var(--sp-3) }` | "against its clone's own 16: expected [ 12, 12 ] to deeply equal [ 16, 16 ]"; the old probe (a copied `px-3` span) read 12 and passed |

M5d edits the design system's source, which the app reads as source; each browser run builds the app once at its start, so
the mutant was measured on a run started after the edit, and after the restore (the design system's folder clean) on a
fresh run again.

## 5. The gate

Recorded in the wave-done mail, from the run on the pushed head: the whole browser file; the pwa unit suite and
typecheck; each alone, `item-nav`, `phone-bar`, `item-reading`, `one-waiting-page`, `digest-widths`, `calls-made`,
`sidebar-polish`, `instrument-desk` and `instrument-bar`, and `test/runs-broad.test.tsx`; the guards that read the browser
folder.

## 6. Words

### 6.1 Review 4057 (a): "every position"

`console-spacing.md` §1 says the item strip stays one line at 390 "in Instrument for every position". Measured on main on
a 105-item list at 390: Instrument's strip is one line through "9 of 105" and two lines from "10 of 105" (review 4057
saw 14 with its own fixture); Refined's is two lines at every position, "1 of 105" included. With 2 or 12 items Refined's
is one line while the position has one digit. So the sentence reads: the item strip stays one line at 390 for a one-digit
position (in Refined measured on lists of 2 and 12 items; on a 105-item list "of 105" alone wraps it). Wave 182's settled
figure is that one; this wave keeps it.

### 6.2 Review 4146 (e): the unheaded lines at the end of §17.5

The last four lines of `console-spacing.md` §17.5 (the landing line held the pull request on a conflict with main in the
generated review lab fixture; the branch merged that base once, 2e59e173ef, and regenerated the file) have no heading,
and record no test run on the merged head. Read them as fix round 3's own record of its absorb before landing, not as part
of §17.5's evidence: §17.5's tables, and the ledger row's last worker evidence for the round (review 4044's 17 browser
files green on the head merged with `397cccdc92`), were run before that absorb. No test run on 2e59e173ef is recorded in
the note or the row; what ran on it is the merge queue's (inferred: the queue runs the whole Linux suite before a merge).
Proposed for the fold: a heading of their own after §17.5, "The absorb before landing", carrying that sentence.

## 7. Unmeasured

- Instrument at 1920: the run page and the session (the scratch measure's run page did not draw there, on main as at the
  tip; at 1920 Instrument's Runs opens a run beside its list). The session is 16 at every other desk width.
- Widths between 1440 and 1600 (inferred: the parting began where the pane passed 1120; the shared measure closes it at
  every width).
- A real touch laptop (touch at a desk was emulated).
- The scratch re-measure at the tip at 360 (above: the browser cases hold that width).

Carried (the final review's minors, none needed before merge): the Instrument above-1440 case reads the cap and the left
edge, not the right. Two more minors were carried here at the first push, and fix round 1 closed both (§10): the hook's
`:has(> .wl-head)` had no case, and the padding helper had an ancestor check that cannot fire and an unchecked `closest()`.

## 8. Deviations

The wave's one deviation is D-9883, defined in the plan's Deviations found (issued by the coordinator for the
placeholder this wave wrote while it waited): wave 182's ruling 4, "head row to first line `--sp-2`", is read from the
`--head-h` head band for Instrument's list column at a desk, not from its own `--row-h` row (item 2, direction A, calls
6037 and 6043). Under touch the two are the same box, and under a banner the old reading holds. The plan's Global
Constraints say so, and the cases that said "head row then --sp-2" were retitled "--sp-2 under the head band".

No other departure: the strips' shell is one selector list, so the go's alternative (a deviation for two lists) was not
needed.

## 9. Process

- The plan was amended on the go with changes (call 6043) in its own commit, da0d5abbf1, before the first source edit.
- One slip: that amendment's Task 3 text was rewritten with a script's string replace rather than the edit tools, against
  the standing rule that every tree edit goes through the file tools. The content is what the go asked; every later edit
  used the edit tools.
- Ledger-Edit: not needed. This note is new in this pull request, and no existing file under the programme notes folder or
  the plans folder is edited.

## 10. Fix round 1 (review 6235, call 6143)

Review 6235 read the branch at fc832ce593. It found two important gaps, F1 and F2, both in the test file, and four advisory
points, F3 to F6. Each new or changed case below was written against its mutant: first it was shown that the mutant passed
(or that no case existed), then the mutant was run red, then restored and run green. The mutants were made with the edit
tools and restored; none is committed.

| Finding | Case | Mutant | Before the fix | Red with the fix | Green after the restore |
|---|---|---|---|---|---|
| F1 | the padding probe's copy of each control drops the two classes its call sites add (`wi-back`, `wi-step`), so it carries the Button's own classes alone; the run pages' Back (360, 390, both skins) and the desk item strip's Back, Previous and Next (1280, 1440, both skins) | S2: `.wi-back { gap: var(--sp-1); padding-inline: var(--sp-2); }`, unlayered, at the end of `ledgers.css` | 8 of 8 passed: the copy wore `wi-back` and took the same 8 | 8 red (4 run strip, 4 desk strip): "against its clone's own 12: expected [ 8, 8 ] to deeply equal [ 12, 12 ]" | 8 pass |
| F1 | the same run-strip cases | M5d, as in §4: the Button's `fit` size `px-4` in the design system, with `.rd-strip .wi-back { padding-inline: var(--sp-3) }` | red, as in §4 | still red, 4 (the run strip; the desk family, which the `.rd-strip` rule never reaches, passes): "against its clone's own 16: expected [ 12, 12 ] to deeply equal [ 16, 16 ]" | 4 pass; the design system's folder clean |
| F2 | Refined, 1600 and 1920, both themes (4 cases): a programme's held Waiting list (`/programmes/prog-b/waiting`, a `.wl` inside the programme's own `.wl.pv`) is drawn, has no `.wl-head` of its own, and its max-width is 72rem as the document computes it | M-F2: the hook `.ref-frame .wl:has(> .wl-head)` widened to `.ref-frame .wl` | no case | 4 red: "the held list's max-width against 72rem: expected '1120px' to be '1152px'" | the describe's 12 pass |

- F4: the comment over the one-reading-column rule in `ledgers.css` now says that the unscoped Waiting on you list in
  Refined at a desk takes `--page-max-wide`; every other list keeps 72rem. Only the comment changed.
- F5: `controlPads` no longer has the ancestor check that could not fire. A control outside any strip now throws the helper's
  own message, naming its selector, instead of a TypeError. The doc comment says what the helper reads and its two throws:
  that message, and the check that the strip's parent is not itself inside a strip.
- The whole browser file was run alone at the round's head: 119 of 119 (115, plus F2's 4), in 538 s. The `pwa` typecheck is
  clean; it waited 1047 s in the queue for a heavy slot. One startup flake ("No test files found") was retried once.

Carried to the programme's closeout, unchanged this round:

- F3: three declarations the refactor moved have no case. They are `.wi-back-name`'s `overflow-wrap` and `text-align`,
  `.wi-nav .wi-step`'s gap, and the phone sticky strips' `z-index`. They had no case on main either.
- F6: the head commit's plan edit went beyond the Deviations found section, because it swapped the deviation placeholder
  for D-9883 on two more lines. Also, the amendment commit's message names call 6043, whose text is not in the tree.

## 11. Fix round 2: the merge queue's red (call 6187)

The merge queue's run at ffe9d7438e failed three real-Chrome cases in a file this wave had not touched,
`pwa/browser/fleet-toggle-row.browser.test.ts`. They are in the describe "Instrument's desk toggle row, in a real Chrome",
in the case "the head row, the switch and New project hold one box in both modes, the chooser's line on the rhythm", under a
fine pointer at 900, 1280 and 1440. Its assertion "the gap above the chooser is --sp-2" read the chooser from the `--row-h`
row and got 12 against 8. Those 4 px are what D-9883 adds on purpose, so this was a second copy of the pin that Task 2 Step 1
rewrote in this wave's own cases. The pull request's own checks do not run the browser leg, so neither the fast run nor
this wave's gate saw it. Main had not touched those paths since the base.

The fix is test only. The one assertion now reads the chooser's line `--sp-2` under the `--head-h` band, from the pane's
top inside its border, as this file's own cases measure it: the chooser's top less the pane's top equals `--head-h` plus
`--sp-2`. Under touch the row fills the band, so both readings are the same number, and the touch reading is kept as it was.
No stylesheet or product code changed.

| Case | Mutant | At ffe9d7438e | Red with the fix | Green after the restore |
|---|---|---|---|---|
| the chooser's line on the rhythm, fine pointer at 900, 1280 and 1440 | `+ var(--ins-band-inset)` dropped from the `.ins-head-row + *` margin in the Instrument sheet (main's reading) | 3 red, 11 pass: "the gap above the chooser is --sp-2: expected 12 to be close to 8" | 3 red, 11 pass (the touch cases stay green): "the chooser's line is --sp-2 under the head band from the pane's top (D-9883): expected 44 to be close to 48" | 14 of 14 pass |

The mutant was made with the edit tools and restored with them; the source and design-system folders show no diff. Measured
at the round's commit, in a real Chrome through the test slice:

- The six browser files that read the Instrument list column's head row or its pane, run together: 197 of 197. They are the
  desk toggle row file 14, `instrument-desk` 33, `instrument-group-seen` 8 (also alone: 8 of 8), `sidebar-polish` 26,
  `item-nav` 54 and `phone-bar` 62. The search was for the head row's parts (`.ins-head-row`, `.ins-lag`, `.bucket-bar`,
  `.ins-group-head`, `.fleet-new-project`, `.ins-toggle`) and the column's pane (`.shell-nav .fleet`).
- This wave's own file, `console-spacing`, alone: 119 of 119, in 468 s.
