# The work map reads a project's landing line once per read, and the unattended lane once per pass

## Goal

Stop the server's event loop from blocking for about 23 s every minute while the unattended-step lane gathers the work
map's facts.

## What was measured (the server box, 2026-12-15)

- Since a restart onto the release that carried the unattended-step lane (#4943), `/health` on the box's loopback stalled
  for 23-27 s about once a minute, every server tick overran its 2 s interval (p50 4.3 s, p95 31 s), and the console's
  connection dropped repeatedly.
- A 130 s CPU profile of the live server (the inspector opened on loopback for the capture and closed after it): the main
  thread was idle 0.2 s. `unattendedStep → unattendedPass → judgeProgramme → factsOf → ticketFactsOf → workMapFactsOf` held
  46.6 s; under it, `CoordStore.readLanding → landingFactsInner → runHealth` held 32-34 s, with SQLite's `all` the largest
  self time (47 s across the profile).
- `workMapFactsOf` calls `readLanding(project)` once per done ticket, and a `{ pr }` ticket a second time through
  `evidenceLinksOf`. Each call reads and scores the project's whole landing line in a read transaction. The unattended lane
  gathers the facts for every active programme in each stall pass, so one pass read the same line dozens of times.

## The change

1. `landingReadOnce(coord)` (`coord/workMapFacts.ts`): `coord` with `readLanding` answered once per project for the
   wrapper's life; every other member is the target's own, bound to it.
2. `workMapFactsOf` wraps its `coord` for the whole read (the plan route and the lane both gain).
3. `unattendedStep` wraps the store once for the whole `unattendedPass`, which is synchronous, so every programme on one
   project shares one read per pass.

The answers are unchanged: the characterization fixture of the plan read (`work-map-facts-characterization.test.ts`) still
matches, and a new case counts the landing reads (four before, one after).

## Deviations found

- **D-9758** (`work-map-landing-once`): the work map and the unattended lane read a project's landing line once per read
  and once per pass, not once per done ticket. Design 2026-12-12 §6.1 has the lane gather each programme's facts through the
  plan read's own reader, which read the line per ticket; on a programme with many done tickets that made every stall pass
  block the server's event loop for about 23 s. Residuals: one read per project per pass still scores the whole line
  (`runHealth` over every entry), and the delegation lane's full-journal reads at restart and at the daily compaction
  (about 25 s each on a 1.26 GB journal) are not touched here.
