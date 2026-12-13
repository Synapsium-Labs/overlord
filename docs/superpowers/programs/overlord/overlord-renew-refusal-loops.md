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
  - Exit 6's own item (review 5795 N1), as wave 361 built it. Wave 363 replaced this design (see the Wave 363 section, which
    describes the code as it is now): the item is raised after the answer is fed, a degrade raises only the degrade's item,
    and the Overlord's `killed` words changed. In wave 361, `answerActs` raised the item on a `kill-failed` answer, before the
    answer was fed. It was not always a degrade's: `hostFailed` sends a proven generation back to `active`, one ccd already
    ended to `clearing` for another try, and only an unproven one to `degraded`. So the act asked the machine for the step this
    answer would feed (`nextOnAnswer`, since removed), and the item carried the role's `degraded` sentence only where that step
    degraded it. Anywhere else it was marked `after` and said where the generation went. The Overlord's words then were: back
    at work on its current conversation, the renewal tried again, or not read. The coordinator had no `killed` words, so its
    exit-6 item did not change. Where the step degraded, the step's own raise found this item standing (both were spelled
    `stopped its unit` then) and raised none; review 5813 R3-1 then found that the lane's standing check missed that spelling
    and raised a second item.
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
this wave does not change, and the events are `GEN_EVENTS`, with no count written anywhere. No literal count was raised.
`GEN_EVENTS` is kept by hand; since wave 363 the case checks that it holds an event of every `GenEvent` kind (below, R3-7).

The lost-call predicate in `overlordBody.ts` (`res.ran === false || cutShort(res) !== false`, written at the create and at the
route write; the review's whole-branch nit) is left as it is. No exported predicate exists to import in one line, and a local
helper for two sites in one file would be a new name for no reader.

## The mutation table

The machine's four (G23 to G26) are in its mutation set (`mutation-floors.test.ts`, `generationMachine.ts#generationStep`), and
S8 to S13 are in the feed's answer set (`sim/renewalActSets.ts`, `renewalFeed.ts#renewAnswerEvent`), all killed there. M1 to
M19 were run by hand (each applied, the named tests run, the edit reverted, the tree checked clean). The S12 row is
superseded: wave 363 rewrote S12 (see "The mutation table, wave 363" below).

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
| M18 | every item reads the refusal's how lines (F3) | killed | the standing check … in the standing raise's own words: the reason was not recorded |
| M19 | the item drops the role's chat-rung sentence (F3) | killed | both of the above |
| S8 | `actsOfStep` never marks a lasting refusal's item (F3) | killed | the feed set in `mutation-floors.test.ts` (`sim/renewalActSets.ts`) |
| S9 | `actsOfStep` marks every item a refusal (F3) | killed | the same |
| S10 | `actsOfStep` marks every refusal, a passing one too (review 5795 N3) | killed | the same; and by hand, the acts suite's passing-refusal case (N3) |
| S11 | the degraded sentence put back on exit 6's own item (N1) | killed | the same; and by hand, the acts suite's Overlord exit-6 case (N1) |
| S12 | exit 6's item always a degrade's, whatever the step (N1). Superseded in wave 363: S12 is now `case 'degraded': return 'unread';` in `afterStepOf` | killed | the same |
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
- (Closed by wave 363, R3-3.) Exit 6's item read where the generation goes from the machine's step on the generation as re-read
  just before the answer was fed, so a feed that stepped nothing left the item describing a step that did not happen.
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
  line (review 5778 F7 (b)). Since wave 363 (review 5833 F1) one later cause is the exception: a degrade after exit 6 looks for
  its own tailed head, so it raises its own item beside an open plain one. Every other later cause is still held back.

## D-numbers

D-9561 (the refusal is fed and split by the machine), D-9562 (the Overlord's item home) and D-9563 (each step's `lasting`, the
facts read as a refusal, the body's lost mark, the log line). None other was used.

## Wave 363 (run 5821): review 5813's carries

Ticket `overlord-renew-refusal-carries`, the coordinator's call 5137. Review 5813 (round 3 of wave 361) read #4776 at
04ac0001 and left R3-1 to R3-9 open. This section is each finding, its fix or why not, its pins, and what stays open.

### R3-1 and R3-2: one item per degrade, matched per kind (the first deviation below)

The fault, measured. Two kinds of item shared one title prefix. Exit 6's own item (`Renewal of <id> (generation n) stopped its
unit`) was raised both where the generation did not degrade and where exit 6 degraded an unproven one, and every degrade that
followed exit 6 (`about: 'kill-failed'`, such as a clearing deadline after an exit-6 retry) was spelled the same way. So:

- R3-1. The lane's standing check (`generationsLane.ts#itemStandingOf`) asks for the `degraded` prefix only, so a degrade spelled
  `stopped its unit` was never found, and one pass later the standing raise added a second item whose how lines said the
  reason was not recorded. This hit the coordinator too, and predates #4776.
- R3-2. A degrade after an exit-6 retry looked for the `stopped its unit` prefix, found the retry's own open item (which did
  not degrade) and raised nothing, so the degrade's reason and the chat-rung sentence reached no item.

The keying. An item has one of two kinds (`renewalFeed.ts#RenewalItemKind`, read from the act by `renewalItemKindOf`):

| Kind | Raised for | Title head (`renewalItemHead`) | Found by (`renewalItemPrefix`) |
|---|---|---|---|
| `degrade` | every step into `degraded` (`actsOfStep`), and the standing re-raise | `… degraded`, or `… degraded with its unit stopped` when the degrade followed exit 6 | the lane's standing check: `… degraded`; the act's own raise: its head (fix round 1, F1) |
| `unit` | exit 6 where the fed step did not degrade (the act's `after` is set) | `… stopped its unit` | `… stopped its unit` |

Why it holds:

- Neither prefix starts the other (`degraded` and `stopped its unit` differ at their first word after the generation), so a
  lookup of one kind never returns the other. That is R3-2: a degrade is never held back by exit 6's own item.
- Every degrade's title starts with the `degraded` prefix, the tail included, so the standing check, the step's raise and the
  standing re-raise all find the one degrade item of the stay. That is R3-1, and it needed no change to the lane's check.
- The brief's direction was to make the standing check also count an open `stopped its unit` item. That would also count exit
  6's own item where the generation did not degrade, which R3-2 forbids, so the degrade after exit 6 moved under the
  `degraded` head instead.
- A late proof leaves every exit-6 item it can recognise open: `itemsToSettle` skips a title with the tail
  (`UNIT_STOPPED_TAIL`), as it skips exit 6's own item. A proof says the conversation works, not that its pane runs supervised.
  Two paths lose the tail, so a late proof settles their item (fix round 1, F3 and F4; see Known limits).
- `renewalItemGenerationOf` reads both heads, so the coordinator's binding move on a tick (D-9495) is unchanged.
- The act's own raise looks for the item's head, and the memo key in `raiseDegraded` is that head (fix round 1, F1). So a
  degrade after exit 6 is held back only by an earlier stay's item with the same tailed head, and this process raises at most
  one item of each head per stay. The memo key is belt-and-braces, not a guard (review 5843 E). The store check after it
  finds any item raised in the stay, this process's own included, so the memo skips only raises that the check would skip
  too. Within one stay, a degrade's item is raised at the step into `degraded`, before any standing raise of that stay.
  No mutant pins the key's head, as the coordinator ruled.

The degrade's item now carries exit 6's words itself: `degradeWhy` names exit 6 for a `host-failed` step that follows it
(`ccd could not end its conversation`), where it used to say `host-failed in clearing`. Its stands sentence is exit 6's
followed by the role's degraded sentence, as before.

What changed for the coordinator. The finding names both of these: a coordinator's exit 6 that degrades an unproven generation
now raises one item, titled `… degraded with its unit stopped: ccd could not end its conversation` (it was `… stopped its
unit: …`, plus the second standing item). Its exit 6 that goes back to active is unchanged, title and words. Wave 357's fix F
and fix H cases pass unedited.

### R3-3: exit 6's item is raised after the feed (the second deviation below)

I chose the first option: raise after the feed and read its outcome. `renew` now feeds the answer first, and `feedEvent`
returns the state its step wrote (`{ kind: 'fed', next }`), the state a generation that moved on now holds
(`{ kind: 'moved', now }`, fix round 1, F5), or why it wrote none (unread, no step, refused). Exit 6's item is built from that
(`answerActs(answer, fed)`, with `fed` an `AnswerFed`):

- `degraded` raises nothing more, because the step raised the degrade's item.
- `active` and `clearing` name where it went.
- A generation that moved on and is now `degraded` says it had already degraded when ccd answered (F5).
- Anything else reads "Where its renewal goes next is not known."

The predicted step, `nextOnAnswer`, is gone, so R3-9 (its null) no longer applies: no code is left to change or keep.

### R3-4: the missing guard

The acts suite now holds the case the reviewer asked for, for both roles: an unproven generation, exit 6 degrades it, exactly
one item carries the degraded words and exit 6's, and three later passes plan no raise. The reviewer's mutant ("always return
`active`", now HM1 below) is killed by it.

### R3-5 to R3-8: the nits

- R3-5. The feed's outcome is read by `killAfterOf`, a switch over every `AnswerFed` kind, and a written step's state by
  `afterStepOf`, a switch over every `GenerationState`. Each has a `never` default, as `sessionStandsWords` does.
- R3-6 and R3-2's words. The Overlord's `killed.after` now says only what the server measured when the item is raised:
  - `active`: "The server stepped the Overlord back to active on its current conversation; whether it works is not
    measured." The how line still asks the operator to check.
  - `retry`: "Its renewal goes on to another try; how that try ends is not known yet." Fix round 1 (F6) dropped the promise
    of a separate item: an item already open, or no programme, can stand in for it.
  - `degraded` (fix round 1, F5): "Its renewal had already degraded when ccd answered, so this answer stepped nothing."
    Review 5843 D changed the last word from "changed nothing", which read as if exit 6 had done nothing (ccd did stop the
    unit and write the marker).
  - `unread`: "Where its renewal goes next is not known."

  The coordinator has no `killed` words, so its items read as before.
- R3-7. The M18 row and the standing case's title now say the standing raise's own words. The mutation-table preamble names
  S8 to S13 as the floors' own. `GEN_EVENTS` is kept by hand, and a `Record` over `GenEvent`'s kinds (`GEN_EVENT_KINDS`,
  `sim/renewalDeciderSets.ts`) makes a new kind a compile error until it is listed; the exhaustive case checks that the list
  holds an event of each kind. A kind's missing field value is not checked.
- R3-8. The N3 case now drives the operator's Renew now (a live request, as the door writes it) with readings that fire no row,
  so it runs what its title and the note say. HM5 below shows the request alone walks it.
- R3-9. No change, as ruled; the function it named is gone (R3-3).

### Pins

| Finding | Where it is pinned |
|---|---|
| R3-1, R3-4 | `continuity-renewal-acts.test.ts`, wave 363: exit 6 degrades an unproven generation, one item, no raise planned on three later passes (Overlord and coordinator) |
| R3-2 | the same file: an Overlord's exit 6 on a retry raises its own item, then the clearing deadline's degrade raises the degrade's item beside it, with the reason, exit 6's words and the chat rung |
| R3-3 | the same file: the store refuses the step, and exit 6's item says where the renewal goes is not known |
| R3-6 | the N1 case's words; `sim/renewalActSets.ts`'s words case |
| keying, settle, reasons | `sim/renewalActSets.ts`: title by kind, neither prefix starts the other, both heads read back their generation; a degrade after exit 6 stands for the degrade prefix; `itemsToSettle` and the settle act leave it open; `answerActs` by every state and every `AnswerFed` arm (fix round 1); `degradeWhy` names exit 6 |
| R3-7 | `sim/renewalDeciderSets.ts`'s exhaustive case (`GEN_EVENT_KINDS`) |
| R3-8 | the N3 case |

### The mutation table, wave 363

In the floors (`sim/renewalActSets.ts`, the answer set), all killed: S12 (rewritten for the new arm: exit 6 raises its own item
beside the degrade's), S14 (a degrade after exit 6 spelled as exit 6's own item), S15 (exit 6's own item read as a degrade),
S16 (a late proof settles a degrade after exit 6), S17 (the degrade after exit 6 does not name it), S18 (an unfed exit 6 read
as back to active).

By hand on the acts suite, measured at d74bd7ab before fix round 1 (each applied with the file tools, the suite run, the edit
reverted, the tree checked clean). Their ids are `HM`, so they do not collide with the sim sets' `H1` to `H3`:

| Id | Mutant | Result | Tests that go red |
|---|---|---|---|
| HM1 (superseded) | exit 6's item always reads `active`: in `renew`, `answerActs(answer, fed.kind === 'fed' ? fed.next : null)` became `answerActs(answer, 'active')` (R3-4) | killed | R3-1 and R3-4 (both roles), R3-2, R3-3 |
| HM2 | a degrade after exit 6 spelled as exit 6's own item (S14's edit, in the source; R3-1) | killed | R3-1 and R3-4 (both roles, at pass 0: the second raise is planned), R3-2 |
| HM3 (superseded) | the raise matches any item of the generation, whatever its kind (the exact edit as review 5833 re-ran it): in `raiseDegraded`, `const prefix = renewalItemPrefix(t.sessionId, t.n, kind);` became ``const prefix = `Renewal of ${t.sessionId} (generation ${t.n}) `;`` (R3-2) | killed | R3-2 |
| HM4 (superseded) | an unfed exit 6 read as back to active (S18's edit as it was then, `case null: return 'active';`, in the source; R3-3) | killed | R3-3 |
| HM5 | the Renew now request not read (`renewNowStands(false, …)`; R3-8) | killed | N3 |

Fix round 1 moved the lines HM1, HM3 and HM4 edit (F1, F5), so those three rows are superseded (review 5843 F): their
edits name lines that no longer exist at the tip and cannot be re-applied from the tree. The floors carry their successors:
S18 on `unfed`, S19 and RA3 (below).

### Spec rows

Table 3.3.11a, the `degraded` row, changes in two places (the coordinator folds the edit):

- "Exit 6 (ccd could not end the conversation and stopped the unit) of a generation that is not proven raises a second item
  beside it, from the renew answer's own act, since that one asks for a different act" becomes (fix round 1, F2; reworded
  after review 5843 A and D so that it is true in every arm):

  > Exit 6 is reported on the programme the role's item home names. When the step it feeds degrades the generation, the
  > degrade's item reports it: that item carries exit 6's words and its title says the unit stopped (`… degraded with its
  > unit stopped`). It is raised unless an earlier stay's item with that same title head stands for it. An earlier stay's
  > plain degrade item, or exit 6's own item, never stands in for it. If that raise is lost (a crash or a throwing raise),
  > the lane's standing raise reports the degrade later, without exit 6's words; while an earlier stay's degrade item is
  > open, nothing reports it. When the step does not degrade the generation, exit 6 raises its own item, unless an item of its
  > own kind already stands for the generation's stay. That item says where the generation went: back to active,
  > on to another try (when an earlier try already ended the conversation, proven or not), already degraded when ccd
  > answered, or not known (no step was written). It never stands for a degrade, and a degrade is never held back by it. A
  > role with no item home, or a coordinator whose programme cannot be read, reports exit 6 only in a log line.

- "An item the operator ticked, answered or dismissed, and exit 6's item, are left as they are" gains (F4, narrowed): and a
  degrade whose last answered try was exit 6.

### Known limits

- An item raised before this wave deploys keeps its old title. A degrade after exit 6 that is still open under the old
  `stopped its unit` head reads as exit 6's own item: the standing check does not find it, so the first pass after deploy
  raises one standing item for that generation (the reason not recorded), once. An open exit-6 item of the old spelling still
  holds back a later exit 6 of its own kind, which is what it is.
- A late proof still leaves a degrade after exit 6 open, by design: one tap closes it.
- Exit 6 is not reported in three arms (fix round 1, F3; review 5843 A names all three). Making the lane's standing check
  aware of the tail would close the first two; the coordinator records that as a later wave.
  1. A lost raise with no earlier item. A crash or a throwing raise between the step and the raise loses the degrade-after-exit-6
     item. The lane's standing raise then raises a degrade item, but it cannot know the cause: its title has no tail, its words
     carry none of exit 6's (they say the reason was not recorded), and a late proof settles it. This is not a regression: the
     base settled it too.
  2. A lost raise while an earlier stay's plain degrade item is open. The lane's standing check asks the plain `degraded`
     prefix, finds that open item and plans nothing, so no item ever says the unit stopped. It needs a crash or a throwing
     raise, so it is rare.
  3. A role with no item home (`RENEWAL_ITEM_HOME` is null), or a coordinator whose programme cannot be read. Exit 6 reaches
     only the act's log line, and that line is printed once per generation: the `none:<genId>` memo is keyed by the
     generation alone, so after a first degrade's line, exit 6's own line is suppressed.
- "A degrade that followed exit 6" means a degrade whose last answered try was exit 6 (fix round 1, F4). The lane's `about`
  is the newest answered try's answer. So exit 6 on try 2 and a different answer on try 3 gives a degrade with no tail, which
  a late proof settles. Exit 6 followed by a claim that is never answered keeps the tail.
- Two degrade items can be open for one generation (fix round 1, F1): an earlier stay's plain one, and the later stay's degrade
  after exit 6. A late proof settles the first and leaves the second; each is one tap.
- The rest of wave 361's limits stand, less its second bullet, which R3-3 closed. Its last bullet (no new item while the first
  stay's item is open) now holds for every later cause but a degrade after exit 6 (review 5843 C).

### Fix round 1 (review 5833)

- F1, the blocking regression, fixed. At d74bd7ab, a generation degraded with an earlier stay's degrade item still open (the
  standing raise's, or a refusal's), then drained by a hard trigger or a Renew now. Its try answered exit 6, and it degraded
  again. The step's raise found the earlier item under the `degraded` prefix and raised nothing, and `answerActs` raised
  nothing either, so no item said the unit stopped. The base had always raised exit 6's own item there. The fix is the second
  direction the ruling allowed, kept in L1. The act's raise now looks for the item's own head (`renewalItemHead`), so a
  degrade after exit 6 is held back only by an item with its own tailed head. The lane's standing check is unchanged,
  and finds both items under the `degraded` head. I chose this over teaching `answerActs` whether the degrade raise happened:
  that would carry an act's outcome back into L1 and need a fifth `after` word for a generation that did degrade.
- F2 and F4. The two spec sentences above are rewritten, so they are true in every arm.
- F3 and F4. They are in Known limits.
- F5, fixed with F1. `moved` keeps the state the generation now holds (`AnswerFed`). A generation the clearing deadline
  degraded while exit 6's call was in flight now says "Its renewal had already degraded when ccd answered", not "not known".
  The three other ways of not feeding (unread, no step, refused) are one `unfed` arm, because the item reads all three the same.
- F6. The retry words no longer promise a separate item.
- F7. The wave-361 N1 bullet is in the past tense and names the code it describes as removed.
- F8. The N1 case's title says what its body asserts.
- F9. HM3's exact edit is recorded, and the hand mutants are renamed `HM1` to `HM5`.

Pins, fix round 1. In `continuity-renewal-acts.test.ts`:

- "review 5833 F1" (both roles): the reviewer's scenario. A quiet pass takes the standing raise, then a hard-cap try answers
  exit 6. The case expects two items, the second titled `… degraded with its unit stopped: ccd could not end its
  conversation`, and no third over three passes. Measured red at d74bd7ab (scratch worktree, `raised: 0`) and green after.
- "review 5833 F5": the deadline degrades the generation inside the call. The case expects one `stopped its unit` item that
  says it had already degraded. Red at d74bd7ab on its words.

The R3-2 case now also asserts that the retry words promise no separate item. In `sim/renewalActSets.ts`, the answer cases
run `answerActs` over every `AnswerFed` arm, and the raise act gains two cases: an earlier stay's plain item does not hold
back a degrade after exit 6, and an earlier item with the tail does (control).

Mutants, fix round 1, in the floors, all killed:

- RA3 (named R3 until review 5843 I): the act's raise looks for the kind's prefix again, so a plain degrade item holds back
  a degrade after exit 6 (F1). It is in the raise act set.
- S19: a generation the deadline degraded is read as not known (F5).
- S12: its line now sits in `afterStepOf`.
- S18: it now edits the `unfed` arm.

### Fix round after review 5843

Review 5843 read the tip at 4dcf168e and found no defect in the code. This round changes words, comments, this note and one
assertion, and no behaviour:

- A (blocking). "Exit 6 is always reported" was false in three arms. The proposed table sentence (Spec rows above) and the
  comment on `answerActs` now say where it is reported and name the arms where it is not. Known limits names all three. The
  ruling keeps the lane's standing check as it is; making it tail-aware is a later wave.
- B. The coordinator folds the note's sentences into the spec on the ledger pull request. This round does not edit the spec.
- C. Wave 361's limit (no new item while the first stay's item is open) now says a degrade after exit 6 is the exception,
  where it stands and in this wave's Known limits.
- D. The `degraded` words say "stepped nothing", not "changed nothing". The table sentence says which head holds a degrade
  after exit 6 back (its own tailed head, never exit 6's own item), and that exit 6's own item is raised unless one of its kind
  already stands for the stay.
- E. The memo key is belt-and-braces (Why it holds, above). No mutant is added.
- F. Wave 361's S12 row and the HM1, HM3 and HM4 rows are marked superseded.
- G. The comments in `renewalFeed.ts` on `KillAfter`, `RenewalItemKind`, the item words and `itemWordsOf` no longer say exit
  6's own item is raised only where the generation did not degrade. The comment on `renewalItemStanding` says one open item
  per generation and prefix. The comment in `raiseDegraded` and two lines of this note name the tailed head.
- H. The F5 case asserts one row. Its raw step writes the degrade without the deadline's own acts, so the real mid-call path
  (a plain deadline item beside exit 6's) is still not driven; the R3-2 case covers a degrade with its item after exit 6.
- I. The raise act set's `R3` is renamed `RA3`, because the order set already holds an `R3`. The R1 and R2 ids of the two
  sets still collide; this round renames only the one the ruling named.

### D-numbers, wave 363

Two of the three numbers issued to this wave were used: the first for the item kinds (matched per kind, a degrade after exit 6
under the degraded head, the settle and its reason), the second for exit 6's item raised after the feed, from what the feed
wrote. The third was not used. The numbers themselves are in the wave-done mail, not here: they are above this tree's ledger
high-water until the coordinator's ledger pull request defines them, and the deviation-refs guard refuses a tracked file that
names one before then.
