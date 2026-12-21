# A renewed generation is told to carry on once its probes pass

A renewal ends a session's conversation and starts a fresh one. The fresh conversation's first line,
`renewal-first-prompt`, asks for two things only: read the card, then answer the probes. Once the probes pass, the
generation goes `active` and its held mail is released. Nothing tells the session to resume its work, so a session whose
mail is quiet does what the line asked and then waits for its next mail.

Measured on one fleet over five days, across five coordinators on both lanes:

- No turn that answered `renewal-first-prompt` advanced its programme on either lane: no dispatch, no mail sent, no item,
  no pull request act.
- After such a turn, the session sat idle until the next mail for a median of 1 to 89 minutes per coordinator, and at most
  9.2 hours.
- A coordinator whose sessions restart often spends most of its turns on this ritual. One coordinator that was moved
  between two accounts every 16 minutes (fixed in #4962) spent 73 of its 84 turns on it, and 67 of those were followed
  by another such turn.

This change adds one act to the step that makes the generation `active` after a passed probe round. The act is
`resume-work`, and it types `renewal-continue`, a new row of `INJECTED_PROMPTS`. The row tells the session to carry on
from the next step its card names. If the session is waiting on someone, it says who in one line and stops, the same
guard the idle-compact nudge carries (operator ruling 2026-10-17). The Overlord gets no such line
(`RESUME_PROMPT_OF_ROLE.overlord` is `null`), because its door protocol names its own next step. A late proof and a
failed renewal that returns to `active` get no line either: neither started a fresh conversation that is waiting for
one.

## Deviations found

- **D-9704 (2026-12-14)** — `renewal-continue` (the renewal act, Overlord W1a): the renewal design types one line into a
  fresh conversation, the card-and-probes line, and nothing at `active`. A passed probe round now also delivers
  `renewal-continue` to every fleet role but the Overlord (`generationMachine.ts`'s probing step, `renewalFeed.ts`'s
  `RESUME_PROMPT_OF_ROLE`, `renewalActs.ts`'s `resume-work`). `renewalHostOf` types the new row through a `sendPrompt` call
  of its own, by reference to the list, so the caller census (`injected-prompts-characterization.test.ts`) counts nine
  callers, not eight.
