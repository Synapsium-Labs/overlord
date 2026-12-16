# The input box's top anchor in the sender Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The sender reads the input box only where Claude Code's recorded grammar puts it. The marker row is the glyph row directly under a plain first-column rule, and the box closes at the next first-column rule, which must be plain and the last in the capture. So the five residual panes of #3482 press no key and clear nothing.

**Architecture:** One pure reader in `server/src/inject/send.ts`, `boxSpanOf`, answers where the box is (marker row, closing rule, whether a top rule anchors it) or `null`. Every sender reader that finds the box goes through it: `draftOfMeasured`, `boxRows`, `continuationRows` and `stashHeld`. It replaces `boxMarkerIndex`, wave 185's labelled-rule guard and the sender's two rule predicates. Refusing toward an unreadable box stays the safe direction: every new `null` is `box-unreadable` for the callers that act.

**Tech Stack:** TypeScript (Node ≥ 22.16), vitest. Tests run from `server/` as `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>`, in the foreground.

**Spec:** issue #3482 (the five residuals). The coordinator's scope for wave 257 (call 5927): sender only, the marker and closing rule above, one red-first case per residual, every send case that works today stays green, no recorded frame committed, ccd's reader unchanged, the paste-chip clear out of scope, the poll comment corrected. #3470's task note `docs/superpowers/programs/desktop-polish/tall-draft-submit.md` defines residuals (a) to (e) and lists the tests that read the sender's source as text.

## What was measured (main b9ec0ed384)

- **The recorded grammar** (52 frames of Claude Code 2.1.348 on the test box, 26 cases at 220x50 and 220x40, read through the frames read and not committed):
  - every frame draws exactly two rule rows, both full width at the first column;
  - a box within its cap (`empty`, `rows-3`, `cap`, `chip`, `stash`, `queued` and their `-turns`) has a plain top rule with the glyph directly under it;
  - a box over its cap (`cap-over`, `rows-25`, `rows-180`, `long-*`, `person`, `submitted`, `up-3*` and their `-turns`) has the top rule `─── ↑ N more ───…`, and no box row carries the glyph;
  - the row above the top rule is never a rule. Over the cap it is `ctrl+g to edit in <editor>`, right-aligned at column 197.
- **Main on those frames:** the 20 short frames read their marker row, and the 32 tall frames read absent and get no key.
- **The residuals on main's sender**, on hand-made panes:
  - (a) a past nudge above a tall box under a plain top: Enter, Enter, `enter-ignored`;
  - (b) words-first and indented tops: the stash arm's second Enter submits the person's draft in 14 of 18 variants on a key-following model;
  - (c) the residue clear presses C-u ×24 under plain, words-first and indented tops;
  - (d) a plain first-column rule in the transcript above a labelled top, the recorded one included: Enter, Enter;
  - (e) a row of the person's made of 12 or 8 rule characters, or `─      ─`: Enter, Enter.
- **The rule, prototyped outside the tree and measured:**
  - (a) to (d) answer no key and `box-unreadable`;
  - (e) answers C-s, the lane's ordinary stash of a person's draft, and no Enter;
  - every one of the 52 frames keeps its reading and its keys;
  - of the 210 recorded panes under `server/test/fixtures/panes/`, 83 change their reading and all 83 are menus (`hasMenu`), where the glyph is the menu cursor: they now read absent, and every acting caller refuses a menu before it reads the box. No pane gains a different marker row.
- **Every test file that imports the sender, run against the prototype:** 22 red cases. Fifteen are the intended moves listed in Tasks 1 and 2. The rest are not the rule's:
  - three load timeouts (`injected-prompts-characterization`, `run-binding-bind-records`), each run again alone in Task 3;
  - gaps in the scratch copy (no `pwa/`, no git), which fail on main's sender there too.

## Global Constraints

- The repository is public: no private names, hosts, absolute paths or tracker ids in code, commits, notes or the PR.
- Every edit of the tree goes through the file tools (Read, Edit, Write), never a shell rewrite.
- Every subagent brief carries these two sentences word for word: "Remove only literal paths you have written out, never a path held in a variable or built by a command, a glob after a `cd`, or a path inside `bash -c`. Leave temporary directories to the reaper, or name them in full." and "The approval surface's deny matches names in plain prose, not only commands, so a note, a heredoc or a mail never names the approval files (the verifier script, the signing keys, the approval client verb or the approvals route): describe them in words."
- Out of scope, changed by nothing here:
  - ccd's box readers (`ccd/ccd`);
  - the console's words for an unreadable box (`pwa/src/lib/refusalWords.ts`, wave 256);
  - `isMailResidue` and the paste-chip clear;
  - every file under `shared/`.
- No recorded frame is committed. Panes are built by hand in the recorded grammar, each naming the frame case it follows.
- Tests and typechecks run only through `ccrc test -- <command>` from `server/`, vitest with `--maxWorkers=2`.
- Commits only on `ws/polish-tall-box-anchor-257`. One push when the build is complete, then one DRAFT PR that `Refs #3482`.

## Review Focus

1. **Our own message holding a rule-like line** (`────────────`, `─── notes ───`, a table's `──┼──`): it renders indented under the marker, so it must neither close the box nor stop our own send. Pinned in Task 2's green controls.
2. **A short box in the recorded grammar** (glyph directly under a plain top, the cwd field or the hint row above it) still reads its marker row and resumes our stranded nudge with one Enter. Pinned in Task 2's green controls.
3. **A capture with no first-column rule at all** (a hand-made test pane; no recorded box pane is rule-less) keeps today's reading. Pinned in Task 2 and as mutant M5.
4. **The held-stash indicator** (` › stashed ·`) must never read as held above a box the anchor rejects: a false positive presses the retry Enter (D-6009). Pinned by mutant M6 in Task 3, and a case if M6 reds nothing.
5. **A menu's cursor row** now reads absent. Every acting caller already refuses `hasMenu` first; the census case in Task 2 pins that every moved recorded pane is a menu.

---

## The rule (decided here; every task builds on it)

```ts
/** Where the input box is in one capture, or null when the capture does not show it in the recorded grammar. */
interface BoxSpan { marker: number; close: number | null; anchored: boolean }
function boxSpanOf(lines: readonly string[]): BoxSpan | null
```

Rows are read SGR-stripped and undimmed (`stripSgr(undim(row))`). A **first-column rule row** starts with `─`. A **plain rule** is a row whose right-trimmed text matches `/^─{8,}$/`.

1. `marker` is the last row whose SGR-stripped text starts with the prompt glyph (`startsWithPromptGlyph`). If there is none, the answer is `null`.
2. **A capture with no first-column rule row at all** answers `{ marker, close: null, anchored: false }`, which is today's reading of such a pane. Deviation `D-TBD-ruleless-capture`, below.
3. Otherwise the row directly above `marker` must be a plain first-column rule, or the answer is `null`. When it is, `anchored: true`.
4. `close` is the first first-column rule row below `marker`. It must be a plain rule, or the answer is `null`; this keeps wave 185's labelled-rule guard. With no first-column rule row below `marker`, `close` is `null`, as today: `boxRows` answers `null`, and `continuationRows` reads to the capture's end.
5. When `close` is set, no first-column rule row may follow it, or the answer is `null`.

Readers:
- `draftOfMeasured` reads `marker`.
- `boxRows` reads `marker`..`close` and answers `null` when `close` is `null`.
- `continuationRows` reads `marker + 1` up to `close`, or to the capture's end.
- `stashHeld` answers true only when `anchored`, `marker ≥ 2` and `STASH_HELD_RE` matches the row at `marker - 2`.

**The stash check joins the rule, it does not keep its own top read.** Its own scan read the same fact, a plain rule directly above the last glyph row, through a second rule predicate (`/^─+$/`, trimmed, any indent). With the join, every pane on which the two answers differ is one where the joined answer is `false`. That is `stashHeld`'s safe direction: a false `false` refuses the retry Enter (`maybe-restored`), and a false `true` presses it.

After the change, `boxMarkerIndex`, `isLabelledRule`, `LABELLED_RULE_START`, `RULE_ROW` and the sender's `isRuleRow` have no caller and are deleted. Their doc comments move onto `boxSpanOf`, rewritten to state the rule above and the measurements it rests on.

---

### Task 1: Hand-made panes that draw only a bottom rule gain the top rule

Seven cases pass today on panes that draw the box's bottom rule but no top rule, a shape no recorded build draws. Under the rule they read absent. Each pane gains the plain top rule every recorded box draws, and no assertion changes. The cases are green on main before and after this task, which shows that the pane change alone moves nothing. This is deviation `D-TBD-bottom-only-panes`.

**Files:**
- Modify:
  - `server/test/overlord-prompt-record.test.ts`: `framedBox`, and the `wrapped` pane in the review 2550 F4 case;
  - `server/test/send-echo-clock.test.ts`: the pane in "a late echo on a pane where the two proofs disagree";
  - `server/test/send-paste-chip.test.ts`: the `nineteen` derivation in "our tail, but the box one row short of the measured cap";
  - `server/test/submit-route.test.ts`: "still refuses nothing-to-submit when the blank row is closed by the box's own rule".

- [ ] **Step 1: Edit each pane.**
  - `framedBox(text)` becomes `` `${'─'.repeat(40)}\n❯ ${text}\n${'─'.repeat(40)}\n` ``, and `wrapped` gains the same top line.
  - The echo-clock pane becomes `` `${RULE}\n❯ ${row}\n${RULE}\n` ``.
  - The submit-route pane gains `'──────────\n'` before `'❯ '`.
  - `nineteen` keeps the pane's height with the glyph still under the top rule: `[...rows.slice(0, i - 1), '', rows[i - 1]!, '❯ ' + rows[i + 1]!.replace(SGR, '').trim(), ...rows.slice(i + 2)]`.
- [ ] **Step 2: Run the four files on main's sender.** Run `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/overlord-prompt-record.test.ts test/send-echo-clock.test.ts test/send-paste-chip.test.ts test/submit-route.test.ts`. Expected: all green.
- [ ] **Step 3: Commit:** `test(send): hand-made box panes draw the top rule every recorded box draws (wave 257)`.

### Task 2: The anchor, red first

**Files:**
- Create: `server/test/send-tall-box-anchor.test.ts`.
- Modify:
  - `server/src/inject/send.ts`;
  - `server/test/send-tall-box.test.ts`;
  - `server/test/pane-prompt-glyph.test.ts`;
  - `server/test/ccd-pane-box-draft.test.ts`;
  - `server/test/send-box-corpus.test.ts`;
  - `server/test/fixtures/panes/box/verdicts.json`.

**Interfaces:**
- Produces `boxSpanOf` and `BoxSpan`, as in "The rule". Both are module-private, like `boxMarkerIndex` today.
- The public surface does not change: `draftOfMeasured`, `draftOf`, `readBoxText`, `sendPrompt`, `submitEnter` and `SendResult`.

- [ ] **Step 1: Write `send-tall-box-anchor.test.ts`.**

  **The panes.** Panes are 220x50, built by helpers in the file, and every builder's comment names the frame case it follows. `recordedTall(n)` draws the recorded count rule `─── ↑ ${n} more ` padded with `─` to 220. The row above a tall box's top is the hint row, `' '.repeat(197) + 'ctrl+g to edit in Vim'`. Reuse `fakeTmux`, `keys`, `ticking`, `pastTurn`, `NUDGE` and `LANE` as `send-tall-box.test.ts` writes them, copied: those helpers are file-local there.

  **The red-first cases.** Each case states main's keys in a comment. Each is run on main before the rule is written, and must be red there.

  | Case | Pane (frame case it follows) | Main (measured) | Expected |
  |---|---|---|---|
  | (a) prefix | past `NUDGE` turn, 1 blank row, a 20-row box of the person's rows with no glyph under a PLAIN top (`cap-over` with its count rule drawn plain, a form no build is recorded drawing) | `['Enter','Enter']`, `enter-ignored` | `keys` `[]`, `box-unreadable` |
  | (a) whole | the same over a past operator line, `{ resumeIfOwn: 'whole' }` | `['Enter','Enter']` | `[]`, `box-unreadable` |
  | (b) words-first | key-following model (below), top `↑ ${n} more ` + `─`×208, past other turn, nothing drawn after our turn | `C-s`, typed, `Enter`, `Enter`; the person's draft is submitted | no key, `box-unreadable`, `submitted` empty |
  | (b) indented | the same with top `'  ' + '─'.repeat(40) + ' ↑ N more ' + '─'.repeat(40)` | the same | the same |
  | (c) | past chip turn `[Pasted text #1 +40 lines]`, 1 blank row, an indented top over a 20-row draft (`cap-over`) | `C-u` ×24, `draft-clear-failed` | `[]`, `box-unreadable` |
  | (d) | past `NUDGE` turn, blank, a plain first-column rule, blank, the hint row, `recordedTall(156)` over the draft (`cap-over-turns`) | `['Enter','Enter']` | `[]`, `box-unreadable` |
  | (d) under a rule | a plain rule, then the past `NUDGE` turn directly under it, blank, a plain rule, blank, the hint row, `recordedTall(156)` over the draft | expected `['Enter','Enter']` (main closes the box at the transcript's rule); the case states what Step 2 measures | `[]`, `box-unreadable` |
  | (e) | short box (`cap`): a plain top, our stranded nudge wrapped on the marker row and one row below it, the person's row `'  ' + '─'.repeat(12)`, their text row, a plain bottom | `['Enter','Enter']`, `enter-ignored` | `keys` contains no `Enter`, and equals `['C-s']`, `stash-failed` (the lane stashes a person's draft) |
  | (e) 8 and spaced | the same with `'─'.repeat(8)` and with `'─      ─'` | `['Enter','Enter']` | the same as (e) |

  **The key-following model for (b)**, stated in the case's comment exactly as built:
  - C-s on a non-empty box stashes it whole and empties the box;
  - typed text goes on the box's last line;
  - Enter on a non-empty box makes it a past turn, draws `after` (here nothing) and restores a held stash at once;
  - a box taller than 20 rows draws `top` with only its last 20 rows and no glyph; otherwise a plain top rule and the glyph on its first row;
  - the held-stash row ` › stashed · ctrl+s to restore` is drawn above the top rule;
  - the draft is 40 rows.

  **The green controls.** Each control is green on main and after the change. If one is red on main, stop and report: it is a residual, not a control.
  - A short box in the 2.1.348 grammar (`cap`): a plain top, the glyph directly under it holding our whole `NUDGE`, a plain bottom, the footer. `LANE` resumes it with `['Enter']`.
  - Our own message holding `'─'.repeat(12)`, `'─'.repeat(8)`, `'─── notes ───'` and `` `${'─'.repeat(12)}┼${'─'.repeat(12)}` `` on the `followingBox` model: `{ ok: true }`, one Enter, and `turns` equal to the first line.
  - A tall box in the recorded grammar (`cap-over`: hint row, `recordedTall(5)`, 20 rows, plain bottom). `draftOfMeasured` answers `{ box: 'absent' }`, and `LANE` presses no key.
  - A rule-less pane `'❯ hello\n'` reads `{ box: 'present', draft: 'hello' }`.

- [ ] **Step 2: Run the new file on main's sender.** Run `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/send-tall-box-anchor.test.ts`. Expected: every red-first case fails, with main's keys as tabled, and every control passes. Record the red output for the task note.
- [ ] **Step 3: Write `boxSpanOf`** in `send.ts`, as in "The rule", and move the four readers onto it. Delete the dead helpers. Correct the poll comment above the `lastBox.box === 'absent'` refusal ("the name is what tells them to go clear an over-tall draft"): it should say the name tells them the box could not be read, so nothing was typed or pressed in it, and argue for no clear. The console's words are wave 256's.
- [ ] **Step 4: Update the existing pins this rule moves on purpose.** Each change below is the rule's intent.
  - `send-tall-box.test.ts`:
    - point 1's first two cases now expect `keys` `[]` and `box-unreadable`, and their comment on residual (b) goes;
    - "a row that does not start at the first column … (no change)" becomes "an indented or words-first top no longer leaves a past turn read as the box": both read `{ box: 'absent' }`;
    - the recorded-panes census becomes: every pane whose reading moves is a menu (`hasMenu(stripSgr(pane))`), none moves from absent to present, and none moves to a different row;
    - the residual (a) and (e) pins are deleted (the new file holds their cases). Its header comment points at the new file.
  - `pane-prompt-glyph.test.ts` (it reads `send.ts` as text):
    - exactly one function calls `startsWithPromptGlyph` directly, `boxSpanOf`;
    - `draftOfMeasured`, `boxRows`, `continuationRows` and `stashHeld` each call `boxSpanOf`, and none tests the glyph;
    - the header says why.
  - `ccd-pane-box-draft.test.ts`: in "the limit dialog reads absent", the server side now agrees. Assert `draftOfMeasured(pane)` equals `{ box: 'absent' }`, in place of `draftOf(pane)` not `''`.
  - `fixtures/panes/box/verdicts.json`: the two `rate-limit-dialog*` rows' `draftOfMeasured` become `{ "box": "absent" }`. `send-box-corpus.test.ts`'s case title says the read is now absent, and `hasMenu` still answers first.
- [ ] **Step 5: Run the touched files.** Run `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/send-tall-box-anchor.test.ts test/send-tall-box.test.ts test/pane-prompt-glyph.test.ts test/ccd-pane-box-draft.test.ts test/send-box-corpus.test.ts`. Expected: all green.
- [ ] **Step 6: Typecheck.** Run `~/.local/bin/ccrc test -- npx tsc --noEmit -p tsconfig.json`, then `~/.local/bin/ccrc test -- npx tsc --noEmit -p test/tsconfig.tests.json`. Expected: clean.
- [ ] **Step 7: Commit:** `fix(send): the input box is the glyph row under a plain first-column rule, closed by the last one (wave 257, #3482)`.

### Task 3: Prove it: mutants, frames, every reader of the sender, the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/tall-box-top-anchor.md`, the task note.
- Scratch only, never committed: the mutation harness, and the frames check script under the session's temp root.

- [ ] **Step 1: Run the mutants**, with `../ccrc-coordinator/references/mutation-run.py` from the worker skill's install. Restore `send.ts` byte for byte after each. Record each mutant red, and green once restored, by case name:

  | Mutant | Must red at least |
  |---|---|
  | M1: no top anchor (skip rule step 3) | (b), (c): their tops are not first-column rules, so only the anchor stops them |
  | M2: the closing row need not be plain (skip step 4's check) | wave 185's labelled-rule cases |
  | M3: rows after the closing rule not checked (skip step 5) | (d) under a rule |
  | M1 and M3 together | (a) and (d): each is held by both guards (its past turn is not anchored, and the box's own two rules follow the rule it would close at), so neither mutant alone reds them, as expected |
  | M4: a rule-like row at any indent closes the box (the old trimmed `isRuleRow`) | (e) |
  | M5: no rule-less fallback (skip step 2) | the rule-less control, and the hand-made `'❯ …'` cases across `send.test.ts` (count them) |
  | M6: `stashHeld` on its own scan again | if nothing reds, add a case that reds on M6: an anchored-box pane where its own scan answers held and `boxSpanOf` answers `null` (a held-stash row and a plain rule above a past turn, the recorded count rule below). Its retry Enter is never pressed. Then record it. |

- [ ] **Step 2: The frames check**, local, through the frames read. Read each of the 52 frames with `~/.local/bin/ccrc-api testbox frames --build 2.1.348 --frame <case>@<cols>x<rows>` (first JSON line), into the session's temp root. With a script there, compare main's `send.ts` (`git show b9ec0ed384:server/src/inject/send.ts` into the temp root) and this branch's on each frame: `draftOfMeasured`, and the keys and answer of a `LANE` send on the static frame. Expected:
  - the 20 short frames read the same marker row;
  - the 32 tall frames read absent, as on main;
  - no frame gets a key that main does not press.

  Record the counts in the note. No frame goes into the tree.
- [ ] **Step 3: Every test that reads the sender's source as text.** Search the test tree again: `grep -rlE "inject/send\.ts|'send\.ts'|inject', 'send" server/test`, plus any file the search reaches through a helper. Today's list:
  - `answer`, `askPairingStream` (a helper), `ccd-pane-box-draft`, `frames-shape`;
  - `injected-prompts-characterization`, `lane-draft-never-blocks`, `ledgerseed`, `mail-routes`;
  - `pane-prompt-glyph`, `pane-sgr-guard-characterization`, `paste-pointer-send`, `question-doors-pin`, `submit-route`;
  - `single-definition/advance-switches`, `single-definition/ask-digest`, `single-definition/injected-prompts`, `single-definition/vocabularies`;
  - `stall-unattended-census`.

  Run each file alone. Then run every file that imports the sender (`grep -rlE "inject/send(\.js)?'" server/test`), plus `run-binding-bind-records`. Record each count in the note. A timeout is re-run alone before it counts.
- [ ] **Step 4: The whole-tree guards** before the push: `single-definition/*`, `deviation-refs`, `anchors`, `citations`, `growth-check`, `dtbd`, `typecheck-tests` and `topology-clean --local`, as the CLAUDE.md fast-run list names them.
- [ ] **Step 5: Write the task note**, `docs/superpowers/programs/desktop-polish/tall-box-top-anchor.md`, in public words:
  - the rule;
  - the measurements above;
  - the red-then-green record of each residual case;
  - the mutant table;
  - the frames check counts;
  - the source-reader runs;
  - the two departures (`D-TBD-ruleless-capture`, `D-TBD-bottom-only-panes`);
  - **What stays open**:
    - ccd's box reader still closes the box at a row of eight or more rule characters at any indent, so (e)'s shape reaches its `_pane_box_draft`, `_pane_box_read`, `_pane_outside_box` and `_pane_box_dialog`; another context, behind its own boundary, left as it is in this wave;
    - the mail lane's clear of a person's own paste chip (the coordinator takes it to the operator);
    - no build is recorded drawing a tall box under a plain, words-first or indented top: the rule refuses all three, and a capture that ever shows one decides whether that refusal costs a send;
    - a rule-less capture keeps today's reading.
- [ ] **Step 6: Commit** the note: `docs(desktop-polish): task note for the tall box top anchor (wave 257)`.

### Task 4: Push once, draft PR, wave-done

- [ ] **Step 1:** Check mail first: `~/.local/bin/ccrc-api mail inbox`, run bare.
- [ ] **Step 2:** Run `git fetch origin`, then probe with `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD` (clause 16). Push once: `git push -u origin ws/polish-tall-box-anchor-257`.
- [ ] **Step 3:** Open one DRAFT PR:
  - the title is `fix(send): read the input box under its top rule (desktop polish wave 257)`;
  - the body explains the rule, the residuals closed, the measurements, the departures and **What stays open** (copied from the note);
  - the body says `Refs #3482`, not `Closes`, and ends with the attribution line.
- [ ] **Step 4:** Once the fast run has finished on the exact tip, measure the fingerprint once and send `wave-done` (clause 9, 15).

## Deviations found

- **D-TBD-ruleless-capture** (`tall-box-top-anchor`): a capture with no first-column rule row at all keeps today's reading: the last glyph row, no closing rule. No recorded box pane is rule-less (the recorded rule-less panes are six menus and one two-line spinner fragment). About 140 hand-made cases across `send.test.ts` and its neighbours build panes such as `'❯ \n'`, and reading them absent would rewrite every one of them. No residual can arise in such a capture, because each needs a rule. Mutant M5 measures how much the fallback carries.
- **D-TBD-bottom-only-panes** (`tall-box-top-anchor`): seven hand-made panes in four test files draw a box's bottom rule and no top rule, a shape no recorded build draws. They gain the top rule (Task 1), green on main before and after. No assertion changes.
