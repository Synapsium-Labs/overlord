# Desktop polish wave 257: the input box's top anchor in the sender (#3482)

Task note for the ledger. Plan: `docs/superpowers/plans/2026-12-16-tall-box-top-anchor.md`, written at 3417b9b4b0 and amended at
the coordinator's go with changes (call 5942) in a commit of its own, 2716ab8b25, before any source edit. The amendment's two
calls (the stash check keeps its own read; a rule-less capture keeps main's whole reading) stand (call 5944). D-9845
revises the first for the titled top only (call 5976). Later amendments are at 5467909f63 and 2ef13e10f6 (the titled top),
and in fix round 1 (call 6021: D-9843 narrowed, the unread `anchored` field dropped).

## The rule

One pure reader in `server/src/inject/send.ts`, `boxSpanOf(lines)`, answers where the input box is, or `null`:

1. The marker is the last row starting with the prompt glyph; none is `null`.
2. A capture with no first-column rule row at all reads as main read it: the marker, closed by the first rule-like row below
   it at any indent (`isRuleRow`), not anchored (D-9841).
3. Otherwise the row directly above the marker must be a plain first-column rule (`/^─{8,}$/`, right-trimmed) or the box's
   titled top (`titledTop`, `/^─{8,} \S.*? ─$/`, D-9844), or `null`.
4. The box closes at the first first-column rule row below the marker, which must be plain, or `null`.
5. No first-column rule row may follow the closing rule, or `null`.

`draftOfMeasured`, `boxRows` and `continuationRows` read it. `boxMarkerIndex` and wave 185's labelled-rule guard are gone.
`stashHeld` keeps its own read: on an anchored span the two agree, and off one a joined read would press C-s over a held stash.
It reads a titled top as a top too, through the same `titledTop` (D-9845).

**The titled top, found after the build.** The final whole-branch review found that Claude Code titles the box's top border
in some modes (`────…──── ultracode ─`, glyph directly under it; a real fleet capture's shape, which the status line reads
every tick). The rule as first built refused it, so every send to a session in such a mode answered `box-unreadable`, where
main types and sends (measured with a probe on both senders: main one Enter and `ok`, the build `box-unreadable` and no key).
Step 3 now accepts it (D-9844). The sender's pattern is narrower than the status line's own (`/^─{2,} (.+?) ─+$/`), which also
reads the recorded count rule `─── ↑ N more ─────…` as a title; the sender must refuse that. On main, a stash held above a
titled box read "not held", and the stash path pressed C-s over it and destroyed it; `stashHeld` now reads the titled top
through the same predicate (D-9845, the coordinator's call 5976).

After our Enter, one reading of a capture (`readAfterEnter`, used by the submit watch and by `enterIgnored`'s final read): a
capture with a menu up reads as the turn taken, and no caller presses a retry Enter after it (D-9843).

## Measured

- **The recorded 2.1.348 frames** (52: 26 cases at 220x50 and 220x40, read locally through the frames read, none committed):
  every frame reads and gets the same keys from a lane send as on main. 18 frames (9 cases within the box's cap) read their
  marker row; 34 (17 cases over the cap) read absent and get no key. (The plan's 20 and 32 were a miscount of the cases.)
- **The residual panes on the measurement script** (hand-made in the recorded grammar): on main, 29 panes got an Enter and 14
  submitted the person's draft; on this branch, none gets an Enter and none submits a draft. (a) to (d) answer no key and
  `box-unreadable`; (e) answers C-s, the lane's ordinary stash of a person's draft, and `stash-failed` on the static pane.
- **The recorded pane files:** 158 under `server/test/fixtures/panes/` (129 `.txt`, 29 `.ansi`; the plan's first count, 210,
  was those files and the 52 frames scanned together). 83 change their reading, all of them menus whose glyph is the menu
  cursor; they now read absent. No pane gains a different marker row. The census case in `send-tall-box.test.ts` pins it.

## Red, then green

`server/test/send-tall-box-anchor.test.ts`, run against main's sender (b9ec0ed384's `send.ts` under this branch's tests,
measured at fix round 1's tip): 31 cases, 14 red and 17 green. The 14 red are the 11 residual cases below, the D-9845
stash case, and the two count-rule cases. The 17 green are the controls, the three titled-top cases that main also reads
(the empty box, the draft, and the no-stash control), the ask-menu case, and fix round 1's three menu-shaped cases. All
31 pass at the branch's tip.

| Case | Main | Now |
|---|---|---|
| (a) prefix; (a) whole | Enter, Enter | no key, `box-unreadable` |
| (b) words-first top; (b) indented top, on the key-following model | C-s, typed, Enter, Enter: the person's draft submitted | no key, `box-unreadable`, nothing submitted |
| (c) a past chip turn above an indented top | C-u x24 | no key, `box-unreadable` |
| (d); (d) under a rule | Enter, Enter | no key, `box-unreadable` |
| (e) 12, 8, and two rule characters six spaces apart | Enter, Enter | C-s, `stash-failed`, no Enter |
| a permission menu after our Enter (D-9843) | Enter, Enter: the second into the dialog | one Enter, `ok` |
| a stash held above a titled box (D-9845) | C-s over the held stash | `stash-occupied`, no key |

The titled-top cases (D-9844) were red on the branch before the fix and are green on main and after: a titled top over an
empty box takes a send with one Enter, and over a draft reads the draft. The recorded count rule directly above a glyph row
is refused (absent, no key); that case is new behaviour and is red on main, where the glyph row read as the box. Of the
D-9845 cases, the control is green on main and after: a titled top with no stash above it reads not held, and the lane
presses C-s. The count rule under a held-stash row, directly above a glyph row, reads absent with no key; that case is red
on main too, so it is new behaviour, not a control. The test file holds these three red-on-main cases in a describe of
their own, apart from the controls.

Under a titled top, the titled top also changes the stash give-back and restore arms (`popHeldStash`, `giveBackStash`,
and `submitAroundStash`'s D-6008 arm): they now act as they do under a plain top. On a build that does not restore at
submit, the branch presses C-s, Enter, C-s and answers `restored`, where main pressed C-s, Enter and answered
`restore-unverified`. That is a key main did not press, but none is pressed where main refused, and it matches the plain-top
behaviour.

The ask-menu case (empty box, our text echoed, then the recorded open one-question ask menu) is green on main (one Enter,
`ok`), went red once `boxSpanOf` landed without the menu reading (Enter, Enter, `enter-ignored`), and is green with it.

**D-9843 narrowed (fix round 1, call 6021).** As first built, the after-Enter reading tested for a menu across the whole
capture before it read the box. After a swallowed first Enter, a menu-shaped capture whose box still held our text then
answered `ok` with no retry Enter, where main pressed it and delivered. The reading now reads the box first:
- a present box is the caller's own reading of it, so a box that still holds our text takes the retry Enter as on main;
- only an absent box with a menu up reads as the turn taken.

The permission menu and the ask menu read the box absent, so both stay closed. The stash path reads through the same
function, so the false "gone" that could reach the restore check (answering `restore-unverified` with the person's draft
left in the stash) is closed with it.

Three cases pin the narrowing. In each, the capture after our first Enter is menu-shaped (asserted inside the case), and
the box still holds our text:
- a quoted `Enter to select` in scrollback, with no statusline row under the box, as when an overlay hides it;
- a past numbered-cursor turn (`❯ 1. …` and a second numbered row) in scrollback;
- our own message `1. fix the bug` / `2. run the tests` on a pane with no statusline.

At ebf85c7255 (commit 7a40891dcd, the cases on the old reading) the three were red: one Enter and a false `ok`, or for the
third, M-Enter then one Enter. At 1a72c2f2ed all three are green with the retry Enter (two Enters, `ok`). On main's sender
they are green, as main presses the retry Enter.

The green controls, green on main and after: a short box in the 2.1.348 grammar resumes with one Enter; our own message
holding `'─'.repeat(12)`, `'─'.repeat(8)`, `'─── notes ───'` and a table's `┼` line submits once; a tall box in the recorded
grammar reads absent and gets no key; a rule-less `'❯ hello'` reads present; a held stash over a rule-less pane with indented
rules answers `stash-occupied` with no key; an anchored box closed by a labelled rule reads absent; a rule-less pane closes at
its indented bottom rule, so an empty box with a footer under it takes a send with one Enter.

The prompt-glyph guard (`pane-prompt-glyph.test.ts`) widens: `glyphLeaks` names a literal or escaped glyph, its code point
as a number, an aliased import of `startsWithPromptGlyph` and the function used as a value. Its 17 shape cases were red with
the check stubbed, then green; `send.ts` has no leak.

## Mutants

Run one at a time in a scratch copy of the tree, never in the work tree. The mutation helper runs Python modules only, so the
TypeScript mutants were applied to the copy's file and the box test files run through the test slice.

| Mutant | Result | Killed by |
|---|---|---|
| M1 no top anchor (step 3) | killed | (b) both, (c), the indented/words-first pin, the two limit-dialog verdicts |
| M1b step 3 only refuses a marker on row 0 | killed | the two limit-dialog verdicts, the corpus's ccd column |
| M2 the closing row need not be plain (step 4) | killed | an anchored box closed by a labelled rule |
| M3 no check after the closing rule (step 5) | killed | (d) under a rule |
| M1 and M3 together | killed | (a) both, (d) both, wave 185's point-1 pins |
| M4 a rule-like row at any indent closes the box | killed | (e) all three, our own 12- and 8-character rows |
| M5 no rule-less fallback (step 2) | killed | the rule-less controls, the census; across `send.test.ts`, 83 of its 158 cases |
| M5b rule-less capture without main's closing row | survived, then killed | the rule-less closing-row control, added for it |
| M6 `stashHeld` joined to the rule | killed, then retired | the rule-less held stash, the corpus's ccd column. Retired in fix round 1 with the unread `anchored` field it was built on (review A6); its killing case stays |
| M7 no after-Enter menu reading | killed | the ask-menu and permission-menu cases (run again on fix round 1's tip: still killed) |
| M11 the broad D-9843 restored: the menu test before the box read (fix round 1) | killed | exactly the three menu-shaped captures that still hold our text after our Enter |
| M8a to M8e each `glyphLeaks` arm removed | killed | that arm's shape cases |
| M9 no titled arm in step 3 (D-9844) | killed | the titled top over an empty box and over a draft, the stash case and its control |
| M10 no titled arm in `stashHeld` (D-9845) | killed | a stash held above a titled top |

After the final review's fix wave, the mutants on the two source lines it changed (step 3 and `stashHeld`'s row test) ran
again on the new tip: M1, M1b, M1 with M3, and M6 are still killed, and M9 and M10 are new. The other mutants' lines did
not change, and the test files only gained cases, so their earlier kills stand.

In fix round 1, M11 and M7 ran on its tip, over the anchor file, `send-stash` and `send.test.ts` (257 cases; the baseline
was green). M11 reds exactly the three new cases. M7 reds the permission-menu and ask-menu cases. Fix round 1 changed only
`readAfterEnter` among the mutated lines, so the other kills stand.

## Every test that reads the sender

Each file that reads `send.ts` as text, or reaches it through the ask-pairing stream helper, run alone on the branch:

- green: `answer` (35), `ccd-pane-box-draft` (68), `frames-shape` (40), `injected-prompts-characterization` (12),
  `lane-draft-never-blocks` (10), `ledgerseed` (16), `mail-routes` (64), `pane-prompt-glyph` (29),
  `pane-sgr-guard-characterization` (128), `paste-pointer-send` (8), `question-doors-pin` (162), `submit-route` (10),
  `single-definition/advance-switches` (53), `single-definition/ask-digest` (186), `single-definition/injected-prompts`
  (63), `single-definition/vocabularies` (176), `stall-unattended-census` (21), `ask-pairing-transcript` (2697),
  `approval-envelope-stream` (3), `ask-pairing-stream` (15), `ask-pairing` (822);
- `ask-pairing-skew`: 20 green, 18 red, every red its "old client, new server" half, which imports the console's session
  store, and the work tree has no console packages installed (`Cannot find package 'zustand'`). Not this change; the PR's
  checks run it with the packages.

Every test file that imports the sender (40 files): 1282 tests green at the fix commit; the later commits change test files
only, and those were run again. `run-binding-bind-records`, a load timeout in the prototype's run, is green alone (25).

At the final head, after the final review's fix wave: every importer of the sender, the readers above but the ask-pairing
ones, and every `single-definition` file, 114 files and 3690 tests, green in one run. The whole-tree guards
(`deviation-refs`, `anchors`, `citations`, `dtbd`, `growth-check`, `topology-clean`, `ownership`, the rings files) are
green; under load their only reds were timeouts, and each is green at a longer timeout or alone. `typecheck-tests` needs
the console packages, which this work tree does not have; the PR's checks run it.

`typecheck-tests` in fix round 1, with the agent, ui and console packages installed in the work tree, could not run whole
here:
- through the test slice on the test box, its checkout has no console packages (`Cannot find module 'typescript'`, no
  tests collected);
- run locally through the slice, the slice's 12 GB memory cap killed it, and also killed the server arm run alone
  (`tsc -p test/tsconfig.tests.json`).

What did run here: the agent arm (`tsc -p test/tsconfig.tests.json` in `agent/`) is clean, and the server's own typecheck
(`tsc --noEmit -p tsconfig.json`) is clean at the fix round's tip.

The suite runs whole in the PR's fast run, as a guard suite in every plan. At ebf85c7255 it ran in shard 6 of 12, and its
12 tests were green in 357 s (run 49865039271). The fix round's tip is measured there again.

After fix round 1, the 12 box and sender files (the anchor file, `send-tall-box`, `send-box-corpus`,
`ccd-pane-box-draft`, `send-paste-chip`, `send-stash`, `send`, `pane-prompt-glyph`, `lane-draft-never-blocks`,
`submit-route`, `send-echo-clock` and `overlord-prompt-record`): 557 tests, green.

The lane suites that reach the sender through the watcher without importing it are checked against the pull request's
selected tests after the push, and named in the wave-done.

## Departures

- **D-9841** (`ruleless-capture`): a capture with no first-column rule keeps main's whole reading, its closing row included.
  Residuals (a), (b), (d) and (e) cannot arise there; (c)'s mechanism needs no rule, so the residue clear still clears a past
  paste-chip turn read as the draft in such a capture, as on main.
- **D-9842** (`bottom-only-panes`): seven hand-made panes in four test files drew only a box's bottom rule; they gain the top
  rule, green on main before and after, with no assertion changed. The `nineteen` pane asserts its derivation (its marker row
  is `i + 1`, directly under the top rule; the plan's "row `i`" was a slip).
- **D-9843** (`menu-after-enter-no-retry`): a menu after our Enter buys no retry Enter, where main pressed a second one into
  the recorded permission menu. Narrowed in fix round 1: a menu reads as the turn taken only when the box reads absent. A
  menu-shaped capture whose box still holds our text is judged by the box, and takes the retry Enter as on main.
- **D-9844** (`titled-top-anchor`): step 3 accepts the box's titled top beside a plain one.
- **D-9845** (`titled-top-stash`): `stashHeld` reads the titled top through the same predicate, so a stash held above a
  titled box is no longer pressed over.

## What stays open

- ccd's box reader still closes the box at a row of eight or more rule characters at any indent, so (e)'s shape reaches its
  `_pane_box_draft`, `_pane_box_read`, `_pane_outside_box` and `_pane_box_dialog`. Another context, behind its own boundary,
  left as it is in this wave.
- The mail lane's clear of a person's own paste chip; the coordinator takes it to the operator.
- No build is recorded drawing a tall box under a plain, words-first or indented top. The rule refuses all three, and a
  capture that ever shows one decides whether that refusal costs a send.
- A rule-less capture keeps today's reading (D-9841), and with it the residue clear of a past paste-chip turn read as the
  draft there, as on main.
- A dialog that opens between the echo read and our Enter takes that Enter; the sender reads the menu after it as the turn
  taken. A race main shares, not a departure of this wave.
- Two readers of the box's titled border: the status line's `TITLED_RULE_RE` and the sender's `titledTop`. They differ on
  purpose (the status line reads the count rule as a title, the sender must refuse it), but one border reader in the pane
  module that both ask would be the consolidated shape; left for a later wave, since this one is the sender's only.
- No capture of a titled top is committed; the cases are hand-made from the status line's recorded shape.
- #3470's task note (`tall-draft-submit.md`), section 8, names the residual (a) and (e) pins this wave deletes; this wave does
  not edit that note, and the coordinator corrects it on the ledger PR.
