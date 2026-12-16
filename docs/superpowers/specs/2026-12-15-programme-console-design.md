# Projects and the programme console: the console organised around projects and their programmes, not repositories

Status: draft for the operator's approval (2026-12-15).

## 1. Intent and why

The operator, and the Overlord, work on **programmes**: a programme's goals and definition of done, its plan (phases, epics,
checkpoints, tickets), and the waves that work through it. Runs, mail, claims, sessions, doctor output and the like are
**machinery**. The operator looks at them sometimes, but never as the place they start from.

Today the console is organised around the machinery:

- **Waiting on you**, **Inbox** and **Runs** are three top-level tabs, each listing everything across every programme.
- A **programme** has no entry in the navigation. Its screen (`/programmes/<slug>`) is reached only from a link inside another
  screen (a run, an item, a programme box on the Fleet), so a programme with no live coordinator, no open run and no open
  item cannot be found at all.
- One programme's business is spread over four places, each organised differently.

The operator's words: the current console is "so terrible at the moment and hard to navigate and use". They want the console to
be programme-centric, modelled on the console of an earlier orchestrator plugin they built (six views: a portfolio work map with
a programme switcher, runs and claims, waiting on you with option chips, decisions and deviations, operator model and doctor, and
history recall), and better than it.

A second ruling of the same day widens it: **Overlord stops being repository-centric.** Today a "project" in Overlord *is* one
repository: the side panel is one card per repository, a programme is a box inside its home repository's card, and LLM pools
and tracker links hang off a repository. The operator's model is instead:

- **Project** (the top level): what the operator owns and works on, e.g. a product. A project carries its **sources**: the
  repositories it has access to and works with, its LLM pools and lanes, and its integrations (Linear, Jira, Keryx, GitHub).
- **Programme**: a large body of work inside one project. A project may have several programmes running at once.
- **Sessions**: a programme's top session is its coordinator; its workers and reviewers fold under it.
- **A repository** is only a source: it may belong to **any number of projects** (the operator's ruling, 2026-12-15), and it
  carries no pools or integrations of its own.

The reference plugin works this way: projects at the top, programmes under them, the coordinator as each programme's top
session with its sub-sessions openable beneath.

## 2. Goals, non-goals and anti-goals

**Goals**

1. A programme is the first-class thing: **Programmes** is the first entry of the navigation, and the console's home page whenever no
   Overlord is designated (while one is, the Throne Room stays home, the operator's ruling of 2026-12-15).
2. Everything about one programme is on its screen, under tabs: its goals and plan, what waits on the operator, its decisions,
   its runs and claims, its history.
3. The operator can still triage everything that needs them across all programmes in one list, without visiting each.
4. Every programme can be found, ended, paused, handed over or reopened from its screen, including one with no coordinator.
5. The operator's notifications come from Waiting on you, and only from it (the operator's ruling, 2026-12-15).

6. **Projects are the top level** everywhere: the side panel, the picker, the landing, Settings. A repository is a source a
   project uses; pools, lanes and integrations are the project's.

**Non-goals**

- No change to what the coordination engine decides (runs, mail, items, the stall watch). The project layer (section 5.0)
  is new data and new readers; where a tab needs a read the server does not offer yet, it is added as a read.
- The Throne Room (the Overlord's conversation) stays as it is. Accounts stay where they are; which of them a project may use
  becomes the project's setting.
- No new decision powers: every act on these screens goes through the door it goes through today, with the same step-up.

**Anti-goals** (it would be a failure even if it worked)

- A programme screen that is a dashboard of machinery: runs, mail and claims must not crowd out the goals and the plan.
- Two lists of the same thing. The rule that the console draws one Waiting on you list (spec 2026-12-03 §2, D29) is kept: the
  programme's Waiting tab and the "All programmes" view are the same list under two filters, not two components; the same goes
  for calls, which live on the Decisions tab alone (call 7).
- Losing anything the old screens did: every act reachable today stays reachable, and every old link keeps working (a redirect
  per retired route).
- A notification for anything that is not an operator item.

## 3. Constraints

- The console's rings and ownership rules (CLAUDE.md): screens decide nothing; what is offered and counted is decided in the
  `*Words.ts` / L1 modules that already own it (`programmeHeadWords.ts`, `programmeLifecycleWords.ts`, `needsYou.ts`,
  `callWords.ts`, the Waiting list's readers). Extend those owners; add no second reader of a fact.
- Mobile-first PWA: every view works on a phone first; the desktop gets the wider layout.
- The design system is `@ccrc/ui` (its package also publishes as `@overlord/ui`); new parts are its components or follow its tokens.
- Old routes (`/waiting`, `/waiting/<id>`, `/runs`, `/runs/<id>`, the Inbox's route) are bookmarked and linked from pushes and
  digests: each keeps working, by redirect to its new home or by staying as a machinery page.
- The repository is public: nothing in the console's text names a private programme, project or person.

## 4. Approaches considered

- **A. A "Work" hub with a programme list beside tabs.** One top-level Work entry; a left column lists programmes and "All
  programmes"; the right side shows the chosen scope under tabs. Strong for triage across programmes, but it keeps "work" as the
  organising idea rather than the programme, and the left column costs a phone a whole screen.
- **B. One "Work" tab with sub-tabs** (Waiting, Runs, Inbox, Programmes), each filterable by programme. The smallest change, but
  a programme stays a page you drill into, and one programme's business is still split across sub-tabs.
- **C. Programme-centric** (chosen by the operator). The programme screen becomes the console's centre: a programme picker, the
  programme's tabs, and a portfolio bar across all programmes for triage. Machinery moves under one menu.

The operator chose C, and asked for it to be better than the reference plugin. A's one strength, triage across programmes, is
kept as the portfolio bar and the picker's "All programmes" scope (section 5.2).

## 5. The design

### 5.0 Projects, programmes and sources (the layer underneath)

**The model.**

| Thing | What it is | Holds |
|---|---|---|
| Project | the operator's unit of ownership (a product, a client, Overlord itself) | its name; its repositories (many-to-many); its LLM pool and the lanes it may use; its tracker integration (Linear team, Jira base and key, Keryx project); its programmes; its ad-hoc sessions |
| Programme | a large body of work in **one** project | goals, plan, waves, items, calls (unchanged) |
| Repository | a source: a git checkout on the fleet box | nothing project-specific; it may be in any number of projects |
| Session | a coordinator, worker, reviewer or ad-hoc session | the project it runs under, and the repository it works in |

**What changes underneath (today a "project" is a repository slug everywhere: registry ids `<wrapper>-<project>`, pools at
`~/.cc-sessions/pools/<project>`, `project_linking`, a programme's `homeProject`, a ticket's `project`):**

1. **A new entity for the operator's project.** Its code name must not collide with today's `project` (which stays the
   repository key on the wire and in ccd, so nothing existing breaks): the builder picks one (the designer's suggestion is
   `product`), and the console calls it "Project" while calling a repository "repository". One owner in the server (a
   store with a migration), with a membership table `(product, repository)`, many-to-many.
2. **A programme belongs to one project.** Its project is recorded when it starts (chosen by the operator, or inferred from its
   home repository when that repository is in exactly one project); existing programmes are assigned once (below).
3. **A session runs under one project.** A programme's sessions take the programme's project; an ad-hoc session takes the
   project it was started from. The session's project is a registry fact ccd writes at spawn (one writer), so placement can read
   it without asking the server.
4. **Pools, lanes and integrations move to the project.** Placement asks the session's project for its pool, not the
   repository; `_project_pool_state` keeps its four answers but reads the project's pool when the session carries a project, and
   today's per-repository pool only when it does not (an older session, an older ccd), so nothing in flight changes. Tracker
   links (`linkingOf`) are read per project the same way.
5. **Starting work** starts in a project: a programme in a project (its sources are the project's repositories), an ad-hoc
   session in a project and one of its repositories.

**The one-time move.** A migration seeds **one project per repository** that has sessions, programmes or settings today, each
holding that repository, carrying its pool and links, and owning the programmes whose home is that repository. The operator then
merges them in Settings › Projects (e.g. three repositories into one product). Nothing is lost if they never merge: every
project starts as today's repository.

**Calls on the project layer (the designer's, settled after the builder's second review, under the operator's autonomy
mandate of 2026-12-15; the operator may overturn any):**

- **P-a, where a project's pool lives.** The server owns projects, their memberships and their pools (one store, one writer).
  The fleet box learns them the way it learns account pools: the existing pool sync (`ccd-pool-sync.timer`, `$REG/pool-epoch`)
  carries the projects' pools too, and the server never pushes. **Fail safe, not shut:** a session whose project the synced
  epoch does not name is placed by today's per-repository rule (`$REG/pools/<repo>`), with one log line; it never refuses
  placement fleet-wide because a sync is late.
- **P-b, what a merge does.** Merging projects asks the operator which project's pool and Linear team the result keeps (the
  target's by default). The per-repository pool files are **frozen** at the seed: nothing rewrites them, and they apply only to
  a session that carries no project. Of `project_linking`, only the tracker facts (the Linear team and its workspace, the
  initiatives switch, the Linear owner) move to the project; the repository's own facts (visibility, slug, template) stay on
  the repository.
- **P-c, lanes.** "Allowed lanes" is dropped from this design: a project carries a **pool**, and the pool already decides which
  accounts (lanes) may serve it. The project page shows the pool's accounts for reading only.
- **P-d, a session's project.** ccd writes `$REG/<id>.product` once, at spawn, when the spawner knows it (a programme's dispatch,
  a start from a project in the console); it is the only writer, and ccd's placement reads only it. The server's view of a
  session's project is **derived**, never written twice: the bound programme's project if the session is a programme's
  coordinator, worker or reviewer; else the spawn field; else the repository's project when the repository is in exactly one;
  else **unassigned**. C1 may ship before P2: until sessions carry the field, the derivation answers from programmes and
  repositories alone.
- **P-e, a programme whose repository is in several projects** (or has no home repository): it is **unassigned** until the
  operator assigns it; the side panel shows an "Unassigned" group at its top with an Assign act, so goal 4 holds. A coordinator
  starting a programme in such a repository is not refused.
- **P-f, what the side panel lists.** Every programme that has not ended, with or without live sessions, under its project. A
  coordinator appears once, under the programme it is bound to (`programs.coordinator`), with "also runs <programme>" when it
  claims runs of another.

**Settings › Projects** lists projects; each opens to its sources: repositories (add from the box's checkouts, remove), LLM pool
and allowed lanes, tracker integration, and its programmes. Repositories are listed in one place too (Settings › Repositories),
each showing which projects use it.

### 5.1 Navigation and the side panel

```
Overlord_   Projects   Throne Room   ⋯ Machinery ▾                                 🔔 3   ⌘K   ⚙
┌ side panel ─────────────────────────────┐┌ main ──────────────────────────────────────────────┐
│ ▾ Product A         ⚑10                 ││ (the chosen project's page, or a programme's        │
│    3 repositories                       ││  console, or a session)                             │
│   ▾ functional-completion  ⚑10 ● 2 runs ││                                                     │
│      ● coordinator · alive · Opus       ││                                                     │
│        ▸ 2 workers · 1 reviewer         ││                                                     │
│   ▸ hardening              ⚑1           ││                                                     │
│   · other sessions (2)                  ││                                                     │
│ ▸ Product B         ⚑2                  ││                                                     │
│ ▸ Product C         ⚑3                  ││                                                     │
└─────────────────────────────────────────┘└─────────────────────────────────────────────────────┘
```

- **The side panel** (today's sessions column, `FleetColumn` → `FleetScreen` → `ProjectCard`, one card per repository) becomes
  a **tree of projects**: each project, its programmes, each programme's coordinator as its top session with its workers and
  reviewers folded beneath (expandable, as today's programme boxes fold workers), and the project's **other sessions** (ad-hoc,
  no programme) last. A repository never heads a group; it is shown on a session row as where that session works, and on the
  project as its source count. Projects are ranked by what needs the operator (5.2's ranking, lifted to the project: blocking
  items first, then the operator's order). On a phone the same tree is the Fleet screen.
- **Projects** is first in the bar. **The home page follows today's rule** (the operator's ruling, 2026-12-15): while an
  Overlord is designated, or its start consent is pending, the console opens on the Throne Room, whose Pause is the brake
  (`overlord/homePlace.ts`, ruling F11); otherwise it opens on Projects. Projects opens on the programme the operator last had
  open (kept per device), or, with none, on the project that most needs them.
- **A project's page** (tapping a project in the side panel or the picker): its programmes as cards (goal line, progress,
  waiting count, coordinator state), its other sessions, and its sources (repositories, pool and lanes, integrations) with a
  link to its Settings. A programme card opens the programme console (5.2 onwards).
- **Throne Room** stays.
- **Machinery ▾** holds the old cross-programme screens, unchanged, for when the operator wants the raw view: **Runs** (all
  runs), **Inbox** (all mail), **Flows**, **Archive**, **Accounts**, **Docs**, and **Doctor**. The menu is ordinary navigation, not a
  second home: nothing in it is needed for the daily loop.
- **The bell** counts open Waiting on you items, exactly as the Waiting badge does today, and its list is those items. Nothing
  else rings it (goal 5).
- **⌘K** (the existing command palette) gains "Go to project …" and "Go to programme …", ranked as in 5.2.

### 5.2 The programme header and the portfolio bar

```
┌ Portfolio:  14 active · 3 stalled · 37 waiting on you (5 blocking)                                   ┐
│ Programme ▾  programme-a           Active 2/4  Open runs 2  Stalled 0  Waiting 10     │
│              active · coordinator: alive · spec ↗                  [Refresh] [Pause] [Hand over] [End] │
└───────────────────────────────────────────────────────────────────────────────────────────────────────┘
  Work map │ Waiting on you 10 │ Decisions 3 │ Runs & claims │ History
```

- **The portfolio bar** (one line, across all programmes) is the triage summary: active programmes, stalled runs, items waiting
  on the operator and how many of them block work. Each figure is a link: "waiting on you" opens the Waiting tab in the
  **All programmes** scope, "stalled" opens the Runs board (Machinery), which gains a Stalled filter.
- **The picker** lists every programme that has not ended, **grouped by project**, plus "All programmes" at the top and, folded
  below, the ended ones. Its list is every programme (`GET /api/programmes`); only its order comes from the portfolio.
  Each row shows the programme's waiting count and a stalled mark. Rows are **ranked by what needs the operator**: blocking
  items, then any open items, then stalled runs, then the rest by last activity. This ranking is one decider, reused by the
  landing choice and ⌘K.
- **The counters** are today's four (`programmeCounters`); each opens its tab.
- **The lifecycle acts** sit in the header: Pause or Resume, Hand over, End, Reopen (programme lifecycle W6, #5083). They are
  offered on every programme, including one with no coordinator.
- **The coordinator line** says whether the programme has a live coordinator, a sleeping one, an archived one, or none,
  with the hand-over act beside it when it has none (this is the case that stranded two programmes on 2026-12-15).

### 5.3 The tabs

**Work map** (the default). Today's work map, kept and improved:

- The goals panel: the "in short" line, the spec link, ticket and checkpoint progress bars, the numbered definition of done.
- The tree: phase → epic → checkpoint → ticket, expandable, with each node's state.
- **Better than the reference:** each ticket shows its live work inline. Its wave's run state, the worker's state (working,
  idle, stalled, asleep) and the time of its last move appear as one chip; tapping the chip opens the run in a side drawer
  rather than leaving the page. A node that an operator item blocks carries that item's badge, so "what is stuck and why" is read
  on the map itself.
- The phase and epic rows show their wave range and progress.

**Waiting on you.** The one Waiting on you list, filtered to this programme (the "All programmes" scope shows it unfiltered).
Today's list moves here whole, with its acts (tick, answer, option chips, secret, overturn of a big call where it belongs to an
item). It is the same component the old `/waiting` route drew, so D29 holds.

**Decisions** (new tab). What the coordinator decided on the operator's behalf and what is decided about the programme:

- the coordinator's recorded calls (`calls record`): big calls first, each with Seen and Overturn (the existing doors and
  `OverturnSheet`), routine ones folded;
- the programme's deviations (D-N) with their one-line titles;
- the end proposal, when there is one.

**Runs & claims.** Today's tab (the runs table with its Finished fold, the claims with Break, stored secrets), plus the
programme's mail threads as a folded section. This is where the programme's machinery lives.

**History** (new tab). A time-ordered list of the programme's events: lifecycle edges (started, paused, ended, coordinator
changes), runs opened and closed, checkpoints met, items raised and settled, calls recorded. Filterable by kind. It reads the
existing stores; a read that the server does not offer yet (the programme's lifecycle events) is added as a read-only route.

### 5.3a What a ticket's name opens (the operator's adjustment, 2026-12-15)

Tapping a task's (ticket's) **name** on the work map, an epic page, or anywhere a ticket is named opens **the ticket itself**:

| The ticket's project is linked to | Tapping the name opens |
|---|---|
| **Keryx** | the Keryx ticket, **rendered inside Overlord** in the side drawer (title, description, status, comments), with "Open in Keryx ↗" for the full page |
| **Linear** | the bound Linear issue (its identifier and URL already ride the plan's bindings), in a new tab |
| **Jira** | the bound Jira issue, in a new tab |
| nothing | the ticket's **brief**: the wave brief its run was dispatched with (or the plan's ticket text and its task note when no run has one yet), in the Docs drawer |

- One reader decides it (L1, beside the plan view's readers): the ticket's binding, else its project's tracker link, else the brief.
  A ticket with a binding that cannot be read says so and still offers the brief; it is never a dead link.
- The live chip beside the name (5.3) keeps opening the **run**; the name opens the **ticket**. Two targets, two places to tap.
- **Project tracker links.** Today a project's linking holds its Linear team only (`linkingOf`, `project_linking`). It grows one
  field, the project's tracker (`linear | jira | keryx | none`) and, for Jira and Keryx, the base address and the project key.
  It is the operator's setting on the project's linking card (Settings), like the Linear team is today.
- **Keryx inside Overlord** reads the ticket through a Keryx port (an adapter over Keryx's API, read-only, behind the console's
  sign-in), shaped like the Linear hierarchy's reads. Until Keryx's API is reachable from the server, the drawer shows the link
  out instead.
- **Jira** is link-out only in this design: no Jira binding exists, so a Jira ticket is named by key on the plan ticket (the
  coordinator records it, as it records a Linear identifier) and opened at `<base>/browse/<KEY>`.

### 5.4 Autonomy: fewer questions, and trust in what coordinators decide alone

The operator's second concern (2026-12-15): coordinators send them questions they should answer themselves. A census of one
week's operator items on one fleet found 73% did not need the operator: 61 were server notices, 44 were judgements the
coordinator could have made, 27 were acts it could have done, 15 were duplicates or stale. The server-side causes are fixed
outside this console (the raise refuses an ask the operator does not need, server notices become one item per subject, renewal
notices go to the session, the Overlord's start is repaired so it settles what it may). This console carries three parts of it:

1. **"Decide this yourself" on every Waiting item.** Beside Tick and Answer, an act that sends the item back to its coordinator
   with the operator's words: "this was yours to decide; record the call and continue". It withdraws the item, queues the
   message on the coordinator's mail, and records the operator's ruling in the programme's Decisions, so the same kind of ask
   is answered by the record the next time (the coordinator rule already requires searching earlier calls and rulings first).
   O1, O2 and O4 items do not offer it.
2. **The Decisions tab is the counterweight.** A coordinator that decides alone records the call; the operator sees every big
   call there, marks it Seen or overturns it. Deciding alone is safe because it is visible and reversible, and the tab says so in
   its header.
3. **An asks measure per programme.** The Decisions tab shows, for the last 7 days, how many items the programme raised, how
   many the operator answered, and how many were sent back with "Decide this yourself" or withdrawn unanswered. A programme
   whose coordinator over-asks is visible at a glance, and the portfolio bar marks it.

### 5.5 Phone layout

- The portfolio bar becomes a single tappable line; the picker is a sheet.
- The header's acts collapse into a "⋯" menu beside the programme's name.
- The tabs become a horizontally scrolling segmented control; the work map's drawer becomes a full-height sheet.

### 5.6 Routes

| Route | Shows |
|---|---|
| `/programmes` | the landing choice (5.1) |
| `/programmes/<slug>` | that programme, Work map |
| `/programmes/<slug>/<tab>` | that programme, one tab (`work`, `waiting`, `decisions`, `runs`, `history`) |
| `/programmes/all/waiting` | the All programmes scope of Waiting on you |
| `/programmes/all/runs` | redirects to `/runs` (call 12) |
| `/waiting` → `/programmes/all/waiting`; `/waiting/<id>` | stays: one item's page, now with a link to its programme's tab |
| `/runs`, `/runs/<id>`, the Inbox route | stay, under Machinery |

`all` is refused as a programme slug by the slug grammar's owner (`shapeProgramSlug`), so the scope can never name a programme.

## 6. What the builder decides, and what is left

**Calls made in this design (the operator may overturn):**

1. Within Programmes, landing on the last-opened programme, else the one that most needs the operator (5.1).
2. The picker's ranking order (5.2).
3. Mail lives in Runs & claims as a folded section rather than a tab of its own (the operator called mail machinery).
4. Doctor joins the Machinery menu rather than a programme tab: it is about boxes, not one programme.
5. The work map's live chips and blocking badges (5.3) are the "better than the reference" additions; the Operator model
   view of the reference is left out of the programme screen because the console keeps the operator's settings in Settings.

**Calls settled after the builder's review (each the designer's call unless marked):**

6. **Notifications are the console's.** The operator's ruling ("notifications in programmes come from Waiting on you") is read
   as: the programme's badges, the bell's count and its list are Waiting on you items only. The server's phone pushes (a
   question raised, a turn ended, a release, the stall watch's third rung, the digest) are unchanged, and their on/off switch
   stays in Settings › Notifications. Mail addressed to the operator shows in its programme (Runs & claims, folded) and in
   Machinery › Inbox; it carries no top-level badge.
7. **Calls move to Decisions.** The coordinator's big calls, with Seen and Overturn (`callWords.ts`, `OverturnSheet`), leave
   the Waiting list and live on the Decisions tab alone, so there is one list of calls. The call address (`callPath`,
   `?call=<id>`) redirects to the Decisions tab of the call's programme; pushes and digests keep working.
8. **No deviations on the Decisions tab** in this design: no read gives a programme's deviations with titles, and the ledger
   read is box-token only. It is left for a later wave.
9. **One ranking, extended, not a second one.** The picker, the landing choice and ⌘K use the Throne Room's portfolio order
   (`portfolioWords.ts`, `GET /api/portfolio`, which the operator ranks), with one rule placed before it: a programme with a
   blocking item comes first. The picker's list is `/api/portfolio`'s.
10. **This design replaces the programme lifecycle plan's W6 screen pieces** (the coordinator line, History, End/Reopen,
    Repair and Re-file in the header, the chips). History extends the existing `GET /api/programmes/:slug/history` route (it
    already merges lifecycle events with runs) with checkpoints met, items raised and settled, and calls recorded; nothing is
    merged in the browser. The "Coordinators with no programme" list goes to Machinery.
11. **The bars.** The desktop rule that Fleet is not in the bar while the sessions column sits beside every page (D25) holds;
    "Fleet" in 5.1's sketch is the phone's. Both desktop skins (Instrument's top bar, Refined's app bar) get the same entries
    in the same order: Programmes, Throne Room, Machinery ▾. The phone bar is Programmes, Waiting (one tap to the All
    programmes Waiting tab, with the badge), Throne Room, Fleet, and More (Machinery).
12. **`/programmes/all/runs` is a redirect to the Runs board** (`/runs`); there is no unfiltered Runs & claims view. The
    portfolio bar's "stalled" link lands on the Runs board's stalled filter.

**Left to the builder:**

- The exact visual treatment within `@overlord/ui`.
- How the programme's history read is shaped (one route returning typed events), within the constraint that it only reads.
- The order of delivery, in waves that each leave the console usable:
  - **P1, the project layer:** the project entity and its repository membership, the one-time seed (one project per
    repository), a programme's project, Settings › Projects (create, merge, add or remove repositories).
  - **P2, sessions and sources move to the project:** a session's project written at spawn; pools, lanes and tracker links read
    per project, with the per-repository fallback for older sessions.
  - **C1, the side panel and navigation:** the project tree in the side panel and on the phone's Fleet screen, Projects in the
    bar, the project page, the programme picker grouped by project with All programmes and the ranking, the redirects.
  - **C2:** the Waiting tab and the bell. **C3:** Decisions. **C4:** History.
  - **C5:** the work map's live chips and blocking badges, a ticket's name opening its brief or Linear issue.
  - **C6:** the Machinery menu and retiring the three old top tabs.
  - **C7:** tracker links per project with Jira link-out and Keryx rendered inside Overlord (Keryx needs its API reachable from
    the server).
  P1 must land before C1 (the side panel groups by it); P2 can run beside C1 to C4.
- The code name of the new project entity (5.0); the designer suggests `product`.
- The Keryx port's exact reads, once Keryx's API is known.
