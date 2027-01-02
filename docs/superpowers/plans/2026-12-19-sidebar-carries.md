# Sidebar carries (desktop polish wave 276) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the sidebar's second-round review carries (tickets `visual-polish-r2-sidebar-review-4854-carries` and
`visual-polish-r2-sidebar-review-4871-carries`) that still reproduce on main: Instrument's flush-right status for a row
with no context fact, a guard on the status line's packing, the middot's audit ground and font, the Class chooser's
Shift+Tab and name, the sidebar browser cases' integrity, and two stale comments.

**Architecture:** CSS and accessibility fixes in the PWA's fleet column, each proved in a real Chrome by
`pwa/browser/sidebar-polish.browser.test.ts`, plus one contrast-audit ground entry pinned by `pwa/test/contrast.test.ts`.
No new route, server field, store, poll, colour token or package.

**Tech Stack:** React 19 + Radix Popover (`@overlord/ui`), plain CSS (`fleet.css`, `instrument.css`), vitest (jsdom
unit leg and the playwright-core browser leg), `pwa/design/audit.mjs` + `contrast-check.mjs`.

**Spec:** the wave's brief (run 6452) and the coordinator's rulings (call 6731), over the console visual polish design of
2026-12-01 §3.1 row R2-A (`docs/superpowers/specs/2026-12-01-overlord-console-visual-polish-design.md`) and wave 227's task note
`docs/superpowers/programs/desktop-polish/visual-polish-round-2.md` §8–§9. Measured on main `b00b4ab4a0`: the
figures are in the task note (Task 6).

## Global Constraints

- Scope is the findings that reproduce, as ruled: A, B, C2, C3, D (mono dot; withdrawn under D-10000), E (Shift+Tab and
  the name, ruling (a)), F (all six), G (the jsdom header and the timer comment only). C1 is closed as measured, and H as
  designed, with no change.
- Keep what waves 227 and later settled: the status line is one row; the attention words are cut last; the Class
  chooser's keyboard contract (Enter/Space open on the choice in force, arrows move it, Escape closes, Tab moves on,
  Shift+Tab returns to the trigger); the contrast gate passes, and its uncovered count (181, measured at `b00b4ab4a0`;
  the brief's bound was 193) does not rise.
- No new route, server field, store, polling, colour token or package.
- Fixtures: made-up values only, neutral names (`project-a`, `lane-a`).
- Every test and typecheck runs as `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the
  foreground. The browser leg also needs `CCRC_CHROME=<a Chrome or Chromium binary>`; on this box that is the headless
  shell, because the full binary refuses the temp root's long socket path.
- Red first. Each behaviour cure gets a case that is red on `b00b4ab4a0` and green at the tip. Each guard gets a named
  mutant that turns it red, run in a clone under the session temp root (green before the first mutant), never in the
  work tree.
- No picture is committed. Commit on `ws/polish-sidebar-carries-276`; push once, at the end.
- Every subagent brief carries these two sentences word for word:
  "Remove only literal paths you have written out, never a path held in a variable or built by a command, a glob after a `cd`, or a path inside `bash -c`. Leave temporary directories to the reaper, or name them in full."
  "The approval surface's deny matches names in plain prose, not only commands, so a note, a heredoc or a mail never names the approval files (the verifier script, the signing keys, the approval client verb or the approvals route): describe them in words."

## Review Focus

1. A longer state word (`with coordinator`, `hibernated · 6h`) on a no-context row at Instrument's desk: it must drop
   whole and leave the attention words flush right. Covered by Task 1's rule being state-agnostic, and Task 1's case uses
   the 13h 59m row, whose marker is the longest one measured.
2. Withdrawn with D under D-10000: the dot stays in the UI font, so the line does not widen. As planned: the mono dot widens the line by 5 px. The Instrument desk main checkout at "3h 1m" goes from 216 to 221 of 223 px and
   must still draw its state word whole. Task 3 measures it, and Task 1's 1280 whole-word pin fails if it no longer fits.
3. Shift+Tab with the LAST choice (Haiku) in force must not loop to the first choice either. Task 4's case runs
   Shift+Tab with Automatic in force and Tab with Haiku in force.
4. A reader opening the chooser after a pick hears the new choice in the panel's name ("Class: Default"). Task 4
   asserts the name follows the trigger.
5. Instrument's desk Project mode lays its rows out like Refined's (packed from the start). Task 1's line-start check
   runs there too.

---

## Files

- Modify `pwa/src/skins/instrument/instrument.css`: A (the desk rule for every row's status line).
- Modify `pwa/src/fleet/fleet.css`: the comment above the state word's middot. D (the middot in the mono font) was
  withdrawn under D-10000, so the rule itself is unchanged.
- Modify `pwa/src/fleet/ClassChooser.tsx`: E (Shift+Tab focuses the trigger first; the panel is labelled by its trigger).
- Modify `pwa/design/audit.mjs`: C2 and C3 (the middot's `INHERITED_GROUNDS` entry). No live claim held it at
  measurement, and the coordinator's rule (a peer packet to its holder before the edit) applies if one appears by go.
- Modify `pwa/test/contrast.test.ts`: C2's pin.
- Modify `pwa/browser/sidebar-polish.browser.test.ts`: the cases for A, B, D and E, F's six tightenings, and G's timer comment.
- Modify `pwa/test/sidebar-polish.test.tsx`: G (the header).
- Create `docs/superpowers/programs/desktop-polish/sidebar-carries.md`: the task note.

### Task 1: Every status row at Instrument's desk ends flush right (A), and the line packs from its start everywhere else (B)

**Files:**
- Modify: `pwa/src/skins/instrument/instrument.css` (inside `@media (min-width: 900px) and (pointer: fine)`: the rule
  `.ins-row .sess-body > .sess-meta:not(.sess-meta--context)` and the float rule
  `.ins-row .sess-line:has(.sess-meta--context) .sess-body > .sess-meta:not(.sess-meta--context)`)
- Test: `pwa/browser/sidebar-polish.browser.test.ts`

**Interfaces:**
- Produces: `measureStatus(page: Page, rowName: string): Promise<StatusLine | null>`. It is the status-line half of
  `measureSidebar`, moved out and called by it with the stress title's `'a-long-session-title'`. It finds the row whose
  `.sess-open` text contains `rowName`. `StatusLine` gains `lineStart: number`, the left edge of the leftmost DRAWN word of
  the line minus the row body's content-box left, in px to one decimal. Tasks 3 and 5 extend the same interface.
- Produces: fixture rows `MAIN` (a main checkout: `workspace: null`, `pr: null`, `held: null`, `branch: 'main'`,
  `name: 'project-a-main-checkout-name'`, the stress row's state and context, stalled `3 * 3_600_000 + 75_000` ms) and
  `MAIN_LONG` (the same, `id: 'project-a-2'`, `name: 'project-a-other-checkout-name'`, stalled
  `13 * 3_600_000 + 59 * 60_000` ms, so its marker reads "ctx 95% · stalled 13h 59m"), and
  `flushFixture(): AppFixture` = the single fixture's api with sessions `[SESSION, MAIN, MAIN_LONG, NO_PR]`, built when a
  case opens it.
- Produces: `TEXT_SPACING` (the WCAG 1.4.12 overrides as one stylesheet:
  `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }`)
  and `withTextSpacing(page)`, which adds it as a style tag and waits 400 ms. Task 3 uses both.

- [ ] **Step 1: Write the failing cases**

A new `describe('every status row at Instrument\'s desk ends flush right')`, Instrument, both themes, 1280, over
`flushFixture()`, "as opened" (the Status view). Each case runs as drawn, then again after `withTextSpacing`:
  - For each of the stress row, `MAIN` and `MAIN_LONG`: `markerGap` ≥ -0.5 and ≤ 1.
  - As drawn: `MAIN_LONG.state` is `'none'` and `MAIN.state` is `'whole'` (F6's pin, extended in Task 5).
In the existing single-view loop, for every view and mode EXCEPT Instrument at ≥ 900 "as opened": `lineStart` ≥ -0.5
and ≤ 1 for the stress row.

- [ ] **Step 2: Run them on main and see them fail**

Run (in a temp-root clone at `b00b4ab4a0`, with the case file copied in):
`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 --config vitest.browser.config.ts browser/sidebar-polish.browser.test.ts`
Expected: the flush cases FAIL on `MAIN_LONG` as drawn (gap 48.0 in both themes) and on `MAIN` under text spacing
(19.3). The line-start check passes on main, because it is a guard: Step 6 proves it.

- [ ] **Step 3: Move `justify-content: flex-start` into the desk rule for every row's status line**

Add it to `.ins-row .sess-body > .sess-meta:not(.sess-meta--context)` and delete it from the float rule (one owner).
Rewrite the float rule's comment ("The floated line packs from its start…") so it says the desk rule above now packs
every row's status from its start, which `row-reverse` puts at the right. Where the state word drops, the attention
words end flush right, with a context fact or without (wave 276). Where both fit, the line shrinks to them and nothing
moves.

- [ ] **Step 4: Run the file and see it pass**

Same command; expected: all cases PASS (the 26 existing plus the new ones).

- [ ] **Step 5: Commit**

`git commit -m "Instrument's desk ends every row's status flush right, a main checkout's too (desktop polish wave 276, A and B)"`

- [ ] **Step 6: Mutants (clone, green first)**

A1: the new `flex-start` deleted → red, the flush cases (48.0 px). A2: the float rule's old local `flex-start` put back and
the desk rule's removed → red, the same. B: fleet.css's status-line `justify-content: flex-end` deleted → red, the
line-start check in every phone view and Refined's desk (25 to 345 px). Record each in the note. The flush cases alone
cannot see B: at Instrument's desk the new `flex-start` overrides the `flex-end`. So the line-start check is B's guard,
which is how the ruling "deleting the flex-end … must go red" is met.

### Task 2: The middot's audit ground names the page and the selected tint (C2, C3)

> Departed under D-10007 (fix round 1): the gate reads an entry's `under` as one paint stack, not as three alternative
> grounds, so the entry gates one ground, the selected row's tint, the worst of the three for this ink. The card and the
> page are carried by the token contract's pairs, and a measured case holds the tint as the worst.

**Files:**
- Modify: `pwa/design/audit.mjs` (the `INHERITED_GROUNDS` entry keyed
  `'.sess-body > .sess-meta:not(.sess-meta--context) > .sess-state:not(:last-child)::after'`)
- Test: `pwa/test/contrast.test.ts`

**Interfaces:**
- Consumes: `INHERITED_GROUNDS` (already imported by `contrast.test.ts`).

- [ ] **Step 1: Write the failing case** in `contrast.test.ts`, beside the `.code-block-lang` pin:
`expect(INHERITED_GROUNDS[MIDDOT]?.under).toEqual(['var(--bg-surface)', 'var(--bg-page)', 'var(--accent-tint)'])`,
where `MIDDOT` is the entry's key. Second assertion: its `why` contains `SELECTED_ROW_INKS` and does not contain
`achromatic`.
- [ ] **Step 2: Run it and see it fail**: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/contrast.test.ts`;
expected FAIL, because `under` is `['var(--bg-surface)']`.
- [ ] **Step 3: Edit the entry.** `under` gets the three grounds above. Its `why` says: Refined's rows sit on the project
card (--bg-surface); Instrument's sit on the page (--bg-page) in every view, phones included (measured in wave 276);
and a selected row at a desk sits on the accent tint. Its last sentence: the selected row's inks on the tint are held
in every palette by `design/contrast-check.mjs`'s `SELECTED_ROW_INKS`, `--ink-tertiary` included, pinned in
`fleet-css.test.ts`, where the achromatic group is gone.
- [ ] **Step 4: Run it and the gate, and see them pass**: the same command, then `node design/contrast-check.mjs | tail -1`.
Expected PASS and `ALL <n> PASS`, with <n> = 15444 + 24 (the rule measured on two more grounds in 12 palettes; record
the real figure). The uncovered census stays where it is (181 at `b00b4ab4a0`).
- [ ] **Step 5: Commit** (`… the state word's middot measured on the page and the selected tint (wave 276, C)`).
- [ ] **Step 6: Mutants**: the middot's `color` set to `var(--edge-strong)` (drawn below its measured contrast) →
`contrast-check.mjs` FAIL lines and `contrast.test.ts` red; `'var(--bg-page)'` removed from `under` → the Step 1 case red.

### Task 3: The middot in the marker's mono font (D, ruling (a))

> Withdrawn under D-10000: the mono dot broke `instrument-desk`'s settled two-line row at 1600. The steps below are the
> plan as written; none of them shipped.

**Files:**
- Modify: `pwa/src/fleet/fleet.css` (the rule `.sess-body > .sess-meta:not(.sess-meta--context) > .sess-state:not(:last-child)::after`
  and its comment)
- Test: `pwa/browser/sidebar-polish.browser.test.ts`

**Interfaces:**
- Consumes: `measureStatus`, `withTextSpacing` (Task 1).
- Produces: `StatusLine.wordGap: number | null`, the px from the right edge of the state word's text (a range over its
  text node, which leaves out the `::after`) to the left edge of the marker's text. It is null unless `state` is `'whole'`.

- [ ] **Step 1: Write the failing case.** Both skins, both themes, at 390 and 768, the stress row: as drawn,
`wordGap` ≥ 14.5. At 768 after `withTextSpacing`, `state` is `'whole'` and `wordGap` ≥ 15.5.
- [ ] **Step 2: Run on main and see it fail**: 10.0 as drawn and 11.5 under text spacing (measured).
- [ ] **Step 3: Add `font-family: var(--family-mono);`** to the rule, and one sentence in its comment: the dot is drawn
in the marker's mono font, as it was when it was the marker's `::before`, so it has the room the marker's own middots
have (wave 276, D).
- [ ] **Step 4: Run and see it pass**: 15.0 as drawn and about 17 under text spacing. Re-run Task 1's cases, because the line is
5 px wider: the 1280 `MAIN` row must still be `'whole'`.
- [ ] **Step 5: Commit** (`… the state word's middot back in the mono font (wave 276, D)`).
- [ ] **Step 6: Mutant**: the `font-family` line deleted (the UI font back) → red, as drawn and under text spacing.

### Task 4: The Class chooser: Shift+Tab never visits a choice, and the panel is named by its trigger (E, ruling (a))

**Files:**
- Modify: `pwa/src/fleet/ClassChooser.tsx`
- Test: `pwa/browser/sidebar-polish.browser.test.ts` (the keyboard `describe`)

**Interfaces:**
- Produces: the trigger `Button` carries `id={triggerId}` (`useId()`), and `PopoverContent` carries
  `aria-labelledby={triggerId}` in place of `aria-label="Class"`. The panel's accessible name is the trigger's
  ("Class: <choice>"). The `RadioFieldset` keeps `legend="Class"` (the jsdom pins in `fleet-class-chooser.test.tsx`
  on the group's name and the source's one trigger and one legend stay true).

- [ ] **Step 1: Write the failing cases** in the keyboard `describe` (both skins, 390 and 1280, Phosphor):
  - Opened with Automatic in force: `page.getByRole('dialog', { name: 'Class: Automatic' })` count 1.
  - A `focusin` recorder (capture phase on `document`) is started. Then Shift+Tab with Automatic in force. The
    recorded targets hold no `input[type=radio]`, and focus ends on the trigger ("Class: Automatic").
  - Tab with Haiku in force: pick Haiku by keyboard (End or ArrowUp), then Tab. The recorder holds no radio, and focus
    ends on the control after the trigger (the existing `data-after-trigger` mark).
  - The existing "panel named Class" line becomes `getByRole('dialog', { name: 'Class: Default' })`.
- [ ] **Step 2: Run on main and see them fail**: the name cases (the dialog is "Class"), and Shift+Tab, which records
"Haiku" (measured).
- [ ] **Step 3: Implement.** In the panel's `onKeyDown` Shift+Tab branch, `trigger.current?.focus()` before
`setOpen(false)` (and keep `preventDefault`), so Radix FocusScope's looping Tab handler, which runs after this one on the
same element, finds focus off its first tabbable. Add the `id`/`aria-labelledby` pair above. In the file's header comment,
say why both changed: the panel reads its trigger's "Class: <choice>", so a reader hears the choice before the set's
"Class"; and Shift+Tab focuses the trigger first, as Tab does (wave 276).
- [ ] **Step 4: Run and see them pass**, and run `test/fleet-class-chooser.test.tsx` (jsdom) to stay green.
- [ ] **Step 5: Commit** (`… the Class chooser's Shift+Tab never visits a choice; its panel reads its trigger (wave 276, E)`).
- [ ] **Step 6: Mutants**: the `trigger.current?.focus()` line removed from the Shift+Tab branch → red (Haiku recorded);
`aria-labelledby` reverted to `aria-label="Class"` → red, on the name.

### Task 5: The sidebar browser cases measure what they claim (F), and two comments say what is known (G)

**Files:**
- Modify: `pwa/browser/sidebar-polish.browser.test.ts`
- Modify: `pwa/test/sidebar-polish.test.tsx` (header lines 1–6)

**Interfaces:**
- Consumes: `measureStatus`, `StatusLine` (Tasks 1 and 3).
- Produces: `StatusLine.clipMargin: number` (the parsed `overflow-clip-margin`; `NaN` when it does not parse, and no
  `|| 0`), and `StatusLine.dotPaint: { visible: boolean; contrast: number } | null`. `visible` means the `::after`'s computed
  `visibility` is `visible`, its `display` is not `none`, and its colour's alpha is > 0. `contrast` is its colour against the
  state word's composited ground (every ancestor's background, alpha-composited, to the first opaque one), WCAG 2 relative
  luminance, to two decimals. `SidebarFigures` gains `rowH: number`, `#fleet`'s computed `--row-h`, and
  `deskDoor: { height: number; width: number } | null` (Instrument's `.ins-head-row .fleet-new-project`).

- [ ] **Step 1: Tighten each check, as ruled.** Each red-first figure below is from main:
  1. Chips: in Refined (every view) and in Instrument's desk Project mode, the single and busy cases expect at least one
     chip and every chip ≤ 24 px tall (20 measured; the stretched chips were 32 and 44). No `if (heights.length > 0)` skip.
  2. Floors: at a desk, Refined's chooser is ≥ 43.5. Instrument's desk door and its Project-mode chooser are each
     ≥ `rowH - 0.5` tall (`--row-h`, 32 under a fine pointer, by design, not 43.5). The phone floors are unchanged.
  3. `markerGap` (every place it is checked) is ≥ -0.5 as well as ≤ 1.
  4. Wherever `stateDot` is checked: `dotPaint.visible` is true and `dotPaint.contrast` ≥ 4.5.
  5. `clipMargin` is 12 in every view (fleet.css's `.sess-meta` value), so a missing or unparsed margin fails.
  6. The whole state word at 1280: Task 1's `MAIN` pin (`'whole'`, with `stateDot` `"·"` and a visible dot) is the
     1280 pin. Its comment says what the desk measures (departed under D-10008): the stress row does not fit whole at
     Refined's desk (the column is 185 px), and at Instrument's it fits only while its stall reads "3h", so the pin is
     `MAIN`'s (216 of the line's 223 px).
- [ ] **Step 2: G.** Replace the chooser case's comment "The library gives focus back to the trigger in a zero-delay
timer…" with one that says this was read in `@radix-ui/react-focus-scope` 1.3.1's source (its unmount restores focus
in a `setTimeout`), not measured, and that the case waits for it either way. Rewrite the jsdom file's header so it says
the drawn line is one line, the state word drops whole where the column is narrow, and only then is the marker cut, by
an ellipsis; and that the browser file pins the one line and what is drawn.
- [ ] **Step 3: Run the browser file and the jsdom file and see them pass**
(`ccrc test -- … vitest run --maxWorkers=2 test/sidebar-polish.test.tsx`).
- [ ] **Step 4: Commit** (`… the sidebar cases measure what they claim (wave 276, F and G)`).
- [ ] **Step 5: Mutants**, one per tightening, each red: (1) `.bucket-head`'s `align-self: center` deleted (the chips
stretch); (2) `min-h-row` dropped from the chooser's Instrument class string (the trigger falls under `--row-h`); (3) a
`margin-inline-end: -8px` on Instrument's desk status line (the words run 8 px past the edge, a negative gap); (4) `color: transparent` on the
middot's `::after`; (5) `.sess-meta`'s `overflow-clip-margin: 12px` deleted; (6) the mono dot's line made 8 px wider
(`margin: 0 var(--sp-2)` on the `::after`), so `MAIN` no longer fits whole at 1280. If a mutant stays green, report it
with its figure in the note; never weaken the check to fit it.

### Task 6: The task note, the guards, the push

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/sidebar-carries.md`

- [ ] **Step 1: Write the note.** For each finding A to H: reproduced or not on `b00b4ab4a0`, the before figure, the after
figure, the case that pins it, and its mutants (name and result). Also: H's text-spacing figures at 320 and 1280 (Refined
cut 18 and 19 px; Instrument 320 fits by 0.3 px at "3h 1m" and is cut 17 px at "13h 59m"; the title and the row
button's description carry the whole line in every view); C1's closing figure (12 pairs, 5.44 to 6.38); the rulings
(call 6731); any departure as `D-TBD-<slug>` with its reason. No absolute path, host or tracker id.
- [ ] **Step 2: Run the evidence, each file alone**, and record the tallies: browser `sidebar-polish`, `instrument-desk`,
`role-fact`, `delegation-rows`, `row-fit`, `fleet-toggle-row`, `session-polish` and `console-spacing`. Unit `contrast`,
`fleet-css`, `instrument-list`, `fleet-class-chooser`, `sidebar-polish`, `shape-census`, `hover-states`, `tap-targets`,
`design-system-boundary` and `review-contrast`. Then `node design/contrast-check.mjs`, pwa's
`ccrc test -- npx tsc --noEmit`, and the four whole-tree guards before the first push: the case-only module name clash,
the build-dist guard (`browser-dist`), the delegation word census (`delegation-words`) and the hibernation census.
Also `deviation-refs` and the ledger guard's layout arm on the committed tree.
- [ ] **Step 3: Commit the note, push once, open one draft PR** naming the two ticket keys in words, then measure and
send the `wave-done` fingerprint.

## Deviations found

- **D-9998** (`gate-total-unchanged`): Task 2 expected the contrast gate's total to rise by 24 pairs. It stays at 15444,
  because the gate measures one pair per rule per palette: it reads an entry's `under` as one paint stack, the first
  ground opaque and each later one composited over it, so the three opaque grounds the entry listed collapsed to the
  last, the selected row's tint. The middot's 12 lines measured the tint alone (worst 4.52, GRUVBOX-DARK); the card and
  the page were never measured by this entry (fix round 1, D-10007). A planning error; the cure is unaffected.
- **D-9999** (`floor-mutant`): Task 5's floor mutant ("min-h-row" dropped from the chooser's Instrument class) could not
  go red under a floor check, because the button falls back to its 44 px tap minimum. Its replacement, the desk New
  project door's `--row-h` minimum deleted, stayed green too, because the head row's flex line stretches the door to the
  toggle's 32 px. The two new floors are proved by shrink mutants instead: the chooser held to 28 px at a desk, and the
  door held to 24 px. Both go red.
- **D-10000** (`d-withdrawn`): Task 3's mono middot widens the status line by 5 px. That broke `instrument-desk`'s
  settled two-line row at 1600 (T3b, D-7252), which fits with 0 px to spare on main: the context 180, the status line 115
  and the 8 px float gap fill the row's 303 px. On a structured ask, the coordinator ruled to withdraw D (call 6772). The
  dot stays in the UI font, and the gap case and its floors went with it.
- **D-10001** (`haiku-by-space`): the keyboard case reaches Haiku by focusing the last choice and pressing Space. A
  native radio group ignores End, and ArrowUp depends on which choice is in force.
- **D-10007** (`middot-one-ground`): Task 2 asked the gate to measure the middot on three grounds (the project card, the
  page and the selected row's tint). The auditor has no alternatives: `under` is one paint stack, so the entry gates one
  ground, the tint, which is the worst of the three for this ink in every palette. The card and the page ride the token
  contract's pairs (`ink-tertiary` on surface and on page), and the tint also rides `SELECTED_ROW_INKS`.
  `contrast.test.ts` measures, with the auditor's own ratio over every palette, that the tint stays the lowest of the
  three and that the entry's ground is the tint. A mechanism for alternative grounds is not this wave's; the coordinator
  carries it to closeout triage (fix round 1, call 6813).
- **D-10008** (`stress-row-comment`): Task 5 step 1 item 6 asked for a comment that the stress row cannot fit whole at
  either skin's desk (216 px line). Measured, it does not fit at Refined's desk (the column is 185 px), but at
  Instrument's it fits while its stall reads "3h" and drops at "3h 1m"; 216 px is `MAIN`'s line, not the stress row's.
  The comment says what the desk measures, and the 1280 pin is `MAIN`'s (fix round 1, call 6813).
