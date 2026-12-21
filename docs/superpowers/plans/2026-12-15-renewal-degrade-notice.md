# A degraded renewal is told to the session; the operator is asked only when renewals keep degrading

## Goal

Stop single degraded renewals from landing on the operator's Waiting-on-you list. A degrade is server machinery: the session
whose renewal degraded is told, and the server log records it. The operator gets one item only when a session's renewals
keep degrading, and the server closes that item once a later renewal of the session is healthy.

## What was measured

- On one fleet, 35 of 207 operator items in a week were "Renewal of <session> (generation N) degraded: …" items. Each said
  nothing else was needed from the operator ("Nothing else is needed while it works: its next hard trigger renews it
  again").
- One generation's item was raised three times. A degraded generation renews again on its hard trigger after the 10-minute
  hold-off, and each new stay in `degraded` raised a new item once the earlier one was answered (`renewalItemStanding`'s
  per-stay rule, wave 352). The item was also raised per generation, so a run of failing renewals raised one item per
  generation.
- The degraded item was settled only by a late proof of the same generation. A later healthy renewal (a fresh conversation
  that read its card and passed its probe round) left the earlier generations' items open.

## The change

1. **A record of each degraded stay** (`continuity_degrade_stays`, migration 182; writer `continuityStore.ts`). One row per
   stay of a generation in `degraded`: `noteDegradeStay` writes it, and `stepGeneration` clears the session's rows in the
   same transaction as a live step that proves a conversation (`provesConversation`: a passed probe round or a late proof).
2. **One notice per (session, generation)** (`renewalActs.ts#noticeDegrade`). Every degrade is noted. The first stay of a
   generation claims the notice, and the claim is written before the notice is sent, the way a renew call is claimed. The
   notice is one system mail to the session (the channel the handover ask uses) and one server log line. The mail names the
   generation and the reason, and asks the session to read its card and answer its probes, which proves the conversation
   late and ends the degrade. A retry, a standing re-plan or a restart sends no second notice.
3. **The operator's item waits for a run** (`renewalFeed.ts`, L1). `degradeStreakOf` counts the session's uncleared stays.
   `degradeItemOwed` asks for the role's `raiseAfter`: `DEGRADE_ITEM_AFTER` = 3 for a coordinator, and 1 for the Overlord,
   whose degrade puts it on the chat rung and whose refusal remedies are the operator's. Three is chosen because one degrade is
   usually a fresh conversation that was slow to read its card. Each degrade sets the 10-minute hold-off, so three in a row
   means the renewal failed again on at least two later tries, with no conversation proven in between.
4. **One item per run** (`degradeItemStands`). A degrade item of the session stands if it is open or checking (any
   generation), or if it was raised or closed since the run began. A session therefore has at most one open item. An item
   the operator dismissed is not raised again until a proof ends the run.
5. **Closed by the server when a later renewal is healthy**. A passed probe round now carries `settle-item` in the machine,
   as the late proof does. The settle act settles every open plain degrade item of the session, of every generation
   (`degradedItemsToSettle`). It leaves exit 6's own item and a degrade after exit 6, as before.
6. **Kept as before**: exit 6's own item and a degrade after exit 6 (`about: 'kill-failed'`) are still raised at once under
   the per-stay rule, because the unit stopped. The degraded item's tick still moves the session's binding (D-9495).

The lane's standing re-plan (`generationsLane.ts#itemStandingOf`) asks `degradedItemStanding` (L1). A stay that is not yet
noted is owed its act, so a notice lost to a failed write is retried. After that, the item is planned only when the run owes
it, there is a programme to raise it on, and no item stands.

## Tests

- `continuity-renewal-acts.test.ts`, three new cases on a real store and the live lane. One degrade mails the session
  once, logs it, and raises no item. The same generation degrading again is not told twice. The third degrade in a row
  raises one item, and a fourth raises none. A later renewal that passes its probes settles the item and clears the run.
  The fixture seeds two earlier stays, so the existing cases still read the operator's item. Cases (d) and (d2) of wave 352
  now pin one item per run.
- `sim/renewalActSets.ts`: `degradeStreakCases` (L1), with mutant set `renewalFeed.ts#degradeItemOwed` (15 mutants, every
  one killed). The raise act's set gains RS1 to RS6 (no streak, a second item for one run, a notice on every stay, no
  notice, a plain degrade raised at once, a stay never noted). The settle act's set gains D6 (only its own generation
  settled) and M3 (the quiet settle logs). The machine's set gains G29b (a passed round settles nothing). Each test goes red
  when the guard it covers is removed: `mutation-floors.test.ts` measures every mutant as killed.
- Migration guards: `coord-db`, `migration-slots`, `writers-map`, and the four rewind tests (`limit-samples-store`,
  `run-close-switch`, `overlord-autostart-store`, `overlord-consent-store`).

## Deviations found

- **D-9771** (`renewal-degrade-notice`): a degraded renewal is told to the session once per generation, and to the server
  log, instead of raising an operator item. The operator's item waits until the session has three stays in `degraded` in a
  row with no proven conversation between (one for the Overlord). A session has at most one such item per run, and the
  server settles it when a later renewal of the session proves its conversation. Spec §3.3.11's "`degraded`: one operator
  item" now reads "the session is told once, and the operator is asked once its renewals keep degrading". Residuals: a crash
  between the note and the mail loses that generation's notice, though the run still counts the stay. The run is per
  session id, so a workspace recreated under a reused id with uncleared rows starts nearer the threshold until its first
  proof. The item is looked up on the coordinator's current claimed programme, so an item on a programme it no longer
  claims is neither seen as standing nor settled.
