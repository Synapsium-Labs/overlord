# Programme console C1: the project tree in the side panel, and the navigation

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the console is organised around projects. The side panel (and the phone's Fleet screen) is a tree of projects, each
with its programmes (the coordinator on top, its workers and reviewers folded) and its other sessions; Projects is first in the
bar; a project has a page; the programme screen carries the portfolio bar, a picker grouped by project, and tabs that live in
the URL; the palette goes to a project or a programme.

**Design:** `docs/superpowers/specs/2026-12-15-programme-console-design.md`: §5.0 (calls P-d, P-e, P-f), §5.1, §5.2, §5.6, §6
calls 9, 11 and 12, and §6's wave C1. P1 (the project layer, #5105) is its base.

**Architecture:** every decision is a pure L1 decider with its own test; the components only draw and navigate.

| Piece | Ring | Owner |
|---|---|---|
| The ranking (blocking first, then the portfolio's order, then the newest move, then the title), lifted to projects | L1 | `pwa/src/ledgers/programmeRank.ts` (`rankProgrammes`, `rankProducts`) |
| Whether a programme has a blocking item | L1 | `programmeBlocks`, moved from `programmeHeadWords.ts` (private) to `ledgerWords.ts` (exported), one definition |
| The portfolio's slugs in the operator's order | L1 | `portfolioOrderOf` in `overlord/portfolioWords.ts`; `readPortfolio` lifted out of `PortfolioStrip.tsx` into `overlord/readPortfolio.ts` so the strip and the console index share one reader |
| A session's project (P-d: the bound programme's project, else the repository's when it is in exactly one, else unassigned; the spawn field arrives in P2) and the tree | L1 | `pwa/src/fleet/projectTree.ts` |
| Where `/projects` lands (the last-opened programme on this device, else the project that most needs the operator) | L1 | `pwa/src/ledgers/projectsLanding.ts`; the device's memory is `ledgers/lastProgramme.ts` (`ccrc.programme-last.v1`) |
| The portfolio bar's figures | L1 | `pwa/src/ledgers/portfolioBarWords.ts` |
| The three reads the tree, the page, the picker, the landing and the palette share (`GET /api/products`, `GET /api/programmes`, `GET /api/portfolio`) | L4 | `pwa/src/stores/projects.ts`, one store, one poll |
| Routes: `/projects`, `/projects/<id>`, `/programmes`, `/programmes/<slug>/<tab>`, `/programmes/all/waiting`, `/programmes/all/runs` | L1 | `pwa/src/lib/routes.ts` (`PROGRAMME_TABS` moves here, with `programmeTabPath` and `projectPath`) |
| The places | L1 | `pwa/src/lib/places.ts`: Projects first; desk bars never show the Fleet (D25 holds, the F5 Fleet door retires) |
| The home without an Overlord | L1 | `overlord/homePlace.ts`: the answer's place `fleet` becomes `projects` |
| `all` is no programme slug | L0 | `shapeProgramSlug` (`shared/api.ts`) |

## Tasks

- [x] 1. `shapeProgramSlug` refuses `all` (red first: a vocabulary case).
- [x] 2. Routes: the five rows, the builders, `PROGRAMME_TABS` in `routes.ts`; `topRouteOf` places a project's page and a programme's pages under Projects (red first: `routes` cases).
- [x] 3. Places and home: Projects first; phone bar Projects, Waiting, Throne Room, Fleet, then today's others (shed to Search by width, never Projects, the Throne Room or the Fleet); desk bars Projects, Throne Room, then today's others less the Fleet; the home's no-Overlord place is `projects`. Update `places.test.ts`, the bar tests, `server/test/sim/homeSets.ts` (the desk and phone cases, mutants H6 and H40 replaced by mutants of the new rule) in the same commit.
- [x] 4. L1 deciders with their tests: `rankProgrammes`, `rankProducts`, `programmeBlocks`, `portfolioOrderOf`, `projectTree`, `projectsLanding`, `lastProgramme`, `portfolioBarWords`.
- [x] 5. The store (`stores/projects.ts`) and the side panel tree (`fleet/ProjectTree.tsx`), drawn by `FleetScreen` in place of the repository cards when the products read answers, with the Assign act for the Unassigned group. The repository cards stay behind a "By repository" switch kept per device, and are what an older server (no products read) shows (**D-9811**).
- [x] 6. The project page (`screens/ProjectScreen.tsx`) and the landing (`ledgers/ProjectsLanding.tsx`).
- [x] 7. The programme screen: its tab from the URL (`programme-tab`), the last-opened programme recorded, the portfolio bar above the header, the picker grouped by project with All programmes first and the ended folded.
- [x] 8. The Runs board's Stalled filter (`/runs?show=stalled`), the portfolio bar's "stalled" link.
- [x] 9. The palette: "Go to project…" and "Go to programme…", each a page of entries in the ranking's order.
- [x] 10. Guards: tsc (server, pwa), rings, single-definition, growth-check, deviation-refs, anchors, citations, ledger guard; the pwa suites touched; the floors suite for the home sets.

## Calls this wave made (within the design)

- **The bar says "Projects"**, as §5.1 and the operator's brief do; §6 call 11 still reads "Programmes" from before the project
  layer, and its order is kept (Projects, Throne Room, the rest; the phone's Projects, Waiting, Throne Room, Fleet, the rest).
  Until C6's Machinery menu the phone's other places shed to Search by width, never Projects, the Throne Room or the Fleet.
- **The home's no-Overlord place is renamed** `fleet` → `projects` in `HomeAnswer`, so "Go home", the wordmark and `/` land on
  Projects; the Throne Room rule (F11) is untouched. A server without `GET /api/products` lands on the Fleet, as before C1.
- **The desk's Fleet door (F5) retires**: the side panel beside every page is the sessions' place, so the wordmark is current on
  the Fleet and on a session again, with or without the Overlord's door. `homeSets.ts`' desk and phone cases and mutants H6, H40
  and H41 now pin the C1 rule (the Fleet back on a desk, the Throne Room after Waiting on a desk, the consent unread on a desk).
- **The portfolio bar's links name their scope** ("All programmes: 3 waiting on you"), so they are never read as one programme's
  count beside the Waiting card's link.
- **Refined's default bar draws six tabs below 1200 px**, so it sheds its words there too (`ROOMY_TABS` stays five).
- **`/programmes/all/waiting` redirects to today's `/waiting`** until C2 makes the All programmes scope its own page.
- **New files** sit in `ledgers/` (a feature directory may import `screens/programmeLifecycleWords.ts`, which `fleet/` may not), and
  `stores/projects.ts` takes context C5 in the architecture spec's map.

## Not in C1

The programme screen's tab contents (C2 to C5); the Waiting tab's All programmes scope and the bell (C2: `/programmes/all/waiting`
redirects to today's `/waiting` until then); the Machinery menu and the phone bar's More (C6); a session's spawn field (P2).

## Deviations found

- **D-9811** — the side panel keeps the repository cards. The design says the side panel "becomes" the project tree. The repository cards carry doors the tree has no
  place for yet (a repository's pool, add a workspace, archive the released workspaces, the landing line, the Released and
  Archived folds), so they are kept behind a "By repository" switch in the panel's head, kept per device, and they are what a
  server without `GET /api/products` shows (absence permits). The tree is the default whenever the products read answers.
  Follow-up: move those doors onto the project page's sources and retire the switch.
