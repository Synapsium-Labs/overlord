# Desktop polish wave 266: the mail lane's own paste chip

A defect (accepted by the coordinator): the mail lane cleared a paste chip or a `ccrc-mail` fence from the box by its
shape, on any delivery with a prior attempt. A person's own paste is the same shape, so the lane could erase it. Each
claim below is labelled **measured** (a command was run and its result seen) or **sourced** (read from the code).

## What was measured

Base `8f31f8156b` (origin/main).

- **Measured.** One caller passed `clearMailResidue`: the mail sweep in `server/src/watch.ts`, with
  `prior = d.attempts > 0 || d.deliveredAt !== null`. Nothing narrower stood between a person's chip and the clear.
- **Measured, in the `lane-draft-never-blocks.test.ts` pane rig.** The box holds `[Pasted text #1 +12 lines]`. Sweep 1
  stashes it (`C-s`), types the nudge and presses Enter, and Claude Code gives the chip back. The delivery stays
  unacked. `MAIL_REPLAY_MS` later the replay has `prior` true and presses `C-u` before the nudge, so the box ends empty.
  The same happens for `[Pasted text #3]` and for a box holding `` ```ccrc-mail ``, and any failed attempt opens the
  same clear.
- **Sourced.** Nothing can prove a chip is the lane's own. The stored attempts, `deliveredAt`, `replayCount` and
  `lastError` prove an attempt, not what is in the box, and nothing records which lane typed any box text.
- **The limit sentence.** Claude Code folds a typed read into a chip only above 800 characters
  (`PASTE_COLLAPSE_FLOOR`). The lane's lines stay at or under it up to an 80-character session id, and no line opens
  with a fence, so up to that id the lane cannot draw either shape itself.
- **Measured, the crossing.** The generic nudge is 639 characters plus 2 per character of the id (it names the id
  twice): 799 characters at an 80-character id, 801 at 81. A worker's id on the fleet is a little over thirty
  characters (34 gives 707).
- **Measured, the fixed lines.** The longest is the pair line, 266 characters with two programme slugs at
  `PROGRAM_SLUG_MAX_CHARS` (56) and the largest safe episode number. That figure rests on the slug writers' 56-character
  bound: `shapeProgramSlug` (`shared/api.ts`) refuses a longer slug, and neither the pair-key parser nor
  `renderPairStandsLine` bounds one. Every other fixed line is at most 136.
- **Measured, the stash lane (every mail but the provider-retry row).** Before, the clear was tried before the stash
  branch, so a chip on a delivery with a prior attempt was cleared even when a stash was already held. Now that chip
  meets `stash-occupied` or `stash-failed`. The rest of this bullet is read from the code (`decideSendFailure`), not
  run: it handles them as it handles a person's draft, so a row never delivered counts attempts and then parks
  (`MAIL_MAX_ATTEMPTS`) with one escalation to the operator, and a delivered replay backs off with no ceiling. No new
  loop or page. Only the `stash-occupied` case is pinned by a test (Task 1's chip over a stash already held).
- **Sourced, the provider-retry row (`draft: 'refuse'`).** A chip there is refused `draft-present`, which
  `decideSendFailure` makes a hold of `MAIL_TURN_HOLD_MS`: no attempt counted, no park, no escalation. The ladder never
  queues a second nudge while one is outstanding and withdraws a queued one when the session moves past the failure.
- **`PASTE_CHIP` stays.** `send.ts` still reads it for the box diagnostics' chip word and for `verify-failed`'s
  `submittable`, and two suites read its source line. Only `isMailResidue` and the `clearMailResidue` option went.

## What changed

- `server/src/inject/send.ts`: `isMailResidue` and the `clearMailResidue` option are gone. The clear arm's condition is
  `opts.ownStrandedClear === true && isStrandedClear(pane)`, the caller's proof of a `/clear` it typed. A chip or a
  fence is a draft like any other: the mail lane stashes it, and the only chip a call may submit is its own, proven in
  the call (`ownPasteChip`).
- `server/src/watch.ts`: the `clearMailResidue: prior` argument and its `prior` are gone; the nudge's comment now says
  639 characters plus 2 per id character, at or under the floor up to an 80-character id.
- Tests. `server/test/mail-prompt-forms.test.ts`: the floor guard (below). Task 1's new cases: the
  `lane-draft-never-blocks.test.ts` describe's chip and fence replay cases (a chip with a line count, one without, a
  stranded `ccrc-mail` fence, and a chip on a delivery with earlier failed attempts), its stash-occupied chip case and
  its own-nudge resume case (resumed with Enter only, never cleared or stashed), and the `provider-retry-lane.test.ts`
  chip case (refused as a person's draft is).

## Before and after

- **Before (measured).** Task 1's tests, run against the unchanged source through the test slice (six files):
  10 failed, 521 passed (531). Every red is because a clear fires:
  1. `lane-draft-never-blocks`, a chip with a line count: `C-u` pressed on the replay;
  2. the same for a chip without a line count;
  3. the same for a stranded `ccrc-mail` fence;
  4. a chip on a delivery with earlier failed attempts: `['C-u', …]` where `['C-s', …]` is expected;
  5. a chip over a stash already held, with prior attempts: `['C-u', …]` where `[]` is expected;
  6. `mail-sweep.test.ts` case (c): `C-u` then Enter;
  7. `provider-retry-lane.test.ts`, a chip is refused as a person's draft is: the first key sent is `C-u`;
  8. `send-stash.test.ts`, precedence, a fence is stashed: `C-u` where `C-s` is expected;
  9. `send.test.ts`, a paste chip is a draft: `{ ok: true }` where a `draft-present` refusal is expected;
  10. `send.test.ts`, a `ccrc-mail` fence is a draft: the same.
- **After (measured).** The Task 2 run of the twelve named files under heavy shared load: 2649 passed, 12 failed, all
  twelve `Test timed out` (mail-sweep three, the whole-tree scanners nine), none an assertion and none in a send file.
  The nine timed-out files re-run alone: 9 files, 655 tests, all passed. `mail-prompt-forms.test.ts`: 15 passed.
  The source typecheck is clean. The test-project typecheck: the one run that finished reported errors only in
  `agent/src` (a missing module, `ws`, and the implicit-any errors that follow from it), none in `server/`. After
  installing the agent package's dependencies, the test typecheck was killed by the test slice's memory cap twice more
  under shared load. It is re-run before the push, and otherwise CI's typecheck job is the arbiter.
- **The reader sweep (measured, a search of the tree after the removal).** Three lines name either symbol, all history
  comments saying wave 266 removed the arm: two in `server/test/send.test.ts` and one in
  `server/test/single-definition/vocabularies.test.ts`. Nothing in `pwa`, `agent`, `ccd`, `shared`, `deploy` or the
  manual names either.

## Cases moved, deleted or flipped, and why

- **Flipped** (`send.test.ts`): the paste-chip and `ccrc-mail` fence cases, which asserted a clear and `ok`, now assert
  `{ ok: false, error: 'draft-present' }` with no key sent.
- **Moved** (`send.test.ts`): the `draft-clear-failed`, `dialog-open` and unreadable-box cases exercised the clear
  through a chip. They now start from a proven `/clear` with `ownStrandedClear`, the arm that is left, with the same keys.
- **Changed after the final review** (`send.test.ts`): the blank-marker case ("a BLANK marker row with a human's rows
  below it is refused, never cleared") now passes `ownStrandedClear: true` beside `resumeIfOwn`, so the clear arm's text
  gate (`isStrandedClear`) is consulted on a blank marker row and must answer false; with `resumeIfOwn` alone the gate
  was never reached and the case guarded nothing. Proof: a throwaway mutant making `isStrandedClear` return true when
  the marker row's draft is empty (`draftOf(ansiPane) === '' || …`) put that case red (`draft-clear-failed` where
  `draft-present` is expected; 1 failed, 149 passed of 150), and with the revert `git diff --quiet server/src` held.
  The same review folded the duplicate `draft-clear-failed` case: its only-`C-u` key-set assertion now sits in the
  `draft-clear-failed` case above it.
- **Moved** (`send-paste-chip.test.ts`): the cleared-residue case is now the proven stranded `/clear`.
- **Rewritten** (`mail-sweep.test.ts`): case (c) now guards the defect (no `C-u`, the chip stashed, the nudge delivered);
  (c, continued) and (d) are retitled, assertions unchanged.
- **Retitled** (`send-stash.test.ts`): the precedence case, which now asserts the fence is stashed (`C-s` first, no `C-u`).
- **Deleted** (`send.test.ts`): the `isMailResidue` describe and its `/clear` case, which test a function that is gone,
  and the "without `clearMailResidue`, an identical chip is still refused" case, a byte duplicate of the flipped chip case.
- **Dropped** from `LANE` in the two tall-box suites: `clearMailResidue: true`.
- **Wave 257's tall-box anchor case (c)** guarded against the shape clear firing on a misread past chip. After the
  removal it is green either way, through `box-unreadable`.

## The floor guard

`mail-prompt-forms.test.ts` reads `PASTE_COLLAPSE_FLOOR` from `send.ts`'s source line (so `send.ts` gains no export) and
pins:

- the floor is 800;
- a total map keyed on the table's row names gives each row the mail that makes its line longest, so a new row is a
  compile error until it has an entry, and a case checks that the rows which read their input are given input they read;
- the generic nudge is at or under the floor at an 80-character id and over it at 81;
- every fixed line at its longest input is at or under the floor and has no newline;
- no line opens with three backticks.

## Mutants

Each was applied by an edit, run, reverted by an edit, and `git diff --quiet server/src shared` confirmed before the
next. None was committed. Runs went through the test slice.

- **M1, the shape clear restored.** The clear arm's condition gains
  `|| /^\[Pasted text #\d+/.test(draft) || draft.startsWith('```ccrc-mail')`, with no prior-attempt gate. Task 1's six
  files: 14 failed, 510 passed (524). Killed:
  - Task 1's ten: the three `lane-draft-never-blocks` shape cases (chip with a count, chip without one, fence), the
    prior-attempts case and the stash-occupied case; `mail-sweep` (c); the `provider-retry-lane` chip case; the
    `send-stash` fence-precedence case; the `send` chip case and fence case;
  - `mail-sweep` (c, continued) (`C-u` repeated where `['C-s']` is expected);
  - three more: `send-paste-chip` A1 and A2 (a human chip left in the box is no longer refused `draft-present`) and the
    `send` case "does NOT resume a DIFFERENT envelope's draft left in the same box" (it clears and sends where a
    `draft-present` refusal is expected).
- **M2, the proof never holds.** The clear arm's condition becomes `false`. `mail-sweep`, `send`, `send-paste-chip`:
  8 failed, 392 passed (400). Killed:
  - `mail-sweep`, "clears the /clear and delivers, when the ledger proves the Enter was ignored";
  - `mail-sweep`, "refuses the NEXT byte-identical /clear once a delivery has landed";
  - `send-paste-chip`, "and so does the proven stranded /clear (ownStrandedClear)";
  - `send`, `ownStrandedClear`: "clears a /clear the caller can PROVE it typed", both `draft-clear-failed` cases, and the
    menu-mid-clear `dialog-open` case;
  - `send`, "the mail lane's own clear stops on an unreadable box too".
- **M3, the own nudge is never resumed.** The `resumeIfOwn === true` arm's condition gains `&& false`.
  `lane-draft-never-blocks` and `mail-sweep`: 5 failed, 198 passed (203). Killed:
  - the new own-nudge resume case ("resumed with Enter only, never cleared or stashed");
  - `mail-sweep` "F3 / bug #21: resumes its OWN unsubmitted nudge rather than self-blocking with draft-present";
  - "a stale OWN nudge is resumed regardless of WHICH queued delivery this sweep actually attempts";
  - the enter-ignored park that resumes its own nudge once per retry;
  - "rejects at the 24 h ceiling with an explicit reason" (the park word becomes `stash-failed`).
- **M4, the nudge grows.** `renderMailNudge`'s last sentence ends "answers nothing now.". `mail-prompt-forms`: 2 failed,
  13 passed. Killed: the crossing case (an 80-character id gives 803 characters) and the fixture-equality case (any
  wording change).
- **M5, a fixed line one character over the floor.** `renderProviderRetryLine` returns its line padded to 801
  characters. `mail-prompt-forms`: 2 failed, 13 passed. Killed: the fixed-line case (`provider-retry: expected 801 to be
  less than or equal to 800`) and the fixture-equality case.
- **M6, the head opens a fence.** The mail prompt's head (`INJECTED_PROMPTS['mail-nudge'].text`) is prefixed with
  `` ```ccrc-mail `` and a space. `mail-prompt-forms`: 4 failed, 11 passed. Killed:
  - "no line opens with a fence" (the fence guard the mutant is aimed at);
  - the fixture-equality case;
  - "each begins with the mail prompt's head, followed by a space": it compares the committed fixture's forms with the live
    head, so a changed head reds it (it did not stay green, as the plan expected);
  - the crossing case (the longer head puts the 80-character id at 812).

  Stayed green: the per-line case ("every line the lane can type, read from the table that chooses it, begins with the
  head": every line still begins with the mutated head), the fixed-line case and the floor-is-800 case. The fixture-based
  head case ("each begins with the mail prompt's head, followed by a space") went red, as listed above. So the fence
  assertion is not redundant with the per-line case: only it names a head that opens a fence.
  The first fence assertion alone killed the mutant, which is why the second (subsumed) assertion was removed in the
  review fix.

## Known limit and its consequence

At an id of 81 or more characters the generic nudge can collapse into a chip the lane itself drew. In the call that
typed it, the in-call chip proof (`ownPasteChip`) already submits it. A leftover one on a later attempt is now stashed
and given back, never cleared, so the person sees the lane's old chip in their box, and Enter on it sends a duplicate
nudge. That is harmless. Rewording the line for long ids is not this wave's work.

## The deviation

This wave departs from the robust-mail-delivery spec's section 2.2, which let the mail lane clear a paste chip or a
`ccrc-mail` fence on a delivery with a prior attempt. The departure is D-9875, defined in the Deviations found section
of the plan, `docs/superpowers/plans/2026-12-16-mail-lane-own-paste-chip.md`. In short:
- Since D-5912 the stash stops a draft from wedging delivery, which was the clear's reason.
- The lane cannot draw either shape: its lines stay at or under the collapse floor up to an 80-character id and never
  open with the fence, which is now pinned. So the shape proves nothing about who typed it, and a person's own paste
  was the one thing it could clear.
