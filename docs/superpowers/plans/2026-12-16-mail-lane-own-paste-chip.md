# Mail lane: a person's own paste chip survives the next attempt — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The mail lane never clears a paste chip or a `ccrc-mail` fence it cannot prove it typed; today it can prove neither, so both take the path of any other person's draft (stash, or refuse where the row says).

**Architecture:** The shape-based permission (`isMailResidue` plus the `clearMailResidue` option of `sendPrompt`) is removed. The one dirty-box clear the lane keeps is the proof-based one (`ownStrandedClear`, read from the store's stranded-clear record), unchanged. Nothing new is stored, no wire field, no switch; the mail gate and the stall watch decide exactly as before.

**Tech Stack:** TypeScript (server package), vitest.

**Spec:** desktop-polish wave 266 brief (ticket `mail-lane-own-paste-chip`, coordinator call 5928) and the `measured` report of this run (mail 65257), summarised below. The original permission is robust-mail-delivery spec §2.2 (`docs/superpowers/specs/2026-08-14-fleet-robustness-design.md`); the stash it now falls to is D-5911/D-5912 (`docs/superpowers/specs/2026-10-20-mail-and-run-truth-draft-never-blocks-rejected-m-design.md`).

## What was measured (base `8f31f8156b`, origin/main)

- One caller passes `clearMailResidue`: the mail sweep in `server/src/watch.ts` (`sendPrompt(..., { onDraft: 'stash', ...nudge.rule, clearMailResidue: prior, ownStrandedClear: store.strandedClear(d.toId), ... })`), with `prior = d.attempts > 0 || d.deliveredAt !== null`. Nothing narrower stands between a person's chip and the clear.
- Sequence that loses a person's paste, run in the `lane-draft-never-blocks.test.ts` pane rig: the box holds `[Pasted text #1 +12 lines]`; sweep 1 stashes it (`C-s`), types the nudge, Enter, and Claude Code gives the chip back; the delivery stays unacked; `MAIL_REPLAY_MS` (600 000 ms) later the replay has `prior` true and presses `C-u` before the nudge. Box afterwards: empty. Same for `[Pasted text #3]` and for a box holding `` ```ccrc-mail ``. Any failed attempt (`attempts > 0`) opens the same clear. `mail-sweep.test.ts` case (c) on main asserts exactly this clear of `[Pasted text #1 +212 lines]`.
- Proof inventory: attempts, `deliveredAt`, `replayCount`, `lastError` are stored, and prove an attempt, not the box. The typed line is not stored but is derivable: every line `mailNudgeOf` types is one line of about 700 characters at most (the generic nudge is pinned under 700 by `coord-envelope.test.ts`; the fixed lines are under 200), Claude Code collapses only above 800 (`PASTE_COLLAPSE_FLOOR`), and no line opens with a fence. So the lane as it stands cannot draw a chip or leave a fence; its own leftover is its own nudge text, which `resumeIfOwn` and the `enter-ignored` park handle. Chip number and owning delivery are recorded nowhere. The old typed-envelope lane was replaced on 2026-08-12 and nothing records which lane typed any box text. The proof holds nowhere.
- Since D-5912 a draft no longer wedges the lane (stash, deliver, Claude Code gives it back), which was §2.2's reason for the clear.

Classification: **defect**.

## Global Constraints

- Safe side: when the lane cannot prove a chip or fence is its own, it leaves the box alone and takes the `onDraft` path the caller chose (the mail lane: `stash`; the `provider-retry` row: `refuse`).
- Keep unchanged: `ownStrandedClear` and `isStrandedClear`, `CoordStore.strandedClear`, `ownPasteChip` (the in-call chip proof, D-5087), `resumeIfOwn` in both modes, `stashDraft`, and wave 257's tall-box reading (`send-tall-box-anchor.test.ts` stays green with the same assertions).
- No stored field, migration, wire field or switch. No pane reading in a decider. No second residue rule.
- Fixtures: made-up values, neutral names (`lane-a`, `project-a`). Never a live pane, never `ccd` against the live home.
- Tests run only as `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>` from `server/`, foreground. Typecheck: `ccrc test -- npx tsc --noEmit -p test/tsconfig.tests.json` and `ccrc test -- npx tsc --noEmit` from `server/`.
- Comments that cite D-numbers stay (authoritative history); comments that describe the removed arm as current behaviour are rewritten to say what the code does now.

## Review Focus

1. A person's chip in the box of a recipient whose delivery is replayed (unacked): survives, mail still delivered (stash). Pinned in Task 1.
2. A person's chip after a failed attempt (`attempts > 0`): survives. Pinned in Task 1.
3. A person's typed `` ```ccrc-mail `` line: survives. Pinned in Task 1.
4. The lane's own proven `/clear` (stranded-clear record) is still cleared and the mail delivered, and an unproven one is stashed. Kept: `mail-sweep.test.ts` describe "sweepMail: the /clear a dispatch stranded", `send.test.ts` describe "sendPrompt ownStrandedClear".
5. The clear arm's failure words on the kept proof (`box-unreadable` mid-clear, `dialog-open` mid-clear, `draft-clear-failed`) keep their cases, moved onto `ownStrandedClear` with a `/clear` box. Task 1.

---

### Task 1: Remove the shape-based residue clear; a person's chip and fence survive

**Files:**
- Modify: `server/src/inject/send.ts` (delete `PASTE_CHIP`, `isMailResidue` and its docstring; delete the `clearMailResidue` option from `sendPrompt`'s `opts` type and from its docstring; the clear arm's condition becomes `opts.ownStrandedClear === true && isStrandedClear(pane)`; drop `MAIL_ENVELOPE_FENCE` from the import if nothing else uses it; rewrite the comments that name the removed arm: the `PASTE_CHIP` mention near the top of the file, `LONE_PASTE_CHIP`'s docstring ("unlike `PASTE_CHIP`" becomes a plain statement), the `TypeProvenance` docstring's list of clears, `isStrandedClear`'s docstring, and the comment block above the clear arm)
- Modify: `server/src/watch.ts` (the mail sweep's `sendPrompt` call drops `clearMailResidue: prior`; delete `const prior` if it has no other reader; rewrite the call-site comment that cites spec §2.2, and the lane docstring sentences about `clearMailResidue`, to say a chip or fence is a draft like any other and is stashed)
- Test: `server/test/lane-draft-never-blocks.test.ts` (new describe, the red cases)
- Test: `server/test/mail-sweep.test.ts` (cases (c), (c, continued), (d))
- Test: `server/test/send.test.ts`, `server/test/send-paste-chip.test.ts`, `server/test/send-stash.test.ts`, `server/test/send-tall-box.test.ts`, `server/test/send-tall-box-anchor.test.ts` (callers of the removed option)

**Interfaces:**
- Consumes: nothing from another task.
- Produces: `sendPrompt(d, id, text, opts)` whose `opts` no longer has `clearMailResidue`; `isMailResidue` no longer exported. `ownStrandedClear?: boolean` unchanged.

- [ ] **Step 1: Write the red cases** in `lane-draft-never-blocks.test.ts`, new `describe('the mail lane leaves a person\'s paste chip and fence alone (desktop polish wave 266)')`, using the file's existing `Pane`, `mailRig`, `seedRecipient`, `NUDGE`, `NOW` and `MAIL_REPLAY_MS` imported from `../../shared/api.js`. A helper replays: after sweep 1, `vi.setSystemTime(NOW + MAIL_REPLAY_MS + 60_000)`, `seedRecipient(r.home)` (re-dates the live and hook files), sweep again.

  Cases, each asserting over BOTH sweeps:
  - `'[Pasted text #1 +12 lines]'`, first delivery then the replay of the same unacked delivery: `expect(p.keys).not.toContain('C-u')`; after the replay `expect(p.box).toBe(chip)`, `expect(p.stash).toBeNull()`, `expect(p.history).toEqual([NUDGE, NUDGE])`, `expect(r.row().state).toBe('delivered')`.
  - `'[Pasted text #3]'`, same sequence, same assertions.
  - `` '```ccrc-mail' ``, same sequence, same assertions.
  - `'[Pasted text #1 +12 lines]'` with a failed attempt on record before the first sweep (`r.coord.db.prepare('UPDATE mail_deliveries SET attempts = 2 WHERE id = ?').run(r.id)`), one sweep: keys `['C-s', \`lit:${NUDGE}\`, 'Enter']`, box is the chip, row delivered.

- [ ] **Step 2: Run them on the unchanged source and record the result**

  Run (from `server/`): `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/lane-draft-never-blocks.test.ts`
  Expected: the four new cases FAIL (`C-u` in the keys, box `''`); every existing case in the file passes. Copy the failure lines into the task note (Task 2).

- [ ] **Step 3: Remove the permission** in `send.ts` and `watch.ts` as listed under Files. The clear arm keeps its body (the `clearBox` call and its four failure words, `provenance = 'cleared-by-us'`).

- [ ] **Step 4: Update the callers of the removed option**
  - `send.test.ts`: delete `describe('isMailResidue')` and drop `isMailResidue` from the import. In `describe('sendPrompt clearMailResidue')`, rename the describe to `'sendPrompt: a paste chip or a ccrc-mail fence is a draft like any other'`; keep `'without clearMailResidue, an identical chip is STILL refused'` renamed `'a paste chip is refused as draft-present, not one key'`, and add its fence twin (box `` '❯ ```ccrc-mail\n' ``, `{ resumeIfOwn: true }`, expect `{ ok: false, error: 'draft-present', draft: '```ccrc-mail' }` and no keys); keep the human-draft, blank-marker-row and `resumeIfOwn`-priority cases with `clearMailResidue` dropped from their options; delete the two "clears … then types" cases; move `'reports draft-clear-failed …'` and `'a menu that opens mid-clear …'` into `describe('sendPrompt ownStrandedClear')`, with a `'❯ /clear\n'` start box and `{ resumeIfOwn: true, ownStrandedClear: true }`, same expected words and keys. In `describe('sendPrompt ownStrandedClear')`, drop `clearMailResidue: true` from every option, rename `'refuses a byte-identical /clear it CANNOT prove is its own — even with clearMailResidue set'` to end at `own`, and delete `'isMailResidue does not know about /clear …'`. Rewrite the two block comments above those describes so they no longer describe `isMailResidue` as live. The case near line 2187 (`'the mail lane’s own clear stops on an unreadable box too …'`) starts from `'❯ /clear\n'` with `{ ownStrandedClear: true }`, same assertions.
  - `send-paste-chip.test.ts`: `'and so does the mail lane\'s cleared residue (clearMailResidue)'` becomes `'and so does the proven stranded /clear (ownStrandedClear)'`: start box with `/clear` on the marker row in place of the chip, `{ ownStrandedClear: true }`, same expected keys `['C-u', 'lit(1000)', 'Enter']`.
  - `send-stash.test.ts` precedence case: title `'\`resumeIfOwn\` and \`ownStrandedClear\` still win over \`stash\`'`; the residue block asserts the fence is stashed: `residue.keys[0]` is `'C-s'` and `residue.keys` does not contain `'C-u'`, sent with `{ ...STASH }`.
  - `send-tall-box.test.ts`, `send-tall-box-anchor.test.ts`: drop `clearMailResidue: true` from `LANE`; no assertion changes. Wave 257's case (c) keeps `keys: []`, `box-unreadable`.
  - `mail-sweep.test.ts`: case (c) becomes `'(c) a paste chip on a delivery with a prior attempt is stashed and given back, never cleared'`: panes `[dirtyBox, emptyBox, echoedBox(NUDGE), dirtyBox]`, `attempts = 3`; expect no `'C-u'` in `keyPresses`, `keyPresses` contains `'C-s'`, `literalSends` `[NUDGE]`, row `delivered`. Retitle (c, continued) and (d) so neither names `clearMailResidue`; their assertions stay.

- [ ] **Step 5: Run the touched files and the typechecks**

  Run (from `server/`): `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/lane-draft-never-blocks.test.ts test/mail-sweep.test.ts test/send.test.ts test/send-paste-chip.test.ts test/send-stash.test.ts test/send-tall-box.test.ts test/send-tall-box-anchor.test.ts test/coord-envelope.test.ts test/single-definition`
  Expected: all pass. Then both typechecks above: no errors. `grep -rn "clearMailResidue\|isMailResidue" server/src server/test` prints nothing except comments that name the removed arm as history (each such line must say it was removed).

- [ ] **Step 6: Commit**

```bash
git add server/src/inject/send.ts server/src/watch.ts server/test/lane-draft-never-blocks.test.ts server/test/mail-sweep.test.ts server/test/send.test.ts server/test/send-paste-chip.test.ts server/test/send-stash.test.ts server/test/send-tall-box.test.ts server/test/send-tall-box-anchor.test.ts
git commit -m "fix(mail): never clear a paste chip or fence the lane cannot prove it typed (desktop polish wave 266)"
```

### Task 2: Mutants and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/mail-lane-own-paste-chip.md`

**Interfaces:**
- Consumes: Task 1's tip.

- [ ] **Step 1: Mutant M1, "the shape clear restored"**: in `send.ts`'s clear arm, make the condition `(opts.ownStrandedClear === true && isStrandedClear(pane)) || /^\[Pasted text #\d+/.test(draft) || draft.startsWith('```ccrc-mail')`. Run `test/lane-draft-never-blocks.test.ts`. Expected: the four wave 266 cases FAIL. Revert by hand (Edit tool) and confirm `git diff --quiet server/src`.
- [ ] **Step 2: Mutant M2, "the proof never holds"**: make the condition `false`. Run `test/mail-sweep.test.ts test/send.test.ts test/send-paste-chip.test.ts`. Expected: `'clears the /clear and delivers, when the ledger proves the Enter was ignored'` and `send.test.ts`'s `'clears a /clear the caller can PROVE it typed …'` FAIL. Revert and confirm as above.
- [ ] **Step 3: Write the task note**: what was measured (the section above, short), the before figures (Task 1 Step 2: four red on main, with the key lists), the after figures (Task 1 Step 5 counts), M1 and M2 with the cases each killed, the cases moved or deleted and why, and any departure as `D-TBD-<slug>` with its reason. Public repository: no private names, hosts, paths or tracker ids.
- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/programs/desktop-polish/mail-lane-own-paste-chip.md
git commit -m "docs(desktop-polish): wave 266 task note, the mail lane's own paste chip"
```

## Before the one push (main thread, not a task)

Whole-tree guards from `server/`: the word censuses, `test/single-definition`, the private-name scan, plus `test/send*.test.ts test/mail-sweep.test.ts test/lane-draft-never-blocks.test.ts`. Then push once, open one draft PR naming the ticket key `mail-lane-own-paste-chip` in words, and measure the wave-done fingerprint.

## Deviations found

None yet. A departure goes in the task note as `D-TBD-<slug>`; the coordinator allocates the number.
