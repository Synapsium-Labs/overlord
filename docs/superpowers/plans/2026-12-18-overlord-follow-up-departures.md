# Overlord waves 396 and 397: the follow-up waves' departures

Wave 396 (run 6310, #5223) made the renewal lane's standing check aware of the exit-6 tail in the deciders, and left the
lane's wiring for after wave 395. Wave 397 (run 6319, #5226) took the start lane's follow-ups from reviews 6204 and 6273.
Their task notes, `docs/superpowers/programs/overlord/renewal-tail-aware-standing.md` and
`docs/superpowers/programs/overlord/start-lane-follow-ups.md`, give what was built, the mutants and every departure, the
unnumbered ones by slug.

The coordinator issued the numbers below to these waves. They are defined here, in a plan directly under
`docs/superpowers/plans/`, because `deviation-refs.test.ts` counts the definitions in this directory's plans only. Of wave
396's block, 9921 and 9922 were returned unused; of wave 397's, 9924 to 9928 were returned unused and issued again to the
next wave.

## Deviations found

- **D-9919 (2026-12-18)** — the tail-aware standing deciders (wave 396): the renewal lane's standing check reads the
  stay's exit-6 tail. The tail is not a stored fact: it is derived from the renewal's calls and the noted stays
  (`stays-tail-from-the-renewal`), read from the newest episode at or before the stay's entry
  (`tail-read-at-or-before-the-stay`), and a tailed stay gets its own standing. The deciders and their cases shipped; the
  lane hunk that calls them did not, because wave 395 held `server/src/continuity/generationsLane.ts`
  (`tail-lane-wiring-after-a1`). With the tail absent every decider answers as before, so until the wiring lands all four
  arms stand as wave 363 left them.
- **D-9920 (2026-12-18)** — `memo-keyed-by-programme` (wave 396): the standing raise's memo is keyed by programme and
  head, not by head alone, so one programme's skipped raise does not silence another's. The memo is checked after the
  programme is read, which costs one more read per skipped raise. A mutant that drops the programme from the key reds.
- **D-9923 (2026-12-18)** — `owed-ids-ride-the-fact` (wave 397): the console's fleet list keeps a row for every
  Overlord body whose stop is still owed, and hides only bodies the designation neither binds, nor waits on, nor owes a
  stop (narrowing D-9848). The decider reads only the designation fact the list already passes it, so the row arm of
  `DesignationFact` gains a required `stopsOwed`, filled by its one narrowing from the row as read. A body owed a stop is
  listed whether it is running or not. `server/test/overlord-fleet-rows.test.ts` goes red if a running, unheld body
  whose stop is owed has no row.
