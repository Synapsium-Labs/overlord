# Box-unreadable advice words Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a send or a Send it rescue answers `box-unreadable`, the console's words never tell the person to clear the
session's input box; they claim only what the sender proves and say what the person can safely do in the terminal.

**Architecture:** Words only. The two `box-unreadable` sentences in the PWA's refusal words module
(`pwa/src/lib/refusalWords.ts`, L1) change, with the comments that argued for the clear. Every reader keeps its line: the
session store's failed bubble and the Overlord chat read `sendErrorText`, and the failed bubble's Send it toast reads
`submitErrorText`. No change to the sender (`server/src/inject/send.ts`), to which answer it gives, or to any route,
field or setting; wave 257 works on the sender under its own ticket.

**Tech Stack:** TypeScript, vitest (pwa package, jsdom).

**Spec:** the wave brief (programme desktop-polish, wave 256, ticket `box-unreadable-advice-words`), the closeout list
`docs/superpowers/programs/desktop-polish/closeout-carries.md` (row "tall draft submit", `box-unreadable-advice-words`),
and the ledger row `tall-draft-submit` in `docs/superpowers/programs/desktop-polish.md` (review 4018 of #3470 ruled the
advice to this ticket). The measurement is the `measured` mail of run 6153, summarised below.

## What was measured (origin/main `b9ec0ed384`, read)

Today's sentences:

- send table: `The session’s input box is too full to read — clear it in the terminal (Ctrl-C once), then send again.`
- submit table: `The box is too full to read — clear it in the terminal (Ctrl-C once).`

The sender answers `box-unreadable` when its capture of the pane holds no box marker row (`draftOfMeasured` answers
`absent`): a box taller than the pane, a labelled top rule above the box (wave 185), or no prompt row on screen at all.
On the console's prompt route (`onDraft` `refuse` or `replace`) and the Send it rescue, the box then holds:

| case | where in the sender | what the box holds | keys pressed |
|---|---|---|---|
| A | first box read, before typing | the person's own tall draft; or our own earlier tall send (a Retry after `box-unreadable` sends no resume, so it lands here); or no box on screen | none |
| C | Replace draft's clear | part of the person's draft they asked to replace | some `C-u` |
| D | echo poll lost the box, before the clear | our own message, untouched | typed only |
| E | the blind clear after a failed echo | part of our own message | typed, some `C-u` |
| F | the last echo poll saw no box | our own message, untouched | typed only |
| G | `submitEnter` (Send it) | whatever is there; Enter not pressed | none |

(B, the mail lane's residue clear, never reaches the console's words.)

In A the advice throws the person's own unsent draft away; in D and F it throws away our own unsent message. No case is
one where clearing is the only safe act, and in D and F "then send again" after the person sends the box from the
terminal sends the message twice.

## Words (ruled: call 5926, go with changes on `a964e208c6`; round 0, replaced by fix round 1 below)

- send table (`box-unreadable`):
  `The session’s input box can’t be read from here, so nothing was sent. In the terminal, check what the box holds before you send or change it — clearing it loses that text.`
- submit table (`box-unreadable`):
  `The box can’t be read from here, so Enter was not pressed. In the terminal, check what the box holds before you send or change it — clearing it loses that text.`

Why these: "can’t be read" is true in every case above (tall box, labelled rule, no box on screen), where "too full" is
not; "nothing was sent" / "Enter was not pressed" was argued true in every case (no plain Enter is pressed on any arm),
but review 6164 F1 showed the send half is not proven after typing (see the fix-round section below); the advice is
to check first, not an act, because in cases C and E the box may hold a fragment that sending would send (the
coordinator's ruling; the plan first proposed "send or shorten", which is unsafe there); the last clause names the one
act that loses the text, as a warning, never as advice. "then send again" is dropped: after case D or F the person may
have just sent our message from the terminal.

Considered and set aside:

- Naming Claude Code's prompt stash key (Ctrl-S) as the safe act: with a stash already held it replaces that stash, the
  sender's own `stash-occupied` refusal. A key that can lose a person's text is not offered.
- Keeping "too tall": the main cause, but false for a screen with no prompt row; "can’t be read from here" covers both.
- Splitting the sentence by case: the console cannot tell whose text is in the box (the sender reads nothing), and the
  scope is words only, no new field.

## Fix round 1 (review 6164, ruled in call 5952): the words that ship

These replace the two sentences above; the Step 1 code block below is the round-0 file, and
`pwa/test/box-unreadable-words.test.ts` as committed is the authority.

- send table (`box-unreadable`):
  `The session’s input box can’t be read from here, so sending stopped. Part of this message may already be in the session or in its box: look at the terminal before you send or change anything — clearing the box loses what it holds. If you send it from the terminal, discard it here, so Retry doesn’t send it twice.`
- submit table (`box-unreadable`), as fix round 1 shipped it; fix round 2 (below) drops its last sentence:
  `The box can’t be read from here, so Enter was not pressed. Look at the terminal before you send or change anything — clearing the box loses what it holds. If you send it from the terminal, discard it here, so Retry doesn’t send it twice.`

- F1: the send arms that answer after our message was typed (cases D, E, F) follow the line loop's `M-Enter`, which the
  sender records once submitting a long first line alone (the auto-submit split), and nothing checks for that before
  the answer. One code covers every arm and the words module cannot tell them apart, so one sentence must fit all: it
  no longer says nothing was sent. The submit sentence keeps "Enter was not pressed": `submitEnter` answers before its
  one Enter on its only path.
- F2: the send sentence ends with a Discard clause. Its failed bubble keeps Retry and Discard, and for `box-unreadable`
  Retry types the message again, so a person who sends it from the terminal discards it here. (This round gave the
  submit sentence the clause too; fix round 2 dropped it there, because the Send it toast's bubbles resume on Retry and
  type nothing.)
- F3: the never-advises case covers the other spellings of clearing (`Ctrl+C`, `Ctrl C`, `^C`, Esc, empty, wipe, delete,
  `C-u`), proved by mutants that re-word the source and the test's own constant together.
- Tests added: `claims only what every arm proves`, and `tells the person to discard the message here if they send it
  from the terminal`. The exact pins and the snapshot stay.
- F5: `api.test.ts`'s comment names the other failures that send the person to the terminal (`draft-clear-failed`, and
  the submit table's `enter-ignored` and `blank-first-row`).

## Fix round 2 (review 6175, ruled in call 5983): the submit sentence and wider cases

- submit table (`box-unreadable`), the words that ship:
  `The box can’t be read from here, so Enter was not pressed. Look at the terminal before you send or change anything — clearing the box loses what it holds.`
- F1: the submit sentence drops its Discard clause. Its one reader is the Send it toast, and Send it shows only on
  `enter-ignored` and `verify-failed` bubbles, whose Retry resumes and types nothing, so its reason ("so Retry doesn’t
  send it twice") was false there. The send sentence keeps the clause. The case `tells the person to discard the message
  here if they send it from the terminal` now pins the clause on the send sentence and refuses Retry and discard in the
  submit sentence.
- F2: the never-advises patterns add the human spellings of the clear key (Ctrl+U, Ctrl-U, Ctrl U, `^U`) and erase,
  reset, backspace and start over; `claims only what every arm proves` refuses "not sent" in any form in the send
  sentence. The exact pins and the snapshot stay.
- F3: the typecheck runs the package's own binary (Step 7).
- F4: case F reads "the last echo poll saw no box" (the sender reads only the last poll).

## Global Constraints

- Words only, in `pwa/src/lib/refusalWords.ts`, drawn by its existing readers. No change under `server/`, `shared/`,
  `agent/` or `ccd/`; no new route, field, setting or export.
- Copy keeps the module's typographic apostrophe (`’`) and em dash (`—`), as the old sentences do.
- Every test runs through `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>` from inside `pwa/`, in
  the foreground (the package's own binary, never bare `npx vitest`).
- Public repository: no private names, hosts, absolute paths or tracker ids in code, commits, notes or the PR.

## Review Focus

- A person whose own tall draft is in the box reads the words: nothing in them may read as "clear it" or name Ctrl-C.
  Pinned by `never advises clearing the box` (Task 1).
- Our own tall send is in the box (cases D, F): the words must not tell the person to send again after sending from the
  terminal. Pinned by the exact-sentence cases (Task 1), which carry no "send again".
- The Overlord chat shows the same refusal through its own `refusalWords`: it must show the new sentence, not the slug.
  Pinned by `the Overlord chat shows the new sentence` (Task 1).
- The failed bubble in a session shows the new sentence through the store. Pinned by
  `the session store's failed bubble carries the new sentence` (Task 1).
- Our own tall send left in the box (D, F): the person may send it from the terminal while the failed bubble still offers
  Retry, which would send it twice. Since fix round 1 the words ask the person to discard the message here after a
  terminal send; the carry in the task note covers cases A, D, E and F.
- `verify-failed`'s collapsed sentence and every other code's sentence are unchanged: the characterization snapshot
  changes in exactly the three `box-unreadable` cells (Task 1).

---

### Task 1: The two sentences, their pins, and the mutation proof

**Files:**
- Modify: `pwa/src/lib/refusalWords.ts` (the `box-unreadable` entry of `SEND_ERROR_TEXT` and its comment above; the
  `box-unreadable` entry of `SUBMIT_ERROR_TEXT` and its comment above)
- Create: `pwa/test/box-unreadable-words.test.ts`
- Modify: `pwa/test/refusal-words.characterization.test.ts` (the three `box-unreadable` cells of the inline snapshot only)
- Modify: `pwa/test/api.test.ts` (the send-failure copy case `box-unreadable names the ONE remedy…`: its title and comment
  only, which argue for the clear remedy; its assertions stay)
- Create: `docs/superpowers/programs/desktop-polish/box-unreadable-advice-words.md` (task note)

**Interfaces:**
- Consumes: `sendErrorText(code, submittable?)`, `submitErrorText(code)` from `pwa/src/lib/api`;
  `refusalWords(error)` from `pwa/src/overlord/useOverlordChat`; `createSessionStore(id, { api: { prompt } })` from
  `pwa/src/stores/session`, whose `pending[n].error` is the failed bubble's sentence; `ApiError` from `pwa/src/lib/api`.
- Produces: nothing new; the two table values change.

- [ ] **Step 1: Write the failing test file `pwa/test/box-unreadable-words.test.ts`**

```ts
const SEND = 'The session’s input box can’t be read from here, so nothing was sent. In the terminal, check what the box holds before you send or change it — clearing it loses that text.';
const SUBMIT = 'The box can’t be read from here, so Enter was not pressed. In the terminal, check what the box holds before you send or change it — clearing it loses that text.';
const WARNING = ' — clearing it loses that text.';

describe('box-unreadable words (desktop polish wave 256)', () => {
  it('pins the send sentence', () => {
    expect(sendErrorText('box-unreadable')).toBe(SEND);
    expect(sendErrorText('box-unreadable', true)).toBe(SEND);
    expect(sendErrorText('box-unreadable', false)).toBe(SEND);
  });
  it('pins the submit sentence', () => {
    expect(submitErrorText('box-unreadable')).toBe(SUBMIT);
  });
  it('never advises clearing the box', () => {
    for (const s of [sendErrorText('box-unreadable'), submitErrorText('box-unreadable')]) {
      expect(s.endsWith(WARNING)).toBe(true);
      const advice = s.slice(0, -WARNING.length);   // the warning stripped, no other part may mention a clear
      expect(advice).not.toMatch(/clear/i);
      expect(advice).not.toMatch(/ctrl-c/i);
      expect(advice).not.toMatch(/send again/i);
      expect(advice).toMatch(/check what the box holds before you send or change it/);
      expect(advice).toMatch(/terminal/);
    }
  });
  it('the Overlord chat shows the new sentence', () => {
    expect(refusalWords('box-unreadable')).toBe(SEND);
  });
  it("the session store's failed bubble carries the new sentence", async () => {
    const prompt = vi.fn().mockRejectedValueOnce(new ApiError(409, { ok: false, error: 'box-unreadable' }));
    const store = createSessionStore('s1', { api: { prompt } });
    await store.getState().send('my message');
    const bubble = store.getState().pending[0]!;
    expect(bubble.error).toBe(SEND);
    expect(bubble.code).toBe('box-unreadable');
  });
});
```

The store case follows `stores.test.ts`'s send-failure cases (a `vi.fn()` prompt, `createSessionStore('s1', { api: { prompt } })`);
if the pending bubble's fields are named otherwise there, use those names and keep both assertions.

- [ ] **Step 2: Run it and see it fail**

Run (in `pwa/`): `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/box-unreadable-words.test.ts`
Expected: FAIL on all five cases (the old sentences), and the failures are assertion failures, not import errors.

- [ ] **Step 3: Change the two table entries to `SEND` and `SUBMIT` above, byte for byte, and rewrite both comments**

The send comment keeps the measured cause (a box taller than the pane, the labelled top rule, no prompt row) and says
why the words never advise a clear: the box may hold the person's own draft or our own unsent message, and the console
cannot tell which, and why the advice is to check first (a cut-short clear can leave a fragment). The submit comment says
it is `submitEnter`'s copy with the same reasoning. No other line of the module changes. In the same commit, reword the
title and comment of `api.test.ts`'s case `box-unreadable names the ONE remedy the app cannot perform itself` so they no
longer argue for clearing (the box is checked in the terminal, which the app cannot do); its assertions stay.

- [ ] **Step 4: Update the characterization snapshot's three `box-unreadable` cells to the new sentences**

Only those three strings; every other cell byte-identical (`git diff` of the file shows three changed lines).

- [ ] **Step 5: Run the new file, the characterization file and the two older pins**

Run (in `pwa/`): `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/box-unreadable-words.test.ts test/refusal-words.characterization.test.ts test/api.test.ts test/stores.test.ts test/overlord-chat.test.tsx test/overlord-chat-words.test.ts`
Expected: all pass (`api.test.ts`'s send-failure copy case asserts `terminal` only, which still holds).

- [ ] **Step 6: Mutation proof, recorded in the task note**

Restore the old send sentence alone, run the new file, record the red case names; restore it; then the same with the old
submit sentence. Expected: the send mutant reds `pins the send sentence`, `never advises clearing the box`,
`the Overlord chat shows the new sentence` and `the session store's failed bubble carries the new sentence`; the submit
mutant reds `pins the submit sentence` and `never advises clearing the box`. Put the module back and re-run green.
The task note records: the measurement table; every site in `server/src/inject/send.ts` that answers `box-unreadable`,
each shown to come before any plain Enter (so what the words claim can be re-checked if wave 257
changes the sender); that the sender's own comment at the all-polls-absent site still says the name tells the person to
clear an over-tall draft, which is wave 257's to change; the carry above (our own tall send sent from the terminal, then
Retry sends it twice); the plan amendment commit; the words before and after; the mutants and their red cases; the
commands run with pass counts; and any departure as `D-TBD-<slug>`.

- [ ] **Step 7: Typecheck the pwa package**

Run (in `pwa/`): `ccrc test -- ./node_modules/.bin/tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add pwa/src/lib/refusalWords.ts pwa/test/box-unreadable-words.test.ts pwa/test/refusal-words.characterization.test.ts pwa/test/api.test.ts docs/superpowers/programs/desktop-polish/box-unreadable-advice-words.md
git commit -m "fix(console): box-unreadable words never advise clearing the input box (desktop polish wave 256)"
```
