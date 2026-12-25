```promise-delta
item: none
cause: delivery
summary: Read a page of finished runs along the closing-order index, with the same runs in the same order, and leave filtered pages as they are.

capability: finished-runs
title: Finished runs are read in closing order
id prefix: FRUN
workspaces: server
purpose: Keep the list of finished runs quick as the archive grows, with the same runs in the same order.
out of scope:
 - The speed of text searches and closer filters, the read of open runs, and any change to an index or to stored data.
manual: none - The list and its controls stay unchanged.
### Requirements to add
- TBD-closing-order - Read finished runs along their closing order
  Body: The read of finished runs SHALL take a page that names no text, closer or programme from the closing-order index without a sort, with or without a closing-time limit, starting at the cursor when there is one, SHALL give every page the runs, the order and the next cursor of a plain filter and sort, and SHALL keep the programme index for a page that names a programme and the state index for any other page that names a text, a run number or a closer.
  code: `server/src/coord/runFind.ts#runFind`
  Scenario: TBD-finished-walk - A coordination database with its whole schema and finished runs, and pages with no text, closer or programme
    - WHEN A page is asked for with no filter, with scope=closed or with closedSince, each with and without a cursor
    - THEN The statement the read sends uses runs_by_closed_at, starts at the cursor when there is one, and sorts nothing
  Scenario: TBD-finished-same - Finished runs that share closing times, an open run that has a closing time, and a finished run that has none
    - WHEN The archive is walked page by page, with no filter and with each filter
    - THEN Every page holds the runs, the order and the next cursor of a plain filter and sort, no run is missed or repeated, and the pages with no filter need no sort in the database
  Scenario: TBD-finished-filters - A coordination database with its whole schema and finished runs, and pages with a text, run number, closer or programme
    - WHEN A page is asked for with a text, a run number, a closer or a programme, and then with none of them
    - THEN The filtered pages keep the index they use today, the programme index when a programme is named and otherwise the state index, and the page with none follows the closing order
### Requirements to modify
- none
### Requirements to retire
- none

### Docs
- none - The list and its controls stay unchanged.
```
