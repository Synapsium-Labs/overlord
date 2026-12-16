# Box-unreadable advice words (desktop polish wave 256)

Ticket `box-unreadable-advice-words` (closeout list, row "tall draft submit"; ledger row `tall-draft-submit`, ruled to
this ticket by review 4018 of #3470). Plan: `docs/superpowers/plans/2026-12-16-box-unreadable-advice-words.md`, committed
at `a964e208c6`, amended per the coordinator's go with changes (call 5926) in its own commit `43e69dabac`. Words only:
`pwa/src/lib/refusalWords.ts` and its pins. The sender is unchanged.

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
| F, no echo poll saw a box | our own message, untouched | typed only |
| G, `submitEnter` | whatever is there | none |

(B, the mail lane's residue clear, never reaches the console's words.) The old advice threw the person's own draft
away in A, and our own unsent message in D and F.

## Where the sender answers `box-unreadable`, each before any Enter

So "nothing was sent" and "Enter was not pressed" can be re-checked if wave 257 changes the sender. In
`server/src/inject/send.ts` on `b9ec0ed384`:

- `sendPrompt`, the first box read (`draftOfMeasured(pane)` answers `absent`): before the resume branch, before any key.
  The resume branch that presses Enter (`pressEnterAndConfirm`, `submitAroundStash`, `submitOverHeldStash`) comes after
  this check and none of its helpers answers `box-unreadable`.
- `sendPrompt`, the residue or stranded-clear arm (`clearBox` answers `unreadable`): before typing.
- `sendPrompt`, the `onDraft: 'replace'` clear (`clearBox` answers `unreadable`): before typing.
- `sendPrompt`, the first `!echoed` arm, the last poll's box absent: after typing, before the clear and before any Enter.
- `sendPrompt`, the same arm, the blind clear's `clearBox` answers `unreadable`: after typing, before any Enter.
- `sendPrompt`, the second `!echoed` arm, every poll without a box: after typing, before any Enter.
- `submitEnter`, the first box read: before its one Enter.

Every Enter in `sendPrompt` follows an `echoed` proof or the resume branch, so none of these returns follows a press.

Left for wave 257: the sender's own comment at the all-polls-absent site still says the name "is what tells them to go
clear an over-tall draft". That is the sender's text, not this wave's to change.

## Words now (ruled, call 5926)

- send: `The session’s input box can’t be read from here, so nothing was sent. In the terminal, check what the box holds before you send or change it — clearing it loses that text.`
- submit: `The box can’t be read from here, so Enter was not pressed. In the terminal, check what the box holds before you send or change it — clearing it loses that text.`

The plan first proposed "send or shorten what the box holds"; the coordinator ruled it unsafe in C and E, where the box
may hold a fragment, and the advice became a check first. No key is named: Claude Code's prompt stash key replaces a
stash already held. "then send again" is gone.

## Carry (not this wave's change)

After our own tall send is left in the box (D, F), the person may send it from the terminal while the failed bubble
still offers Retry, and Retry would send it twice. Words cannot fix that.

## Proof

Red first: `pwa/test/box-unreadable-words.test.ts`, five cases, all failing on assertions against the old sentences
(`ui/` dependencies installed first, the documented prerequisite, after an import error from `ui/`):
`pins the send sentence`, `pins the submit sentence`, `never advises clearing the box`,
`the Overlord chat shows the new sentence`, `the session store's failed bubble carries the new sentence`.

Green, all through `ccrc test -- npx vitest run --maxWorkers=2` in `pwa/`, 456 cases in six files:
`box-unreadable-words` 5, `refusal-words.characterization` 3, `api` 156, `stores` 176, `overlord-chat` 55,
`overlord-chat-words` 61. `ccrc test -- npx tsc --noEmit` in `pwa/`: no errors.

Mutation proof, each old sentence restored alone, the new file run:

| mutant | red cases |
|---|---|
| old send sentence | `pins the send sentence`, `never advises clearing the box`, `the Overlord chat shows the new sentence`, `the session store's failed bubble carries the new sentence` |
| old submit sentence | `pins the submit sentence`, `never advises clearing the box` |

Restored, the file is green 5 of 5.

The characterization snapshot changes in its three `box-unreadable` cells only. `api.test.ts`'s send-failure case keeps
its assertions; its title and comment no longer argue for clearing.

## Departures

None needing a number. One slip in process, reported: the plan amendment commit (`43e69dabac`) was written with a
script edit rather than the file tools; its content is as reviewed in the commit's diff.
