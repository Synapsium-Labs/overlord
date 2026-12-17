# Mail lane: a person's own paste chip survives the next attempt — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The mail lane never clears a paste chip or a `ccrc-mail` fence it cannot prove it typed. Today it can prove neither, so both take the path of any other person's draft: stash, or refuse where the row says.

**Architecture:** The shape-based permission (`isMailResidue` and the `clearMailResidue` option of `sendPrompt`) is removed. The one dirty-box clear the lane keeps is the proof-based one (`ownStrandedClear`, read from the store's stranded-clear record), unchanged. Nothing new is stored: no wire field, no switch. The mail gate and the stall watch decide exactly as before. A new guard pins the measured reason the lane cannot draw a chip (its lines stay at or under Claude Code's collapse floor, up to a pinned id length) and that no line opens with the fence.

**Tech Stack:** TypeScript (server package), vitest.

**Spec:** desktop-polish wave 266 brief (ticket `mail-lane-own-paste-chip`, coordinator call 5928), this run's `measured` report (mail 65257), and the coordinator's rulings:
- call 6046: the removal, and its six points;
- call 6048: the floor guard pins the crossing;
- call 6051: go, with the amendment this revision folds.

The original permission is robust-mail-delivery spec §2.2, the label the code carried; the grant is written in the build-8 plan's `isMailResidue` docstring (`docs/superpowers/plans/2026-08-15-fleet-robustness-build8.md`, Task 407). The stash it now falls to is D-5911/D-5912 (`docs/superpowers/specs/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m-design.md`). The provider-retry row's refusal is D-9090.

## What was measured (base `8f31f8156b`, origin/main)

- **Callers.** One caller passes `clearMailResidue`: the mail sweep in `server/src/watch.ts` (`FleetWatcher.mailPass`: `sendPrompt(..., { onDraft: 'stash', ...nudge.rule, clearMailResidue: prior, ownStrandedClear: store.strandedClear(d.toId), ... })`), with `prior = d.attempts > 0 || d.deliveredAt !== null`. Nothing narrower stands between a person's chip and the clear. No other `sendPrompt` call passes the option, and nothing in `pwa`, `agent`, `ccd` or `shared` names either symbol.
- **The defect, in the `lane-draft-never-blocks.test.ts` pane rig.** The box holds `[Pasted text #1 +12 lines]`. Sweep 1 stashes it (`C-s`), types the nudge, presses Enter, and Claude Code gives the chip back. The delivery stays unacked. `MAIL_REPLAY_MS` (600 000 ms) later the replay has `prior` true and presses `C-u` before the nudge, and the box ends empty. The same happens for `[Pasted text #3]` and for a box holding `` ```ccrc-mail ``. Any failed attempt (`attempts > 0`) opens the same clear. `mail-sweep.test.ts` case (c) on main asserts exactly this clear of `[Pasted text #1 +212 lines]`.
- **What could prove a chip is the lane's own.** The stored attempts, `deliveredAt`, `replayCount` and `lastError` prove an attempt, not what is in the box. Nothing records the chip number or the delivery that owns a chip. The old typed-envelope lane was replaced on 2026-08-12, and nothing records which lane typed any box text. The proof holds nowhere.
- **Why the lane cannot draw a chip, and its limit (measured by a scratch case through the test slice, call 6048).** Claude Code collapses a read only above 800 characters (`PASTE_COLLAPSE_FLOOR`).
  - The generic nudge (`renderMailNudge`) is 639 characters plus 2 per character of the session id, because it names the id twice. It stays at or under the floor up to an 80-character id (799 characters) and first exceeds it at 81 (801).
  - A worker's id on this fleet is a little over thirty characters (34 gives 707). `REGISTRY_ID_MAX_CHARS` allows 255.
  - Every fixed line is far under the floor. The longest is the pair line, at 266 characters with two programme slugs at `PROGRAM_SLUG_MAX_CHARS` (56) and the largest safe episode number. That 266 rests on the slug writers' 56-character bound (`shapeProgramSlug`): neither `parsePairKey` nor `renderPairStandsLine` bounds a slug itself. Every other fixed line is at most 136.
  - Every line opens with the mail prompt's head (`mail-prompt-forms.test.ts`, `'every line the lane can type, read from the table that chooses it, begins with the head'`), so none opens with the fence.
  - **Known limit:** for an id of 81 characters or more, the generic nudge would collapse into a chip that the lane itself drew. In that call, the in-call chip proof (`ownPasteChip`, provenance `proven-empty`) already submits it. After this wave, a chip of that kind left over on a later attempt is stashed and given back, never cleared. That is the safe side. One consequence: the person then sees the lane's old chip in their box, and pressing Enter on it sends a duplicate nudge, which is harmless. Rewording the line for long ids is not this wave's work (call 6048).
- **Why §2.2's clear is no longer needed.** Since D-5912 a draft no longer wedges the lane (stash, deliver, Claude Code gives it back), and wedging was §2.2's reason for the clear.
- **What a chip meets after the change, on each lane (call 6051 point 2).** A chip that is not the lane's now meets what a person's draft meets today, on both lanes. Neither lane gains a new loop or a new page.
  - *The stash lane (every mail but the provider-retry row).* Today the clear arm is tried before the stash branch, so a chip on a delivery with a prior attempt is cleared even when a stash is already held, or when the stash key is rebound. After the change, that chip gets `stash-occupied` or `stash-failed`, and `decideSendFailure` handles it as it handles a person's draft today:
    - a row never delivered counts attempts and then parks (`MAIL_MAX_ATTEMPTS`), with one escalation to the operator;
    - a delivered replay backs off, with no ceiling.

    Task 1 pins the `stash-occupied` case.
  - *The provider-retry row (`draft: 'refuse'`, D-9090).* A person's draft there today is refused `draft-present`. `decideSendFailure` makes that a `hold` (`MAIL_TURN_HOLD_MS`, 60 s): no attempt counted, no park, no escalation, no sender notice.
    - The ladder never queues a second nudge while one is outstanding, and it withdraws a queued one when the session moves past the failure (`providerRetryVerdict`).
    - The one notice a held queued delivery can raise is the stall watch's `mail-stuck`: one operator notice per delivery, after `MAIL_STUCK_MS` (1.2 h) of an idle recipient, for run workers and coordinators only.
    - A chip there now takes exactly that path. Today it is cleared only on a row with `attempts > 0` from an earlier failure of another kind. With no attempt (the common case) it already holds today, because a hold counts no attempt, so `prior` stays false.
    - Task 1 pins this case.
- **`PASTE_CHIP` stays.** `send.ts` still reads it for the box diagnostics' `chip`/`no-chip` word and for `verify-failed`'s `submittable`. `frames-shape.test.ts` and `paste-pointer-send.test.ts` read its source line. Only `isMailResidue` and the option go.

Classification: **defect** (accepted, call 6046).

## Global Constraints

- Safe side: when the lane cannot prove a chip or fence is its own, it leaves the box alone and takes the `onDraft` path the caller chose (the mail lane: `stash`; the `provider-retry` row: `refuse`).
- Keep unchanged:
  - `PASTE_CHIP`, with its line spelled exactly `const PASTE_CHIP = /^\[Pasted text #\d+/;`;
  - `ownStrandedClear`, `isStrandedClear` and `CoordStore.strandedClear`;
  - `ownPasteChip`, the in-call chip proof (D-5087);
  - `resumeIfOwn`, in both modes;
  - `stashDraft`;
  - wave 257's tall-box reading: `send-tall-box-anchor.test.ts` stays green with the same assertions.
- No stored field, migration, wire field or switch. No pane reading in a decider. No second residue rule. No change to the lane's line words.
- Fixtures: made-up values and neutral names (`lane-a`, `project-a`, made-up ids of chosen lengths). Never a live pane, never `ccd` against the live home, never a registry file name.
- Tests run only as `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>` from `server/`, in the foreground. Typechecks: `ccrc test -- npx tsc --noEmit -p test/tsconfig.tests.json` and `ccrc test -- npx tsc --noEmit` from `server/`.
- Comments that cite D-numbers stay, as authoritative history. Comments that describe the removed arm as current behaviour are rewritten to say what the code does now.
- Every tree edit goes through the file tools (Edit/Write), never a shell rewrite.

## Review Focus

1. A person's chip in the box of a recipient whose delivery is replayed (unacked) survives, and the mail is still delivered (stash). Pinned in Task 1.
2. A person's chip after a failed attempt (`attempts > 0`) survives. On the stash lane it is stashed, or meets `stash-occupied` and is never cleared. On the provider-retry row it is refused and held, with no attempt counted. Pinned in Task 1.
3. A person's typed `` ```ccrc-mail `` line survives. Pinned in Task 1.
4. What remains still works:
   - The lane's own proven `/clear` (stranded-clear record) is cleared and the mail delivered. Kept: `mail-sweep.test.ts` describe "sweepMail: the /clear a dispatch stranded" and `send.test.ts` describe "sendPrompt ownStrandedClear". Mutant M2.
   - The lane's own leftover nudge is resumed with Enter only. New case in Task 1, plus the kept `mail-sweep.test.ts` "F3 / bug #21". Mutant M3.
5. Any lane line that grows past the floor, a new fixed-line row without its longest inputs, or a line that opens with the fence goes red in the floor guard (Task 3; mutants M4, M5, M6).

---

### Task 1: The intended behaviour, as tests (red on the unchanged source), one commit

Call 6046 point 2 and call 6051 point 1: every case whose meaning changes is rewritten here, while callers still pass the option, so it is red on main. Task 2 then removes the option and changes no assertion.

**Files:**
- Test: `server/test/lane-draft-never-blocks.test.ts` (new describe)
- Test: `server/test/mail-sweep.test.ts` (case (c) becomes the defect's guard; (c, continued) and (d) retitled)
- Test: `server/test/provider-retry-lane.test.ts` (one new case)
- Test: `server/test/send.test.ts` (the chip-clear and fence-clear cases flipped; the clear-arm failure cases moved onto `ownStrandedClear`)
- Test: `server/test/send-stash.test.ts` (the precedence case's residue block flipped)
- Test: `server/test/send-paste-chip.test.ts` (the cleared-residue case moved onto `ownStrandedClear`)

**Interfaces:**
- Consumes: the files' existing rigs only.
- Produces: no new exports.

- [ ] **Step 1: New describe** in `lane-draft-never-blocks.test.ts`: `describe("the mail lane leaves a person's paste chip and fence alone (desktop polish wave 266)")`. It uses the file's `Pane`, `mailRig`, `seedRecipient`, `NUDGE`, `NOW`, and `MAIL_REPLAY_MS` from `../../shared/api.js`. A local helper replays: after sweep 1, `vi.setSystemTime(NOW + MAIL_REPLAY_MS + 60_000)`, `seedRecipient(r.home)`, sweep again.
  - `'[Pasted text #1 +12 lines]'`: first delivery, then the replay of the same unacked delivery. Over both sweeps `expect(p.keys).not.toContain('C-u')`. After the replay: `p.box` is the chip, `p.stash` is null, `p.history` equals `[NUDGE, NUDGE]`, and the row is `delivered`.
  - `'[Pasted text #3]'`: same sequence, same assertions.
  - `` '```ccrc-mail' ``: same sequence, same assertions.
  - `'[Pasted text #1 +12 lines]'` with `attempts = 2` set on the row before the first sweep (`UPDATE mail_deliveries SET attempts = 2 WHERE id = ?`), one sweep: keys are `['C-s', \`lit:${NUDGE}\`, 'Enter']`, the box is the chip, and the row is `delivered`.
  - Call 6051 point 2: `'a paste chip over a stash already held, with prior attempts, meets stash-occupied and is never cleared'`. Pane `{ box: '[Pasted text #1 +12 lines]', stash: 'an earlier stashed note', ... }` and `attempts = 2`, one sweep. Expect: `p.keys` equals `[]`, the row `toMatchObject({ state: 'queued', lastError: 'stash-occupied', lastGate: 'stash-occupied' })`, the box is still the chip, and the stash is unchanged.
  - Call 6046 point 1, what remains still works: `'the lane\'s own leftover nudge on a replay is resumed with Enter only, never cleared or stashed'`. The box starts holding `NUDGE` (the lane's own unsubmitted line), the delivery already delivered once (`deliveredAt` set, replay due). After the sweep, keys equal `['Enter']`, the history ends with `NUDGE`, `p.stash` is null, and there is no `C-u` and no `C-s`. Green on main. Mutant M3 kills it.
- [ ] **Step 2: `mail-sweep.test.ts` case (c), the defect's guard.**
  - Title: `'(c) a paste chip on a delivery with a prior attempt is stashed and given back, never cleared (desktop polish wave 266)'`.
  - Panes `[dirtyBox, emptyBox, echoedBox(NUDGE), dirtyBox]`, `attempts = 3`.
  - Expect: no `'C-u'` in `keyPresses`, `keyPresses` contains `'C-s'`, `literalSends` equals `[NUDGE]`, and the row is `delivered`.
  - Rewrite its comment: the old lane's residue is now treated as a person's draft, because nothing proves who typed it. Drop the workspace name the comment carries today.
  - Retitle (c, continued) and (d) so neither names `clearMailResidue`; their assertions stay.
- [ ] **Step 3: `provider-retry-lane.test.ts`**, beside `'a person\'s draft in the box is refused …'`: `'a paste chip is refused as a person\'s draft is, even after an earlier failed attempt: no key, the row waits, the count unchanged'`. Same rig and steps as that case. The pane holds `❯ [Pasted text #1 +12 lines]` between the rules, and before the mail sweep the delivery's `attempts` is set to 2. Expect: no `send-keys`; the row `toMatchObject({ state: 'queued', lastError: 'draft-present', attempts: 2 })`.
- [ ] **Step 4: `send.test.ts`** (the callers still pass `clearMailResidue: true` here; Task 2 drops it).
  - `'clears a paste-chip residue, then types and sends normally'` becomes `'a paste chip is a draft: refused as draft-present, never cleared'`. The start box is unchanged, with `{ resumeIfOwn: true, clearMailResidue: true }`. Expect `{ ok: false, error: 'draft-present', draft: '[Pasted text #1 +54 lines]' }` and `sendKeysCalls(calls)` equal to `[]`.
  - `'clears a stranded ```ccrc-mail fence opener, then types and sends normally'` becomes `'a ccrc-mail fence is a draft: refused as draft-present, never cleared'`. Same options. Expect `{ ok: false, error: 'draft-present', draft: '```ccrc-mail' }` and no keys.
  - Move `'reports draft-clear-failed …'` and `'a menu that opens mid-clear …'` into `describe('sendPrompt ownStrandedClear')`, starting from `'❯ /clear\n'` with `{ resumeIfOwn: true, ownStrandedClear: true }`. The error words and keys stay the same. For draft-clear-failed, the reported `draft` becomes `'/clear'`, because the box now holds that and not the chip.
  - The case `'the mail lane’s own clear stops on an unreadable box too …'` starts from `'❯ /clear\n'` with `{ ownStrandedClear: true }`, with the same assertions.
- [ ] **Step 5: `send-stash.test.ts` precedence case.** The residue block is still sent with `{ ...STASH, clearMailResidue: true }`, and it now asserts the fence is stashed: `residue.keys[0]` is `'C-s'`, and `residue.keys` does not contain `'C-u'`. Title: `` '`resumeIfOwn` and `ownStrandedClear` still win over `stash`; a fence is stashed' ``.
- [ ] **Step 6: `send-paste-chip.test.ts`**: `'and so does the mail lane\'s cleared residue (clearMailResidue)'` becomes `'and so does the proven stranded /clear (ownStrandedClear)'`. The start box holds `/clear` on the marker row in place of the chip, with `{ ownStrandedClear: true }` and the same expected keys `['C-u', 'lit(1000)', 'Enter']`.
- [ ] **Step 7: Run on the unchanged source.** From `server/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts test/provider-retry-lane.test.ts test/send.test.ts test/send-stash.test.ts test/send-paste-chip.test.ts`. Expected: exactly ten FAIL, each because a clear happened (`C-u` pressed or the box emptied):
  - lane: the four chip and fence cases, and the `stash-occupied` case;
  - mail-sweep (c);
  - the provider-retry chip case;
  - the two `send.test.ts` cases;
  - the `send-stash.test.ts` precedence case.

  Everything else passes, including the own-nudge resume case and the moved cases. Keep the failure lines for the task note.
- [ ] **Step 8: Commit** the six test files: `test(mail): a person's paste chip and fence survive the mail lane (desktop polish wave 266, red before the fix)`.

### Task 2: Remove the shape-based permission and every reader of the removed names, one commit, no assertion changed

**Files:**
- Modify: `server/src/inject/send.ts`.
  - Delete `isMailResidue` and its whole docstring block (the "Draft shapes only THIS system's OLD typed-envelope lane …" block), the `clearMailResidue` option in `sendPrompt`'s `opts` type, and its paragraph in the docstring.
  - The clear arm's condition becomes `opts.ownStrandedClear === true && isStrandedClear(pane)`. Its body stays: the `clearBox` call, its four failure words, and `provenance = 'cleared-by-us'`.
  - Drop `MAIL_ENVELOPE_FENCE` from the import, since nothing else in the file reads it. Keep `PASTE_CHIP`.
  - Rewrite the sentence in `PASTE_CHIP`'s own docstring that names `isMailResidue` ("it now has two with opposite questions …"), so it names the callers it has now: the box diagnostics and the echo check's `submittable`.
  - Rewrite the other comments that name the removed arm: the `TypeProvenance` list of clears, `isStrandedClear`'s docstring, the `ownStrandedClear` paragraph's "Same rung as `clearMailResidue`", and the comment block above the clear arm.
- Modify: `server/src/watch.ts`.
  - The `mailPass` call drops `clearMailResidue: prior`, and `const prior` goes (it has no other reader).
  - Rewrite the comment that cites spec §2.2, and the lane docstring sentences about `clearMailResidue`: a chip or fence is a draft like any other and is stashed.
  - Correct the comment that calls the nudge a "~40-byte reference … cannot collapse to a paste chip". Give the measured figures and the known limit: at or under the floor up to an 80-character id, pinned by the floor guard.
- Modify: `server/test/send.test.ts`, `send-stash.test.ts`, `send-tall-box.test.ts`, `send-tall-box-anchor.test.ts` (callers of the removed option).
- Modify: `server/test/single-definition/vocabularies.test.ts` (comment only: wave 266 removed `isMailResidue`, it was not only edited).

**Interfaces:**
- Produces: `sendPrompt(d, id, text, opts)` with no `clearMailResidue` in `opts`. `isMailResidue` is no longer exported. `ownStrandedClear?: boolean` is unchanged.

- [ ] **Step 1: The source edits** in `send.ts` and `watch.ts`, as listed above.
- [ ] **Step 2: Callers, the option dropped and no assertion changed.**
  - `send.test.ts`:
    - Drop `clearMailResidue: true` from every option.
    - Delete `describe('isMailResidue')` and `'isMailResidue does not know about /clear …'` (tests of the removed function), and drop `isMailResidue` from the import.
    - Delete `'without clearMailResidue, an identical chip is STILL refused …'`: once the option is gone it is byte-for-byte the Task 1 chip case.
    - Rename `describe('sendPrompt clearMailResidue')` to `'sendPrompt: a paste chip or a ccrc-mail fence is a draft like any other'`, and cut the title `'refuses a byte-identical /clear it CANNOT prove is its own — even with clearMailResidue set'` to end at `own`.
    - Rewrite the block comments that describe `isMailResidue` as live: the file-head paragraph, and the two above those describes.
  - `send-stash.test.ts`: the residue block is sent with `{ ...STASH }`.
  - `send-tall-box.test.ts` and `send-tall-box-anchor.test.ts`: drop `clearMailResidue: true` from `LANE`. Wave 257's case (c) keeps `keys: []` and `box-unreadable`.
- [ ] **Step 3: Run.** From `server/`: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts test/provider-retry-lane.test.ts test/send.test.ts test/send-paste-chip.test.ts test/send-stash.test.ts test/send-tall-box.test.ts test/send-tall-box-anchor.test.ts test/frames-shape.test.ts test/paste-pointer-send.test.ts test/coord-envelope.test.ts test/single-definition`. Expected: all pass, Task 1's ten included. Then both typechecks: no errors.
- [ ] **Step 4: Reader sweep (call 6046 point 6).**
  - `git grep -n "isMailResidue\|clearMailResidue"` over `server/src`, `server/test`, `shared`, `pwa/src`, `agent/src`, `ccd`, `deploy`, `docs/manual` and the root `*.md` files prints only comment lines that name the removed arm as history, each saying it was removed. Every one in `server/src` and `server/test` was rewritten in this task.
  - The scans need no change. The single-definition scans hold no `isMailResidue` assertion (`vocabularies.test.ts` names it in a comment, rewritten here). The call-site table in `lane-draft-never-blocks.test.ts` classifies `mailPass` as `stash`, which still holds.
  - The live guidance does not name the rule: README, CLAUDE.md, the manual, the skills.
  - Nine dated plans, specs and task notes name it as the history of their time, and stay unedited (call 6051):
    - `plans/2026-08-11-build4-conversation-and-controls.md`
    - `plans/2026-08-15-fleet-robustness-build8.md`
    - `plans/2026-09-29-worker-stall-watch-w1.md`
    - `plans/2026-10-15-paste-chip-send.md`
    - `plans/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m.md`
    - `plans/2026-12-16-tall-box-top-anchor.md`
    - `programs/desktop-polish/tall-draft-submit.md`
    - `specs/2026-08-14-fleet-robustness-design.md`
    - `specs/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m-design.md`

    The departure reaches the ledger as D-9875, defined below and cited in the task note.
- [ ] **Step 5: Commit** the two source files and five test files: `fix(mail): never clear a paste chip or fence the lane cannot prove it typed (desktop polish wave 266)`.

### Task 3: The floor guard (call 6046 point 3, calls 6048 and 6051), one commit

**Files:**
- Test: `server/test/mail-prompt-forms.test.ts` (one new describe; no guard holds this today: `coord-envelope.test.ts` pins the generic nudge under 700 for one 16-character id only)

**Interfaces:**
- Consumes:
  - from `../src/coord/envelope.js`: `FIXED_LINE_MAIL`, `type FixedLineMailRow` and `renderMailNudge`;
  - from `../../shared/api.js`: `PROGRAM_SLUG_MAX_CHARS`. (`MAIL_ENVELOPE_FENCE` was consumed at first; the review fix 36b3dd67d4 dropped it with the subsumed second fence assertion.)
- The floor is read from `send.ts`'s source line, as `paste-pointer-send.test.ts` already reads it: `Number(/^const PASTE_COLLAPSE_FLOOR = (\d+);$/m.exec(src)?.[1])`, asserted to be 800. So `send.ts` gains no export.

- [ ] **Step 1: Write** `describe('no line the mail lane types can collapse into a paste chip or open a fence (desktop polish wave 266)')` (retitled in fix round 1, review 6226 F2: `'up to an 80-character id, no line the mail lane types can collapse into a paste chip, and none opens a fence (desktop polish wave 266)'`).
  - **The longest inputs, a total map.** `const LONGEST: Record<FixedLineMailRow['name'], { readonly subject: string; readonly body: string }>` gives each row the mail that makes its line longest:
    - pair: subject `pair: goal-conflict:<56 × p>:<56 × q>#${Number.MAX_SAFE_INTEGER}`;
    - timer: subject `timer: ${Number.MAX_SAFE_INTEGER} due`;
    - operator message: its subject grammar with id `Number.MAX_SAFE_INTEGER`;
    - inbox wake: a body its reader accepts, with `waiting` and `firstDue.at` at `Number.MAX_SAFE_INTEGER`;
    - the rows whose line takes no input: the empty mail.

    The record type makes a new row name a compile error until it has an entry.
  - `'the longest-input map names exactly the table\'s rows'`: `Object.keys(LONGEST).sort()` equals `FIXED_LINE_MAIL.map((r) => r.name).sort()`. A row added to the table under a new name fails to compile; a name in the map with no row goes red.
  - `'the generic nudge stays at or under the collapse floor up to an 80-character id, and first exceeds it at 81'`. `const CROSSING = 81`. Expect `renderMailNudge('a'.repeat(CROSSING - 1)).length` ≤ floor and `renderMailNudge('a'.repeat(CROSSING)).length` > floor. A comment states the known limit: above the crossing, the in-call chip proof submits the lane's own chip, and a leftover one is stashed, never cleared.
  - `'every fixed line, rendered by its own row at its longest inputs, stays at or under the floor and is one line'`: for each row, `row.line(LONGEST[row.name], 0)` is at most the floor and holds no `\n`. A comment says the pair line's figure (266 today) rests on the slug writers' 56-character bound, since neither the pair-key parser nor the renderer bounds a slug.
  - `'no line opens with a fence'`: for the generic nudge at `CROSSING - 1` and every row's line at its longest inputs, `startsWith('```')` is false.
- [ ] **Step 2: Run** `test/mail-prompt-forms.test.ts`: passes.
- [ ] **Step 3: Commit**: `test(mail): pin the lane's lines under the paste collapse floor and off the fence (desktop polish wave 266)`.

### Task 4: Mutants and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/mail-lane-own-paste-chip.md`

Each mutant is applied with the Edit tool, run, reverted with the Edit tool, and then `git diff --quiet server/src shared` is confirmed. The task note lists every case each mutant killed.

- [ ] **M1, "the shape clear restored"**: the clear arm's condition gains `|| /^\[Pasted text #\d+/.test(draft) || draft.startsWith('```ccrc-mail')`. It has no prior-attempt gate. Run Task 1's six files.
  - Expected: Task 1's ten cases FAIL, plus mail-sweep `(c, continued)`.
  - Any further case it kills is listed in the note.
- [ ] **M2, "the proof never holds"**: the clear arm's condition becomes `false`. Run `test/mail-sweep.test.ts test/send.test.ts test/send-paste-chip.test.ts`. Expected to FAIL:
  - `'clears the /clear and delivers, when the ledger proves the Enter was ignored'`;
  - `send.test.ts`'s `'clears a /clear the caller can PROVE it typed …'`;
  - the moved `draft-clear-failed` and menu-mid-clear cases;
  - the moved `send-paste-chip.test.ts` case.
- [ ] **M3, "the own nudge is never resumed"**: in `sendPrompt`, the `resumeIfOwn === true` arm's condition gains `&& false`. Run `test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts`. Expected: the new own-nudge resume case and `'F3 / bug #21: …'` FAIL.
- [ ] **M4, "the nudge grows"**: `renderMailNudge`'s last sentence gains four characters (`answers nothing` becomes `answers nothing now`), which moves the crossing below 81. Run `test/mail-prompt-forms.test.ts`. Expected: the crossing case FAILS (an 80-character id gives 803).
- [ ] **M5, "a fixed line one character over the floor"**: `renderProviderRetryLine` (`shared/provider-retry.ts`) returns its line padded to 801 characters (`.padEnd(801, '.')`). Run `test/mail-prompt-forms.test.ts`. Expected: the fixed-line case FAILS. The fixture-equality case also fails, as it does for any wording change.
- [ ] **M6, "the head opens a fence"**: the fence assertion is not redundant with the head pin. A line that opens with a fence while still opening with the head is a head that opens with one. So the mail prompt's head (`INJECTED_PROMPTS['mail-nudge'].text`, `shared/injected-prompts.mjs`) is prefixed with `` ```ccrc-mail ``. Run `test/mail-prompt-forms.test.ts`.
  - Expected to FAIL: `'no line opens with a fence'`, and the fixture-equality case (any wording change).
  - Expected to stay green: the three head cases (`'each begins with the mail prompt\'s head …'` and `'every line the lane can type … begins with the head'`), because every line still begins with the head.
  - The note records which cases stayed green.
- [ ] **Task note.**
  - What was measured: short, with the limit sentence, the crossing figure, the 56-character slug bound behind the pair line's 266, and the stash-lane and provider-retry findings.
  - Before figures: Task 1 Step 7 (ten red on main, with their key lists). After figures: Task 2 Step 3 counts.
  - M1 to M6, with the cases each killed.
  - The cases moved, deleted or flipped, and why.
  - The reader sweep's list.
  - Two records from call 6051:
    - Wave 257's tall-box anchor case (c) guarded against the shape clear firing on a misread past chip. After the removal it is green either way, through `box-unreadable`.
    - The known limit's consequence: at an id of 81 or more characters, a leftover nudge chip is stashed and given back, so the person sees the lane's old chip, and Enter on it sends a duplicate nudge. This is harmless.
  - D-9875 with its reason.
  - Public repository: no private names, hosts, paths or tracker ids.
- [ ] **Commit**: `docs(desktop-polish): wave 266 task note, the mail lane's own paste chip`.

## Before the one push (main thread, not a task)

From `server/`, after `git fetch origin main`, run the whole-tree guards in the slice form. Then run the touched files, both typechecks, and `git diff --check origin/main...HEAD`. Then push once, open one draft PR that names the ticket key `mail-lane-own-paste-chip` in words, and measure the wave-done fingerprint.

```bash
ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/single-definition test/census-kernel test/census-w2 test/census-w3 test/census-w4 test/census-w5 test/census-w7 test/census-w8 test/topology-clean.test.ts test/deviation-refs.test.ts test/dtbd.test.ts test/anchors.test.ts test/citations.test.ts test/growth-check.test.ts test/coord-policy-rings.test.ts test/ownership.test.ts test/delegation-census.test.ts test/hibernate-census.test.ts
```

## Files to claim (after go)

- `server/src/inject/send.ts`
- `server/src/watch.ts`
- `server/test/lane-draft-never-blocks.test.ts`
- `server/test/mail-sweep.test.ts`
- `server/test/provider-retry-lane.test.ts`
- `server/test/send.test.ts`
- `server/test/send-paste-chip.test.ts`
- `server/test/send-stash.test.ts`
- `server/test/send-tall-box.test.ts`
- `server/test/send-tall-box-anchor.test.ts`
- `server/test/mail-prompt-forms.test.ts`
- `server/test/single-definition/vocabularies.test.ts`

The plan and the task note are already held (claim 11188). The mutants touch `shared/provider-retry.ts`, `shared/injected-prompts.mjs` and `server/src/coord/envelope.ts` in memory only, are reverted before any commit, and are not claimed.

## Deviations found

- **D-9875**: the departure from robust-mail-delivery spec §2.2, which let the mail lane clear a paste chip or a `ccrc-mail` fence on a delivery with a prior attempt. Reason:
  - Since D-5912 the stash stops a draft from wedging delivery, which was the clear's reason.
  - The lane cannot draw either shape: its lines stay at or under the collapse floor up to an 80-character id and never open with the fence, which is now pinned. So the shape proves nothing about who typed it, and a person's own paste was the one thing it could clear.

  The coordinator issued the number before the wave-done.
