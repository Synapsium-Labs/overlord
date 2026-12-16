# Overlord wave 392: the start lane's departures

Wave 392 (run 6182) fixes two start-lane faults before the Overlord's next Try again: a created body read its card before
its generation was live (Part A), and every start that never went live left a stopped row reading `coordinator` (Part B).
Its task note, `docs/superpowers/programs/overlord/start-lane-fixes.md`, gives the cause, the option built, the mutants
and every departure, the unnumbered ones by slug.

The coordinator issued four numbers for the wave's departures, D-9846 to D-9849. They are defined here, in a plan directly
under `docs/superpowers/plans/`, because `deviation-refs.test.ts` counts the definitions in this directory's plans only.

## Deviations found

- **D-9846 (2026-12-16)** — `create-answers-no-prompted` (wave 392, Part A): a create no longer types the body's first
  prompt; the generations lane's mint types the only one, so the card read can only come after the generation is live.
  Start and Rebind therefore no longer answer `prompted`. Restart still types its own first prompt and still answers it.
  No client read the field (the console and ccd do not); only tests did, and their pins changed in the fix's own commit.
  `server/test/overlord-start-card-order.test.ts` goes red if a create types the prompt again.
- **D-9847 (2026-12-16)** — `session-role-third-word` (wave 392, Part B): `SessionRole` (`shared/api.ts`) gains a third
  word, `overlord`, and the `overlord` row of `shared/fleetRoles.ts`'s role column says it, so the Overlord's body reads as
  itself on the wire. The session row's reader (`server/src/roleOf.ts#sessionRoleOf`) takes the row's place in the
  designation beside the child mark, and the single-definition pin of the wire field names that call. A build that knows
  only the first two words rejects a persisted row carrying the third, so after a rollback below this wave the state cache
  and a console's offline snapshot read as no data until the next tick or frame. `server/test/overlord-fleet-rows.test.ts`
  goes red if the column, the reader or the assembly drops the word.
- **D-9848 (2026-12-16)** — `past-bodies-unlisted-too` (wave 392, Part B): the console's list hides every Overlord body
  the designation neither binds nor waits on, so a body that went live before a rebind or a retire is hidden as well as
  the failed starts. The body appears once; such a row would otherwise read `coordinator`. The per-session socket and every
  server lane still read the whole assembly, so a hidden body's page still opens by its link.
- **D-9849 (2026-12-16)** — `overlord-body-by-project-and-title` (wave 392, Part B): an Overlord body is told by the
  project and title its create gives it, because nothing durable lists every attempt's id: the designation row keeps the
  last attempt only, and the sequence's designation lines are pruned after 90 days. A body renamed by hand is listed again.
  `server/test/overlord-fleet-rows.test.ts` goes red if the test drops the project, the workspace or the title.
