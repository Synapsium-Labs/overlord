# Finished runs are read in closing order

[Issue #5739](https://github.com/Synapsium-Labs/overlord/issues/5739) · [Vision revision 32](https://github.com/Synapsium-Labs/overlord-vision/pull/48) · [Delivery plan](../plans/2026-12-24-finished-runs-index.md) · Extends [section 11.4 of the runs screen design](2026-11-04-runs-screen-rebuild-design.md)

## In short

The console lists finished runs newest close first, a page at a time. An index in that order exists for this list, but the read does not use it. It reads every finished run and sorts them all for each page, so the list gets slower as the archive grows.

The fix changes two conditions in one query. A page with no text, closer or programme filter then follows the index and stops when the page is full. Every page holds the same runs in the same order as before. No index, stored data, limit or screen changes.

A new check reads the query plan, not a clock, so it fails if the read stops using the index. The existing check, under 20 ms at 10,000 runs, stays exactly as it is.

## 1. What was measured

Section 11.4 asks for "a partial index on `closedAt` for terminal runs" and a budget of "under 20 ms at 10,000 rows". The index, `runs_by_closed_at`, was built. The server never runs `ANALYZE`, so SQLite does not know that nearly every run is finished. It chooses the index on the run's state instead, and sorts what it finds.

Median time of the whole read, in milliseconds, today and with the change:

| Page | 10,000 runs, today | changed | 50,000 runs, today | changed |
|---|---|---|---|---|
| Finished runs, first page | 4.74 | 0.18 | 26.62 | 0.24 |
| Finished runs, next page | 3.02 | 0.19 | 17.67 | 0.25 |
| Closed since a time | 4.02 | 0.19 | 21.67 | 0.20 |
| All runs, first page | 5.39 | 0.83 | 29.74 | 3.65 |

These numbers are from 2026-12-24, on main at 56fe4952ad, with runs closed in the order they were opened. The machine was a 16-CPU Linux server with Node 24.23.0 and SQLite 3.54.1, shared with other work. They compare two queries on one machine and are not limits. The first page of all runs also looks for the open runs. This change does not touch that part, and it still grows with the archive.

The 20 ms check cannot see this defect. Today's read passes it at about 5 ms, and still passes when the index is removed. The defect was found while looking into one hosted failure of that check, at 30.5 ms, during the work on [#3589](https://github.com/Synapsium-Labs/overlord/issues/3589). That sample was probably held up by its machine, which is not proven. A faster read makes such a failure less likely, not impossible.

## 2. Design

```mermaid
flowchart TD
  A[A page of finished runs is asked for] --> B{Does it name a programme?}
  B -->|yes| P[Programme index, then a sort, as today]
  B -->|no| C{Does it name a text, a run number or a closer?}
  C -->|yes| S[State index, then a sort, as today]
  C -->|no| W[Closing-order index, stop when the page is full]
```

*Figure 1. Which index a page uses after the change. SQLite prefers the programme index by itself, as it does today. The changed query decides the second question.*

### 2.1 Which pages change

| Page asked for | First page | With a cursor |
|---|---|---|
| No filter, or `scope=all` | follows the closing order | follows the closing order |
| `scope=closed` | follows the closing order | follows the closing order |
| `closedSince` | follows the closing order | follows the closing order |
| `q`, a text or a run number | as today | as today |
| `closedBy` | as today | as today |
| `program` | as today | as today |

A page with `q`, `closedBy` or `program` stays as today when it also has `closedSince`. `scope=open` reads no finished runs, so it does not change.

### 2.2 The two changes, and why both

Both are in `runFind`, in the statement for the page of finished runs.

| Part of the query | Today | Changed | Why |
|---|---|---|---|
| State condition, when there is no `q` and no `closedBy` | `r.state IN (…)` | `+r.state IN (…)` | The `+` changes no value. It stops SQLite from using the state index for this condition, so it takes the closing-order index. |
| Cursor | `r.closedAt < ? OR (r.closedAt = ? AND r.id < ?)` | `r.closedAt <= ? AND (r.closedAt, r.id) < (?, ?)` | The `OR` splits the read in two and brings the sort back. The new form is one range of the index. |

The first change alone repairs first pages only. With it, a page in the middle of 10,000 runs took 1.6 to 2.0 ms, and with both changes 0.2 ms. At 50,000 runs closed in random order it made that page slower than today: 25 ms against 11 ms. The second change alone was not measured.

The new cursor names the closing time twice. On SQLite 3.54.1 the pair alone gave the same plan and the same pages. It was not timed or tried on another version, so the measured form stays: the first half states outright where the read starts.

The cursor change reaches filtered pages too. Their plans and times stayed the same, and their answers are part of the comparison below.

### 2.3 Why filtered pages stay as they are

A page that follows the closing order reads runs until it is full. When a filter matches few runs, it reads the whole archive. With the `+` on every page, a text search without a match went from 22 to 62 ms at 50,000 runs closed in random order.

### 2.4 The same answer

The page must hold the same runs, in the same order, with the same next cursor, also when several runs closed at the same time and a page ends between them. The run id then decides, as today.

The old and new queries were compared on 57,876 pages, with every filter, cursor and page size in combination. There was no difference. Of the page ends, 3,371 fell between runs with the same closing time.

### 2.5 Decisions

| Decision | Choice | Why |
|---|---|---|
| Change the query or the index | The query | No index definition tried repaired the pages after the first. Those that repaired the first page did it by taking the state index away from finished runs. |
| Name the index in the query (`INDEXED BY`) | No | It also takes over the programme filter: 0.24 to 75 ms at 50,000 runs for a programme with two runs. It fails the request if the index is ever missing, where `+` only gets slower. |
| Run `ANALYZE` | No | It would let SQLite reconsider every query in the database, for one list. |
| The 20 ms check | Unchanged, one sample | It still catches a read that is slow for another reason. |
| The new check | The plan of the statement the read sends | A clock cannot tell a lost index from a busy machine. |

### 2.6 What the new check does

It opens a real coordination database with its whole schema, seeds a few runs, and asks for pages through the read itself. It captures the statement the read prepares, with its join to the programmes, and asks SQLite for that statement's plan. The plan must use the closing-order index, start at the cursor when there is one, and sort nothing. The check holds no copy of the query and uses no clock.

The plan depends on the SQLite version built into Node. The times in section 1 are from Node 24. The plans and the answers were also checked on Node 22.24, on another machine: 2,620 pages at 10,000 runs, no difference, and no sort on a page with no filter. The hosted server tests run on the current Node 22, so the check gives the first proof in CI there. Node 22.16.0, the lowest supported version, is not covered. The change does not merge until it has passed there.

Out of scope:
- the speed of text searches and closer filters, which still read every finished run;
- the read of open runs;
- any index, migration or stored value;
- the 20 ms check and its limit, and section 11.4, which stays as written;
- the console, the route, its limits and its answer.

## 3. What the operator sees

A list of finished runs opens faster when the archive is long, and shows the same runs in the same order. Searching by text or filtering by closer takes as long as before.

## Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: finished-runs

capability: finished-runs
title: Finished runs are read in closing order
id prefix: FRUN
workspaces: server
purpose: Keep the list of finished runs quick as the archive grows, with the same runs in the same order.
out of scope:
 - The speed of text searches and closer filters, the read of open runs, and any change to an index or to stored data.
manual: none - The list and its controls stay unchanged.
```

This adds one requirement. No existing requirement covers the read of finished runs, so none is modified or retired.

## Acceptance examples

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-finished-walk | A coordination database with its whole schema and finished runs, and pages with no text, closer or programme | A page is asked for with no filter, with `scope=closed` or with `closedSince`, each with and without a cursor | The statement the read sends uses `runs_by_closed_at`, starts at the cursor when there is one, and sorts nothing |
| TBD-finished-same | Finished runs that share closing times, an open run that has a closing time, and a finished run that has none | The archive is walked page by page, with no filter and with each filter | Every page holds the runs, the order and the next cursor of a plain filter and sort, no run is missed or repeated, and the pages with no filter need no sort in the database |
| TBD-finished-filters | A coordination database with its whole schema and finished runs, and pages with a text, run number, closer or programme | A page is asked for with a text, a run number, a closer or a programme, and then with none of them | The filtered pages keep the index they use today: the programme index when a programme is named, and otherwise the state index. The page with none follows the closing order |

## Where things stand

### Agreed

- The narrow query change, as measured.
- No index change and no migration.
- The 20 ms check stays as it is, with one sample.
- The order: Vision, this specification and its plan, the tests, then the change.

### Waiting on you

No decision pending.

### Later

- Text searches and closer filters, if the archive grows far beyond 10,000 runs. At 50,000 runs a text search took about 21 ms on the machine in section 1.
