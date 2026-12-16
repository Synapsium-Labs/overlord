# Box-unreadable advice words (desktop polish wave 256)

Ticket `box-unreadable-advice-words` (closeout list, row "tall draft submit"; ledger row `tall-draft-submit`, ruled to
this ticket by review 4018 of #3470). Plan: `docs/superpowers/plans/2026-12-16-box-unreadable-advice-words.md`, committed
at `a964e208c6`, amended per the coordinator's go with changes (call 5926) in its own commit `43e69dabac`, and
corrected in fix round 1 (review 6164, call 5952) and fix round 2 (review 6175, call 5983). Words only: `pwa/src/lib/refusalWords.ts` and its pins. The sender is
unchanged.

## What was measured (main `b9ec0ed384`, read)

Before, both sentences told the person to clear the box:

- send: `The session’s input box is too full to read — clear it in the terminal (Ctrl-C once), then send again.`
- submit: `The box is too full to read — clear it in the terminal (Ctrl-C once).`

Three readers show them: the session store's failed bubble and the Overlord chat's `refusalWords` (both through
`sendErrorText`), and the failed bubble's Send it toast (`submitErrorText`).

`box-unreadable` means the sender's capture holds no box marker row: a box taller than the pane, a labelled top rule
above the box (wave 185), or no prompt row on screen. On the console's prompt route (`onDraft` `refuse` or `replace`)
and the Send it rescue, the box then holds:

| case | what the box holds | keys pressed |
|---|---|---|
| A, first box read | the person's own tall draft; our own earlier tall send (a Retry after `box-unreadable` sends no resume); or no box on screen | none |
| C, Replace draft's clear | part of the person's draft they asked to replace | some `C-u` |
| D, echo poll lost the box | our own message, untouched | typed only |
| E, the blind clear after a failed echo | part of our own message | typed, some `C-u` |
| F, the last echo poll saw no box | our own message, untouched | typed only |
| G, `submitEnter` | whatever is there | none |

(B, the mail lane's residue clear, never reaches the console's words.) The old advice threw the person's own draft
away in A, and our own unsent message in D and F.

## Where the sender answers `box-unreadable`, each before any plain Enter

So what the words claim can be re-checked if wave 257 changes the sender. In `server/src/inject/send.ts` on
`b9ec0ed384`:

- `sendPrompt`, the first box read (`draftOfMeasured(pane)` answers `absent`): before the resume branch, before any key.
  The resume branch that presses Enter (`pressEnterAndConfirm`, `submitAroundStash`, `submitOverHeldStash`) comes after
  this check and none of its helpers answers `box-unreadable`.
- `sendPrompt`, the residue or stranded-clear arm (`clearBox` answers `unreadable`): before typing.
- `sendPrompt`, the `onDraft: 'replace'` clear (`clearBox` answers `unreadable`): before typing.
- `sendPrompt`, the first `!echoed` arm, the last poll's box absent: after typing, before the clear and before any Enter.
- `sendPrompt`, the same arm, the blind clear's `clearBox` answers `unreadable`: after typing, before any Enter.
- `sendPrompt`, the second `!echoed` arm, the last poll's box absent (`lastBox` is overwritten on each poll, so an
  earlier poll may have read a box; the sender's own comment there says "every poll"): after typing, before any Enter.
- `submitEnter`, the first box read: before its one Enter.

Every plain Enter in `sendPrompt` follows an `echoed` proof, the resume branch, or, on the not-echoed arm, the
paste-chip and rendered-box submits (`ownPasteChip`, `ownRenderedBox`), which press Enter with no echo proof and return
their own answer directly. So no `box-unreadable` return follows a plain Enter.

That is not "nothing was sent" (review 6164 F1). Typing presses `M-Enter` between lines, and the sender records that
`M-Enter` straight after a long first line once submitted that line alone (the auto-submit split, measured on macOS).
Nothing checks for it before the three after-typing returns above (cases D, E, F), so part of our message may already
be in the session there. The code does not tell the arms apart, so the send sentence says part of the message may
already be in the session or its box; it never says nothing was sent. `submitEnter` answers before its one Enter on its
only path, so its sentence keeps "Enter was not pressed".

Left for wave 257: the sender's own comment at the all-polls-absent site still says the name "is what tells them to go
clear an over-tall draft". That is the sender's text, not this wave's to change.

## Words now (ruled in call 5926, corrected in calls 5952 and 5983)

- send: `The session’s input box can’t be read from here, so sending stopped. Part of this message may already be in the session or in its box: look at the terminal before you send or change anything — clearing the box loses what it holds. If you send it from the terminal, discard it here, so Retry doesn’t send it twice.`
- submit: `The box can’t be read from here, so Enter was not pressed. Look at the terminal before you send or change anything — clearing the box loses what it holds.`

Fix round 1 ended the submit sentence with the send sentence's Discard clause too; fix round 2 dropped it there (below).

Round 0 shipped `…, so nothing was sent. In the terminal, check what the box holds before you send or change it —
clearing it loses that text.` (and the submit twin). The plan first proposed "send or shorten what the box holds"; the
coordinator ruled it unsafe in C and E, where the box may hold a fragment, and the advice became a look first. No key
is named: Claude Code's prompt stash key replaces a stash already held. "then send again" is gone.

## Retry after a terminal send (the send sentence's Discard clause, and what remains)

The send path's failed bubble keeps Retry and Discard for `box-unreadable` (no Send it, and Retry sends no resume for
this code), and Retry types the message again. Sending from the terminal does not retire the failed bubble. So each case below opens a
duplicate send, and the words now close it by asking the person to discard the message here after a terminal send:

- A: our own earlier tall send is in the box (a Retry after `box-unreadable` lands here). The person sends it from the
  terminal; Retry then types and sends it again.
- D: our whole message is in the box, untouched. Sent from the terminal, then Retry sends it a second time.
- E: a fragment of our message is left after the blind clear. The person sends the fragment from the terminal; Retry
  then sends the whole message, so the fragment and the whole message both arrive.
- F: as D (the last poll read no box).
- D, E, F after an auto-submit split: the first line is already in the session, and Retry sends it again with the rest.

The submit path (case G) opens no duplicate send, so its sentence has no Discard clause (review 6175 F1). Its one reader
is the Send it toast, and Send it shows only on `enter-ignored` and `verify-failed` bubbles. For both, Retry resumes: it
asks the server to submit our own message if it is still in the box, and never types, clears or stashes. After a
terminal send the box is empty or holds something else, so that Retry answers `nothing-to-submit` or `draft-present`
and cannot send the message twice.

What remains on the send path is a person who sends from the terminal and taps Retry anyway; only the sender or the bubble can stop that
(for example by retiring the bubble when the transcript echoes the message), which is not this wave's.

The Overlord chat reads the same send sentence through `refusalWords`, but it has no Retry or Discard: its sends record
the message and queue it as mail, and type nothing, so it does not meet this code in practice. If it ever did, the
Discard clause would not match its controls.

## Proof

Red first: `pwa/test/box-unreadable-words.test.ts`, five cases, all failing on assertions against the old sentences
(`ui/` dependencies installed first, the documented prerequisite, after an import error from `ui/`):
`pins the send sentence`, `pins the submit sentence`, `never advises clearing the box`,
`the Overlord chat shows the new sentence`, `the session store's failed bubble carries the new sentence`.

Green, all through `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2` in `pwa/`, 456 cases in six files:
`box-unreadable-words` 5, `refusal-words.characterization` 3, `api` 156, `stores` 176, `overlord-chat` 55,
`overlord-chat-words` 61. `ccrc test -- ./node_modules/.bin/tsc --noEmit` in `pwa/`: no errors.

Mutation proof, each old sentence restored alone, the new file run:

| mutant | red cases |
|---|---|
| old send sentence | `pins the send sentence`, `never advises clearing the box`, `the Overlord chat shows the new sentence`, `the session store's failed bubble carries the new sentence` |
| old submit sentence | `pins the submit sentence`, `never advises clearing the box` |

Restored, the file is green 5 of 5.

The characterization snapshot changes in its three `box-unreadable` cells only. `api.test.ts`'s send-failure case keeps
its assertions; its title and comment no longer argue for clearing.

### Fix round 1 (review 6164, call 5952)

Red first: the new file, seven cases (the five above with the new sentences, plus `claims only what every arm proves`
and `tells the person to discard the message here if they send it from the terminal`), all seven failing on assertions
against the round-0 sentences.

Green: the same six files through the package's own binary, 458 cases (`box-unreadable-words` now 7).
`ccrc test -- ./node_modules/.bin/tsc --noEmit` in `pwa/`: no errors.

Mutation proof, each mutant applied, the new file and the characterization file run, then restored from the commit:

| mutant | red cases |
|---|---|
| main's old send sentence | the snapshot case, `pins the send sentence`, `never advises clearing the box`, `claims only what every arm proves`, `tells the person to discard the message here if they send it from the terminal`, `the Overlord chat shows the new sentence`, `the session store's failed bubble carries the new sentence` |
| main's old submit sentence | the snapshot case, `pins the submit sentence`, `never advises clearing the box`, `claims only what every arm proves`, `tells the person to discard the message here if they send it from the terminal` |
| round 0's send sentence ("nothing was sent") | the same seven as main's old send sentence |
| the send sentence without its Discard clause | the snapshot case, `pins the send sentence`, `tells the person to discard the message here if they send it from the terminal`, `the Overlord chat shows the new sentence`, `the session store's failed bubble carries the new sentence` |
| the advice re-worded in the source and the test's own constant together, once per spelling: "then press Ctrl+C or Esc twice to empty it", "then press Ctrl C", "then press ^C", "then press Esc twice", "then empty it", "then wipe it", "then delete it", "then press C-u" | each: the snapshot case and `never advises clearing the box` |

Restored, the two files are green, 10 of 10. The re-word mutants are review 6164's mutant 3b, which stayed green in the
new file at round 0.

### Fix round 2 (review 6175, call 5983)

Before the change, review 6175's three mutants (each applied to the source and the test's own `SEND` constant
together) left the new file green, 7 of 7; only the snapshot case was red.

Red first: with the new submit pin, the new submit snapshot cell and the submit sentence's no-Retry check, the two
files against fix round 1's source fail three cases: the snapshot case, `pins the submit sentence` and `tells the person
to discard the message here if they send it from the terminal`.

Green: the same six files, 458 cases. `ccrc test -- ./node_modules/.bin/tsc --noEmit` in `pwa/`: no errors. The document
guards in `server/` (`dtbd`, `deviation-refs` against a fresh `origin/main`, `citations`, `anchors`): 49 of 49.

Mutation proof, each mutant applied, run, then restored by file checkout:

| mutant (source and the test's own constant together) | red cases |
|---|---|
| "…before you send or change anything, or press Ctrl+U to start over — …" | the snapshot case, `never advises clearing the box` |
| "…before you send or change anything, or erase the box and start over — …" | the snapshot case, `never advises clearing the box` |
| "…so the message was not sent. Part of this message may already be…" (the hedge kept) | the snapshot case, `claims only what every arm proves` |
| the advice re-worded once per spelling: "or press Ctrl-U", "or press ^U", "or reset it", "or press Backspace" (new file only) | each: `never advises clearing the box` |

Restored, the two files are green, 10 of 10.

## Departures

None needing a number. One slip in process, reported: the plan amendment commit (`43e69dabac`) was written with a
script edit rather than the file tools; its content is as reviewed in the commit's diff.
