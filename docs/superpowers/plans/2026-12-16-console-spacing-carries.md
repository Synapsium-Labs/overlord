# Console spacing carries (desktop polish wave 263) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the four carries of the console-spacing wave and review 4057's and review 4146's follow-ups: the digest's
phone inset, the 4 px between the panes' first lines in Instrument, Refined's two wide screens parting above 1440, the run
pages' strip borrowing the item strip's class, and three missing or weak checks.

**Architecture:** CSS-only cures in the sheets that own each inset (the digest's, Instrument's, Refined's, the ledgers' and
the run page's), plus one class list on one element (the run pages' strip drops the item strip's class). Every
cure is held by a case in the existing browser file `pwa/browser/console-spacing.browser.test.ts`, red on main where a
person sees the defect, and each guard has a named mutant that turns it red.

**Tech Stack:** CSS custom properties (skin tokens), React TSX, vitest browser leg (playwright-core over the sealed
production build).

**Spec:** the coordinator's scope ruling, call 6037, on the measured report for run 6196 (measured on main 7a330d6fd2);
the task note `docs/superpowers/programs/desktop-polish/console-spacing.md` §2 (the agreed scale), §11, §16, §17; the
ledger row `console-spacing` in `docs/superpowers/programs/desktop-polish.md`; closeout list row "console spacing" in
`docs/superpowers/programs/desktop-polish/closeout-carries.md`.

## Global Constraints

- Keep what wave 182 settled: the agreed scale (insets read `--gutter`, the head row is `--head-h`, head row to first
  line `--sp-2`, groups `--sp-3`); the item strip on one line at 390 for a one-digit position; every control at least
  44 px on the phone; the contrast gate's pass. **One amendment (call 6043, point 3):** after item 2, Instrument's list
  column no longer reads "head row to first line `--sp-2`" against its own `--row-h` row. Its first line is `--sp-2`
  under the `--head-h` head band measured from the pane's top, the line every detail screen's first line is on; under
  touch the row and the band are both 44 and the two readings agree. Under a banner the row is not in a band, and the
  old reading (`--sp-2` under the row) holds. This departs from ruling 4's wording for the list column, so the task
  note records it as D-9883 (Deviations found).
- Item 2 is direction A (call 6037): the list column's first line moves 4 px down to 48 under a mouse, in the Instrument
  stylesheet alone; no detail screen moves; under touch it stays at 52.
- Item 3: Instrument unchanged; Refined's 32 px gutter step at 1600 is named in the note, unchanged.
- Item 4: no visible change at any width measured (360, 390, 900, 1280, 1440, 1600, 1920).
- Every expected figure in a case is read from computed tokens, never a literal (the file's own rule, its header).
- Fixtures: made-up values only, neutral names (`lane-a`, `project-a`, `prog-b`).
- No picture is committed. No private name, host, absolute path or tracker id in code, commits or notes.
- Tests run only through `ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the foreground.
  The browser leg needs a short `TMPDIR` (Chrome refuses a long socket path) and `CCRC_CHROME` set to a Chrome binary.
- Task notes go in the NEW file `docs/superpowers/programs/desktop-polish/console-spacing-carries.md`; the old note and
  the ledger are not edited.
- A departure is written in the task note as `D-TBD-<short-slug>` with its reason; the coordinator allocates numbers.
- The scratch measure (`measure.config.ts`, `spacing.measure.test.ts`, `extra.measure.test.ts`,
  `digest.measure.test.ts`, `report.mjs`) and its baseline (`main.jsonl`, `main-extra.jsonl`, `main2-extra.jsonl`,
  `main-digest.jsonl`, the `shots/` pictures) live in this session's temp root, in its scratchpad's `measure/` folder,
  never inside `pwa/` or the work tree, and none of it is committed (call 6043, point 6). A tip run writes `tip*.jsonl`
  beside them.
- This amendment is its own commit, before the first source edit; the wave-done names it.

## Review Focus

1. **A banner over Instrument's list column.** The head row then sits under the banner's `--sp-3`, not in a head band,
   so the first line under it must stay `--sp-2` below the row, not `--sp-2` plus the band's 4 (Task 2 pins it with the
   disk banner).
2. **A touch screen at a desk.** `--head-h` and `--row-h` are both 44 there, so item 2's band term is 0 and the list's
   first line stays at 52 (Task 2 pins it).
3. **The run strip on a phone scrolled under a long run.** After the class split it must still stick at the top on the
   page's own ground; a lost `position: sticky` or background is visible only on scroll (Task 4 pins both computed values).
4. **Waiting on you in Instrument above 1440.** A skin-blind cure would lift Instrument's 72rem cap to `none` and move its
   right edge (Task 3 pins Instrument's cap).
5. **The held Waiting list inside a programme's tab.** It renders `WaitingScreen` with a `scope` and draws no
   `.wl-head`; it is not the wide screen the ruling names, so the cure's hook (`.wl` holding a `.wl-head`) leaves it at
   72rem (Task 3).

---

### Task 1: The digest's side padding is `--gutter` at every width (item 1)

**Files:**
- Modify: `pwa/src/screens/digest.css` (the `.digest-screen` rule and its desk media block)
- Test: `pwa/browser/console-spacing.browser.test.ts` (the describe "the phone: every ledger root and the item route sit
  at the scaffold's inset")

**Interfaces:**
- Consumes: `LEDGER_ANCHORS.digestPad` (exists).
- Produces: nothing new.

- [ ] **Step 1: Write the failing case.** Add to that describe's `LEDGERS`
  `{ name: 'the coordinator digest', path: '/digest', parts: ['digest'] }`, and to `READY` `digest: '.digest-screen'`.
  The existing loop asserts `|digestPad.left - detail.left - gutter| < NEAR` at 360 and 390 in both skins.
- [ ] **Step 2: Run it; expect FAIL** at 360 and 390 in both skins: the digest's text starts 8 from the edge against
  `--gutter` 12 (Instrument) and 16 (Refined).
- [ ] **Step 3: The cure.** `padding-inline: var(--gutter)` on `.digest-screen` itself (block padding stays `--sp-2`);
  the desk media block keeps `width: 100%` and `margin-inline: var(--page-margin-inline)` only. The comment says the phone
  takes the gutter too (this wave), in place of "The phone keeps its pad."
- [ ] **Step 4: Run; expect PASS**, and the desk describe "at a desk: the item view, its step strip and the coordinator
  digest" stays green.
- [ ] **Step 5: Mutant M1.** Move `padding-inline: var(--gutter)` back inside the `min-width: 900px` block: the new
  phone case is red. Restore.
- [ ] **Step 6: Commit** `fix(console): the digest's sides are the gutter on the phone too (desktop polish wave 263)`.

### Task 2: Instrument's list column puts its first line on the detail screens' line (item 2, direction A)

**Files:**
- Modify: `pwa/src/skins/instrument/instrument.css` (the rule `.ins-frame .shell-nav .ins-head-row + *` and one new rule
  under the banner)
- Test: `pwa/browser/console-spacing.browser.test.ts` (the describe "Instrument at a desk")

**Interfaces:**
- Consumes: `openApp`'s `touch` option (`pwa/browser/app.ts`, exists); `ANCHORS` `headRow`, `firstGroup`, `lag`.
- Produces: nothing new.

- [ ] **Step 1: Rewrite the list column's three gap assertions to the head band.** In "New project rides the toggle's
  line" (`lag[1] - row[3]`) and "the head blocks' gaps are tokens" (`firstGroup[1] - headRow[3]` and
  `chooser[1] - headRow[3]`), the list's first line is measured from the pane's top: `top - nav.top` equals
  `headH + sp2` (the head band then `--sp-2`, as on every detail screen). Add one assertion beside them:
  `firstGroup.top - nav.top` equals Waiting's `waitingSummary.top - detail.top` (the two panes' first lines agree).
  Retitle both cases and their assertion messages so none still says "head row then --sp-2" or "--sp-2 under that row"
  for the list column: they say "--sp-2 under the head band" (the describe's own title included where it says so).
- [ ] **Step 2: Add the touch case.** A new `it` in the same describe, at each desk width and theme, `openApp(..., {
  skin: INSTRUMENT, theme, width, touch: true }, BUSY)`: in Status mode and in Project mode the list's first line top
  is `headH + sp2` from the pane's top (52 with today's tokens), equal to Waiting's first line.
- [ ] **Step 3: Add the banner case.** A new `it` at 1280x800 with `/api/fleet/health` served as a critical disk (copy
  the shape of `CRITICAL_DISK` in `pwa/browser/item-nav.browser.test.ts`, neutral `dev-a`/`mount-a`). First assert the
  banner is drawn: `.shell-nav [data-banner="disk"] [role="status"]` is visible with a non-zero box inside the list
  column, above the head row. Then, in Status mode, `firstGroup.top - headRow.bottom` is `sp2`; then press the toggle to
  Project mode (as the existing case does) and `chooser.top - headRow.bottom` is `sp2` too.
- [ ] **Step 4: Run; expect FAIL** under a mouse (Step 1): first line at 44 against 48, in both modes and both themes.
  Touch (Step 2) and banner (Step 3) are green on main.
- [ ] **Step 5: The cure.** The half-difference of the head and row heights is defined once (call 6043, point 7):
  `.ins-frame .shell-nav { --ins-band-inset: calc((var(--head-h) - var(--row-h)) / 2); }` in the same desk block, and
  both readers use it: the `.fleet` rule's `padding-top: var(--ins-band-inset)`, and the rule
  `.ins-frame .shell-nav .ins-head-row + *`, which takes
  `margin-block-start: calc(var(--sp-2) - var(--sp-1) + var(--ins-band-inset))`. A new rule under the banner's
  `:has(...)` test (the same test as the `.fleet` padding rule, then ` .ins-head-row + *`) keeps
  `calc(var(--sp-2) - var(--sp-1))`. The comment that says "Under the head row the first line is the scaffold's --sp-2
  down" is rewritten in place (not a second comment beside it): the first line sits `--sp-2` under the head band, the
  line every detail screen's first line is on (wave 263, call 6037); under a banner, `--sp-2` under the row.
- [ ] **Step 6: Run; expect PASS** for the whole describe and "a page's head-row controls" (the list's controls are not
  moved).
- [ ] **Step 7: Mutants.** M2a: drop the `+ var(--ins-band-inset)` term: Step 1 red. M2b: drop the banner rule: Step 3
  red (both modes). M2c: replace the term with a literal `4px`: Step 2 (touch) red. Restore each.
- [ ] **Step 8: Commit** `fix(console): Instrument's list column starts its first line on the detail screens' line (desktop polish wave 263)`.

### Task 3: Refined's Waiting on you takes the wide measure, sharing Runs' edges above 1440 (item 3)

**Files:**
- Modify: `pwa/src/skins/refined/refined.css` (one rule inside its `min-width: 900px` block)

No markup changes (call 6043, point 1): the unscoped Waiting list already has a hook, the `.wl` that holds a `.wl-head`
(`ledgers.css` names it with `:has` for its desk head rule). Only `WaitingScreen`'s `WaitingHead` draws `.wl-head`
today, and only when `scope` is undefined, so the programme tab's held list and every other ledger root are left out.
- Test: `pwa/browser/console-spacing.browser.test.ts` (a new describe after "Refined at a desk")

**Interfaces:**
- Consumes: `PAGES` rows 'Runs' and 'Waiting on you', `ANCHORS`, `FIRST`.
- Produces: nothing new.

- [ ] **Step 1: Write the failing case.** New describe "Refined above 1440: the two wide screens share one column",
  at `[1600, 900]` and `[1920, 1080]`, both themes: for Refined, Runs' and Waiting's pad boxes have equal left and equal
  right (`|a - b| < NEAR`). For Instrument, at the same widths, Waiting's `.wl` computed `max-width` equals the computed
  `72rem` (read from a probe element given `width: 72rem`), and its left is `--gutter` from the pane.
- [ ] **Step 2: Run; expect FAIL** for Refined (Runs 72 against Waiting 56 at 1600; 232 against 216 at 1920). Instrument
  green.
- [ ] **Step 3: The cure.** `refined.css`, desk block:
  `.ref-frame .wl:has(> .wl-head) { --wl-measure: var(--page-max-wide); }`,
  with a comment: Waiting is a wide screen beside Runs (the `PAGES` kind), so it takes the skin's wide column; Instrument
  keeps `--wl-measure` (its `--page-max-wide` is `none`).
- [ ] **Step 4: Run; expect PASS**, and "Refined at a desk" (1280, 1440) stays green.
- [ ] **Step 5: Mutants.** M3a: delete the rule: Refined red. M3b: move it to `ledgers.css` unscoped
  (`.wl:has(> .wl-head) { --wl-measure: var(--page-max-wide); }`): Instrument red. Restore.
- [ ] **Step 6: Commit** `fix(console): Waiting on you shares Runs' column in Refined above 1440 (desktop polish wave 263)`.

### Task 4: The run pages' strip has its own class (item 4 with review 4057's (c))

**Files:**
- Modify: `pwa/src/screens/RunDetailScreen.tsx` (`WayStrip`: `className="rd-strip"`)
- Modify: `pwa/src/screens/run-detail.css` (its two `.wi-nav.rd-strip` rules become the run strip's three role values)
- Modify: `pwa/src/ledgers/ledgers.css` (the strip shell becomes one selector list for both strips; the back link's
  rules move onto its own classes; the phone rule loses `:not(.rd-strip)`; their comments)
- Modify (only if its audit asks): `pwa/test/contrast.test.ts`
- Test: `pwa/browser/console-spacing.browser.test.ts`

**Interfaces:**
- Consumes: `WayBack` (`pwa/src/ledgers/WaitingRoutes.tsx`, unchanged), `controlPads` as it stands on main (Task 5 then
  changes it to read a clone per control).
- Produces: `.rd-strip` alone on the run strip; `.wi-nav` names the item strip alone.

- [ ] **Step 1: Write the failing and holding cases.** In the describe "the strip's controls take --sp-2 on the phone's
  item strip alone", in the run-page case (360, 390) and in a new desk case (1280, 1440), on `/runs/100` and
  `/runs/advanced`, both skins:
  - `document.querySelectorAll('.shell-detail .rd-strip.wi-nav').length` is 0 (red on main);
  - the strip's computed `display` is `flex`, its background colour equals the page ground's (`--bg-page` resolved on a
    probe), Back's `gap` is `--sp-1` (on the run strip and on the item strip, `/waiting/1`);
  - phone: `position` is `sticky`, `top` 0, padding-top `sp2` (no safe inset in the context), padding-bottom `sp2`,
    padding-left and -right 0, height `2 * sp2 + Back's height`, Back's left on the page body's text edge
    (`scaffoldRowPad`'s left);
  - desk: padding-top 0 and padding-inline 0, computed `margin-left` and `margin-right` 0, Back's left on the head row's
    text edge (the ruling-4 case already pins the `--sp-2` under the head row).
  - The phone item strip (`/waiting/1`, 360 and 390): Back, Previous and Next each have side padding `sp2` (review
    4057's (c): the step controls' scope, now observed).
- [ ] **Step 2: Run; expect FAIL** on the class assertion alone; every figure is green on main.
- [ ] **Step 3: The cure: rules move, nothing is copied** (call 6043, point 2). `WayStrip` renders
  `<nav className="rd-strip" ...>`.
  - **The back link's own rules** move onto its own classes, written once in `ledgers.css` beside `WayBack`'s other
    rules: `.wi-back { gap: var(--sp-1); }` and `.wi-back-name { overflow-wrap: anywhere; text-align: left; }`. The
    item strip keeps `.wi-nav .wi-step { gap: var(--sp-1); }` (the steps are the item strip's alone). The lower
    specificity is safe: the app's sheets are unlayered and the Button's utilities sit in `@layer utilities`
    (`ui/src/styles/theme.css`), so an unlayered rule wins whatever its specificity.
  - **The strip shell is one selector list for both strips**, `.wi-nav, .rd-strip`, in `ledgers.css`: the flex row
    (`display`, `flex-wrap`, `align-items`, `gap`, `min-width: 0`), `max-width: var(--strip-max)`,
    `padding: var(--sp-2) var(--strip-inline) 0`, the ground and ink; at a desk `width: 100%`,
    `margin-inline: var(--page-margin-inline)` and `padding-block-start: var(--strip-desk-top)`; on the phone the sticky
    block (`position: sticky`, `top: 0`, `z-index: var(--z-header)`, `padding-top: calc(var(--sp-2) + var(--safe-top))`,
    `padding-bottom: var(--sp-2)`). The three places the strips differ are role values each strip sets on itself:
    `.wi-nav { --strip-inline: var(--gutter); --strip-max: var(--wl-measure); --strip-desk-top: var(--sp-2); }` in
    `ledgers.css`, and `.rd-strip { --strip-inline: 0; --strip-max: none; --strip-desk-top: 0; }` in `run-detail.css`,
    in place of its two `.wi-nav.rd-strip` rules. Setting a custom property never contends with the shell's
    declarations, so neither sheet's load order matters (the reason the old rules named both classes).
  - **The desk `margin-inline`** is held in the shell for both strips. On the run strip it computes to 0 in both
    skins: its `max-width` is `none` and its `width` 100%, so Refined's `auto` has no room to take and Instrument's is
    0; the desk case (Step 1) asserts the computed `margin-left` and `margin-right` are 0 on the run strip.
  - `ledgers.css`'s phone rule becomes `.wi-nav .wi-back, .wi-nav .wi-step { padding-inline: var(--sp-2); }`, its comment
    no longer naming the run strip. Every `.wi-nav:not(.rd-strip)` selector in the browser file becomes `.wi-nav`.
- [ ] **Step 4: Run** the whole file, then `test/contrast.test.ts` and `test/runs-broad.test.tsx`; expect PASS (add a
  contrast row for `.rd-strip` only if the audit asks for it, with the same pair as `.wi-nav`'s ground).
- [ ] **Step 5: No visible change.** Re-run the scratch measure (`spacing.measure.test.ts`, tag `tip`) at 360, 390, 900,
  1280, 1440, 1600 and 1920 and diff the run pages' rows against `main.jsonl`: every run-strip figure equal. Record in
  the task note.
- [ ] **Step 6: Mutants.** M4a: put `wi-nav` back on `WayStrip`'s class: the class assertion and the phone run Back's
  padding (it takes `--sp-2`) red. M4b: take `.rd-strip` out of the phone sticky block's selector list: the phone
  run case red (`position`). M4c: take `.rd-strip` out of the shell's selector list: red (`display`, background). M4d:
  drop `.wi-step` from the ledgers phone rule: the item strip's step padding red. M4e: `.rd-strip { --strip-inline:
  var(--gutter); }`: the run strip's padding-inline red. M4f: `.wi-back { gap: ... }` deleted: Back's gap red on both
  strips. Restore each.
- [ ] **Step 7: Commit** `refactor(console): the run pages' strip has its own class, the item strip's rules are its own (desktop polish wave 263)`.

### Task 5: The two unpinned figures (review 4057's (b) and (d))

**Files:**
- Test: `pwa/browser/console-spacing.browser.test.ts` (`controlPads`, the strip-padding describe, the desk strip case)

**Interfaces:**
- Produces: `controlPads(page, sel): Promise<{ own: number[]; pads: number[][] }>` where `own[i]` is the side padding
  of a clone of the i-th matched control.

- [ ] **Step 1: (d) The probe reads the control.** `controlPads` clones each matched control (`cloneNode(true)`),
  appends the clone to the strip's parent (outside `.wi-nav` and `.rd-strip`) with `position: absolute; visibility:
  hidden`, reads its `paddingLeft`, removes it. The callers compare each control's pads to its own clone's. Assert the
  clone's parent has no `.wi-nav`/`.rd-strip` ancestor.
- [ ] **Step 2: (b) The desk strip's top pad.** In the desk item-strip case (1280, 1440, both skins), assert the
  item strip's computed padding-top is `sp2` and Back's top minus the strip's top is `sp2`.
- [ ] **Step 3: Run; expect PASS** on main and at the tip (both are pins of today's figures).
- [ ] **Step 4: Mutants.** M5b-1: `.wi-nav { --strip-desk-top: var(--sp-3); }`: (b) red. M5b-2:
  `.wi-nav { --strip-desk-top: 0; }`: (b) red. M5d: `ui/src/primitives/button.tsx` `fit: 'w-auto px-4'` together with
  `.rd-strip .wi-back { padding-inline: var(--sp-3); }`: the old probe (a `px-3` span) reads 12 and passes; the clone
  reads 16 and the run Back case is red. Because M5d edits `ui/` source, which the app reads as source: each browser
  run builds the production app once in its global setup (`browser/globalSetup.ts`, `buildDist`), so the mutant is
  measured on a run started after the edit (a fresh build of the mutant), and after the restore the case is run again
  on a fresh run (a fresh build of the restored tree), with `git status --short ui/` empty before that run (call 6043,
  point 8). Record each, restore (nothing in `ui/` is committed).
- [ ] **Step 5: Commit** `test(console): the strip's desk top pad is pinned; the padding probe reads a clone of the control (desktop polish wave 263)`.

### Task 6: The task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/console-spacing-carries.md`

- [ ] **Step 1: Write it.** Sections: the measured base (7a330d6fd2) and widths; before and after figures per item
  (item 1: 8 to 12/16 on the phone; item 2: 44 to 48 under a mouse, 52 under touch unchanged; item 3: the table at 1600
  and 1920, Refined's 32 gutter step at 1600 named, unchanged; item 4: the run-strip diff, no change); each case and its
  mutants with the measured red; review 4057's (a) in words: on a 105-item list at 390 Instrument's strip is one line
  through "9 of 105" and two from "10 of 105", Refined's two at every position, so the old note's "every position"
  reads "a one-digit position"; review 4146's (e): the four lines at the end of §17.5 of the old note (the landing-line
  conflict and its merge) carry no heading and no run on the merged head, and are read as the fix round's own record;
  the unmeasured (Instrument's run page and session at 1920, widths between 1440 and 1600, a real touch laptop);
  D-9883 (Global Constraints: ruling 4's "head row to first line `--sp-2`" is read from the
  head band for Instrument's list column, call 6037 and 6043); where the scratch measure and baseline live (temp root,
  not committed); the plan amendment's commit; any other `D-TBD-<slug>`.
- [ ] **Step 2: Commit** `docs(desktop-polish): console spacing carries task note (wave 263)`.

### Task 7: The gate

- [ ] Run the whole browser file, then the pwa unit suite and typecheck, through `ccrc test` (see Global Constraints);
  re-run any known load flake alone before calling a break.
- [ ] Run alone, one file per run, every other browser file that reads the item strip, the digest's padding or the list
  column's top (call 6043, point 4): `browser/item-nav.browser.test.ts`, `browser/phone-bar.browser.test.ts`,
  `browser/item-reading.browser.test.ts`, `browser/one-waiting-page.browser.test.ts`,
  `browser/digest-widths.browser.test.ts`, `browser/calls-made.browser.test.ts`, `browser/sidebar-polish.browser.test.ts`,
  `browser/instrument-desk.browser.test.ts` and `browser/instrument-bar.browser.test.ts`; and the unit file
  `test/runs-broad.test.tsx`. A red is read against the same file on `origin/main` in scratch before it is called a break.
- [ ] Run the guards that read the browser folder (the shared-build guard and the census suites the browser folder
  feeds) alone before the push.
- [ ] Before the push: `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD` after one fetch, clean.
- [ ] One push with code, tests and the note; one draft PR naming the ticket in words; the wave-done after the PR's
  required checks on the exact tip, its fingerprint re-measured after the push.

## Deviations found

- **D-9883** (the list's first line from the head band): Instrument's list column reads ruling 4's "head row to
  first line `--sp-2`" from the `--head-h` band, not its own `--row-h` row (item 2, direction A, calls 6037 and 6043).
  Under touch and under a banner the old reading holds.

## Amendment log

- Amended on call 6043 (go with changes), before the first source edit: points 1 to 8 folded into Tasks 2 to 5 and 7,
  Global Constraints, Review Focus and Deviations found.
- Amended on call 6187 (a fix round after the merge queue's run at ffe9d7438e): D-9883's reading had a second copy that
  Task 2 Step 1 did not rewrite, in `pwa/browser/fleet-toggle-row.browser.test.ts` ("Instrument's desk toggle row", the
  chooser's line on the rhythm, fine pointer at 900, 1280 and 1440). Its one assertion now reads the chooser's line
  `--sp-2` under the `--head-h` band from the pane's top, as Task 2's own cases do; the touch reading is kept. Test only:
  no stylesheet or product code changes.
