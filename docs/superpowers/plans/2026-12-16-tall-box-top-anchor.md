# The input box's top anchor in the sender Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The sender reads the input box only where Claude Code's recorded grammar puts it. The marker row is the glyph row directly under a plain first-column rule or the box's titled top (D-9844), and the box closes at the next first-column rule, which must be plain and the last in the capture. So the five residual panes of #3482 press no key and clear nothing.

**Architecture:** One pure reader in `server/src/inject/send.ts`, `boxSpanOf`, answers where the box is (marker row, closing rule, whether a top rule anchors it) or `null`. Every sender reader that finds the box's rows goes through it: `draftOfMeasured`, `boxRows` and `continuationRows`. It replaces `boxMarkerIndex` and wave 185's labelled-rule guard; the sender's `isRuleRow` is kept for captures with no first-column rule, which read as today (D-9841). The stash check, `stashHeld`, keeps its own read (argued below), and reads a titled top through step 3's predicate (D-9845). After our Enter, a capture with a menu up reads as the turn taken and buys no retry Enter (D-9843). Refusing toward an unreadable box stays the safe direction: every new `null` is `box-unreadable` for the callers that act before Enter, and a blind poll after it.

**Amended** at the coordinator's go with changes (call 5942) in a commit of its own, before any source edit: the after-Enter menu reading, the stash check's own read, the M2 and M6 killing cases, a claims task, the prompt-glyph guard's widening, the lane-suite check after the push, and the counts corrected.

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
  - of the 158 recorded pane files under `server/test/fixtures/panes/` (129 `.txt`, 29 `.ansi`; the first count, 210, was those files and the 52 frames scanned together), 83 change their reading and all 83 are menus (`hasMenu`), where the glyph is the menu cursor: they now read absent. No pane gains a different marker row. Every acting caller refuses a menu at ENTRY before it reads the box, but not every read after Enter does: see "After our Enter" below.
- **The independent plan review, on main's sender (41dff24c9f):**
  - after Enter, the submit watch, the final read of `enterIgnored`, the echo polls (and the own paste chip and own rendered box reads they call) and the stash give-back read the box with no menu check. `pressEnterAndConfirm` presses its second Enter after a watch whose reads were all absent; only the two stash paths stop there (D-6366). Under the rule alone, the captures empty box, our text echoed, then the recorded open one-question ask menu (`cc300-ask-1q-open.txt`) give Enter, Enter, `enter-ignored`, where main gives one Enter and `ok`;
  - main already presses a second Enter into the recorded permission menu (`cc280-permission.txt`) when the past turn above it is our own text: its menu cursor is indented, so the last glyph row is that turn, read as our text still in the box;
  - a hand-made pane with indented rules and the held-stash row, rule-less at the first column: main answers `stash-occupied` with no key. A stash check joined to the rule answered "not held" there and pressed C-s over the held stash.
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
4. **The held-stash indicator** (` › stashed ·`) keeps main's reading on every pane: a false "not held" presses C-s over a held stash, and a false "held" buys the retry Enter (D-6009). Pinned by the rule-less stash case in Task 2 and mutant M6.
5. **A menu's cursor row** now reads absent. Every acting caller refuses `hasMenu` at entry. After our Enter, a menu reads as the turn taken with no retry Enter only when the box reads absent; a box that still holds our text is judged by the box (D-9843, narrowed in fix round 1). Pinned by the ask-menu and permission-menu cases in Task 2, the three menu-shaped captures of fix round 1, and the census case that every moved recorded pane is a menu.

---

## The rule (decided here; every task builds on it)

```ts
/** Where the input box is in one capture, or null when the capture does not show it in the recorded grammar. */
interface BoxSpan { marker: number; close: number | null; anchored: boolean } // `anchored` dropped in fix round 1: no caller read it
function boxSpanOf(lines: readonly string[]): BoxSpan | null
```

Rows are read SGR-stripped and undimmed (`stripSgr(undim(row))`). A **first-column rule row** starts with `─`. A **plain rule** is a row whose right-trimmed text matches `/^─{8,}$/`.

1. `marker` is the last row whose SGR-stripped text starts with the prompt glyph (`startsWithPromptGlyph`). If there is none, the answer is `null`.
2. **A capture with no first-column rule row at all** answers today's reading of such a pane, whole: `close` is the first row below `marker` that main's `isRuleRow` reads as a rule (trimmed, eight or more characters, only `─` and spaces, any indent), or `null` when none does, and `anchored: false`. So a rule-less pane drawn between indented rules closes where it closes on main, for `boxRows` and `continuationRows` alike. Deviation D-9841, below.
3. Otherwise the row directly above `marker` must be a plain first-column rule, or the box's TITLED top (below), or the answer is `null`. When it is, `anchored: true`.

   **The titled top** (found by the final whole-branch review, after the build): in some modes (ultracode, for one) Claude Code titles the box's top border at its right end, a run of `─`, a space, the title, a space and one closing `─` (`────…──── ultracode ─`), with the glyph directly under it. `server/src/pane/statusline.ts` reads it every tick (`TITLED_RULE_RE`, a real fleet capture's shape, 2.1.280), and main types into such a box, so refusing it would stop every send to a session in a titled mode. Step 3 accepts it (D-9844): the right-trimmed row matches `/^─{8,} \S.*? ─$/`. The sender's predicate is narrower than the status line's (`/^─{2,} (.+?) ─+$/`), on purpose: the status line's also reads the recorded count rule `─── ↑ N more ─────…` as a title, and the sender must refuse that (a short leading run, a long closing run). The bottom border is never titled in any capture or source reading on record, so step 4 stays plain.
4. `close` is the first first-column rule row below `marker`. It must be a plain rule, or the answer is `null`; this keeps wave 185's labelled-rule guard. With no first-column rule row below `marker`, `close` is `null`, as today: `boxRows` answers `null`, and `continuationRows` reads to the capture's end.
5. When `close` is set, no first-column rule row may follow it, or the answer is `null`.

Readers:
- `draftOfMeasured` reads `marker`.
- `boxRows` reads `marker`..`close` and answers `null` when `close` is `null`.
- `continuationRows` reads `marker + 1` up to `close`, or to the capture's end.

**The stash check keeps its own read** (`stashHeld`, unchanged: the last glyph row, `RULE_ROW` on the row above it, trimmed, and `STASH_HELD_RE` on the row above that). Joined to the rule it would answer `anchored && marker ≥ 2 && STASH_HELD_RE` on `marker - 2`. On an anchored span that is the same answer: the same marker row, and a plain first-column rule above it always passes `RULE_ROW`. The two differ only off an anchored span, and there neither direction is safe for every caller, so main's answer stands. Caller by caller:
- `stashDraft` (C-s unless a stash is held): a false "not held" presses C-s over a held stash and destroys it. Main answers `stash-occupied` with no key on a rule-less pane with indented rules and the held-stash row (the review's measure); a joined read pressed C-s there. Reached only on a box that reads present, so on an anchored or rule-less span.
- `sendPrompt`'s `heldBefore` (which submit to take): a false "not held" skips `submitOverHeldStash`, so a restored human draft that starts with our needle can take the retry Enter. Reached only after the entry refusal of an absent box.
- `submitAroundStash`'s `stashAwareStill`: a false "not held" reads a box equal to the stashed text as gone, an unsent send claimed delivered. Called only on reads that hold a box.
- `submitOverHeldStash`'s classify: a false "held" buys the retry Enter onto a possibly restored draft, and a false "not held" ends in `maybe-restored`, no retry. Called only on reads that hold a box.
- `popHeldStash` (C-s pops only when held, D-6009): asked only after `boxEmptyAndFree`, so only on a present box.
- `giveBackStash`: on a `null` span (a capture the rule refuses) it decides only between a warn line that says where the draft is and silence: both branches end with no key, because an absent box strands before any key. Main's read keeps main's warn line.
So `stashHeld` stays one of two direct callers of `startsWithPromptGlyph`, with `boxSpanOf`, and `RULE_ROW` stays.

**Under a titled top** (D-9845, the coordinator's call 5976, which revises call 5944 for this one read only): main's own read (`RULE_ROW`, `/^─+$/`) answered "not held" there, so a stash held above a titled box was pressed over by C-s on the stash path and destroyed. `stashHeld` now reads the row above its marker as a top when it is `RULE_ROW` (trimmed) or the titled top, through the same predicate as step 3, not a second pattern. Every other stash read keeps main's behaviour. Pinned red first (a stash held above a titled box: `stash-occupied`, no key), with controls (a titled top with no stash above it reads not held; the recorded count rule never reads as a titled top), and a mutant that drops the titled arm from `stashHeld`.

**After our Enter.** One reading of a post-Enter capture, used by `watchSubmit` and by `enterIgnored`'s final read: a capture with a menu up (`hasMenu` on the SGR-stripped capture) reads `gone`, and `watchSubmit` returns at once. Claude Code draws a dialog in place of the input box only while a turn runs, and the read before our Enter showed the box free and holding our text, so the dialog belongs to a turn: the one our Enter started (an ask, a permission), or a running turn our message was queued behind. Any further key would answer the dialog. So no caller presses a retry Enter after it, the plain submit answers `ok`, and the stash paths take their `gone` arm (`verifyRestore`, whose reads refuse a menu and press nothing while it is up). This is main's answer wherever main reads the cursor row as the box (the ask menu); where main read a past turn of ours above an indented cursor (the permission menu), main pressed a second Enter into the dialog, and that residual closes here (D-9843). Before our Enter, an echo poll that meets a menu now reads absent and the send refuses `box-unreadable` with no Enter, where main answered `verify-failed` with the menu's cursor row as its `draft`; the own paste chip and own rendered box reads answer `null` on it, as on any unreadable box. Neither presses a key, on main or here.

**Narrowed in fix round 1 (call 6021).** As first built, the menu test ran on the whole capture before the box was read. `hasMenu`'s text arms scan the whole capture unless the statusline row sits directly under the box, so after a swallowed first Enter a menu-shaped capture whose box still held our text answered `ok` with no retry Enter, where main pressed it and delivered. Three captures do this: a quoted `Enter to select` in scrollback with the statusline row hidden (an overlay such as the slash palette is up), a past numbered-cursor turn in scrollback, and our own message shaped like a menu on a pane with no statusline. The premise above ("the read before our Enter showed the box free") holds only for the capture before the Enter, not for one after it. The ruled reading reads the box first. A present box is the caller's `classify`, whatever else the capture shows, so a box still holding our text reads `ours` (or `maybe-restored` on the stash path) and the retry Enter stands as on main. Only an absent box with a menu up reads `gone`; an absent box with no menu is blind. The permission menu and the ask menu both read the box absent under the rule, so both stay closed. The stash path reads through the same function, so the false `gone` that could reach `verifyRestore` (and answer `restore-unverified` with the person's draft left in the stash) while the box held our text is closed with it.

After the change, `boxMarkerIndex`, `isLabelledRule` and `LABELLED_RULE_START` have no caller and are deleted; `isRuleRow` stays, read only by step 2's rule-less reading. Their doc comments move onto `boxSpanOf`, rewritten to state the rule above and the measurements it rests on. The `SendResult` comment on `box-unreadable` ("anchored on the same last-`❯` scan") is corrected to name `boxSpanOf`.

---

### Task 0: Claims, before the first edit of the tree

- [ ] **Step 1: Re-read the claims** (`~/.local/bin/ccrc-api claims list`), looking for any open claim on the paths below.
- [ ] **Step 2: Claim** what this wave changes, all at once (claim 11110 already holds the plan and the task note):
  - `server/src/inject/send.ts`;
  - `server/test/send-tall-box-anchor.test.ts` (new);
  - the eight test files modified: `send-tall-box`, `pane-prompt-glyph`, `ccd-pane-box-draft`, `send-box-corpus`, `overlord-prompt-record`, `send-echo-clock`, `send-paste-chip` and `submit-route` (each `server/test/<name>.test.ts`);
  - `server/test/fixtures/panes/box/verdicts.json`;
  - `docs/superpowers/programs/desktop-polish/tall-box-top-anchor.md`, if claim 11110 does not already hold it.
  A 409 names its holder: mail the holder and work what is uncontested.

### Task 1: Hand-made panes that draw only a bottom rule gain the top rule

Seven cases pass today on panes that draw the box's bottom rule but no top rule, a shape no recorded build draws. Under the rule they read absent. Each pane gains the plain top rule every recorded box draws, and no assertion changes. The cases are green on main before and after this task, which shows that the pane change alone moves nothing. This is deviation D-9842.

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
  - `nineteen` keeps the pane's height with the glyph still under the top rule: `[...rows.slice(0, i - 1), '', rows[i - 1]!, '❯ ' + rows[i + 1]!.replace(SGR, '').trim(), ...rows.slice(i + 2)]`. Its height and its top are derived from the box's top rule (`boxSpan(TALL40)`), so the case asserts that derivation before it asserts anything else: `nineteen` has as many rows as `TALL40`, its marker row is row `i` (`boxSpan(nineteen).marker === i`), and the row above it is `TALL40`'s top rule, `rows[i - 1]`.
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
  | permission menu after Enter (D-9843) | `sendPrompt` of `perm2` over three captures: `cc300-paste-empty-box.txt` (the empty box), the same with `perm2` echoed on the marker row, then `cc280-permission.txt` (its past turn `perm2`, its cursor indented) | `['Enter','Enter']`: the second answers the dialog | keys exactly `['Enter']`, `{ ok: true }` |

  **The ask-menu case, red on the rule alone.** `sendPrompt` of a short text of our own that no row of `cc300-ask-1q-open.txt` starts with, over three captures: the empty box, the same with our text echoed, then `cc300-ask-1q-open.txt`. Main: one Enter, `{ ok: true }`. Expected after: the same. It is red once `boxSpanOf` lands without the after-Enter menu reading (Enter, Enter, `enter-ignored`), and is recorded red there, then green with it: write the rule first (Step 3a), run this case red, then add the menu reading (Step 3b).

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
  - **The rule-less held stash** (M6's killing case): a pane with no first-column rule, its box drawn between indented rules (`'  ' + '─'.repeat(40)`), the held-stash row ` › stashed · ctrl+s to restore` above the top one, and a person's draft on the marker row. `sendPrompt` with `onDraft: 'stash'` answers `stash-occupied` and presses no key.
  - **An anchored box closed by a labelled rule** (M2's killing case): a plain top, the glyph row holding a draft, one draft row, then `─── ↑ 3 more ` padded with `─` as the last first-column rule, nothing after it. `draftOfMeasured` answers `{ box: 'absent' }` (main: the same, by wave 185's guard), and `LANE` presses no key.

- [ ] **Step 2: Run the new file on main's sender.** Run `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/send-tall-box-anchor.test.ts`. Expected: every red-first case fails, with main's keys as tabled, and every control and the ask-menu case pass. Record the red output for the task note.
- [ ] **Step 3a: Write `boxSpanOf`** in `send.ts`, as in "The rule", and move `draftOfMeasured`, `boxRows` and `continuationRows` onto it. `stashHeld` is not touched. Delete the dead helpers. Correct the poll comment above the `lastBox.box === 'absent'` refusal ("the name is what tells them to go clear an over-tall draft"): it should say the name tells them the box could not be read, so nothing was typed or pressed in it, and argue for no clear. Correct the `SendResult` comment on `box-unreadable`. The console's words are wave 256's. Run the new file: the ask-menu case is red (Enter, Enter, `enter-ignored`); record it.
- [ ] **Step 3b: The after-Enter menu reading**, as in "After our Enter": one helper reads a post-Enter capture (`null` capture: blind and failed; a present box: the caller's classify; an absent box with a menu up: `gone`; an absent box otherwise: blind; the order as narrowed in fix round 1), used by `watchSubmit` and by `enterIgnored`'s final read. Its doc comment carries D-9843. Run the new file: all green.
- [ ] **Step 4: Update the existing pins this rule moves on purpose.** Each change below is the rule's intent.
  - `send-tall-box.test.ts`:
    - point 1's first two cases now expect `keys` `[]` and `box-unreadable`, and their comment on residual (b) goes;
    - "a row that does not start at the first column … (no change)" becomes "an indented or words-first top no longer leaves a past turn read as the box": both read `{ box: 'absent' }`;
    - the recorded-panes census becomes: every pane whose reading moves is a menu (`hasMenu(stripSgr(pane))`), none moves from absent to present, and none moves to a different row;
    - the residual (a) and (e) pins are deleted (the new file holds their cases). Its header comment points at the new file.
  - `pane-prompt-glyph.test.ts` (it reads `send.ts` as text):
    - exactly two functions call `startsWithPromptGlyph` directly, `boxSpanOf` and `stashHeld`;
    - `draftOfMeasured`, `boxRows` and `continuationRows` each call `boxSpanOf`, and none tests the glyph;
    - the header says why, and why `stashHeld` keeps its own read;
    - **the guard widens** (the review's carry from #3482): it does not today catch a char-code test of the glyph, an escaped spelling, or the glyph function used as a value or through an alias. One pure check over comment-stripped source, `glyphLeaks(code: string): string[]`, answers each leak it finds: a `❯` or `\u{276f}` escape (any case, leading zeros), the number `0x276f` or `10095`, an `import` of `startsWithPromptGlyph` under another name (`as`), and any use of the name that is neither its import nor the callee of a call (`.some(startsWithPromptGlyph)`, `const g = startsWithPromptGlyph`). Red first: a case feeds it one small source per shape and expects each to be named, written and run red (the check absent) before the check is written; then `glyphLeaks` of `send.ts`'s code is `[]`. The title says what it checks, no more.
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
  | M2: the closing row need not be plain (skip step 4's check) | the anchored box closed by a labelled rule (wave 185's own labelled panes are refused at step 3, and the labelled-then-plain pane at step 5, so neither depends on step 4) |
  | M3: rows after the closing rule not checked (skip step 5) | (d) under a rule |
  | M1 and M3 together | (a) and (d): each is held by both guards (its past turn is not anchored, and the box's own two rules follow the rule it would close at), so neither mutant alone reds them, as expected |
  | M4: a rule-like row at any indent closes the box (the old trimmed `isRuleRow`) | (e) |
  | M5: no rule-less fallback (skip step 2) | the rule-less control, and the hand-made `'❯ …'` cases across `send.test.ts` (count them) |
  | M6: `stashHeld` joined to the rule (true only when `boxSpanOf` answers an anchored span, `STASH_HELD_RE` on `marker - 2`) | the rule-less held stash: C-s pressed over the held stash where the case expects `stash-occupied` and no key. Retired in fix round 1: the unread `anchored` field it was built on is dropped (review A6). Its killing case stays. |
  | M7: no after-Enter menu reading (Step 3b removed) | the ask-menu case and the permission-menu case |
  | M11 (fix round 1): the broad D-9843 restored, the menu test before the box read | the three menu-shaped captures whose box still holds our text after our Enter: one Enter and a false `ok` where the cases expect the retry Enter |
  | M8: each `glyphLeaks` arm removed in turn | the shape case for that arm |
  | M9: no titled arm in step 3 (D-9844) | the titled top over an empty box, and over a draft |
  | M10: no titled arm in `stashHeld` (D-9845) | a stash held above a titled box |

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

  Run each file alone. Then run every file that imports the sender (`grep -rlE "inject/send(\.js)?'" server/test`), plus `run-binding-bind-records`. Record each count in the note. A timeout is re-run alone before it counts. The lane suites that reach the sender through the watcher without importing it are checked after the push, against the PR's selected tests (Task 4).
- [ ] **Step 4: The whole-tree guards** before the push: `single-definition/*`, `deviation-refs`, `anchors`, `citations`, `growth-check`, `dtbd`, `typecheck-tests` and `topology-clean --local`, as the CLAUDE.md fast-run list names them.
- [ ] **Step 5: Write the task note**, `docs/superpowers/programs/desktop-polish/tall-box-top-anchor.md`, in public words:
  - the rule;
  - the measurements above;
  - the red-then-green record of each residual case;
  - the mutant table;
  - the frames check counts;
  - the source-reader runs;
  - the plan amendment's commit, by sha;
  - the three deviations (D-9841, D-9842, D-9843);
  - the pane count reconciled: 158 recorded pane files, 83 move, all menus;
  - **What stays open**:
    - #3470's task note (`docs/superpowers/programs/desktop-polish/tall-draft-submit.md`), section 8, names the residual (a) and (e) pins this wave deletes; this wave does not edit that note, and the coordinator corrects it on the ledger PR;
    - a dialog that opens between the echo read and our Enter takes that Enter; the sender reads the menu after it as the turn taken, as main does;
    - ccd's box reader still closes the box at a row of eight or more rule characters at any indent, so (e)'s shape reaches its `_pane_box_draft`, `_pane_box_read`, `_pane_outside_box` and `_pane_box_dialog`; another context, behind its own boundary, left as it is in this wave;
    - the mail lane's clear of a person's own paste chip (the coordinator takes it to the operator);
    - no build is recorded drawing a tall box under a plain, words-first or indented top: the rule refuses all three, and a capture that ever shows one decides whether that refusal costs a send;
    - a rule-less capture keeps today's reading (D-9841), and with it the residue clear of a past paste-chip turn read as the draft there, as on main.
- [ ] **Step 6: Commit** the note: `docs(desktop-polish): task note for the tall box top anchor (wave 257)`.

### Task 4: Push once, draft PR, wave-done

- [ ] **Step 1:** Check mail first: `~/.local/bin/ccrc-api mail inbox`, run bare.
- [ ] **Step 2:** Run `git fetch origin`, then probe with `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD` (clause 16). Push once: `git push -u origin ws/polish-tall-box-anchor-257`.
- [ ] **Step 3:** Open one DRAFT PR:
  - the title is `fix(send): read the input box under its top rule (desktop polish wave 257)`;
  - the body explains the rule, the residuals closed, the measurements, the departures and **What stays open** (copied from the note);
  - the body says `Refs #3482`, not `Closes`, and ends with the attribution line.
- [ ] **Step 4: The lane suites.** Read the PR's `plan fast server tests` summary and confirm it lists the lane suites that drive sends through the watcher (the mail lane's delivery and stash suites, found by searching the test tree for `sendPrompt` callers reached through the watcher). If it does not, say which are missing in the wave-done; the coordinator decides whether a full run is owed.
- [ ] **Step 5:** Once the fast run has finished on the exact tip, measure the fingerprint once and send `wave-done` (clause 9, 15), naming the amendment commit.

## Deviations found

- **D-9841** (`ruleless-capture`, `tall-box-top-anchor`): a capture with no first-column rule row at all keeps today's reading, whole: the last glyph row, closed by the first rule-like row below it at any indent (main's `isRuleRow`), and the stash check's own read. No recorded box pane is rule-less (the recorded rule-less panes are six menus and one two-line spinner fragment). About 140 hand-made cases across `send.test.ts` and its neighbours build panes such as `'❯ \n'`, and reading them absent would rewrite every one of them. Residuals (a), (b), (d) and (e) cannot arise in such a capture, because each needs a first-column rule. (c)'s mechanism needs none: in a rule-less capture the residue clear still clears a past paste-chip turn read as the draft, as main does. The paste-chip clear stays out of this wave, as scoped. Mutant M5 measures how much the fallback carries.
- **D-9842** (`bottom-only-panes`, `tall-box-top-anchor`): seven hand-made panes in four test files draw a box's bottom rule and no top rule, a shape no recorded build draws. They gain the top rule (Task 1), green on main before and after. No assertion changes; where a pane's height is derived from the box's top rule, the case asserts the derivation.
- **D-9843** (`menu-after-enter-no-retry`, `tall-box-top-anchor`): a capture with a menu up after our Enter reads as the turn taken and buys no retry Enter, where main pressed a second Enter whenever its last glyph row read as our text still in the box (the recorded permission menu, its cursor indented, under a past turn of ours). Without it the rule alone would press a second Enter into the recorded ask menu, which main reads as the box and answers `ok` after one. Narrowed in fix round 1 (call 6021): the menu reads as the turn taken only when the box reads absent. A menu-shaped capture whose box still holds our text after our Enter is judged by the box and takes the retry Enter, as on main. Such captures are a quoted `Enter to select` in scrollback with the statusline row hidden, a past numbered-cursor turn in scrollback, or our own message shaped like a menu on a pane with no statusline. See "After our Enter".
- **D-9844** (`titled-top-anchor`, `tall-box-top-anchor`): step 3 also accepts the box's titled top, a run of eight or more `─`, a space, the title, a space and one closing `─` (`/^─{8,} \S.*? ─$/`, right-trimmed), a deviation from the approved step 3's "plain" top. Found by the final whole-branch review after the build: Claude Code titles the top border in some modes (a real fleet capture's shape, read by the status line), main sends into such a box, and the plain-only step refused every send to such a session. Narrower than the status line's pattern so the recorded count rule stays refused. The closing rule stays plain.
- **D-9845** (`titled-top-stash`, `tall-box-top-anchor`): `stashHeld` reads the titled top as a top too, through the same predicate as step 3. On main a stash held above a titled box read "not held", and the stash path pressed C-s over it and destroyed it. Revises call 5944 (the stash check keeps main's read) for this one read only (call 5976).
