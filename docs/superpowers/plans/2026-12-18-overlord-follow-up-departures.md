# Overlord waves 395 to 402: the follow-up waves' departures

Wave 396 (run 6310, #5223) made the renewal lane's standing check aware of the exit-6 tail in the deciders, and left the
lane's wiring for after wave 395. Wave 397 (run 6319, #5226) took the start lane's follow-ups from reviews 6204 and 6273.
Their task notes, `docs/superpowers/programs/overlord/renewal-tail-aware-standing.md` and
`docs/superpowers/programs/overlord/start-lane-follow-ups.md`, give what was built, the mutants and every departure, the
unnumbered ones by slug.

The fold of 2026-12-18 05:30Z to 21:45Z adds the waves that landed after them: wave 395 (A1 of the coordinator
unattended-work plan, run 6277, #5225), wave 398 (own lists W4, run 6333, #5237), wave 399 (the renewal tail's lane wiring,
run 6337, #5242), wave 400 (the own-lists unread bound, run 6341, #5243), wave 401 (the quiz pilot's kill windows, run
6344, #5247) and wave 402 (the Overlord start's sandbox check, run 6345, #5246). Their task notes, under
`docs/superpowers/programs/overlord/` (`uw-a1-resumption.md`, `own-lists-w4-review-carries.md`,
`renewal-tail-lane-wiring.md`, `own-lists-unread-bound.md`, `quiz-repilot-kill-window.md` and
`overlord-start-profile-skew.md`), name these numbers without the prefix, or by slug only (A1's).

The coordinator issued the numbers below to these waves. They are defined here, in a plan directly under
`docs/superpowers/plans/`, because `deviation-refs.test.ts` counts the definitions in this directory's plans only. Of wave
396's block, 9921 and 9922 were returned unused; of wave 397's, 9924 to 9928 were returned unused and issued again to the
next wave. Of wave 398's block (9924 to 9928), 9927 and 9928 were returned unused; of wave 399's (9930 to 9933), 9933; of
wave 400's (9935 to 9938), 9937 and 9938. Wave 403 (run 6350, #5251) took no departure and returned its block, 9947 to
9949, unused. Wave 404 (run 6400) is in progress: its block, 9967 to 9968, is not defined here.

## Deviations found

- **D-9912 (2026-12-18)** — `compaction-resumption-own-cursor` (wave 395): compaction start rows keep a cursor of their
  own (the newest compaction resumption row of the session, else the generation's `startReportedAt`), not M2's compaction
  scope cursor, because a compaction line whose scope row M2 had already written would otherwise never get its
  resumption row. A journal line is read when its time is at or after that cursor (`l.at >= recorded`), not strictly
  after it as the spec words it, so the newest recorded line is replayed every pass and a programme whose write threw on
  it is retried; the row's key makes the replay idempotent (review 6335 F2; the cost is a known limit of the note, review
  6326 F11).
- **D-9913 (2026-12-18)** — `turn-end-keyed-on-turnat` (wave 395): the turn-end row is keyed on (session, programme,
  turnAt), as the plan's Global constraints say, where the spec's text names `stopAt`. `turnAt` is the one time a turn's
  start and end lines share, and a skewed `stopAt` would make two rows of one turn.
- **D-9914 (2026-12-18)** — `a1-reporting-reads-to-u6` (wave 395): R3 (the health shares beside R1 and R2), R4's time to
  a first phase and the phase wakes are reporting reads over the records A1 writes. They go to U6, with the report that
  reads R1 and R2.
- **D-9915 (2026-12-18)** — `resumption-history-and-gap-words` (wave 395): two answers the spec does not spell.
  `no-history`: a turn end before the programme's step history began is unmeasured, never `not-ready`. The gap row: the
  lane records the span it did not observe, because `lastJudgedAt` is overwritten each pass; a gap that spans a pass
  which saw the stall watch disabled (`coord_unattended_programmes.watchDisabledAt`, a column the spec does not name)
  carries `stall-watch-disabled`, any other gap `no-recent-pass` (review 6326 F1, call 6338). A start row minted after
  the watch is enabled again and before its first judged pass reads `no-recent-pass` while the next pass's gap row for
  the same span reads `stall-watch-disabled`: two rows, two words, one span. A start row with any word takes no part in
  R1, so no count changes (review 6335 F1, a known limit).
- **D-9919 (2026-12-18)** — the tail-aware standing deciders (wave 396): the renewal lane's standing check reads the
  stay's exit-6 tail. The tail is not a stored fact: it is derived from the renewal's calls and the noted stays
  (`stays-tail-from-the-renewal`), read from the newest episode at or before the stay's entry
  (`tail-read-at-or-before-the-stay`), and a tailed stay gets its own standing. The deciders and their cases shipped; the
  lane hunk that calls them did not, because wave 395 held `server/src/continuity/generationsLane.ts`
  (`tail-lane-wiring-after-a1`). With the tail absent every decider answers as before, so until the wiring lands all four
  arms stand as wave 363 left them. Wave 399 landed the wiring (D-9930).
- **D-9920 (2026-12-18)** — `memo-keyed-by-programme` (wave 396): the standing raise's memo is keyed by programme and
  head, not by head alone, so one programme's skipped raise does not silence another's. The memo is checked after the
  programme is read, which costs one more read per skipped raise. A mutant that drops the programme from the key reds.
- **D-9923 (2026-12-18)** — `owed-ids-ride-the-fact` (wave 397): the console's fleet list keeps a row for every
  Overlord body whose stop is still owed, and hides only bodies the designation neither binds, nor waits on, nor owes a
  stop (narrowing D-9848). The decider reads only the designation fact the list already passes it, so the row arm of
  `DesignationFact` gains a required `stopsOwed`, filled by its one narrowing from the row as read. A body owed a stop is
  listed whether it is running or not. `server/test/overlord-fleet-rows.test.ts` goes red if a running, unheld body
  whose stop is owed has no row.
- **D-9924 (2026-12-18)** — `given-up-row-lifted-out-of-fold` (wave 398, review 6176 F1): a given-up older trusted build
  is lifted out of the console's fold of older trusted builds (`pwa/src/fleet/TestBoxBuilds.tsx#foldBuilds`), with its
  amber note and its Capture again button, and the rest stay folded. The brief offered two other shapes: opening the fold
  would show every older trusted build to surface one, and a flag on the fold's summary still needs a tap before the
  operator can act.
- **D-9925 (2026-12-18)** — `unread-bound-needs-a-column` (wave 398, review 6176 F2): the bound on repeated `unread`
  answers was not built in wave 398, because the row holds no count of them (`attempts` is lifetime and `faults` counts
  box faults only) and a count needs a column and the store facade's signature, both held by wave 395 then. The wave wrote
  the shape in its note, and wave 400 built it (D-9935, D-9936).
- **D-9926 (2026-12-18)** — `duplicate-check-refused-in-the-rule` (wave 398, review 6176 F5): a stored own-lists row whose
  evidence names a check twice reads `unmeasured`. The refusal is in the one L1 rule
  (`shared/ownListsResult.ts#everyOwnListsCheckClean`: every entry clean and each check named by exactly one entry), not
  in the store's `evidenceList`, which would hold a second copy of the rule and read the row with every result field
  null, so the lane would ask again.
- **D-9930 (2026-12-18)** — the lane passes the stay's tail (wave 399, review 6318 F2 and F4): the generations lane reads
  the newest renewal episode at or before the stay and its calls, and passes the tail to the deciders, so arms 1 and 2
  close in production for both roles (D-9919). The tail read answers three words, `tailed`, `untailed` or `unread`. On
  `unread`, and since fix round 1 on a failed streak read (review 6342 F1, call 6380), the lane logs one line and waits
  only the standing re-plan for that generation on that pass (its raise, and the note and notice of a stay the act never
  noted), not the rest of its walk (`tail-unread-waits-only-the-standing-raise`). Whether `unread` waits is the lane's
  read-failure handling, as for its sibling reads, not a new decider (`tail-unread-decided-in-the-lane`).
- **D-9931 (2026-12-18)** — `none-memo-by-head-streak-path-unchanged` (wave 399): the raise act's `none:` memo for arm 3
  (no item home) is keyed by generation and item head, so exit 6's own log line still prints after a degrade's. The
  streak path's `none:` memo (`raiseStreakItem`) keeps the generation alone.
- **D-9932 (2026-12-18)** — `f1-path-2-not-built` (wave 399, review 6318 F1): of the two paths where a stay can read
  tailed though its own degrade did not follow exit 6, path 1 (the Overlord only, with a lost raise) is pinned by a lane
  case as the lane answers it; path 2 (an earlier stay whose note was lost) is stated in the note as a known limit and not
  built as a case, because the lane cases cannot place the lost note without a store fake.
- **D-9935 (2026-12-18)** — `unreads-column-carries-a-check` (wave 400): `claude_build_own_lists.unreads` carries
  `CHECK (unreads >= 0)`, as `faults` does, beyond the shape wave 398 wrote, so a negative count cannot be stored.
- **D-9936 (2026-12-18)** — `outcome-word-reads-the-fault-test` (wave 400): the try's outcome word (`fault`, `unread` or
  `none`) is decided by one L1 decider, `shared/ownListsLane.ts#ownListsTryOutcome`, which reads the existing
  `ownListsTryIsFault` rather than a twin predicate for `unread`, so no two predicates are combined anywhere and the
  notes that cite `ownListsTryIsFault` still name a real symbol.
- **D-9939 (2026-12-18)** — the first pilot is counted with no key (wave 401): the week's first pilot is counted before
  its spawn on the release read then, with no key, and takes its pin's key when the week closes (`filledPilotsOf`). A key
  the runner measured would add a second reading, which the driver's binding removes, and a new stop when the runner
  cannot measure it; the pin's own key is what the pilot ran on.
- **D-9940 (2026-12-18)** — the binding holds only while no pin stands (wave 401): a resume past the pin carries no
  `--pilot-release` or `--pilot-key-sha256`; the pin's own rules govern it, and a pilot that may have run is never
  counted again.
- **D-9941 (2026-12-18)** — the key is measured through the act's account (wave 401): the reopening measures the pilot key
  through the closed attempt's recorded account, and the act may run on another, so before the spawn the runner measures
  it again through the act's own account and counts the pilot again when it moved. One more `--version` spawn per fresh
  attempt; it spends nothing.
- **D-9942 (2026-12-18)** — one word for both halves (wave 401): a release and a key that differ from the count refuse
  with the driver's existing word `release-moved`; no driver word was added. Fix round 2 (review 6354 F1) added one runner
  word, `release-unread`, for a tick that spawned nothing on a release stamp the runner could not read.
- **D-9943 (2026-12-18)** — the profile detail names both rows (wave 402): the stop item re-checks a stored loads report
  against the server's current profile, so after a release that moves the row it reads "profile failed" for a start whose
  rows agreed. The profile failure now names the start's launch row and this server's profile; the report carries no
  release, so neither does the detail (`server/src/continuity/sandboxCheck.ts#sandboxVerdict`).
- **D-9944 (2026-12-18)** — an offered but denied built-in holds (wave 402): on Claude Code 2.1.351 a signed-in start is
  offered `EndConversation` although the launch settings' `permissions.deny` names it. The sandbox check holds a tool
  outside `--tools` only when the profile lists it in `unlistedBuiltIns` and its deny names the whole tool, and the
  `UNLISTED_BUILT_INS` comment is corrected. That the deny keeps it from running is inferred from the documented deny,
  with the session hook's surface arm as cover; it was not run-measured (review 6348 F6).
- **D-9945 (2026-12-18)** — the signed-in skills are a named list (wave 402): the own-lists capture runs on an API-key
  account, so it never sees the eight skills a signed-in account lists. They are named in `SIGNED_IN_OWN_SKILLS`
  (`shared/fleetRoles.ts`), held when loaded, never required, matched by exact name only. The source of the three
  `artifact-*` names inside the build is unmeasured. The researcher row takes the list too; no researcher start is
  kit-launched today (review 6348 F2).
- **D-9946 (2026-12-18)** — no `ccrc` package directory on a row that keeps its own sources (wave 402, call 6382): the
  Kit live arm mounted the `ccrc` package's directory on the Overlord, which loads six `ccrc:*` skills the profile does
  not name. The fix, in ccd's live compose, mounts no `ccrc` package directory for a row that keeps its own setting
  sources (the Overlord and the researcher), while the route still holds `ccrc=builtin`. Another programme's claim held
  `ccd/ccd`, so wave 402 shipped it as a reviewed patch, not on its branch (review 6348 F1, call 6386: the patch also
  drops the package from the Overlord rig scenario); wave 404 lands it (call 6390). Until it lands on the fleet box, an
  Overlord start fails skills.
