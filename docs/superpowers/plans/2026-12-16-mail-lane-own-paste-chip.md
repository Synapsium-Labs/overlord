# Mail lane: a person's own paste chip survives the next attempt — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The mail lane never clears a paste chip or a `ccrc-mail` fence it cannot prove it typed. Today it can prove neither, so both take the path of any other person's draft: stash, or refuse where the row says.

**Architecture:** The shape-based permission (`isMailResidue` and the `clearMailResidue` option of `sendPrompt`) is removed. The one dirty-box clear the lane keeps is the proof-based one (`ownStrandedClear`, read from the store's stranded-clear record), unchanged. Nothing new is stored: no wire field, no switch. The mail gate and the stall watch decide exactly as before. A new guard pins the measured reason the lane cannot draw a chip (its lines stay at or under Claude Code's collapse floor, up to a pinned id length) and that no line opens with the fence.

**Tech Stack:** TypeScript (server package), vitest.

**Spec:** desktop-polish wave 266 brief (ticket `mail-lane-own-paste-chip`, coordinator call 5928), this run's `measured` report (mail 65257), and the coordinator's rulings: call 6046 (the removal, and points 1 to 6 below) and call 6048 (the floor guard pins the crossing). The original permission is robust-mail-delivery spec §2.2 (`docs/superpowers/specs/2026-08-14-fleet-robustness-design.md`). The stash it now falls to is D-5911/D-5912 (`docs/superpowers/specs/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m-design.md`). The provider-retry row's refusal is D-9090.

## What was measured (base `8f31f8156b`, origin/main)

- **Callers.** One caller passes `clearMailResidue`: the mail sweep in `server/src/watch.ts` (`FleetWatcher.mailPass`: `sendPrompt(..., { onDraft: 'stash', ...nudge.rule, clearMailResidue: prior, ownStrandedClear: store.strandedClear(d.toId), ... })`), with `prior = d.attempts > 0 || d.deliveredAt !== null`. Nothing narrower stands between a person's chip and the clear. No other `sendPrompt` call passes the option.
- **The defect, in the `lane-draft-never-blocks.test.ts` pane rig.** The box holds `[Pasted text #1 +12 lines]`. Sweep 1 stashes it (`C-s`), types the nudge, presses Enter, and Claude Code gives the chip back. The delivery stays unacked. `MAIL_REPLAY_MS` (600 000 ms) later the replay has `prior` true and presses `C-u` before the nudge, and the box ends empty. The same happens for `[Pasted text #3]` and for a box holding `` ```ccrc-mail ``. Any failed attempt (`attempts > 0`) opens the same clear. `mail-sweep.test.ts` case (c) on main asserts exactly this clear of `[Pasted text #1 +212 lines]`.
- **What could prove a chip is the lane's own.** The stored attempts, `deliveredAt`, `replayCount` and `lastError` prove an attempt, not what is in the box. Nothing records the chip number or the delivery that owns a chip. The old typed-envelope lane was replaced on 2026-08-12, and nothing records which lane typed any box text. The proof holds nowhere.
- **Why the lane cannot draw a chip, and its limit (corrected; measured by a scratch case through the test slice, call 6048).** Claude Code collapses a read only above 800 characters (`PASTE_COLLAPSE_FLOOR`).
  - The generic nudge (`renderMailNudge`) is 639 characters plus 2 per character of the session id, because it names the id twice. It stays at or under the floor up to an 80-character id (799 characters) and first exceeds it at 81 (801).
  - A worker's id on this fleet is a little over thirty characters (34 gives 707). `REGISTRY_ID_MAX_CHARS` allows 255.
  - Every fixed line is far under the floor. The longest is the pair line, at 266 characters with two programme slugs at `PROGRAM_SLUG_MAX_CHARS` (56) and the largest safe episode number. The others are at most 136.
  - Every line opens with the mail prompt's head (`mail-prompt-forms.test.ts` pins that), so none opens with the fence.
  - **Known limit:** for an id of 81 characters or more, the generic nudge would collapse into a chip that the lane itself drew. In that call, the in-call chip proof (`ownPasteChip`, provenance `proven-empty`) already submits it. After this wave, a chip of that kind left over on a later attempt is stashed and given back, never cleared. That is the safe side. Rewording the line for long ids is not this wave's work (call 6048).
- **Why §2.2's clear is no longer needed.** Since D-5912 a draft no longer wedges the lane (stash, deliver, Claude Code gives it back), and wedging was §2.2's reason for the clear.
- **The provider-retry row (`draft: 'refuse'`, D-9090).**
  - Today a person's draft there is refused `draft-present`. `decideSendFailure` makes that a `hold` (`MAIL_TURN_HOLD_MS`, 60 s): no attempt counted, no park, no escalation, no sender notice.
  - The ladder never queues a second nudge while one is outstanding, and it withdraws a queued one when the session moves past the failure (`providerRetryVerdict`).
  - The one notice a held queued delivery can raise is the stall watch's `mail-stuck`: one operator notice per delivery, after `MAIL_STUCK_MS` (1.2 h) of an idle recipient, for run workers and coordinators only.
  - After this wave a chip there takes exactly that path, because it is a draft like any other.
  - The only change is a chip on a row with `attempts > 0` from an earlier failure of another kind, which today is cleared. It now holds as a person's draft does: no loop beyond the 60 s re-read that presses nothing, no page, and no stall beyond the `mail-stuck` notice a person's draft already raises.
  - A chip on a row with no attempt (the common case) already holds today, because a hold counts no attempt, so `prior` stays false.
- **`PASTE_CHIP` stays.** The plan's first version deleted it, which was wrong. `send.ts` still reads it for the box diagnostics' `chip`/`no-chip` word and for `verify-failed`'s `submittable`. `frames-shape.test.ts` and `paste-pointer-send.test.ts` read its source line. Only `isMailResidue` and the option go.

Classification: **defect** (accepted, call 6046).

## Global Constraints

- Safe side: when the lane cannot prove a chip or fence is its own, it leaves the box alone and takes the `onDraft` path the caller chose (the mail lane: `stash`; the `provider-retry` row: `refuse`).
- Keep unchanged: `PASTE_CHIP` (its line spelled exactly `const PASTE_CHIP = /^\[Pasted text #\d+/;`), `ownStrandedClear`, `isStrandedClear`, `CoordStore.strandedClear`, `ownPasteChip` (the in-call chip proof, D-5087), `resumeIfOwn` in both modes, `stashDraft`, and wave 257's tall-box reading (`send-tall-box-anchor.test.ts` stays green with the same assertions).
- No stored field, migration, wire field or switch. No pane reading in a decider. No second residue rule. No change to the lane's line words.
- Fixtures: made-up values and neutral names (`lane-a`, `project-a`, made-up ids of chosen lengths). Never a live pane, never `ccd` against the live home, never a registry file name.
- Tests run only as `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>` from `server/`, in the foreground. Typechecks: `ccrc test -- npx tsc --noEmit -p test/tsconfig.tests.json` and `ccrc test -- npx tsc --noEmit` from `server/`.
- Comments that cite D-numbers stay, as authoritative history. Comments that describe the removed arm as current behaviour are rewritten to say what the code does now.
- Every tree edit goes through the file tools (Edit/Write), never a shell rewrite.

## Review Focus

1. A person's chip in the box of a recipient whose delivery is replayed (unacked) survives, and the mail is still delivered (stash). Pinned in Task 1.
2. A person's chip after a failed attempt (`attempts > 0`) survives, on the stash lane and on the provider-retry row (refused, held, no attempt counted). Pinned in Task 1.
3. A person's typed `` ```ccrc-mail `` line survives. Pinned in Task 1.
4. What remains still works:
   - The lane's own proven `/clear` (stranded-clear record) is cleared and the mail delivered. Kept: `mail-sweep.test.ts` describe "sweepMail: the /clear a dispatch stranded" and `send.test.ts` describe "sendPrompt ownStrandedClear". Mutant M2.
   - The lane's own leftover nudge is resumed with Enter only. New case in Task 1, plus the kept `mail-sweep.test.ts` "F3 / bug #21". Mutant M3.
5. A lane line that grows past the floor, or a new row whose line opens with the fence, goes red in the floor guard (Task 3; mutants M4, M5).

---

### Task 1: The intended behaviour, as tests (red on the unchanged source), one commit

Call 6046 point 2: the cases whose meaning changes are rewritten in a commit of their own, before the removal, so the history shows the behaviour change.

**Files:**
- Test: `server/test/lane-draft-never-blocks.test.ts` (new describe)
- Test: `server/test/mail-sweep.test.ts` (case (c) becomes the defect's guard; (c, continued) and (d) retitled)
- Test: `server/test/provider-retry-lane.test.ts` (one new case beside "a person's draft in the box is refused …")

**Interfaces:**
- Consumes: the files' existing rigs only.
- Produces: no new exports.

- [ ] **Step 1: New describe** in `lane-draft-never-blocks.test.ts`: `describe("the mail lane leaves a person's paste chip and fence alone (desktop polish wave 266)")`. It uses the file's `Pane`, `mailRig`, `seedRecipient`, `NUDGE`, `NOW`, and `MAIL_REPLAY_MS` from `../../shared/api.js`. A local helper replays: after sweep 1, `vi.setSystemTime(NOW + MAIL_REPLAY_MS + 60_000)`, `seedRecipient(r.home)`, sweep again.
  - `'[Pasted text #1 +12 lines]'`: first delivery, then the replay of the same unacked delivery. Over both sweeps `expect(p.keys).not.toContain('C-u')`. After the replay: `p.box` is the chip, `p.stash` is null, `p.history` equals `[NUDGE, NUDGE]`, and the row is `delivered`.
  - `'[Pasted text #3]'`: same sequence, same assertions.
  - `` '```ccrc-mail' ``: same sequence, same assertions.
  - `'[Pasted text #1 +12 lines]'` with `attempts = 2` set on the row before the first sweep (`UPDATE mail_deliveries SET attempts = 2 WHERE id = ?`), one sweep: keys are `['C-s', \`lit:${NUDGE}\`, 'Enter']`, the box is the chip, and the row is `delivered`.
  - Call 6046 point 1, what remains still works: `'the lane\'s own leftover nudge on a replay is resumed with Enter only, never cleared or stashed'`. The box starts holding `NUDGE` (the lane's own unsubmitted line), the delivery already delivered once (`deliveredAt` set, replay due). After the sweep, keys equal `['Enter']`, the history ends with `NUDGE`, `p.stash` is null, and there is no `C-u` and no `C-s`. Green on main. Mutant M3 kills it.
- [ ] **Step 2: `mail-sweep.test.ts` case (c), the defect's guard.** Title: `'(c) a paste chip on a delivery with a prior attempt is stashed and given back, never cleared (desktop polish wave 266)'`. Panes `[dirtyBox, emptyBox, echoedBox(NUDGE), dirtyBox]`, `attempts = 3`. Expect: no `'C-u'` in `keyPresses`, `keyPresses` contains `'C-s'`, `literalSends` equals `[NUDGE]`, and the row is `delivered`. Rewrite its comment: the old lane's residue is now treated as a person's draft, because nothing proves who typed it. Retitle (c, continued) and (d) so neither names `clearMailResidue`; their assertions stay.
- [ ] **Step 3: `provider-retry-lane.test.ts`**, beside the person's-draft case: `'a paste chip is refused as a person\'s draft is, even after an earlier failed attempt: no key, the row waits, the count unchanged'`. Same rig and steps as that case. The pane holds `❯ [Pasted text #1 +12 lines]` between the rules, and before the mail sweep the delivery's `attempts` is set to 2. Expect: no `send-keys`; the row `toMatchObject({ state: 'queued', lastError: 'draft-present', attempts: 2 })`.
- [ ] **Step 4: Run on the unchanged source.** From `server/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts test/provider-retry-lane.test.ts`. Expected: exactly six FAIL (the four chip and fence cases, mail-sweep (c), and the provider-retry chip case), each with `C-u` in its keys or the box emptied. Everything else passes, including the own-nudge resume case. Keep the failure lines for the task note.
- [ ] **Step 5: Commit** the three test files: `test(mail): a person's paste chip and fence survive the mail lane (desktop polish wave 266, red before the fix)`.

### Task 2: Remove the shape-based permission; update its callers and every reader of the removed names, one commit

**Files:**
- Modify: `server/src/inject/send.ts`. Delete `isMailResidue` and its docstring, the `clearMailResidue` option in `sendPrompt`'s `opts` type, and its paragraph in the docstring. The clear arm's condition becomes `opts.ownStrandedClear === true && isStrandedClear(pane)`, and its body stays (the `clearBox` call, its four failure words, `provenance = 'cleared-by-us'`). Drop `MAIL_ENVELOPE_FENCE` from the import, since nothing else in the file reads it. Keep `PASTE_CHIP`. Rewrite the comments that name the removed arm: `LONE_PASTE_CHIP`'s docstring, the `TypeProvenance` list of clears, `isStrandedClear`'s docstring, the `ownStrandedClear` paragraph's "Same rung as `clearMailResidue`", and the comment block above the clear arm.
- Modify: `server/src/watch.ts`. The `mailPass` call drops `clearMailResidue: prior`, and `const prior` goes (it has no other reader). Rewrite the comment that cites spec §2.2 and the lane docstring sentences about `clearMailResidue`: a chip or fence is a draft like any other and is stashed. Correct the `renderMailNudge` comment's "~40-byte reference … cannot collapse to a paste chip" to the measured figures and the known limit (at or under the floor up to an 80-character id; pinned by the floor guard).
- Modify: `server/test/send.test.ts`, `send-paste-chip.test.ts`, `send-stash.test.ts`, `send-tall-box.test.ts`, `send-tall-box-anchor.test.ts` (callers of the removed option).
- Modify: `server/test/single-definition/vocabularies.test.ts` (comment only: `isMailResidue` was removed by wave 266, not only edited).

**Interfaces:**
- Produces: `sendPrompt(d, id, text, opts)` with no `clearMailResidue` in `opts`. `isMailResidue` is no longer exported. `ownStrandedClear?: boolean` is unchanged.

- [ ] **Step 1: The source edits** in `send.ts` and `watch.ts`, as listed above.
- [ ] **Step 2: Callers.**
  - `send.test.ts`:
    - Delete `describe('isMailResidue')` and drop `isMailResidue` from the import.
    - Rename `describe('sendPrompt clearMailResidue')` to `'sendPrompt: a paste chip or a ccrc-mail fence is a draft like any other'`.
    - In that describe: rename `'without clearMailResidue, an identical chip is STILL refused …'` to `'a paste chip is refused as draft-present, never one key'`, and add its fence twin: box `` '❯ ```ccrc-mail\n' ``, `{ resumeIfOwn: true }`, expect `{ ok: false, error: 'draft-present', draft: '```ccrc-mail' }` and no keys. Keep the human-draft, blank-marker-row and `resumeIfOwn`-priority cases, with `clearMailResidue` dropped from their options. Delete the two "clears … then types" cases.
    - Move `'reports draft-clear-failed …'` and `'a menu that opens mid-clear …'` into `describe('sendPrompt ownStrandedClear')`, starting from `'❯ /clear\n'` with `{ resumeIfOwn: true, ownStrandedClear: true }`, with the same expected words and keys.
    - In the ownStrandedClear describe: drop `clearMailResidue: true` from every option, cut the title `'refuses a byte-identical /clear it CANNOT prove is its own — even with clearMailResidue set'` to end at `own`, and delete `'isMailResidue does not know about /clear …'`.
    - Rewrite the block comments that describe `isMailResidue` as live (the file-head paragraph, and the two above those describes).
    - The case `'the mail lane’s own clear stops on an unreadable box too …'` starts from `'❯ /clear\n'` with `{ ownStrandedClear: true }`, with the same assertions.
  - `send-paste-chip.test.ts`: `'and so does the mail lane\'s cleared residue (clearMailResidue)'` becomes `'and so does the proven stranded /clear (ownStrandedClear)'`. The start box holds `/clear` on the marker row in place of the chip, with `{ ownStrandedClear: true }` and the same expected keys `['C-u', 'lit(1000)', 'Enter']`.
  - `send-stash.test.ts` precedence case: the title becomes `` '`resumeIfOwn` and `ownStrandedClear` still win over `stash`' ``. The residue block is sent with `{ ...STASH }` and asserts the fence is stashed: `residue.keys[0]` is `'C-s'`, and `residue.keys` does not contain `'C-u'`.
  - `send-tall-box.test.ts` and `send-tall-box-anchor.test.ts`: drop `clearMailResidue: true` from `LANE`, with no assertion change. Wave 257's case (c) keeps `keys: []` and `box-unreadable`.
- [ ] **Step 3: Run.** From `server/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts test/provider-retry-lane.test.ts test/send.test.ts test/send-paste-chip.test.ts test/send-stash.test.ts test/send-tall-box.test.ts test/send-tall-box-anchor.test.ts test/frames-shape.test.ts test/paste-pointer-send.test.ts test/coord-envelope.test.ts test/single-definition`. Expected: all pass, Task 1's six included. Then both typechecks: no errors.
- [ ] **Step 4: Reader sweep (call 6046 point 6).** `git grep -n "isMailResidue\|clearMailResidue"` over `server/src`, `server/test`, `shared`, `pwa/src`, `ccd`, `deploy` and `docs/manual` prints only comment lines that name the removed arm as history (each says it was removed). Every one in `server/src` and `server/test` was rewritten in this task.
  - The scans need no change: the single-definition scans hold no `isMailResidue` assertion (`vocabularies.test.ts` names it in a comment, rewritten here), and the call-site table in `lane-draft-never-blocks.test.ts` classifies `mailPass` as `stash`, which still holds.
  - The manual does not name the rule.
  - The dated plans, specs and task notes that name it are records of their time, and stay unedited: `plans/2026-08-15-fleet-robustness-build8.md`, `plans/2026-09-29-worker-stall-watch-w1.md`, `plans/2026-10-15-paste-chip-send.md`, `plans/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m.md`, `plans/2026-12-16-tall-box-top-anchor.md`, `programs/desktop-polish/tall-draft-submit.md`, `specs/2026-08-14-fleet-robustness-design.md`, and `specs/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m-design.md`.
  - The worker protocol forbids editing an existing plan or programme note in a wave's pull request. The departure is recorded instead as D-TBD-no-shape-residue-clear in the task note, which the coordinator folds into the ledger.
- [ ] **Step 5: Commit** the two source files and six test files: `fix(mail): never clear a paste chip or fence the lane cannot prove it typed (desktop polish wave 266)`.

### Task 3: The floor guard (call 6046 point 3, call 6048), one commit

**Files:**
- Test: `server/test/mail-prompt-forms.test.ts` (one new describe; no guard holds this today: `coord-envelope.test.ts` pins the generic nudge under 700 for one 16-character id only)

**Interfaces:**
- Consumes: `FIXED_LINE_MAIL`, `renderMailNudge`, `renderPairStandsLine`, `renderTimerFiredLine`, `renderOperatorMessageNudge` (`../src/coord/envelope.js`); `renderInboxWakeLine` (`../../shared/overlordInbox.js`); `MAIL_ENVELOPE_FENCE`, `PROGRAM_SLUG_MAX_CHARS` (`../../shared/api.js`). The floor is read from `send.ts`'s source line, as `paste-pointer-send.test.ts` already reads it: `Number(/^const PASTE_COLLAPSE_FLOOR = (\d+);$/m.exec(src)?.[1])`, asserted to be 800, so `send.ts` gains no export.

- [ ] **Step 1: Write** `describe('no line the mail lane types can collapse into a paste chip or open a fence (desktop polish wave 266)')`:
  - `'the generic nudge stays at or under the collapse floor up to an 80-character id, and first exceeds it at 81'`. `const CROSSING = 81`. Expect `renderMailNudge('a'.repeat(CROSSING - 1)).length` ≤ floor and `renderMailNudge('a'.repeat(CROSSING)).length` > floor. A comment states the known limit: above the crossing, the in-call chip proof submits the lane's own chip, and a leftover one is stashed, never cleared.
  - `'every fixed line stays at or under the floor at its longest inputs'`. Render each `FIXED_LINE_MAIL` row's `line` for the empty mail. Render the four renderers with variable parts at their longest inputs:
    - the pair line with two slugs of `PROGRAM_SLUG_MAX_CHARS` and `Number.MAX_SAFE_INTEGER` as the episode;
    - the timer line with `Number.MAX_SAFE_INTEGER` due;
    - the operator message with id `Number.MAX_SAFE_INTEGER`;
    - the inbox wake with `waiting` and `firstDue.at` at `Number.MAX_SAFE_INTEGER`.

    Each is at most the floor and holds no `\n`. Measured today: at most 266.
  - `'no line opens with a fence'`: for the generic nudge and every line above, `startsWith('```')` is false and `startsWith('```' + MAIL_ENVELOPE_FENCE)` is false.
- [ ] **Step 2: Run** `test/mail-prompt-forms.test.ts`: passes.
- [ ] **Step 3: Commit**: `test(mail): pin the lane's lines under the paste collapse floor and off the fence (desktop polish wave 266)`.

### Task 4: Mutants and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/mail-lane-own-paste-chip.md`

Each mutant is applied with the Edit tool, run, reverted with the Edit tool, and then `git diff --quiet server/src shared` is confirmed.

- [ ] **M1, "the shape clear restored"**: the clear arm's condition gains `|| /^\[Pasted text #\d+/.test(draft) || draft.startsWith('```ccrc-mail')`. Run `test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts test/provider-retry-lane.test.ts`. Expected: Task 1's six cases FAIL.
- [ ] **M2, "the proof never holds"**: the clear arm's condition becomes `false`. Run `test/mail-sweep.test.ts test/send.test.ts test/send-paste-chip.test.ts`. Expected: `'clears the /clear and delivers, when the ledger proves the Enter was ignored'`, `send.test.ts`'s `'clears a /clear the caller can PROVE it typed …'` and the moved `draft-clear-failed` and menu-mid-clear cases FAIL.
- [ ] **M3, "the own nudge is never resumed"**: in `sendPrompt`, the `resumeIfOwn === true` arm's condition gains `&& false`. Run `test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts`. Expected: the new own-nudge resume case and `'F3 / bug #21: …'` FAIL.
- [ ] **M4, "the nudge grows"**: `renderMailNudge`'s last sentence gains four characters (`answers nothing` becomes `answers nothing now`), which moves the crossing below 81. Run `test/mail-prompt-forms.test.ts`. Expected: the crossing case FAILS (an 80-character id gives 803).
- [ ] **M5, "a fixed line one character over the floor"**: `renderProviderRetryLine` (`shared/provider-retry.ts`) returns its line padded to 801 characters (`.padEnd(801, '.')`). Run `test/mail-prompt-forms.test.ts`. Expected: the fixed-line case FAILS. (The fixture-equality case also fails, as it does for any wording change.)
- [ ] **Task note.**
  - What was measured: short, with the corrected limit sentence and the crossing figure.
  - Before figures: Task 1 Step 4 (six red on main, with their key lists). After figures: Task 2 Step 3 counts.
  - M1 to M5, with the cases each killed.
  - The cases moved or deleted, and why.
  - The provider-retry finding.
  - The reader sweep's list.
  - D-TBD-no-shape-residue-clear with its reason.
  - Public repository: no private names, hosts, paths or tracker ids.
- [ ] **Commit**: `docs(desktop-polish): wave 266 task note, the mail lane's own paste chip`.

## Before the one push (main thread, not a task)

Run the whole-tree guards from `server/`: the word censuses, `test/single-definition`, `test/deviation-refs.test.ts` after `git fetch origin main`, the private-name scan, and the touched files above. Then push once, open one draft PR that names the ticket key `mail-lane-own-paste-chip` in words, and measure the wave-done fingerprint.

## Files to claim (after go)

`server/src/inject/send.ts`, `server/src/watch.ts`, `server/test/lane-draft-never-blocks.test.ts`, `server/test/mail-sweep.test.ts`, `server/test/provider-retry-lane.test.ts`, `server/test/send.test.ts`, `server/test/send-paste-chip.test.ts`, `server/test/send-stash.test.ts`, `server/test/send-tall-box.test.ts`, `server/test/send-tall-box-anchor.test.ts`, `server/test/mail-prompt-forms.test.ts`, `server/test/single-definition/vocabularies.test.ts`. The plan and the task note are already held (claim 11188). The mutants touch `shared/provider-retry.ts` and `server/src/coord/envelope.ts` in memory only, reverted before any commit, and are not claimed.

## Deviations found

- **D-TBD-no-shape-residue-clear**: the departure from robust-mail-delivery spec §2.2, which let the mail lane clear a paste chip or a `ccrc-mail` fence on a delivery with a prior attempt. Reason: since D-5912 the stash stops a draft from wedging delivery, which was the clear's reason; and the lane cannot draw either shape (its lines stay at or under the collapse floor up to an 80-character id and never open with the fence, now pinned), so the shape proves nothing about who typed it, and a person's own paste was the one thing it could clear. The coordinator issues the number at wave-done.
