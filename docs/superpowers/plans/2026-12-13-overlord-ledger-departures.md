# Overlord waves 361, 363 and 366: their departures

Three Overlord waves that landed between 2026-12-12 and 2026-12-13 named their departures by position only, because each
was issued its numbers above the plans' defined high-water, which `deviation-refs.test.ts` refuses in any tracked file
until a plan defines them. The coordinator defines them here, on the programme's ledger pull request (calls 5156 and
5267 folded the waves into one ledger pull request).

- Wave 361 (run 5771, ticket `overlord-renew-refusal-loops`) shipped in #4776, merged 2026-12-12 at 20:35:11 UTC as
  `e1a3e192a2`. Its task note, `docs/superpowers/programs/overlord/overlord-renew-refusal-loops.md`, names D-9561 to
  D-9563 by number.
- Wave 363 (run 5821, ticket `overlord-renew-refusal-carries`) shipped in #4799, merged 2026-12-13 at 04:42:56 UTC as
  `94bafd1fde`. Its section of the same note names "the first" and "the second" of the three numbers issued to it (call
  5155): D-9594 and D-9595. The third issued number stays undefined.
- Wave 366 (run 5836, ticket `w2-overlaps-b-pair-mail`) shipped in #4806, merged 2026-12-13 at 05:50:40 UTC as
  `3cef8c8831`. Its task note, `docs/superpowers/programs/overlord/w2-overlaps-b-pair-mail.md`, names its three issued
  numbers by order: D-9609 to D-9611.

## Deviations found

- **D-9561 (2026-12-12)** — `overlord-renew-refusal-fed` (wave 361, A1 and A2; the coordinator's call 5020): the
  renewal act's pre-call step for an Overlord (`beforeRenew`, which writes the renewal's account set and model class
  through ccd) used to log a refusal, count the try failed and return, with nothing claimed, answered or fed. The
  generation stayed in `clearing`, every pass asked again, and at the deadline it went back to `active` and asked for
  another handover: a silent burst. The act (`server/src/continuity/renewalActs.ts#renew`) now feeds the refusal
  through the same feed a held call's answer takes, keyed to the refused try, and the generation machine reads a new
  event, `refused-before-call { lasting, why }`, in `clearing` (`refusedBeforeCallEvent`,
  `server/src/continuity/renewalPreCall.ts`). A lasting refusal degrades the generation once, unproven, so no soft due
  moves it and only a hard trigger or a late proof does; a passing one takes the ccd refusal's edge before the first
  half. The known limit, ruled wanted by call 5074: a lasting refusal beside a standing hard trigger re-attempts once per
  600 s hold-off, with one item and no handover ask.
- **D-9562 (2026-12-12)** — `overlord-renewal-item-home` (wave 361, A4): a degraded renewal raised its operator item
  only for a coordinator, so an Overlord's degrade would have been silent. The owner of the item is extended, not
  doubled: `server/src/continuity/renewalFeed.ts#RENEWAL_ITEM_HOME` gives each role its item home (a coordinator's
  claimed programme with the `renewal` label; the Overlord's items programme with no label, so its tick is a plain tick;
  no home for any other role), and `server/src/continuity/renewalFeed.ts#itemProgrammeOf` is the one reader the raise,
  the late-proof settle and the lane's standing check use. The Overlord's item says that a lasting refusal takes it
  down to the chat rung, and carries the refusal's own step and detail.
- **D-9563 (2026-12-12)** — `before-renew-step-lasting` (wave 361, A3): each pre-call step says whether its refusal
  lasts (`BeforeRenewAnswer`, with the step words in one table, `BEFORE_RENEW_STEP_WORDS`). The account facts read is
  passing, and it now answers a refusal instead of throwing out of the act. A designation refusal lasts unless the read
  was unmeasured. A route write lasts unless its call was lost (`writeRefusalLasts`), and the Overlord's body marks a
  call lost when ccd did not run or was cut short. The act's log line names the step and whether it lasts. The known
  limit: a write before the first caps evidence reads as lasting, so right after a restart one renewal try can degrade
  the Overlord once for a cause that heals itself.
- **D-9594 (2026-12-13)** — `renewal-item-kinds` (wave 363, review 5813's R3-1 and R3-2; call 5155): exit 6's own item
  and every degrade that followed exit 6 shared the title head `stopped its unit`, so the lane's standing check, which
  asks for the `degraded` head, missed such a degrade and raised a second item, and a degrade after an exit-6 retry
  found the retry's own item and raised none. An item now has one of two kinds (`RenewalItemKind`, read by
  `renewalItemKindOf`, `server/src/continuity/renewalFeed.ts`): a `degrade` item, whose head starts with `degraded`
  (`… degraded with its unit stopped` when it followed exit 6), and a `unit` item, exit 6's own where the step did not
  degrade. Neither head starts the other, so one kind never stands for the other; the act's raise looks for its own
  head (`renewalItemHead`, fix round 1's F1); a late proof leaves a degrade after exit 6 open; and the degrade's item
  carries exit 6's words. The brief's direction, that the standing check also count an open `stopped its unit` item,
  was not taken, because it would also count exit 6's own item where the generation did not degrade.
- **D-9595 (2026-12-13)** — `exit6-item-after-feed` (wave 363, review 5813's R3-3): exit 6's item was built before the
  answer was fed, from the step the act predicted (`nextOnAnswer`), so a feed that stepped nothing left the item
  describing a step that did not happen. The act now feeds first, and the feed answers what it wrote (`AnswerFed`: the
  state its step wrote, the state a generation that moved on now holds, or `unfed`). Exit 6's item is built from that
  (`server/src/continuity/renewalFeed.ts#answerActs`): a degrade raises only the degrade's item, `active` and `clearing`
  name where it went, a generation already degraded says so, and anything else reads "not known". `nextOnAnswer` is
  removed.
- **D-9609 (2026-12-13)** — `pair-delivery-row` (wave 366; the coordinator's call 5214, option A): the plan's Task 5
  predates the fixed-line table, so a mail from the `server` sender to the `overlord` role matched no `FIXED_LINE_MAIL`
  row and would have been typed as the generic nudge, which points at a mail verb the Overlord does not have (the timers
  plan's question 3 ruled that out for timer mail). The table gains one `pair` row: designated-only, acked on first
  delivery, held until the card is read, record-only, and its line built from the subject alone and re-read through
  `parsePairKey` (`server/src/coord/envelope.ts#renderPairStandsLine`). No path, claim or body text is ever typed.
- **D-9610 (2026-12-13)** — `pair-paths-quoted` (wave 366, an automated security review of the first cut, then review
  5849's F3): claim paths are session text and radar paths are file names from a branch, so a newline in one could
  forge a line of the notice. Each path is put on its own line as one JSON string, under a header that calls the paths
  recorded, untrusted text, and the quoting (the private `quotedPath`, `server/src/coord/overlaps.ts`) also escapes as
  `\uXXXX` every character JSON leaves raw that the shared unprintable set holds, so no second list of control
  characters was written. Mutants PN-16 (raw paths) and PN-17 (JSON's quoting alone) are killed.
- **D-9611 (2026-12-13)** — `no-overlord-writer-census` (wave 366): the brief asked to add the overlaps arm to a census
  of `toId: 'overlord'` writers that the timers piece was taken to have added. None exists on `main`: the timers plan
  states the one-writer rule, no test enforces it, and the mail door's report row is already a second writer, so this
  wave is a third. The role's mail is pinned per arm instead (the fixed-line rows, the role-sender pins and the mail
  route's `unknown-recipient`). Recorded under the same number, by review 5849's F2 and the coordinator's call 5249: the
  overlaps lane (L4) does not hold the database handle; the mail and the stamp of its row share one transaction in a
  coord-ring helper (`server/src/coord/pairMailTx.ts#mailPairEpisode`), which joins the handle-holder list as the other
  `*Tx.ts` files did. A real census is a follow-up wave (call 5275), which also carries review 5859's minor findings.
