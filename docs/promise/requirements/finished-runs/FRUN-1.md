---
format: promise-requirement@0.1.0
id: FRUN-1
capability: finished-runs
status: live
---
### Requirement: FRUN-1 - Read finished runs along their closing order

The read of finished runs SHALL take a page that names no text, closer or programme from the closing-order index without a sort, with or without a closing-time limit, starting at the cursor when there is one, SHALL give every page the runs, the order and the next cursor of a plain filter and sort, and SHALL keep the programme index for a page that names a programme and the state index for any other page that names a text, a run number or a closer.

code: `server/src/coord/runFind.ts#runFind`

#### Scenario: OVD-S198 - A coordination database with its whole schema and finished runs, and pages with no text, closer or programme
- WHEN A page is asked for with no filter, with scope=closed or with closedSince, each with and without a cursor
- THEN The statement the read sends uses runs_by_closed_at, starts at the cursor when there is one, and sorts nothing

#### Scenario: OVD-S199 - Finished runs that share closing times, an open run that has a closing time, and a finished run that has none
- WHEN The archive is walked page by page, with no filter and with each filter
- THEN Every page holds the runs, the order and the next cursor of a plain filter and sort, no run is missed or repeated, and the pages with no filter need no sort in the database

#### Scenario: OVD-S200 - A coordination database with its whole schema and finished runs, and pages with a text, run number, closer or programme
- WHEN A page is asked for with a text, a run number, a closer or a programme, and then with none of them
- THEN The filtered pages keep the index they use today, the programme index when a programme is named and otherwise the state index, and the page with none follows the closing order
