# Sidebar carries (desktop polish wave 276)

The carries from wave 227's review rounds 2 and 3 (tickets `visual-polish-r2-sidebar-review-4854-carries` and
`visual-polish-r2-sidebar-review-4871-carries`). Each finding was a claim about an older head, so each was measured
again on main `b00b4ab4a0` before anything was planned. Plan: `docs/superpowers/plans/2026-12-19-sidebar-carries.md`.
Rulings: the coordinator's calls 6731 (what to cure and how) and 6732 (go), call 6772, on a structured ask during the build, which
withdrew D (below), and call 6813, which ruled fix round 1 on review run 6472's report.

## How it was measured

A scratch probe over the production build, in a clone under the session temp root, never in the work tree. It ran in
Chromium 1243's headless shell, because the full binary refuses the temp root's long socket path. The views: Refined
and Instrument, Phosphor (dark) and light, at 320, 390, 768 and 1280. Each view was measured as drawn and again under
the WCAG 1.4.12 text-spacing overrides (line height 1.5, letter spacing 0.12em, word spacing 0.16em, paragraph spacing
2em). The rows: the stress row (a worktree with a PR, "working · ctx 95% · stalled 3h 1m"), and two main checkouts with
no workspace, PR or hold, so no context fact. The first is stalled 3h 1m; the second is stalled 13h 59m, whose marker is
14 px longer. No picture is committed.

## Findings

| Finding | On main | Ruling | After |
|---|---|---|---|
| A. Instrument's desk Status view: a row with no context fact packs its attention words left when its state word drops | Reproduced. The 13h 59m main checkout at 1280 is 48.0 px short of the right edge, in both themes. Under text spacing the 3h 1m main checkout is 19.3 px short and the 13h 59m one 2.4 px (both from the probe: the red case stops at its first figure, 48.0). | Cure | 0 px for every row at 1280, as drawn and under text spacing, in both themes |
| B. The status line's `justify-content: flex-end` has no guard | Reproduced. With it deleted in a clone, 342 browser cases (sidebar-polish, instrument-desk, role-fact, delegation-rows, row-fit) and 131 unit cases (fleet-css, instrument-list) all pass, while the probe measured the words moving right by 24 to 345 px (the guard's own line-start check reads 9 to 329, below) | Guard | The line-start check in every view except Instrument's desk Status view |
| C1. The middot admitted to the contrast audit by name, not measured | Not reproduced. Wave 227's fix round 2 gave it a rule of its own; the gate measures it, 12 pairs, 5.44 to 6.38 (on the card, the one ground its entry then named; the mutant that reds this on a measured figure is C, M1) | Closed as measured | — |
| C2. Its ground entry names only the card | Reproduced, and wider than reported. Instrument draws its rows on the page in every view, phones included, and a selected row at a desk sits on the accent tint. Live contrast: card 5.77 / 5.70, page 6.23 / 5.25, tint 4.94 / 4.88 (dark / light). | Cure, then corrected in fix round 1 (D-10007) | The entry gates one ground, the selected row's tint, because the gate reads an entry's grounds as one paint stack and cannot measure alternatives. The tint is the worst of the three for this ink in every palette (4.52 to 5.48; the card reads 5.44 to 6.38 and the page 4.88 to 8.13), and the gate's 12 lines for the rule measure it, worst 4.52 (Gruvbox dark). The card and the page are held by the token contract's `ink-tertiary` surface and page pairs, the tint also by `SELECTED_ROW_INKS`. A case in `contrast.test.ts` measures, with the auditor's own ratio over all 12 palettes, that the tint stays the lowest and that the entry's figure is that lowest; mutants M-F2a (a palette's card made worse than its tint) and M-F2c (the entry moved to the page, its literal moved with it) red it on measured figures. The gate stays at ALL 15444 PASS and the uncovered census at 181. |
| C3. The entry's last sentence names the achromatic group | Reproduced | Cure | It names `SELECTED_ROW_INKS` |
| D. The middot in the state word's UI font | Reproduced in part. From the state word's text to the marker's text is 10.0 px (a 2 px Geist dot), against 15 with the mono dot. Under text spacing it is 11.5 px: tighter than the marker's own middots, though not glued. | Cure (a), the mono dot; then **withdrawn** (see below) | Unchanged: 10.0 px, and 11.5 under text spacing |
| E. The Class chooser | Reproduced, both halves. With Automatic in force, Shift+Tab focused "Haiku", then the trigger. The accessibility tree read dialog "Class", then group "Class". | Cure (a): the panel is labelled by its trigger | Shift+Tab visits no choice. The panel reads "Class: Automatic" ("Class: Default" after a pick), and its group keeps its visible legend "Class". |
| F. Test integrity in the sidebar browser cases | All six reproduced (see below) | Cure | See below |
| G. Stale words | The three source files were not reproduced (wave 227's fix round 2 rewrote them). The jsdom file's header and the browser file's timer comment were reproduced. | Cure for the two | See below |
| H. Under text spacing at 320 the attention words are cut | Reproduced. "As designed" still holds. | No change | — |

### A and B, how

The desk rule for every Instrument row's status line now carries `justify-content: flex-start`, which `row-reverse`
puts at the right. The float rule for a row with a context fact no longer repeats it, so one rule owns it. Below the
desk, and at Refined's desk, the line still packs from its start (fleet.css's `flex-end` in `row-reverse`), under the
name.

At Instrument's desk the new `flex-start` overrides fleet.css's `flex-end`, so the flush-right check there cannot see
the `flex-end` deleted. B's guard is therefore the line-start check in the other views. The coordinator confirmed this
reading at the go.

### D, withdrawn

The mono dot was built (ruling D(a)), with a gap case that its mutant turned red: 15.0 px as drawn and 16.5 under text
spacing, against 10.0 and 11.5 in the UI font. It makes the status line 5 px wider, and the final evidence run found what
that costs. In `instrument-desk`, at 1600, the needs-you row `project-a-review-wave-two` must be two lines, with its state
word on the context line (T3b, D-7252). On main it fits with 0 px to spare: the context 180, the status line 115 and the
float's 8 px gap fill the row's 303 px. With the mono dot the status line is 120, so the row became three lines in both
themes: red at the tip, green on main.

The coordinator ruled on a structured ask to withdraw D. The dot stays in the UI font, and the two-line row stays as
settled. A 10 px gap between the words is tighter than the marker's own middots, but not glued. The mono dot and its gap
case were taken out; the comment naming the middot's three grounds (finding C) stays, corrected in fix round 1 to say the gate measures the worst of them, the tint. Two things the build added for D's sake went with it:
the 390 text-spacing pass that pinned its side effect (Instrument dropping its state word there), and the gap floors
(below). The flush cases still pin that every row at Instrument's desk keeps its state word whole or gone, never cut, and
its marker uncut, as drawn and under text spacing.

### H, the figures (no change)

Under text spacing, Refined at 320 needs 204 px of a 186 px line for the marker ("stalled 3…", cut 18 px), in both
themes. Refined's desk at 1280 is the same, 204 of 185. Instrument at 320 fits "stalled 3h 1m" with 0.3 px to spare and
cuts "stalled 13h 59m" by 17 px. Drawn without the overrides, nothing is cut in any view. The line's `title` and the
row button's description carry the whole line ("working · ctx 95% · stalled 3h 1m") in every view.

### F and G

| F item | On main | Now |
|---|---|---|
| 1. Chip heights | `max - min <= 1`, skipped when no chip is found; Instrument's Status view has none | Refined's views and Instrument's desk in Project mode must find a chip, and every chip must be at most 24 px (20 measured; the stretched chips were 32 and 44). |
| 2. The 43.5 px floor at a desk | Checked only on Refined's desk New project door | Refined's desk chooser must be at least 43.5 (44 measured). Instrument's desk door and its Project-mode chooser must each reach their own `--row-h` floor (32 measured, against a `--row-h` of 32, by design under a fine pointer). `--row-h` is read from a probe box in the column and must itself be at least 32, so an unresolved variable cannot drop the floor to 0. |
| 3. `markerGap` | Bounded on one side, `<= 1` only | Must also be at least -0.5, in the single, busy and flush cases. |
| 4. The middot | Its computed `content` only | It must also be painted: visible, not `display: none`, a colour with alpha after its own opacity and the state word's and every ancestor's are folded in (fix round 1), and at least 4.5 against its composited ground (4.94 to 6.23 measured). The mutants that red it on a measured figure: F4 (`color: transparent`) and M-F3 (`opacity: 0`). |
| 5. `overflow-clip-margin` | Parsed with `|| 0` | Parsed with no fallback, and must be 12 in every view. |
| 6. The whole state word | Pinned at 390 and 768 only | Also pinned at Instrument's desk 1280, on the main checkout, with its painted dot. The stress row is whole there while its stall reads "3h" and drops once it reads "3h 1m", and Refined's 185 px desk column never fits the line. |

Task 4's review also asked for three things in the same file. The focus log's two `console.log` calls are gone. Each
recorder now asserts where focus landed before it asserts that no choice was visited. And Haiku is reached by focusing
the last choice and pressing Space, which needs no particular choice in force (a native radio group ignores End).

G: the jsdom file's header now says the drawn line is one line, the state word drops whole first, and only then is the
marker cut, by an ellipsis. The browser file's timer comment says the zero-delay restore was read in
`@radix-ui/react-focus-scope` 1.3.1's source, not measured, and that the case waits for it either way. Fix round 1
corrected a third stale comment the review found in the same file: the keyboard case said the panel is named "Class";
it now says the panel is named by its trigger, as the case asserts ("Class: Default" after a pick).

## Mutants

Each ran in a clone under the session temp root, restored and checked clean after each.

| Mutant | Result |
|---|---|
| A1: the desk rule's new `flex-start` deleted | Red, 3 cases: both flush cases (the stress row reads 54 and the case stops there) and the busy desk case |
| A2: `flex-start` back only in the float rule | Red, the 2 flush cases (48) |
| B: fleet.css's status-line `flex-end` deleted | Red, 16 cases, every one the line-start check. Refined at 320, 390, 768 and 1280 reads 46, 61, 311 and 45; Instrument at 320, 390 and 768 reads 9, 79 and 329; Instrument's desk in Project mode reads 10. Both themes. |
| C, M1: the middot's colour set to `--edge-strong` (drawn below its measured contrast) | Red. The gate fails 12 of 15444 pairs (for example 1.45 in dark), and 4 cases in `contrast.test.ts` are red. |
| C, M2 (at the first head): the page ground removed from the entry | Red only on that head's literal pin in `contrast.test.ts`; the gate's figures did not move (review run 6472). Replaced in fix round 1 by the three below. |
| M-F2a (fix round 1): Nord's `--bg-surface` set to `#5A6270`, so the card (3.55) reads below the tint (5.00) | Red: the measured case ("NORD tint 5.00 vs card 3.55"), among 24 cases the palette change breaks |
| M-F2b (fix round 1): the entry's ground changed to the page | Red, 1 case, on the entry's literal |
| M-F2c (fix round 1): the entry's ground changed to the page, and the case's literal changed with it | Red, 1 case, on a measured figure: the gate's figure for the entry, 6.23 in dark, against the lowest of the three, 4.94 |
| D (before the withdrawal): the middot's `font-family` deleted (the UI font back) | Red, 8 cases: 10.0 as drawn, and 11.5 under text spacing at 768. Also red at the later floors (12.5 and 14). The case went with D. |
| The state word made to shrink and cut on its one line at Instrument's desk, instead of dropping | Red, 10 cases. The flush cases' new check fires on the 13h 59m main checkout: the state word is cut. |
| E, M1: the trigger's focus removed from the Shift+Tab branch | Red, 4 cases: "Haiku" recorded |
| E, M2: `aria-label="Class"` back in place of `aria-labelledby` | Red, 4 cases, on the name |
| F1: `.bucket-head`'s `align-self: center` deleted | Red, 6 cases: chips 44 (Refined's desk) and 32 (Instrument's Project mode) |
| F2, as planned: the desk door's `--row-h` minimum deleted | **Green**, 36 of 36. The head row's flex line stretches the door to the toggle's 32 px anyway. The check was not weakened. |
| F2b: the chooser held to 28 px at a desk | Red, 4 cases: Refined 28 against 43.5, and Instrument's Project mode 28 against 31.5 |
| F2c: the desk door held to 24 px | Red, 2 cases: 24 against 31.5 |
| F3: `margin-inline-end: -8px` on Instrument's desk status line | Red, 5 cases: a gap of -8 |
| F4: `color: transparent` on the middot | Red, 12 cases: not painted |
| M-F3 (fix round 1): `opacity: 0` on the middot rule | Red, 12 of 28 cases: not painted (contrast 1). At the first head, before the check folded opacity, it left the file 28 of 28 green. |
| F5: `.sess-meta`'s `overflow-clip-margin` deleted | Red in every view: 0, not 12 |
| F6: the middot 8 px wider (`margin: 0 var(--sp-2)`), run again after D's withdrawal | Red, 2 cases: the 1280 main checkout (216 of 223 px) drops its state word |

## Evidence

Each file was run alone, in the fleet's test slice, with two workers.

- **Browser, on the final tree:** `sidebar-polish` 28 of 28 and `instrument-desk` 33 of 33. Of the rest, `role-fact`,
  `delegation-rows`, `row-fit`, `fleet-toggle-row` and `console-spacing` pass 66, 84, 133, 14 and 124. `session-polish`
  passes 146 of 150. Its four red cases are "prose at 106 to 130 characters a line" at 1440 px: they measure 103 characters,
  and they fail the same way on main `b00b4ab4a0` on this box, so they are not this wave's.
- **Unit:** `contrast` 393, `fleet-css` 100, `instrument-list` 31, `fleet-class-chooser` 9, `sidebar-polish` 2,
  `shape-census` 7, `hover-states` 42, `tap-targets` 115, `design-system-boundary` 17 and `review-contrast` 7. All pass.
  `contrast` and `fleet-css` were run again after D's withdrawal: 493 of 493.
- **Contrast gate:** ALL 15444 PASS. The uncovered census is unchanged at 181 (at `b00b4ab4a0` and here); its case in
  `contrast` passes.
- **Fix round 1, on its final tree:** `contrast` and `sidebar-polish` (unit) 395 of 395, `fleet-css` 100, the browser
  file `sidebar-polish` 28 of 28, the typecheck clean, and the gate ALL 15444 PASS with 181 uncovered and the middot's
  12 lines on the tint. Per palette, `ink-tertiary` on the card / page / tint: Dark 5.77 / 6.23 / 4.94, Light 5.70 /
  5.25 / 4.88, Nord 5.81 / 7.21 / 5.00, Tokyo Night 5.60 / 6.57 / 4.66, Dracula 6.38 / 7.71 / 4.91, Catppuccin Mocha
  6.23 / 8.13 / 4.54, Gruvbox dark 6.03 / 7.66 / 4.52, One Dark 5.69 / 6.49 / 4.55, Solarized dark 5.65 / 6.52 / 4.59,
  GitHub light 5.86 / 5.86 / 5.48, Solarized light 5.44 / 5.22 / 4.54, Catppuccin Latte 5.52 / 4.88 / 4.60.
- **Typecheck:** pwa's `tsc --noEmit` is clean.
- **Whole-tree guards:**
  - The build-dist guard (`browser-dist`) passes 21 and the delegation word census (`delegation-words`) 18.
  - The hibernation census passes 13 and `deviation-refs` 35.
  - Case-only name clashes: lower-casing every tracked path, the note's included, gives no duplicate. The wave adds no
    module.
  - The ledger guard, on the committed tree, passes both arms: no existing programme or plan file is edited, and every
    new spec and plan file takes the review judge's layout.
- **Load flakes:** at a load average near 7, `delegation-rows`, `console-spacing` and `session-polish` each failed a
  different case across two passes: 20 s waits for a selector, and one title tap. Every one of those cases passed when
  its file was run alone.

## Seen, not changed

- Four sibling entries in `design/audit.mjs`'s `INHERITED_GROUNDS` still say the selected row is answered by the
  achromatic group: the child-of-run label, `.sess-restart`, `.sess-spawn` and `.sess-stranded`. They are outside this
  wave's findings, so they are left for later work.

## Departures

- D-9998 (gate-total-unchanged): the plan expected the gate's total to rise by 24 pairs. It stays at 15444, because the gate measures one pair per rule
  per palette: it reads an entry's grounds as one paint stack, the first opaque and each later one composited over it, so
  the three opaque grounds the entry listed collapsed to the last, the tint. The card and the page were never measured by
  the entry (fix round 1, D-10007). A planning error, with no effect on the cure.
- D-9999 (floor-mutant): the plan's floor mutant for F ("min-h-row dropped from the chooser's Instrument class") could not go red under a
  floor check: the button falls back to its 44 px tap minimum. It was replaced by deleting the desk New project door's
  `--row-h` minimum. That mutant stayed green too, because the head row stretches the door, so the two new floors are
  proved by the shrink mutants F2b and F2c instead.
- D-10000 (d-withdrawn): the plan cured D with the mono dot (ruling D(a), call 6731). The final evidence run found that
  it breaks `instrument-desk`'s settled two-line row at 1600 (T3b, D-7252), and on a structured ask the coordinator ruled
  to withdraw D (call 6772). The plan's gap case went with it. So did its floors, which the whole-branch review had already lowered from
  14.5 and 15.5 to 12.5 and 14, to stay clear of another Chrome's metrics.
- D-10001 (haiku-by-space): the plan said End or ArrowUp. ArrowUp from Automatic depends on which choice is in force, and
  a native radio group ignores End, so the case focuses the last choice and presses Space.
- D-10007 (middot-one-ground): the plan asked the gate to measure the middot on three grounds. The auditor has no
  alternatives, so the entry gates the worst, the selected row's tint, and the card and the page ride the token
  contract's pairs. A measured case holds the tint as the worst. A mechanism for alternative grounds is not this wave's;
  the coordinator carries it to closeout triage (call 6813).
- D-10008 (stress-row-comment): the plan asked for a comment that the stress row cannot fit whole at either skin's desk
  (216 px line). The comment says what the desk measures instead: it does not fit at Refined's (185 px), it fits at
  Instrument's while its stall reads "3h", and 216 px is the main checkout's line, which is why the 1280 pin is that
  row's (call 6813).
