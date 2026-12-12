# Overlord: a renew refused before its call loops and tells nobody (wave 361, run 5771)

Ticket: `overlord-renew-refusal-loops`. Coordinator's call 5020. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`
§3.3.11 (Table 3.3.11a) and H13. This note covers part A, the surfacing. Part B, the cause behind the live refusals, waits on
the server's log lines (the coordinator's item 1125, which replaced 1123) and is not in this pull request. Fix round 1 (review
5778, F1 to F7) and fix round 2 (review 5795, N1 to N4) are folded in below.

## The fault

The designated Overlord could not renew, and nothing told the operator why. Its handover asks came in bursts (three asks about
13 minutes apart, then hours of quiet). Every note was accepted on the same generation row, and no ccd hibernate or route act
followed, so each try stopped on the server before ccd.

The cause of the loop was in `renewalActs.ts#renew`. For the role `overlord` it first runs `deps.beforeRenew`, which writes the
renewal's account set and model class through ccd. When that step refused, the act logged the refusal, counted the try failed
and returned. Nothing was claimed, answered or fed to the machine, so:

1. The generation stayed in `clearing` until its deadline. `renewOwed` re-planned the unclaimed try on every pass, and every pass
   asked `beforeRenew` again.
2. At the deadline the try went back to `active` with a hold-off (proven, no host end measured), came due again after the
   hold-off, and asked for another handover: the burst.
3. A degraded renewal raised its operator item only for a coordinator (`raise-item` skipped every other role), so even a
   degrade would have been silent for the Overlord.

## What changed, arm by arm

- **A1. The refusal is fed, keyed to its try** (D-9561). `renew` now feeds `refusedBeforeCallEvent(refusal)` through the same
  feed a held call's answer takes (`feedEvent`, which `feedAnswer` now calls), keyed to the try that was refused. Nothing is
  claimed and no renew call is made.
- **A2. The machine splits the refusal** (D-9561). A new event, `refused-before-call { lasting, why }`, read in `clearing`:
  - lasting: the generation degrades once, and unproven (`degrade({ ...g, proven: false })`). Unproven because the machine
    never makes a proven degraded view (review 1920, R4), and a proven one would go back to `active` on its next failure and
    ask for a handover again. A degraded generation ignores every soft due, so it never asks for a handover on its own.
    Every hard due still renews it, as H13 and §3.3.11 say ("`degraded` blocks soft triggers only. A hard trigger still
    renews"), and so does a late proof (review 5778 F1, ruled: the code stands, this note was too narrow). The Overlord's hard
    rows (`renewalDue.ts#RENEWAL_ROWS`) are the operator's Renew now, the hard cap, model drift, a start resumed on another
    class or in another organization, a retired entry, a raised term, its account outside its set, its class unservable on
    its account, its account load, a conversation not local, and a resumed long conversation. A hard drain asks no handover.
    So a hard trigger that stands beside a lasting refusal re-attempts once per hold-off (600 s): the degrade's hold-off runs
    out, the hard due drains the generation (the drain holds its deliveries for that pass), the drained pass clears it, the
    route writes run again, and a refusal that still lasts degrades it again, with the one item standing throughout. That is
    the self-heal once the operator fixes the data. Measured in the acts suite: 20 passes of hold-off, then draining,
    then degraded on the next pass, then the next hold-off.
  - passing: the ccd refusal's edge before the first half (`host-failed { afterEnd: false }`): back to `active` with the
    hold-off when proven, `degraded` when not, and a retry within the deadline once the host is known to have ended. The two
    events share one function, `hostFailed`, so the edges cannot drift apart.
- **A3. Each step says whether its refusal lasts** (D-9563). `beforeRenew` answers `{ ok: false, step, detail, lasting }`
  (`BeforeRenewAnswer`, `renewalPreCall.ts`), and the step words are one table, `BEFORE_RENEW_STEP_WORDS`:
  - `facts`: the account facts could not be read. Passing. The port used to let this read throw out of the act; it now
    catches it and answers a refusal (D-9563).
  - `designation`: `renewalSetOf` refused. Only an unmeasured designation read passes. No Overlord bound, another session
    bound, a set that cannot be spelled and an empty ordered account list last: each changes only through the operator's data
    (the binding, the account set, a lane disabled or not home-able, a provider or pool change).
  - `set-write` and `class-write`: the route write refused. It lasts, unless its call was lost (`writeRefusalLasts`). The body
    marks a lost call (`lost: true`) when ccd did not run or the call was cut short (`overlordBody.ts`'s route write); ccd's own
    refusal and a missing ccd capability last until the operator or a ccd update changes them.
  - The act's log line now names the step and whether it lasts: `try N not made: <step> refused before it[, lasting] (<detail>)`.
  - The unknown side (review 5778 F5). The types force a side on every refusal: each refusal object must carry `lasting`, and a
    new step is a compile error until `BEFORE_RENEW_STEP_WORDS` has its words. A route write refusal without the `lost` mark
    reads as lasting (`writeRefusalLasts`), which is the loud side: it degrades once and tells the operator, where reading it
    as passing would bring back the silent burst. Measured: a ccd capability not yet measured (no verbs read yet, before the
    first caps evidence) makes `ccdCan` answer refuse, so the write is refused with no `lost` mark and reads as lasting. That
    is pinned in `overlord-renew-refusal.test.ts` and is a known limit below.
- **A4. The Overlord's degraded renewal reaches the operator** (D-9562). The owner of the degraded-renewal item is extended,
  not doubled: `RENEWAL_ITEM_HOME` (`renewalFeed.ts`) gives each role its item home, and `renewalFeed.ts#itemProgrammeOf` is
  the one reader the acts' raise, the late-proof settle and the lane's standing check (`generationsLane.ts#itemStandingOf`)
  all use (review 5778 F6: the first push had two copies, because the lane may not import the acts; the reader now lives in
  `renewalFeed.ts`, which imports nothing that sends, and reads the claimed run through the pure `newestClaimedWorkRuns`).
  - coordinator: its claimed programme, the `renewal` label and its how lines, as before.
  - overlord: the Overlord's items programme (`OVERLORD_ITEM_PROGRAMME`) with **no** `renewal` label, so the item is not
    `isDegradedRenewalItem` and its tick is a plain tick (the coordinator's binding move, D-9495, never fires for it).
  - every other role: no home, so no item (logged once, counted skipped).
  - The item's title carries the refusal's own words, built by `beforeRenewWords`:
    `the renewal was refused before its call: <step words> (<detail>)`, through `degradeWhy`.
  - The Overlord's words (review 5778 F3 and F7 (a)). For an Overlord, `degraded` is the chat rung: no holds and no acts until
    it renews. A lasting refusal therefore takes a proven, working Overlord down to the chat rung, and the item says so in
    place of "keeps working" (`RenewalItemHome.degraded`). One L1 chooser, `renewalFeed.ts#itemWordsOf`, picks an item's words
    from its act, and the raise only writes them. The how lines depend on the cause:
    - A lasting refusal before the call reads the refusal lines: fix the binding, the account set or the model class in
      Settings › The Overlord, then Renew now, and a standing hard trigger tries again once per hold-off. The act's `refused`
      mark says so, and `actsOfStep` sets it only for a lasting refusal (review 5795 N3). A passing refusal that degrades an
      unproven generation (a Renew now from `degraded`, then the limits unread) heals itself, so it reads the role's own lines.
    - A degrade step for any other cause (a failed second probe round, a deadline, a passing refusal) reads lines true of any
      degrade step: read the reason, then Renew now, or its next hard trigger. Both these and the refusal lines say that a
      Renew now inside the 600 s hold-off waits until the hold-off ends, because a degrade step sets the hold-off and the
      permit refuses every due while it stands.
    - The standing re-raise (`standingActs`, marked `standing`, review 5795 N2) knows no cause and sets no hold-off, so it
      claims neither: its lines say the renewal did not complete and the reason was not recorded, and that a Renew now starts
      at once unless a hold-off is current.
  - Exit 6's own item (review 5795 N1). `answerActs` raises it on a `kill-failed` answer, before the answer is fed, and it is
    not always a degrade's: `hostFailed` sends a proven generation back to `active`, one ccd already ended to `clearing` for
    another try, and only an unproven one to `degraded`. So the act asks the machine for the step this answer feeds
    (`renewalActs.ts`, the try's generation re-read under the feed's own key, then `generationStep`), and the item carries the
    role's `degraded` sentence only where that step degrades it. Anywhere else it is marked `after` and says where the
    generation goes. The Overlord's words: back at work on its current conversation, the renewal tried again, or not read
    where the re-read fails or the try moved on. Its how lines are to check that it is working. The coordinator has no `killed`
    words, so its exit-6 item is unchanged. The ruling said the direct raise never carries the degraded sentence; it carries it
    in the one case where the step degrades, because the step's own raise then finds this item standing (the same
    `stopped its unit` prefix, still open) and raises none. Leaving the sentence off there would tell the operator that a
    degraded Overlord was not degraded.
  - The first pass after deploy (review 5778 F3, measured). Before this wave the lane's standing check answered
    `no-programme` for every Overlord generation, so a generation already degraded when this wave deploys has no item. On the
    first pass after deploy the standing check finds none and raises one item for it, once (the standing case in the acts
    suite pins it: one item on the Overlord's items programme, none on the next pass, in the standing raise's words, with no
    hold-off standing). So the deploy raises one item per Overlord generation that is already degraded, and none for one that
    is not.

No second mechanism was added, so there is no "legitimately different" note. The readiness lane's item kinds were weighed and
set aside: a new kind needs a CHECK-constraint table rebuild, and the renewal item owner already had the raise, the standing
re-raise and the late-proof settle.

## Pins

| Arm | Where it is pinned |
|---|---|
| A1 feed | `continuity-renewal-acts.test.ts`: a passing refusal goes back to active with its hold-off and owes no renew; a lasting one degrades and raises; a generation moved to another try while `beforeRenew` ran is not fed, and an unreadable re-read is not fed and is logged as the read (review 5778 F4) |
| A2 machine | `sim/renewalDeciderSets.ts` (the exhaustive oracle, its 1152 views by every event in `GEN_EVENTS`, three new rules; mutants G23 to G26); `overlord-renew-refusal.test.ts` (the walk to clearing, no soft due moves the degraded view, Renew now asks no handover); `continuity-renewal-acts.test.ts` (review 5778 F2, on an Overlord generation row: the soft half, past the hold-off a soft due leaves it degraded with no ask and no new item, with a control showing the same soft due drains one at rest; the hard half, the measured cycle under a standing hard cap, one item, no ask) |
| A3 steps | `overlord-lane-port.test.ts` (each step and its `lasting`, the lost write, the class write, the facts refusal); `overlord-restart-deadline.test.ts` (`renewalSetOf`'s `lasting` per refusal); `overlord-renew-refusal.test.ts` (the body's `lost` mark, the words, a write before the first caps evidence reads lasting) |
| A4 item | `continuity-renewal-acts.test.ts` (the item on the Overlord's programme, no label, not a renewal item, the chat rung and the refusal's how lines; the standing raise, also the first pass after deploy, in its own words, with no hold-off standing (review 5795 N2); an Overlord's exit 6 back to active, whose item never says degraded or the chat rung (N1); a passing refusal that degrades an unproven generation, in the role's own lines (N3); the late-proof settle; another role skipped); `overlord-renew-refusal.test.ts` (`RENEWAL_ITEM_HOME` per role); `sim/renewalActSets.ts` (`actsOfStep` raises with the words and marks only a lasting refusal's item `refused`; `answerActs` by the step's next state; `itemWordsOf` for every act, both roles) |

Two guards the first fast run caught, both fixed in the second push. `mail-routes.test.ts`'s code census now admits the step
words through `isBeforeRenewStep`, derived from `BEFORE_RENEW_STEP_WORDS`. The generations lane no longer imports the acts, so
`continuity-generations-lane.test.ts`'s rule that the lane imports nothing that sends holds unchanged.

The census (review 5778, the reviewer's check 7, measured). The census reads only quoted tokens with at least one hyphen
(`'([a-z]+(?:-[a-z]+)+)'`), so `facts` and `designation` were never scanned, before this wave or after it, and no guard
admitted them. `isBeforeRenewStep` answers yes for all four step words, but the census can only ever ask it about
`set-write` and `class-write`. Neither appeared in `server/src/coord` before this wave, so the census now admits exactly
those two words, and a future hyphenated step joins them by being added to the map.

The exhaustive oracle's count (review 5795 N4, ruled). The case asserted `views.length * GEN_EVENTS.length`, which moved when
this wave added two events. Of the two choices the ruling offered, it now asserts the views alone, `views.length` is 1152, which
this wave does not change, and the events are the table's own `GEN_EVENTS`, with no count written anywhere. No literal count
was raised.

The lost-call predicate in `overlordBody.ts` (`res.ran === false || cutShort(res) !== false`, written at the create and at the
route write; the review's whole-branch nit) is left as it is. No exported predicate exists to import in one line, and a local
helper for two sites in one file would be a new name for no reader.

## The mutation table

The machine's four are in its mutation set (`mutation-floors.test.ts`, `generationMachine.ts#generationStep`), all killed. The
rest were run by hand (each applied, the named tests run, the edit reverted, the tree checked clean):

| Id | Mutant | Result | A test that goes red |
|---|---|---|---|
| G23 | the machine's `refused-before-call` edge deleted | killed | the exhaustive oracle |
| G24 | a lasting refusal read as passing | killed | the exhaustive oracle |
| G25 | a passing refusal degrades | killed | the exhaustive oracle |
| G26 | a lasting refusal degrades proven | killed | the exhaustive oracle (and R4's property) |
| M1 | `renew` does not feed the refusal | killed | a passing refusal … is fed keyed to its try |
| M2 | the event always reads passing | killed | a lasting refusal degrades once and unproven |
| M3 | no binding reads passing | killed | no live binding … answers why, lasting |
| M4 | an unmeasured read lasts | killed | an unreadable row answers why, passing |
| M5 | a set write always lasts | killed | a failed writeSet answers its refusal at the set-write step |
| M6 | a failed account read throws again | killed | an account read that fails answers a passing refusal at the facts step |
| M7 | the body never marks a lost call | killed | a call that did not run, or was cut short, is marked lost |
| M8 | `degradeWhy` drops the refusal's words | killed | a lasting refusal … raises one item on the Overlord's items programme |
| M9 | the Overlord's item carries the `renewal` label | killed | the Overlord's goes on its items programme without the renewal label |
| M10 | the Overlord's item has no programme | killed | the same |
| M11 | the standing check reads only a coordinator's programme | killed | the lane's standing check reads the Overlord's items programme |
| M12 | the settle skips every role but a coordinator | killed | a late proof settles the Overlord's item |
| M13 | a lost write lasts | killed | a route write lasts unless its call was lost |
| M14 | degraded drains on a soft due (review 5778 F2, the soft half) | killed | the soft half, at pass 20, the first pass past the hold-off |
| M15 | degraded never drains on a hard due (F2, the hard half) | killed | the hard half (no cycle at all) |
| M16 | `feedEvent` drops `g.attempts !== tryN` (F4) | killed | a generation that moved to another try while `beforeRenew` ran is not fed (the acts suite alone now kills it) |
| M17 | the item ignores the refusal's how lines (F3) | killed | a lasting refusal … raises one item … |
| M18 | every item reads the refusal's how lines (F3) | killed | the standing check … in words true of any cause |
| M19 | the item drops the role's chat-rung sentence (F3) | killed | both of the above |
| S8 | `actsOfStep` never marks a lasting refusal's item (F3) | killed | the feed set in `mutation-floors.test.ts` (`sim/renewalActSets.ts`) |
| S9 | `actsOfStep` marks every item a refusal (F3) | killed | the same |
| S10 | `actsOfStep` marks every refusal, a passing one too (review 5795 N3) | killed | the same; and by hand, the acts suite's passing-refusal case (N3) |
| S11 | the degraded sentence put back on exit 6's own item (N1) | killed | the same; and by hand, the acts suite's Overlord exit-6 case (N1) |
| S12 | exit 6's item always a degrade's, whatever the step (N1) | killed | the same |
| S13 | the standing raise unmarked, so it reads the degrade step's lines (N2) | killed | the same; and by hand, the acts suite's standing case and the two lost-raise controls |

Twenty-nine of twenty-nine killed. Mutant A5 (exit 6 raises no item) keeps its meaning; its text follows `answerActs`' new
first line. M14 needs a word: a soft due is kept out of `degraded` twice, by the feed's filter
(`renewalFeed.ts`, `f.state === 'degraded' && f.due.cls === 'hard'`) and by the machine. Each guard's own mutant is already in
the floors and killed there, the feed's as `F4 a soft due from degraded` and the machine's as G6. One alone leaves the acts
suite green, because the other guard still holds, so M14 is the joint mutant (both removed), which the soft half kills. The soft
half walks the hold-off pass by pass, because the observed clock caps one big step: a single advance of `HOLD_OFF_MS` left the
hold-off standing on the observed clock, the permit refused every due, and the first version of the case stayed green under
the joint mutant. It now asserts that the observed clock is past the hold-off and that the last pass waited on nothing.

## Spec rows

Table 3.3.11a, the `clearing` row, gains one sentence: a renew try refused before its call is an answer to that try; a lasting
refusal degrades the generation, unproven, where only a hard trigger or a late proof moves it (so a standing hard row
re-attempts once per hold-off, with one item); a passing one is a failure before the first half, as a ccd refusal is. H13's
text does not change. The coordinator folds the spec edit (and, by its fold note, the lasting-refusal exception in the
§3.3.11 receipt bullet and the `proven` bullet).

## Known limits

- If the item's raise is lost (a crash between the degrade and the raise), the lane's standing check raises it again on a later
  pass, but with the standing raise's words (the renewal did not complete, and the reason was not recorded): the refusal's
  words live only in the degrade's event.
- Exit 6's item reads where the generation goes from the machine's step on the generation as re-read just before the answer is
  fed. If something moves the generation between that read and the feed, the feed sees it moved on and steps nothing, and the
  item's words describe a step that did not happen. Both reads are in one act, a few store reads apart.
- `lasting` is a classification of today's refusals. The passing ones (a designation read that keeps answering unmeasured, a
  `facts` refusal, a route write whose call was lost) send a proven generation back to `active` with a hold-off, raise no
  item, and ask for a handover again after every hold-off, so the burst remains for those causes (with a log line each try).
  Part B's log lines decide whether the live cause is one of them; if it is, a follow-up wave takes it.
- A lasting refusal beside a standing hard trigger re-attempts once per hold-off (review 5778 F1, ruled wanted): about every
  ten minutes the drain holds the Overlord's deliveries for a pass and the route writes run again, until the operator fixes
  the data or the trigger clears. One item stands throughout, and no handover is asked.
- A write before the first caps evidence (no ccd verbs read yet) reads as lasting, because `ccdCan` refuses an unmeasured
  capability: right after a restart, before the agent's caps arrive, a renewal try can degrade the Overlord once and raise an
  item for a cause that heals itself. The next hard trigger after the hold-off, a Renew now or a late proof moves it.
- The split is read only in `clearing`, where `renew` runs. A renewal that began from `degraded` (Renew now) is unproven, so a
  refusal of either kind returns it to `degraded`. No new item is raised while the first stay's item is open:
  `renewalItemStanding` counts any open item with the generation's prefix as standing for a later stay, so the open item keeps
  the first refusal's step and detail, and a later cause's words (say `set-write`, then `designation`) reach only the act's log
  line (review 5778 F7 (b)).

## D-numbers

D-9561 (the refusal is fed and split by the machine), D-9562 (the Overlord's item home) and D-9563 (each step's `lasting`, the
facts read as a refusal, the body's lost mark, the log line). None other was used.
