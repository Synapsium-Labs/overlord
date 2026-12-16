# Programme console C4: the History tab, and the programme's mail in Runs & claims

## Goal

Wave C4 of the programme console design (`2026-12-15-programme-console-design.md`, §5.3 History, §6 calls 3 and 10): a
History tab on the programme screen, a time-ordered list of the programme's events with kind filters, read from one server
route; and a folded Mail section at the foot of Runs & claims listing the programme's mail.

## What stands today

- `GET /api/programmes/:slug/history` (programme lifecycle W2, `programmeLifecycleRoutes.ts#programmeDoors`, reader
  `programmeLifecycleActs.ts#historyOf`) answers `{ok, slug, history}`: the programme's lifecycle events and its runs'
  transitions, oldest first, unpaged. It takes a session or the box token (the bound coordinator). The Overlord's story door
  reads the same `historyOf`. No PWA screen reads it.
- Checkpoints met are `plan_checkpoints.metAt`; items are `operator_items` (`raisedAt`, `closedAt`, `state`, `kind`,
  `operatorClass`); calls are `coordinator_calls` (`class`, `chosen`, `at`). All carry the programme's slug (a checkpoint
  through its epic).
- A programme's mail is `CoordStore.mailForProgram` (deliveries of mail naming one of its runs). Its only door,
  `GET /api/mail?program=`, takes the box token alone, so the console cannot read it (plan 2026-12-05 §5 recorded this).

## The change

### Server

1. **The paged form of the history read.** `GET /api/programmes/:slug/history?limit=<n>[&before=<cursor>][&kinds=<k,…>]`
   answers `{ok, slug, events, next}`: typed events, newest first, `limit` (1 to 200) at most, each with a `kind`
   (`lifecycle`, `run`, `checkpoint`, `item`, `call`), its `at` and an opaque `cursor`; `next` is the cursor to ask for the
   page before, or null at the start. `kinds` filters on the server, so a filtered page is full. Without `limit`, `before`
   or `kinds` the route answers exactly as before (`history`, oldest first, whole): the coordinator's reads and the
   Overlord's story are unchanged. A bad query is `bad-request`, 400.
   - `lifecycle` and `run` carry the existing story lines (`ProgrammeHistoryEntry`), read through the same SQL as
     `historyOf` (one reader of each table; `historyOf` keeps its whole, oldest-first answer).
   - `checkpoint`: met (`metAt`), with its key, title and its epic's key.
   - `item`: `raised` (at `raisedAt`) or `settled` (at `closedAt`, a closed state), with the item's kind, class
     (`operatorClass`, or null) and, settled, its outcome (`done`, `withdrawn` or `dismissed`).
   - `call`: recorded (at `at`), with its class, what was chosen and its run.
   - The cursor is `<at>.<rank>.<id>` (rank orders the sources at one instant, as `historyOf` orders programme before run);
     the merge, the cut and the cursor are one L1 module (`programmeHistoryPolicy.ts`), the reads L3.
2. **The programme's mail, for the console.** `GET /api/programmes/:slug/mail` answers `{ok, program, mail}`: the newest
   40 deliveries of the programme's mail, every state (`mailForProgram(slug, {limit: 40, all: true})`), as the
   `MailSummary` rows the wire already defines, with NO body (the row opens the existing mail view). An operator door in
   `registerLedgerOperatorRoutes`: session-gated, no box token, not EXEMPT; masked by the answer hook
   (`MASKED_GET_ROUTES`). Census: `LEDGER_OPERATOR_DOORS` and CLAUDE.md's ledger-doors sentence. Plan 2026-12-05 §5
   proposed this door with bodies behind the account gate; the bodies are left out, so it is the plain session read the
   other ledger reads are (D-9810).

No coord.db migration: every read is over existing indexes or a programme's own rows.

### PWA

3. **The History tab** (`ProgrammeHistoryTab.tsx`, L4; words and the answer's reader in `programmeHistoryWords.ts`, L1;
   named apart from the session screen's own `HistoryTab`). `PROGRAMME_TABS`
   gains `history`. Filter chips (All, Lifecycle, Runs, Checkpoints, Items, Calls) re-read with `kinds`; Load older asks
   `before=next`. Each row: when, a kind mark, one line of words, and a link to its object: a run its run page, a
   checkpoint its epic page, an item its item page, a call its existing address (`callPath`; the Decisions tab takes it
   over in C3). An answer with no `events` (an older server) says the history needs a newer server; a failed read keeps
   the rows and says so.
4. **The Mail section** (`ProgrammeMailSection.tsx`, L4; words and the reader in `programmeMailWords.ts`, L1), folded, at the foot of
   Runs & claims after Stored secrets. Opening it reads the programme's mail; each row is subject, from → to and when,
   and opens the Inbox (`/mail`, the existing mail view).

Not touched: the side panel, the navigation, Waiting, Decisions, the work map.

## Tests (red first)

- `server/test/programme-history-page.test.ts`: the five kinds over a fixture coord.db, newest first, ties ordered; paging
  walks the whole history with no row twice and none missed; `kinds` filters; `limit` and `before` and `kinds` refused when
  malformed; the unpaged answer unchanged; the token arm still the bound coordinator's.
- `server/test/programme-mail-door.test.ts`: the programme's deliveries, no body, another programme's never; unknown
  programme answers an empty list.
- Census and counts: `box-token-census.test.ts` (the door in `LEDGER_OPERATOR_DOORS`, CLAUDE.md's ledger-doors sentence),
  `auth-gate.test.ts` (the route counts move by one: 424 HTTP routes, 276 gated).
- `pwa/test/programme-history-tab.test.tsx`: the words and the reader; rows and links, filters re-read with `kinds`, Load
  older sends `before`, an older server's answer, a failed read. `pwa/test/programme-mail-section.test.tsx`.
  `pwa/test/programme-screen.test.tsx`: four tabs, the arrow keys over them.

## Deviations found

- **D-9810** (`programme-mail-read`): the programme's mail read is body-less and session-gated, not the door plan 2026-12-05
  §5 proposed (bodies, behind the account gate, refusing while sign-in is dark). The design's call 3 has a mail row open the
  existing mail view, so the section needs no body; without bodies the read carries what `GET /api/runs` and the Waiting on
  you list already carry (session-written subjects and session names, masked by the answer hook), so it takes the same session
  gate as the other ledger reads. Residual: a body in the console is still the Overlord chat's and `GET /api/mail/:id`'s alone;
  a later wave that wants bodies in the section takes §5's gate with them.
