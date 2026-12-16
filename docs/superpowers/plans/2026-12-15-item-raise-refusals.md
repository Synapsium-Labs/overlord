# The item raise refuses an ask the operator does not need

## Goal

Keep the Waiting on you list for what only the operator can do. A coordinator's raise (`POST /api/programmes/:slug/items`,
`ccrc-api items raise`) that does not need the operator is refused, with a typed word and a one-line remedy, before anything
is written.

The operator ruled on 2026-12-15: the server **refuses** such a raise and tells the coordinator why. It does not shadow the
raise (record and let it through) or downgrade it (store it as something quieter).

## What was measured (a live fleet, the seven days to 2026-12-15)

- Coordinators raised 146 items. 90 of them (62%) did not need the operator: 44 were judgements the coordinator could have
  made, 27 were acts it could have done, and 15 were duplicates or stale.
- The patterns: small technical spec amendments labelled O3 (goals, scope or definition of done) that change no goal; one
  design split into five or six items; "approve my plan"; questions an earlier ruling already answered; items that say "no
  action needed yet"; re-raises where only a commit changed; and only 8 of 38 genuine decide items named a recommended option.
- On the wire, a `decide` item already had to carry `recommended` and `recommendedWhy` (PL9, D-7896), refused `bad-request`.
  The 30 genuine decisions without a recommendation were raised as other kinds or before that rule reached the box; this
  change cannot see a decision raised as a `do` item, and says so below.

## The change

1. **The decider** (`server/src/coord/itemRaisePolicy.ts`, L1, context C5): `decideItemRaise(raise, goals, neighbours, now)`
   answers `ok` or the first rule the raise breaks, with `detail`, `remedy` and, for a duplicate, the existing item's `id`.
   - **Rule 1, `decide-needs-recommendation`** (400): a `decide` item with no `recommended` or no `recommendedWhy` (absent,
     null, or blank reasons). A malformed value (an index outside the options, reasons too long or not text) stays
     `bad-request` in `parseRaise`. Holds for every class.
   - **Rule 2, `o3-needs-done-when`** (400): an O3 item whose new optional field `doneWhenLine` does not cite the programme's
     pinned goals: a 1-based number of a `doneWhen` line, or a quote of at least 16 characters (`GOALS_QUOTE_MIN`) found,
     case and spacing folded, in the In short copy or a `doneWhen` line. A programme with nothing pinned passes: its O3 item
     is the one that sets the goals. `doneWhenLine` on any other class is `bad-request`. Remedy: a technical amendment that
     changes no goal or done-when line is a big call recorded with `ccrc-api calls record`.
   - **Rule 3, `nothing-needed-yet`** (400): an item whose title, why or soon label carries one of `NOTHING_NEEDED_PHRASES`
     (no action needed / required / yet, nothing needed yet, nothing to do yet, for information only, fyi), as whole words.
     There is no structural field for it: `neededBy` is `blocking`, `soon` or `later`, and `later` still asks.
   - **Rule 4, `duplicate-item`** (409): an item whose normalised title (`itemTitleKey`: case, punctuation, spacing and a
     commit id folded) matches an open or checking item of the programme, held or not, or one withdrawn in the last 24 hours
     (`WITHDRAWN_DUPLICATE_WINDOW_MS`). Holds for every class.
   - O1, O2 and O4 are never refused by rules 2 and 3. Server-raised items never pass through the door.
2. **The vocabulary** (`shared/refusal.ts`): `ITEM_RAISE_REFUSALS`, four words with their statuses in `REFUSAL_STATUS`.
   Box-facing, so the console has no sentence for them.
3. **The store read** (`ledgersStore.ts#raiseNeighbours`, through `CoordStore`): the programme's live items and the ones
   withdrawn since a time.
4. **The route** (`ledgersRoutes.ts`): reads `doneWhenLine` with the stated class, then, after ownership, the run check and a
   switch item's own checks (so a second switch item for one row keeps `switch-item-open`), calls the decider over
   `goalsFor(slug)` and `raiseNeighbours`, and sends its refusal. No await between those reads and the write.
5. **The coordinator skill**: clause 20 gains one sentence (search earlier calls and rulings first; one design is one item; a
   technical amendment is a big call; what the door refuses), and `references/decision-procedure.md` lists the four words.
   Clause 21 is left as it is: it is pinned to the autonomy spec's §9.1 quote, and clause 20 is the clause about items.

**No edit door.** Items have none, and adding one (a store writer, an item event, the census rows, the client row, the
console's history) is not small, so the duplicate's remedy points at `ccrc-api items withdraw <id>` and a new raise.

## Tests

- `server/test/item-raise-policy.test.ts`: each rule, its exemptions and its bounds. Measured red with each rule disabled in
  turn (its `if` made `false &&`), over this suite and the route suite together: rule 1, 9 cases red; rule 2, 7; rule 3, 6;
  rule 4, 5; and the O1/O2/O4 exemption of rule 3 removed, 2.
- `server/test/ledgers-coordinator-routes.test.ts`: the five cases of a missing recommendation now answer
  `decide-needs-recommendation` with a remedy; the malformed cases stay `bad-request`; route cases for rules 2 to 4 through
  the door; fixtures that raised a second item with the same title now give it its own.
- `server/test/switch-item-act.test.ts`: the fixture title names the row.
- `server/test/coordinator-skill.test.ts`: clause 20's pin, and its client verbs (now six, `calls.record` added).

## Deviations found

- **D-9769** (`item-raise-refusals`): the item raise refuses an ask the operator does not need. The operator ruled "refuse" on
  2026-12-15. Residuals: a decision raised as a `do` or `value` item is not seen by rule 1; rule 3 reads a short phrase list,
  so an item that says the same in other words passes; rule 4 compares titles only, so the same question under a reworded
  title passes; the O3 citation is checked at the raise and not stored on the item; and an item has no edit door.
