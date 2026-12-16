# Programme console C6: the Machinery menu, and the three old top tabs retired

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the bars carry the console's daily places only. Both desk bars read Projects, the Throne Room (while its door is
drawn) and a **Machinery ▾** menu; the phone bar reads Projects, Waiting (with its badge), the Throne Room, Fleet and **More**,
a sheet listing the Machinery places. Waiting on you, Inbox and Runs leave the desk bars' top level (Waiting stays one tap
through the bell, C2's, and on the phone a bar door). No screen's content changes, and every old route keeps working.

**Design:** `docs/superpowers/specs/2026-12-15-programme-console-design.md`: §5.1 (Machinery ▾ holds Runs, Inbox, Flows,
Archive, Accounts, Docs and Doctor; ordinary navigation, not a second home), §5.6 (the old routes stay), §6 calls 4, 6, 11 and
12, and §6's wave C6. C1 (#5109, with P1 #5105) is its base.

**Architecture:** the lists stay one derivation in `pwa/src/lib/places.ts` (L1); the menu and the sheet only draw them.

| Piece | Ring | Owner |
|---|---|---|
| The bar places (desk: Projects, the Throne Room; phone: Projects, Waiting, the Throne Room, Fleet) | L1 | `placesFor`, `deskPlacesFor` |
| The Machinery places, in the menu's order, and the one a page is under | L1 | `MACHINERY_PLACES`, `machineryPlaceOf` in `places.ts` |
| How many bar places a phone fits beside More and Search | L1 | `phoneDoorsFit` (two fixed doors now) |
| The desk menu: a real menu button (`aria-haspopup="menu"`, `role="menu"`, `role="menuitem"` rows, arrow keys, Home, End, Escape, Tab), one component both skins draw | L4 | `MachineryMenu` in `pwa/src/skins/Machinery.tsx`, on `@overlord/ui`'s `Popover` and `Door`; each row is its place's `PlaceDoor` (which gains a menu role and a close-on-choice callback) |
| The phone's More sheet | L4 | `MachinerySheet` in `Machinery.tsx`, opened by `PhoneBar`'s More door, on `@overlord/ui`'s `Sheet` |

## Tasks

- [x] 1. Red first: `places.test.ts` and `server/test/sim/homeSets.ts` state the new lists, the Machinery list and
  `machineryPlaceOf`, and the two-fixed-door fit; the mutants of the retired lines are replaced by mutants of the new ones, and
  `machineryPlaceOf` gets a set and a floor.
- [x] 2. `places.ts`: the bar places, `MACHINERY_PLACES`, `machineryPlaceOf`, `phoneDoorsFit` beside two fixed doors;
  `refinedDeskPlaces` and `FLOWS_PLACE` retire (Flows leaves the bar for the menu, so D-9209's below-1200 rule has nothing left to
  drop), and Refined's crowded form retires with them (two tabs and a menu never crowd the bar).
- [x] 3. `MachineryMenu` (`skins/Machinery.tsx`), drawn in Instrument's Primary nav after the places (Archive, Instrument's own door, moves into the
  menu) and in Refined's tabs after the places. The trigger carries no count (call 6); a row carries its place's count; the row
  the page is under is `aria-current="page"`, and the trigger says so to the eye only (`data-here`).
- [x] 4. The phone bar: Projects, Waiting, the Throne Room, Fleet, then More and Search; More opens a `Sheet` of the Machinery
  places, each its "Go to" door with its count.
- [x] 5. The bar tests (`phone-bar`, `instrument-shell`, `refined-shell`, `refined-phone`, `fleet-characterization`,
  `docs-tab-links`, `docs-own-tab`, `instrument-list`) and the browser legs (`phone-bar`, `refined-bar`, `instrument-bar`,
  `instrument-desk`, `refined-phone`, `home-root`, `docs-own-tab`, `flows-screen`, `one-waiting-page`) read the new bars; a new
  `machinery-menu.test.tsx` pins the menu's keyboard and its rows, with its mutation table (eleven mutants, each red). The
  operator manual's "Using the console" says where the places went.
- [x] 6. Guards: tsc (pwa, server), rings, single-definition, growth-check, deviation-refs, dtbd, anchors, citations, the ledger
  guard, the mutation floors.

## Calls this wave made (within the design)

- **The bars say "Projects"**, as C1's do (§6 call 11 still reads "Programmes" from before the project layer).
- **The phone's Waiting door is today's `waiting` place.** C2 (#5106) moves that place's path to `/programmes/all/waiting`;
  the door reads the path off the route table, so it follows with no edit here.
- **The desk's Waiting door is the bell.** Until C2 lands the bell is still the push toggle, so on a desk Waiting is reached from
  the portfolio bar's link, a programme's Waiting tab and the palette; C6 is meant to land after C2.
- **Counts:** the Machinery trigger and the More door carry none (call 6: mail has no top-level badge); the Inbox and Runs rows
  inside carry theirs, so nothing the old tabs counted is lost.
- **Flows is on the phone now**, in More: the Machinery places are one list, and the sheet has room a bar door did not.
- **The Fleet's Archive door** (Instrument's own, after Accounts) is the menu's Archive row in both skins.

## Deviations found

- **D-9819** — **Doctor is left out of the Machinery menu.** §5.1 lists it, but the console has no doctor page and no view of
  doctor's results: doctor is the box's command (`overlord doctor`), and the server serves no read of it. A row that opened
  something else under Doctor's name would mislead. When a doctor read exists, it is one more row in `MACHINERY_PLACES`.
- **D-9820** — **The phone bar keeps its Search door beside More.** §6 call 11's phone bar is five doors, but Search is the
  phone's only way to the palette (the phone heads hold none), and the anti-goal forbids losing what the old screens did. Six doors
  fit a 320 px phone at the 50 px floor; a narrower bar still sheds bar places from the end, never Projects, the Throne Room or
  the Fleet.

## Not in C6

- The bell's count and list (C2). Doctor (D-9819). Any screen's content.
