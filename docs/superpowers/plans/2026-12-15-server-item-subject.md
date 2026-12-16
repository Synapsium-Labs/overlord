# A server notice is one item per subject, quiet for a day after it closes

## Goal

Stop the server raising a fresh operator item each time a machinery notice repeats. A notice the server raises names its
subject (an account hold, the start lane's stop); while an item for that subject is open the subject keeps it, and after it
closes the subject stays quiet for a cool-down, so recurrences inside the window come to at most one item.

## What was measured (one fleet, the week to 2026-12-15)

- Of 207 operator items in the week, 61 were raised by the server itself. None of them needed a fresh item each time.
- About 20 were the Overlord's account-hold item (`overlord_readiness_items`, kind `hold`, cause `launch-profile-unmet`),
  raised again for the same account on later passes. The readiness lane keeps one open record per (kind, key), but once the
  record closes (the operator dismissed the item while the hold stood, or the lane settled it when the hold cleared and a later
  failing start held the account again), the next pass raises a new item at once.
- "The Overlord's start lane stopped: three failed starts in 24 hours" was raised four times in a few days. The lane keeps one
  item per stored stop (`overlord_autostart.failedItemId`), but every lift (the lane's own go-live, Try again, Retire, the
  switch off) settles it, and the next stop raises a new one, while its cause was already known.
- The renewal-degraded item repeats too; a separate change handles it and this one does not touch its raiser.

## The change

1. **The rule, once** (`shared/ledgers.ts#subjectRaiseOf`, beside `nextItemState`): over a subject's open item and its newest
   close, `keep` the open item; inside `ITEM_SUBJECT_COOLDOWN_MS` (24 hours, the start lane's own window) after the newest close,
   `cooling`; otherwise `raise`. Pure.
2. **The store asks it before its one insert** (`ledgersStore.ts#raiseSubjectItemInTx`, inside the caller's transaction): it
   reads the subject's open item and newest close, asks the rule, and only a `raise` reaches `raiseItemInTx`, which writes the
   subject with the row. It answers `raised`, `kept` (with the open item's id) or `cooling` (with when it ends). `raiseItem`,
   `raiseItemCheckedInTx` and `raiseItemWithMail` refuse an input that carries a subject, so no raise writes one past the rule.
3. **Migration 181**: `operator_items.subject TEXT` (NULL for every other item and every older row) and a partial index on it.
   Additive; an older build opening the file reads as-is.
4. **The two measured raisers move onto it.** The readiness lane's items (`overlordReadinessStore.ts#raiseReadinessItem`) name
   `overlord-readiness:<kind>:<key>`, so each held account, each strand cause and the count are their own subjects; a `cooling`
   answer writes no record and the next pass asks again. The start lane's stop item names `overlord-autostart:stopped`, one
   subject for every stop; a `cooling` answer leaves `failedItemId` empty (the port answers null) and a later pass asks again.
5. **Closing stays where it was.** The server already closes both items itself when their condition clears: the readiness lane
   settles a hold item when the hold clears (`settleReadinessItem`, `closedBy: 'lane'`), and the start lane settles its item when
   the stop is lifted, by its own go-live included (`AUTOSTART_FAILED_ITEM_SETTLED`). Both go through `settleItemCheckedInTx`.
   That close, or the operator's, starts the cool-down.
6. **No coordinator mail.** Both notices are on the Overlord's own programme, which has no coordinator, so there is no owner to
   mail; nothing is added.

The other server raisers keep their own one-item rules (`driftPass`, the build capture lane, the invariant findings, the disk
lane stall, the temp-root cleanup stop, the flows gate, the stranded-binding item, the Linear lanes); each can name a subject
through the same entry when its repeats are measured.

## Tests

- `item-subject.test.ts`: the rule's table (open kept, a close an hour ago cools, the window's edge), the store entry (raised
  once with its subject, kept while open, cooling after a settle and after a dismiss, raised once the window passes, another
  subject apart, a subject-less item never counted, the plain entries and `CoordStore`'s delegate refusing a subject), and the
  migration (one entry, the nullable column and the index only).
- `overlord-readiness-lane.test.ts`: dismiss then recur raises nothing inside the window and one item after it; a held account
  settled when the hold clears and held again inside the window raises none, after it one; another account raises while the
  first cools.
- `overlord-autostart-item.test.ts`: a stop stored again inside the window after the go-live settled its item raises none and
  leaves the column empty; the first pass after the window raises one; a dismissed item while the stop stands is not raised again.
- Measured red without the change: with the cool-down branch removed from the rule, 9 cases red across the three files; with
  the store ignoring `cooling`, 7; with the subject not written, 8; with the plain entries accepting a subject, 2.
- The migration rewinds in `coord-db`, `overlord-autostart-store`, `overlord-consent-store`, `run-close-switch` and
  `limit-samples-store` undo the new entry; the raise census (`server-item-class.test.ts`) counts the new entry.

## Deviations found

- **D-9770** (`server-item-subject`): a server item names its subject, and one rule decides its raise: one open item per
  subject, and none for 24 hours after the subject's last item closed. The readiness lane's items and the start lane's stop item
  kept one item only while their own record was open, so a dismissed item, or one settled and then caused again, was raised
  afresh on the next pass. Residuals: a recurrence inside the window is told no sooner than the window's end (the Overlord card
  and the holds list still show the condition meanwhile); the other server raisers are not moved onto a subject here; the cool-down
  is one constant for every subject.
