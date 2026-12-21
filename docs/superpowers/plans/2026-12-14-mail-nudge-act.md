# The mail nudge asks for the work, not only the ack

**Goal:** a session woken by the mail nudge acts on its mail before it ends the turn, rather than ending it on the ack.

**Why (measured 2026-12-14, coord.db and one coordinator's transcript, read-only):** the nudge
(`server/src/coord/envelope.ts#renderMailNudge`) teaches three mechanical steps: list, fetch, ack. It never says what
comes after them. One coordinator, running on a lane whose model follows instructions literally, did exactly those
steps on every wake for four days and ended each turn there. Its own words on the last one were "The acknowledgment is
recorded. No status reply was sent." In those four days it received 39 mails, two of them a peer's status checks naming
five open questions, and sent none. The peer, the workers held on it, and two items the operator had already answered
(waiting for this coordinator to do the work they released) all stood still. Every delivery read `acked`, so the mail
lane looked healthy.

**Change:** one sentence at the end of the nudge: "Then act on each message (reply, dispatch, rule or land), or mail
its sender who you wait on: an ack alone answers nothing." The 24-character head is unchanged, so the echo needle, the
injected-prompt census and the console's recogniser read it as before. The two held-equal copies follow:
`shared/framesCapture.ts#FRAMES_NUDGE_TEXT` and `server/test/fixtures/mail-prompt-forms.json`. The nudge's length bound
in `coord-envelope.test.ts` moves from 600 to 700 characters for the one sentence.

**Tests:** `injected-prompts-characterization.test.ts` pins the whole text and a new case that the sentence follows the
ack step; both failed before the change.

## Deviations found

- **D-9707** (`mail-nudge-act`): the mail nudge ended on the ack step, so a literal reader treated the ack as the whole
  task. The nudge now asks for the action, or a one-line "who I wait on" to the sender, and says an ack alone answers
  nothing. Its length bound rises from 600 to 700 characters for that sentence.
