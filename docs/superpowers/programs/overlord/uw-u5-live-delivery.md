# Coordinator unattended work, U5: live delivery, with review 6066's carry from U4 (wave 389, run 6083)

Spec: `docs/superpowers/specs/2026-12-12-coordinator-unattended-work-design.md` (§3.3, §6.2's Live column, §6.3). Plan:
`docs/superpowers/plans/2026-12-12-coordinator-unattended-work.md`, Tasks U5-1 and U5-2, with step 0 from the wave brief
(review 6066's carry from U4, call 5738). The coordinator issued a block of four deviation numbers for this wave. None
was needed: the departures below are named by slug, and the four numbers go back unused (the wave-done mail names them,
so no tracked file raises the ledger's floor with them).

## Step 0: review 6066's carry from U4

- **F-A: a ticket block holds its ticket alone, everywhere.** One predicate, `unattended.ts#blockNamesTicket`, which
  `blockScopeOf` already needed, is now read by the two lanes that counted every live block as a block of the whole
  coordinator:
  - coord-ball (`coordBallLane.ts`): `liveBlock` counts only blocks that name no ticket, so a ticket block no longer
    silences the coordinator's coord-ball notice. A run-less block with no ticket, and a block that names a run, still
    silence it.
  - the admission wake (`admissionWake.ts#blockWokenWith`): a capacity block that names a ticket is never woken by
    another wake in its programme. A plain run-less capacity block is woken as before. `LiveBlock` gains the field.
  - The cases in `uw-u5-ticket-block-scope.test.ts`: a run-less block with no ticket still silences and still blocks; a
    ticket block does neither; an expired or woken ticket block does neither.
- **The turn-close sentence.** `references/turn-close.md` said a block that names no ticket holds the whole programme. It
  now says such a block is recorded on the run or the programme it waits on: one that names a run holds that run alone,
  and one that names neither holds the whole programme. The `coordinator-skill`, turn-close and installer
  `REQUIRED_REFS` pins stay green.
- **The wake mail names the ticket.** When a block names a ticket, its wake mail names the key first inside the fenced
  untrusted block, and the prose before the fence says only that it held one ticket. A block that names no ticket says
  nothing of a ticket. The mail is `coordCalls.ts#blockWakeMail`, the one writer both wake lanes call, so no peer packet
  to C2 was needed (`generationsLane.ts` is not involved).
- The fourth minor (the store's `insertCall` delegate) is A1's, as the brief says.

Step 0's mutants, each red by behaviour, each restored and checked against the saved copy:

| Mutant | What reds |
|---|---|
| coord-ball counts every live block (its test made always true) | 1 case: a ticket block does not silence |
| `blockNamesTicket` guard removed from `blockWokenWith` | 2 cases: the ticket block is woken |
| the wake mail's parked text without the ticket | 1 case: the ticket is named inside the fence |
| the ticket named in prose outside the fence | 1 case: the prose names no key |
| `blockNamesTicket` checks only `!== null` | 1 case: an absent field reads as a ticket |

## U5-1: C14, red first

C14's `it.fails` marker is gone, and a new case, C19 Live, mails C19's digest as one: two programmes of one coordinator,
three due episodes, one system mail from `operator`, subject the oldest episode's key, the body naming `prog-a` before
`prog-b`, every episode marked `live` under that key, nothing pushed, no floor digest. Both ran red by behaviour against
U1's shadow-only lane (no mail), in their own commit.

## U5-2: what was built

- **The gate lifted.** `shared/lane-arm.ts`'s `stall-unattended` row has `gate: null`, in the same commit as delivery, so
  a stored Live is Live and only the door's floor stands before it. The live note now says a push comes only while stall
  pushes are on and the operator owes the programme nothing.
- **One mail per coordinator per pass, its marks in its transaction.** `unattendedStore.ts#mailUnattendedDigest` marks the
  digest's rungs `live` and, when a mark changed, queues the mail by `rundefsTx.ts#queueRunlessNoticeTx` inside the same
  transaction: `markUnattendedRungs` takes an optional in-transaction step, run after its marks. So the rung SQL stays in
  the one function `writers-map` names, and the lane holds no handle: it hands the store over.
- **The lane** (`unattendedLane.ts`): Live, each digest goes through `mailUnattendedDigest` (sender `operator`, run-less,
  subject the digest's key, which is also each covered episode's `r1Mail`). Shadow is unchanged: marks, then the
  record-only line.
- **The body** is the decider's, `unattended.ts#unattendedDigestBody`: per programme its named episode's ticket, phase,
  start (to the minute), notice number and parked runs, with the count of its other due steps; then step 3's answers and
  the pointer to `references/turn-close.md`; no ask for a reply. Ticket titles ride only inside the untrusted block.
- **r3**: marked `live` when the row is Live. With the decider's `push` (escalation effective) it is one push through the
  notice funnel, mode `push`, keyed by the r3 key; without it, a record-only line saying no push was sent. The decider
  already holds r3 while the operator owes the programme. Shadow is unchanged.
- **Never pushed.** `shared/unattended.ts#isUnattendedMail` (from `operator`, under the prefix) joins `watch.ts`
  `pushNewMail`'s record-only predicates, 1 net line there plus its import. `stall-vocabulary.test.ts` pins that the
  prefix starts no stall class and none starts it, and that `stallMailClass` reads such a mail as no stall class.
- **`queueRunlessNoticeTx`** takes the four members it uses (`hasMailWithSubject` and `insertSystemMailTx`'s three),
  not the whole watcher port, so the lane's narrow port reaches it. `UnattendedLaneCoord` gains `db` and those four; the
  watcher port census holds the list.
- **The door.** `stall-unattended-lane-arm.test.ts`'s gate case is re-keyed to "not gated", and the door case added:
  Live is refused `shadow-record-short` on an empty record (`0 programmes over 0 days`) and on 20 digests over one
  programme and one day (`1 programmes over 1 days`), each with the span's detail, and accepted at the floor (40 digests
  over three programmes and three days).
- **C31 retired** with the gate it pinned (a stored Live under a standing gate records shadow).
- `references/turn-close.md`'s "the lane comes in later waves" now says the lane runs in shadow until the operator sets
  its row Live.

U5-2's cases, in `stall-unattended-delivery.test.ts`: an r2 and an r1 due on one pass go in one mail, both marked under
its key, the body counting the other; a mail write that throws leaves every rung unmarked and the next pass sends it
once; the body's prose names programme, ticket, phase and start and holds no title, the fence holds it; the push lane
records an `unattended:` mail and never pushes it, beside an ordinary operator mail that pushes; a second pass sends
nothing; `mail-disabled` holds r1 (no mail, no mark), and once it goes r1 is mailed at the next pass; r3 Live and
escalated is one push, Live without escalation is a mark and no push, Shadow is a shadow mark, and Live and escalated
with the operator owing an item holds r3; a plan with no phase opens no episode and mails nothing, Live.

## U5-2's mutants

Each mutant is one in-place edit, run red, then restored by copy and checked against the saved copy and against HEAD.

| Mutant (plan's list) | Edit | What reds |
|---|---|---|
| the row's Live reading | `rowLive` forced false | 8 cases: C14, C19 Live and six delivery cases |
| the gate left in place | the old gate words restored | C14 |
| the record-only push predicate | `isUnattendedMail` dropped from `pushNewMail` | the push-lane case |
| the escalate gate on r3 | the lane pushes on every Live r3 | Live with no escalation |
| the operator-owed gate on r3 | the decider's `owed` hold removed | Live and escalated, the operator owing |
| the once-only subject | the subject carries the pass's time | 5 cases: C14, C19 Live and three delivery cases |
| the digest's order | oldest last | C19 Live and the one-mail case |
| the digest's count | `others` counts the named episode too | the one-mail case (`1 more`) |
| an unphased plan's ticket opened as an episode | no current phase reads ready | the unphased case (episodes opened) |
| the marks and the mail split across two transactions | marks, then the mail in its own `tx` | the one-transaction case |
| `unattendedMailHold` dropped | the rung returns its verdict unwrapped | the `mail-disabled` case |

## Departures, by slug

- **`wake-mail-in-coordCalls`**: the brief said the ticket-naming mail might be in `admissionWake.ts` or C2's
  `generationsLane.ts`. It is `coordCalls.ts#blockWakeMail`, the one writer both wake lanes call; the change is there and
  no peer packet was needed.
- **`ticket-predicate-in-unattended`**: `blockNamesTicket` lives in `unattended.ts`, beside `blockScopeOf`, which owns the
  reading; the lane census forbids `unattended.ts` from importing `coordCalls`, so it could not live with the call record.
- **`digest-tx-in-unattendedStore`**: the plan says the mail is written "inside the lane's transaction". The lane holds
  no handle (`core-vocab`'s rule), and `store.ts`, `ports.ts` and `core-vocab.test.ts` are other waves' claims, so the one
  transaction is opened by `markUnattendedRungs` in `unattendedStore.ts` (a handle holder), through
  `mailUnattendedDigest`, with the mail queued in its in-transaction step.
- **`runless-notice-narrow-port`**: `rundefsTx.ts#queueRunlessNoticeTx`'s parameter narrowed to the four members it
  uses, so the lane's narrow port reaches it; no caller changes.
- **`record-only-predicate-shared`**: the plan writes the prefix into `pushNewMail` directly; it goes in as
  `shared/unattended.ts#isUnattendedMail`, beside the prefix, as `isDocCommentMail` sits beside its subject.
- **`three-answers-not-four`**: spec §6.3 says the body carries "the four answers of §5.2 step 3"; step 3 lists three
  (advance, sequence, hand over). The body gives those three and points at `references/turn-close.md`.
- **`r3-live-no-push-line`**: the spec names no record for a Live r3 without escalation; the lane writes a record-only
  feed line saying no push was sent, so the operator's feed still shows the rung.

## Checks

Through `ccrc test`, `--maxWorkers=2`: every `stall-unattended-*` suite, `stall-vocabulary`, the coord-ball and
admission-wake suites, the lane-arm suites, `lane-record-count`, `mail-hardening`, `doc-comments-push`, `push-copy`
(28 files, 738 tests); the coordinator-skill, turn-close and installer suites (6 files, 411 tests); `rings/*` (12
files); `single-definition/*` (64 files; two timed out at load 17 and passed alone); `growth-*` armed, `anchors`,
`citations`, `deviation-refs` (after one fetch of `main`), `box-token-census`; `typecheck-tests` (run `--local`: the
test box's checkout has no pwa packages); the server and server-tests typechecks.

## Waves left after this one

Two: A1 (order 7) and U6 (order 8).
