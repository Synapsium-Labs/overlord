# Wave 430, a restart refused because the session is busy waits (slice `restart-when-idle`, #5670)

Step 5 of `docs/superpowers/plans/2026-12-26-renewal-checks.md`, under sections 2 to 4 of
`docs/superpowers/specs/2026-12-26-renewal-checks-design.md` and the slice's delta
`docs/superpowers/plans/2026-12-26-renewal-checks--restart-when-idle.delta.md`. The four expected failures that #5974 merged
(OVD-S263 to OVD-S266) pass with only their markers removed. No number was issued for this wave.

## What the ledger should learn

- **What waits.** ccd's `busy`, whatever its detail, and ccd's `marker` when the marker reads `working`. One decider,
  `renewalRefusal.ts#refusalWaits`, says so, from ccd's own refusal line and never from a later read of the marker. Every other
  word is lasting: one call, the session as it was, no failure recorded, also when it follows a `busy`.
- **The wait is stored** (migration 197). `continuity_renew_calls.waitCause` and `waitAt` are written with the refusal's
  answer. The first one begins the 10 minutes; no later refusal, whatever its word, and no server restart begins them again.
  Each renewal has its own. A row with only half of the pair does not read, and the renewal step waits for the next pass.
- **The deadline follows the calls.** `keepClearingDeadline` writes the `clearing` deadline from the stored calls before a pass
  judges by it. While the newest call was refused, it is the end of the 10 minutes. A call whose answer is out or lost has the
  usual 90 seconds. The entry time never moves, because it names the renewal's calls.
- **The next call** goes out only when the server reads the session as idle (`renewalFeed.ts#renewDue`), and never at or after
  the limit, also when it was queued before it (`renewalPreCall.ts#waitLimitVerdict`). The first call is made at the handover
  deadline whatever the session does. A drain that could not be read holds the next call and is never called busy.
- **The first prompt** that finds the fresh conversation replying waits (`continuity_generations.promptWaitsSince`, the time of
  the first such refusal). The card's window has not begun while it waits, so the generation has no deadline and nothing gives
  up on the prompt. `continuityStore.ts#cardWindow` is the one writer of both. The window begins just before a prompt that
  waited is typed, so a server that dies there leaves the ordinary window and its nudge, never a prompt typed twice.
- **The log** carries listed words only (`renewalRefusal.ts#refusalText`); any other reads `unrecognised`. The stop says how long
  it waited and the newest listed cause.
- **An Overlord session** waits, stops and gets its first prompt the same way. Every walked case runs for both roles.

## Left for later

- The next wave of this slice, before live renewal: the recheck of a queued send, the stored scope-change marker, the recheck
  before typing and before each Enter, and the late read of a start receipt.
- Six refusal words nobody has ruled (`draft`, `background`, `scheduled`, `recent-swap`, `attached`, `unplaced`) end the renewal
  at the first refusal, as before.
- `unreachable` still logs ccd's first error line, which can hold a path. This wave's rule covers refusals only.
- A Renew now that ccd refuses for a lasting cause stays due and is tried again after each hold-off, with nobody told (review
  6733 F1). A wait makes it rarer and does not end it.
- A server that dies after it stored a refusal and before it acted on it makes no more calls in that renewal: it stops at the
  limit, as it was.
