# Projects checks: the public-text check reads every team key, and a session's project places it only for its own repositories

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** two correctness fixes in code Projects P2 added. (1) The plan verbs' public-text check judges a text against
every distinct team key that speaks for it (the project's and the issue's own), not one. (2) A session's project
(`--product`, `$REG/<id>.product`) places a session only when the session's repository is one of that project's
repositories; otherwise the session is placed as a session with no project is.

**Architecture:** fix 1 changes the one decider (`textFactOfTeam`, `server/src/linear/planSyncPolicy.ts`) to answer every
fact that speaks for a text, and every caller goes through it. Fix 2 adds one L1 decider for dispatch's `--product`
(beside `planCreateProduct` in `server/src/workspaceCreate.ts`, C4) fed by one new store read of a project's repositories,
and on the fleet box gives the products projection the project's repositories so `_product_pool_source` (the one reader)
can test membership. No new ccd verb, no new capability token, no wire field.

**Tech Stack:** TypeScript (server, vitest), bash (ccd), python3 inside `ccd/ccd-pool-sync`.

**Spec:** `docs/superpowers/plans/2026-12-16-projects-p2.md` (table of owners, D-9812 to D-9815, call P-d) and
`docs/superpowers/specs/2026-12-15-programme-console-design.md` (§5.0: a project holds its repositories, its pool source and
its Linear team). CLAUDE.md's account-pools paragraph.

## Global Constraints

- ccd is the authority for placement; the server never places a session or writes a marker. Untagged is unconstrained,
  tagging only tightens, and an undecidable read never folds into `untagged`.
- A products projection defect places by the session's own repository (call P-a, fail safe), never refuses and never
  answers `untagged` on its own: the repository's tag is read through `_project_pool_state`, its four words unchanged.
- Zero new ccd verbs. No home is edited (R7). Never run ccd against the live HOME: `makeCcdHarness` only.
- One writer per fact: `product_repositories` stays `productsStore.ts`'s; `$REG/product-pools` stays `ccd-pool-sync`'s;
  `$REG/<id>.product` stays `cmd_ws_add`'s; `_product_pool_source` stays the projection's one reader.
- Public repository: plan, note, commits and PR describe what each check reads; no other project, lane or host name.
- Tests through `ccrc test --`, vitest with `--maxWorkers=2`, from inside `server/`.

## Measured: who shares defect 1

| Caller | Second key it can meet | Shares the defect? |
|---|---|---|
| `planRoutes.ts` `textRefusal` (door of every plan verb) | only the handed-issue close passes `handed.teamKey`; its project's key comes from `linkingFor(project, programme)`, which overlays the programme's project's `trackerOf` team (D-9814), so the two can differ | **yes**, on the handed close; every other call passes no issue team and answers as today |
| `textFactsOf` (`planSync.ts` drift restore's comment) | the binding's `teamKey` against each owning project's fact; a bound issue whose team differs from its project's (moved, or the project's tracker source changed) | **yes** |
| `inboundLane.ts` `textRefusal` (close comment re-check) | `row.teamKey` against `linkingOf(project)`, where `project` is the owner of that team in the row's own workspace | goes through the decider; the keys are equal by how the owner is found, so no answer changes |
| `planSyncSteps` (`d.facts`, `tpl.fact`) | not a caller of either function: it judges by the project facts only; a bound issue's binding may still name another team | measured in Task 1, Step 2b (Ruling 3) |

## Rulings (the coordinator, on this plan)

1. **ccd's read of a project's repositories: yes** to the shape. ccd cannot read them today: `$REG/product-pools` carries
   `prod <id> <source|->` only, though `GET /api/pools/epoch` already serves `products[id].repositories` (P2). The same
   writer, `ccd-pool-sync`, adds one line per membership, `repo <id> <repository>`, to the same file from the same answer;
   `_product_pool_source <id> <repository>` answers the project's pool only when a `repo <id> <the session's repository>`
   line stands, else the reason `does not hold repository <r>`, and the caller places by the repository exactly as for any
   other projection reason (one note per session per reason). No new file, verb or token. Conditions, each a test or a
   measurement in the task note: (a) convergence: the sync rewrites the file when the epoch is unchanged but the rendered
   content differs; (b) the upgrade window: measure what a supervisor tick does to a live session whose pool side changes
   from the project's pool to the repository's (note only, strand, or swap); a strand or a swap stops Task 3 and is mailed
   to the coordinator before it lands; (c) vocabulary: `run.project`, `product_repositories` rows, the epoch's
   `repositories` and ccd's `$project` are the same string, and one test seeds a project through the real repositories door
   (`POST /api/products/:id/repositories`) whose repository then passes `productArgvOf`.
2. **The console create: yes.** Refuse `409 repository-not-in-product` through `productArgvOf`, with no ccd run. The word
   means what it means at the products door it comes from: a repository named in the request is not one of that project's
   repositories. The console's create sheet shows a 409 it has no word for through its `other` sentence
   (`classifyAddError`, `pwa/src/fleet/workspaceAddWords.ts`), so no PWA words change.
3. **`planSyncSteps`: measure first** (Task 1, Step 2b). A binding in team `BBB` under a public project keeping `AAA`, and a
   step that updates that bound issue with a text naming `BBB-1`: if a step is sent today, its facts go through
   `textFactsOfTeam` with the binding's team in Task 1; if no step can reach such an issue, it is left, and the task note
   says why.

4. **Ruling 1 amended after Task 3's Step 0 (P and Q).** Step 0 measured that one supervisor tick SWAPS a live session whose
   pool side moves to a repository tag its account does not serve (`_auto_swap_check` → `_pool_ok` 1 → the auto-pool
   affinity swap through `_dispatch_swap`, behind the usual gates). `repo` lines inside `$REG/product-pools` would make an
   older reader read the whole projection malformed after a rollback, and a newer reader meeting an older file before its
   first pull would read every project session as a non-member: both would swap sessions fleet-wide. **P (yes):** the
   membership goes in a sibling file, `$REG/product-repos`, from the same `ccd-pool-sync` pull; `$REG/product-pools` stays
   byte-identical to main's; a sibling that is absent, unreadable, torn, stale, malformed, of another epoch than
   `product-pools`, or silent about the project, is membership UNMEASURED, which keeps today's P2 answer (the project's pool)
   with one note per session. **Q (accepted):** after an install, a live session whose project does not hold its repository
   is moved by the normal gated auto-pool swap to its repository's pool, as it was placed before P2 (as built: see the
   steady state below); no hold is built. The
   seven conditions are Task 3's tests.

Also ruled: characterize first in Tasks 2 and 3 too (green-before pins of today's `--product` argv and today's
`ccd-product-pool` placements); no growth waiver is pre-ruled, so a growth-check trip is mailed to the coordinator with the
measured growth.

## Mixed versions (fix 2's ccd side, Ruling 1)

| Box | Answer |
|---|---|
| newer server, older ccd | the server withholds `--product` for a repository the project does not hold; an older ccd places as P2 does |
| older server (P2 or later), newer ccd | P2's epoch already carries `repositories`, so the newer writer writes `$REG/product-repos` and the reader tests membership |
| server before P2 | no `products` key: neither file is written, every session placed by its repository, as before |
| newer files, older ccd (a rollback) | the older reader never reads `$REG/product-repos`, and `$REG/product-pools` is byte for byte what it reads today, so the files themselves change nothing; but after Ruling 4 Q's steady state, the older reader reads the project's source tag directly, so a session with a `.product` whose project the membership file said does not hold its repository is placed by its project's pool again, under Review Focus 5's qualifier (while `product-pools` is whole, in its lease and names the project with a source repository); the existing tick may then move it, an `auto-home` return included (see the steady state below), and a roll-forward changes its pool once more; other sessions, except D-9890's row, are placed alike by both builds (accepted, calls 6165, 6173 and 6185) |
| older files, newer ccd (an upgrade before the first pull) | `product-pools` present, sibling absent: membership unmeasured, today's P2 answer (the project's pool), one note per session; the first pull writes the sibling |
| a box with no `ccd-pool-sync` timer (role `both` or `server`), or a fleet box before its first pull | no `product-pools`: every project session places by its repository, as P2 does today ("has no products projection"); the sibling is never asked |

No new capability token: the server neither sends nor reads anything new from ccd.

**Steady state (Ruling 4, Q).** Once the sibling arrives, a live session whose project does not hold its repository reads
as a non-member and is placed by its repository's pool. That is what this wave changes. How the existing tick then moves a
session whose pool changed is unchanged, and is in `ccd/ccd#_auto_swap_check`, `ccd/ccd#_swap_target` and
`ccd/ccd#_affinity_cur_serves`. It may re-seed the session's home, swap it off an account that fails the pool rule, return it
to a re-seeded home as an `auto-home` swap, or strand it at a hard block where no account serves the pool. The swap log
records these moves.

## Review Focus

1. Two team keys equal but for case (`abc` and `ABC`): one fact, the answer of today.
2. A private repository whose handed issue sits in another team: the text passes (the issue's key is judged under the
   repository's mode, which is the owner's; D-9886).
3. A project with no repositories (just created, or every repository removed): dispatch sends no `--product` and journals
   `product-omitted:repository-not-in-product`.
4. A box where `product-pools` stands but the sibling does not yet (the newer reader before its first pull): the
   project's pool, as today, noted once per session, never refused and never moved.
5. A repository removed from a project after a session was minted with its `.product`: the next measured read places it
   by its repository. An unmeasured read returns it to the project's pool while `product-pools` is whole, in its lease and
   names the project with a source repository (`_product_pool_source`); otherwise it stays placed by its repository. The
   membership file cannot answer:
   - in the window between the two renames of a pull whose epoch moved;
   - after a failed sibling write: with the epoch moved, until a write succeeds; with it unmoved, the old file answers until
     its lease lapses, then cannot answer until a write succeeds;
   - after `product-pools` fails to render or install while the sibling installs (when the epoch moved).

   A flip changes which pool the session is placed by, and the existing tick may then move it as in the steady state
   above; the next measured read changes it back. The swap cooldown (`SWAP_COOLDOWN`, 900 s) spaces swaps, not a home
   re-seed. `.productnote` keeps one reason, so a flip logs again. The same holds for a `--product` given by the operator's hand or by a top-level
   session's own `ccd ws-add --product`, and for a session minted before this build (accepted, calls 6165 and 6173). A
   rollback is its own mechanism (Mixed versions).

---

### Task 1: the public-text check reads every team key

**Files:**
- Modify: `server/src/linear/planSyncPolicy.ts` (`textFactOfTeam` → `textFactsOfTeam`, `textFactsOf`, new `textVerdictOf`,
  `textRefusalOf` derived from it)
- Modify: `server/src/coord/planRoutes.ts` (`textRefusal`), `server/src/linear/inboundLane.ts` (`textRefusal`)
- Test: `server/test/plan-sync-policy.test.ts`, `server/test/plan-routes.test.ts`

**Interfaces:**
- Produces: `type TextFact = { teamKey: string | null; mode: LinkingMode }`;
  `textFactsOfTeam(owner: TextFact | null, issueTeam: string | null): TextFact[]`: `owner === null` →
  `[{ teamKey: issueTeam, mode: 'unknown' }]`; `issueTeam === null` or equal to `owner.teamKey` ignoring case → `[owner]`;
  else `[owner, { teamKey: issueTeam, mode: owner.mode }]`.
  `textVerdictOf(texts: readonly string[], facts: readonly TextFact[], privateKeys: readonly string[]): ReturnType<typeof publicTextVerdict>`
  (the first refusal in fact order, else `{ ok: true }`); `textRefusalOf` answers its `class` or null.

- [ ] **Step 1: characterize.** In `plan-routes.test.ts`, pin today's refusal detail of a plan verb whose text names its
  project's own tracker id (`tracker id: KEY-1`), green on this branch before any change.
- [ ] **Step 2: failing tests.** `plan-sync-policy.test.ts`, describe `textFactsOfTeam (D-9886)`:
  `textFactsOfTeam({teamKey:'AAA',mode:'public'},'BBB')` equals `[{AAA,public},{BBB,public}]`; `(…,'aaa')` equals
  `[{AAA,public}]`; `(null,'CCC')` equals `[{CCC,unknown}]`; `({AAA,private},'BBB')` equals `[{AAA,private},{BBB,private}]`;
  `textRefusalOf(['dup of BBB-7'], textFactsOfTeam({AAA,public},'BBB'), [])` is `'tracker id'`; with `{AAA,private}` null.
  `textFactsOf` with a public project fact `KEY` and a ticket binding of team `BBB`: includes `{ teamKey: 'BBB', mode: 'public' }`,
  and `textRefusalOf(['see BBB-1'], …)` is `'tracker id'`. Replace the old `textFactOfTeam` cases with these (same rows).
  `plan-routes.test.ts`: the handed close of an issue in team `BBB`, its project keeping team `AAA` (public), with a why that
  names `BBB-12`, is refused `linear-text-public`, detail `tracker id: BBB-12`. (As built: this route case is in
  `plan-inbound.test.ts`, beside the handed-close route's other cases, with issue `AAA-12` in a project of team `CCC`.)
- [ ] **Step 2b: measure `planSyncSteps` (Ruling 3).** In `plan-sync-policy.test.ts`, a snapshot whose ticket's project
  is public with team `AAA` and whose ticket binding is `bound` in team `BBB` with a stale fingerprint (so an update is
  due), the ticket's body naming `BBB-1`: assert the ticket's step is a `skip` with `why: 'text-public'`. Do the same for a
  review note on that bound ticket (no `note` step). Record in the report whether each passes today (a step is sent) or is
  already skipped. A step sent today makes the assertion a red-first test fixed in Step 4 (`d.facts` and `tpl.fact`
  expanded through `textFactsOfTeam` with the binding's team key); a skip today keeps the test as a pin and the task note
  says why no step reaches such an issue.
- [ ] **Step 3: run, see red** (`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/plan-sync-policy.test.ts test/plan-routes.test.ts`):
  the new cases fail, the characterization passes.
- [ ] **Step 4: implement.** The three callers take `textFactsOfTeam` (spread or flatMap); `planRoutes.ts`'s `textRefusal`
  asks `textVerdictOf` and keeps its detail shape; it imports no `publicTextVerdict` any more. `planSyncSteps` only as
  Step 2b found.
- [ ] **Step 5: run green**, plus `test/plan-inbound.test.ts` and `test/linking-final-fixes.test.ts`.
- [ ] **Step 6: measure red.** Revert `textFactsOfTeam` to answer `[owner]` alone; the Step 2 cases go red; restore.
- [ ] **Step 7: commit** `fix(plan): the public-text check judges a text against every team key that speaks for it (D-9886)`.

### Task 2: dispatch passes a project only for one of its repositories

**Files:**
- Modify: `server/src/coord/productsStore.ts` (new read), `server/src/coord/store.ts` (its `CoordStore` method),
  `server/src/workspaceCreate.ts` (new decider), `server/src/coord/dispatch.ts` (the `--product` composition),
  `server/src/server.ts` (the console create, Ruling 2)
- Test: `server/test/products-store.test.ts`, `server/test/workspace-create-plan.test.ts`,
  `server/test/dispatch-product-argv.test.ts`, `server/test/workspace-create.test.ts`, `server/test/products-routes.test.ts`

**Interfaces:**
- Produces: `productRepositoriesOf(db: DatabaseSync, id: number): string[]` (sorted; `[]` for an unknown id) and
  `CoordStore.productRepositoriesOf(id)`.
  `type ProductOmitted = 'repository-not-in-product' | 'no-product-argv-cap'`;
  `productArgvOf(read: { product: number; repositories: readonly string[] } | null, repository: string, capOk: boolean): { product: number | null; omitted: ProductOmitted | null }`:
  null read → `{null, null}`; repository not in `repositories` (exact match) → `{null,'repository-not-in-product'}` whatever
  the cap; else no cap → `{null,'no-product-argv-cap'}`; else `{product, null}`.
  Dispatch journals `product-omitted:<omitted>` when `omitted` is set.

- [ ] **Step 0: characterize.** Before touching any fixture, confirm `dispatch-product-argv.test.ts` and the console
  create's product cases in `workspace-create.test.ts` pin today's argv (`--product <id>` with the cap, nothing and the
  `no-product-argv-cap` event without it) and run green on this branch; add the pin where a case is missing.
  Fixtures whose project does not hold the run's repository (today they still send `--product`) are re-seeded so the
  project holds it, and that change is a commit of its own, green before Step 1.
- [ ] **Step 1: failing tests.** `products-store.test.ts`: `productRepositoriesOf` answers `['repo-a','repo-b']` for a
  project created with `['repo-b','repo-a']`, `[]` for an unknown id. `workspace-create-plan.test.ts`: the four rows above.
  `dispatch-product-argv.test.ts`: a programme assigned to a project whose repositories do not include `demo` mints with no
  `--product` in the `ws-add` argv and journals `product-omitted:repository-not-in-product`, with or without
  `product-argv-v1`; a project holding `demo` still sends `--product <id>` (the existing case).
  `workspace-create.test.ts`: a create naming a project that does not hold the path's repository answers
  `409 repository-not-in-product` and runs no ccd. (As built: this route case is in `workspaces-product-route.test.ts`, the
  console create's own product route suite; `workspace-create.test.ts` is unchanged.) `products-routes.test.ts` (Ruling 1c): a repository added through
  `POST /api/products/:id/repositories` is read back by `productRepositoriesOf` as the same string, and
  `productArgvOf({product, repositories}, <that string>, true)` answers the project.
- [ ] **Step 2: run, see red.**
- [ ] **Step 3: implement.** Dispatch reads `productOfProgramme` and, when non-null, `productRepositoriesOf`, asks
  `productArgvOf(read, run.project, capSupported(…, PRODUCT_ARGV_CAP))`, and only acts on its answer.
- [ ] **Step 4: run green**, plus `test/products-routes.test.ts` and `test/dispatch-child-argv.test.ts`.
- [ ] **Step 5: measure red.** Make `productArgvOf` skip the membership test; the dispatch and decider cases go red; restore.
- [ ] **Step 6: commit** `fix(dispatch): a session's project is passed only when the project holds the run's repository (D-9887)`.

### Task 3: ccd places by a project's pool only for its own repositories (Ruling 1)

**Files:**
- Modify: `ccd/ccd-pool-sync` (render the sibling `$REG/product-repos` after `product-pools`), `ccd/lib/pool-set.sh` (the
  sibling's one reader; `_product_pool_source` takes the repository), `ccd/ccd` (the `ws-add` call site passes `"$project"`),
  `server/src/server.ts` (the epoch route's comment names both files)
- Test: `server/test/ccd-pool-sync.test.ts`, `server/test/ccd-product-pool.test.ts`, `server/test/pool-accounts-route.test.ts`

**Interfaces (Ruling 4, P):**
- `$REG/product-pools`: unchanged, byte for byte (condition 1).
- `$REG/product-repos` grammar: `epoch <n>` / `issued <n>` / `lease <n>` / `product <id>` (one per project the file covers,
  every project of the answer) / `repo <id> <repository>` (one per membership) / `end`; `<id>` and `<repository>` take the
  `prod` line's grammars; a `repo` line whose id has no `product` line, a repeated `product` id or `repo` pair, a repeated
  header field, an unknown key or a missing `end` is malformed. Its name spelled once on each side, as `product-pools` is
  (`PRODUCT_REPOS_NAME` in `pool-set.sh`, beside `PRODUCT_POOLS_NAME`; the writer's own variable beside `PRODUCTS_NAME`).
- Writer: from the same answer, after `product-pools` is rendered and installed (its code path untouched). `products`
  absent → writes nothing (as today). A row whose `repositories` is absent or not a list of strings, or a rendered document
  of 65536 bytes or more, leaves the sibling as it was (it lapses at its lease); a repository off the grammar is skipped; the
  epoch, issued and lease are the answer's (the same three numbers `product-pools` carries). Written when its render
  and its install succeed (a staging failure, a directory at the path or a failed rename leaves it as it was, with a WARN),
  epoch unchanged or not (condition 4). Neither file is written on a curl failure or a non-200 answer, an account
  document the sync does not recognise or cannot stage or install, or a products row that is not an object or has a bad id.
- Reader: `_product_repos_member <project-id> <repository> <product-pools epoch>` → `PRODUCT_MEMBER` = `member` | `not-member`
  | `unmeasured`, with `PRODUCT_MEMBER_WHY` for `unmeasured` (`has no project membership file (<f> absent)`, `is in an
  unreadable project membership file`, `is in a malformed project membership file`, `is in a stale project membership
  file`, `is in a project membership file of another epoch`, `is not in the project membership file`). Bounded and
  fork-free, `_product_pool_source`'s discipline. `_product_pool_source` keeps its parse and records the epoch value it read.
- `_product_pool_source <project-id> <repository>`: as today until a named project with a source repository is found
  (every earlier reason unchanged, and `-` still falls back). Then: `member` → today's answer (the source's tag);
  `not-member` → `PRODUCT_POOL_WHY="does not hold repository <repository>"` (the caller falls back to the repository, as
  for any reason); `unmeasured` → today's answer AND `PRODUCT_POOL_NOTE="membership unmeasured: <why>"`, which each caller
  logs through `_product_note` (one line per session per reason, `$REG/<id>.productnote`) with the text
  `ccd: note: <id>: placed by its project's pool (<source>) — <reason>`; never untagged, never a refusal.

- [ ] **Step 0: characterize and measure.** Confirm `ccd-product-pool.test.ts` pins today's placements (a projection naming
  the project places by its source's tag; every fall-back reason places by the repository's tag) green on this branch.
  Measure (a): does `ccd-pool-sync` rewrite `$REG/product-pools` when the epoch is unchanged and the rendered content
  differs? Measure (b), through the harness: a live session whose `.product` placed it on its project's pool meets the newer
  reader with an older-format file, so its pool side becomes its repository's; what does one supervisor tick do (note only,
  strand, or swap)? Write both answers in the report. **A strand or a swap stops this task:** report BLOCKED with the
  measurement, and the controller mails the coordinator before any of Steps 1 to 6.
  **Done:** (a) the sync rewrites each file when its render and its install succeed, nothing compares the epoch; (b) a swap (case 2), so Ruling 4
  replaced the shape. An undecidable tag is a note only on a quiet tick; at a limit, the hard-blocked path strands the
  session (`_swap_target` rc 4, `_strand_mark`), the existing rule for that repository's tag (call 6165). `ccd-product-pool.test.ts` already pinned every placement (38 green).
- [ ] **Step 0b: characterize `product-pools`' bytes (condition 1).** In `ccd-pool-sync.test.ts`, pin the exact bytes the
  sync renders into `$REG/product-pools` for an answer with two projects (one with a source and repositories, one with
  none), green before any change; this test is not edited afterwards.
- [ ] **Step 1: failing tests** (fixture HOMEs through `makeCcdHarness`; each names its condition).
  `ccd-pool-sync.test.ts`: (P) the sibling's exact bytes for that answer (`product <id>` for both projects, `repo` lines
  for the one with repositories); (4) same epoch with the sibling absent, one pull writes it; same epoch with new
  repositories, one pull rewrites it; (P) `repositories: 'x'` leaves the sibling as it was and still writes `product-pools`
  and the epoch document; an answer without `products` writes neither.
  `ccd-product-pool.test.ts`, a session of `repo-a` whose `.product` names project 7 with source `repo-b`: member (`repo 7
  repo-a`) places by `repo-b`'s tag, no note; (2) a sibling naming `product 7` with no `repo 7 repo-a` (and with no `repo`
  at all) places by `repo-a`'s own tag (named, untagged, unreadable, malformed each as `repo-a`'s tag file says) with one
  note naming `does not hold repository repo-a`; (2) a sibling that does not name project 7 is unmeasured: `repo-b`'s tag,
  one note; (3) a sibling whose epoch differs from `product-pools`' is unmeasured; unmeasured too: absent, unreadable,
  malformed (each defect of the grammar above), stale; (6) two reads of an unmeasured session write one note, not two;
  `ws-add --product 7` of `repo-a` with a non-member sibling places by `repo-a`'s tag and still writes `.product`.
  `pool-accounts-route.test.ts`: the cross-side case renders the sibling through the real sync.
- [ ] **Step 2: run, see red.**
- [ ] **Step 3: implement** as the interfaces say. Before writing it, check what `product-pools` touches beyond these files
  (condition 7: a census, doctor, `ccd/contexts.tsv`, any reader or purge that enumerates `$REG`'s dotless root files, the
  session-id collision of a dotless name) and mirror each for `product-repos`, or say in the report why none applies.
- [ ] **Step 4: run green**, plus `test/ccd-auto-swap-pool.test.ts`.
- [ ] **Step 5: measure red**, each with Edit and reverted with Edit: (P/2) make `_product_repos_member` answer `member` for
  a project it does not name; (3) drop the epoch pairing; (1) make the writer add a line to `product-pools`; (4) skip the
  sibling write when the epoch is unchanged; (6) log the unmeasured note on every read. Each goes red; record the output.
- [ ] **Step 6: commit** `fix(ccd): a session's project places it only when the project holds its repository (D-9888)`.

### Task 4: guards, note, PR

- [ ] growth-check armed (`GROWTH_CHECK=1`) for `ccd/ccd`, `ccd/lib/pool-set.sh` and `ccd/ccd-pool-sync`; a waiver only on
  the coordinator's ruling. rings, single-definition, deviation-refs, dtbd, anchors, citations, ccd-contexts, the shellcheck
  ratchet, topology-clean `--local`, `tsc --noEmit` (server and `test/tsconfig.tests.json`), `node .github/ci/ledger-guard.mjs`.
- [ ] Task note `docs/superpowers/programs/kit/projects-team-pool-fix.md`: what each check now reads, the deviations, the
  measured reds.
- [ ] One push; draft PR whose title and body say what each check now reads.

## Deviations found

- **D-9886** — the issue's own team key, when it differs from the team the project keeps, is judged under the owner's mode
  (the repository's visibility, D-9814), not as `unknown`. The mode describes where the text lands, the repository's
  visibility; the issue's key is only a pattern to detect in it. So judging that key under the owner's mode is not a
  widening: a private repository's text stays unrefused, as today, and a public one's is now refused for a tracker id of
  either team. With no owner the issue's team stays `unknown`, as before. The plan sync's ticket, review-note, epic and checkpoint steps judge their text with the binding's own team key too, as the drift restore's `textFactsOf` does; an initiative has no team.
- **D-9887** — dispatch's `--product` is decided by `productArgvOf` (L1, `workspaceCreate.ts`, beside `planCreateProduct`)
  from `productOfProgramme` and the new `productRepositoriesOf`; a withheld project journals
  `product-omitted:repository-not-in-product` beside `product-omitted:no-product-argv-cap`, membership first.
- **D-9888** — a project's repositories reach the fleet box in a second sibling file, `$REG/product-repos` (`product <id>` per
  project covered, `repo <id> <repository>` per membership), written by the same `ccd-pool-sync` pull after
  `$REG/product-pools`, which stays byte for byte what it was. A second file, not lines in `product-pools`, because an older
  reader reads any unknown line as the whole `product-pools` projection malformed (a rollback would then move every project
  session), while an older reader never reads a sibling. A session whose project the sibling names without its repository
  is placed by its repository, as a session with no project is. A sibling that cannot answer (absent, unreadable, torn,
  stale, malformed, of another epoch than `product-pools`, or silent about the project) is membership unmeasured, and keeps
  the project's pool, P2's answer, with one note per session: never untagged and never a refusal. Keeping the project's pool
  there, rather than reading it as undecidable, rests on the server's writers checking membership before they write. The
  field is written only by `ccd ws-add --product`, which the server composes in two places:
  - dispatch, through `productArgvOf`;
  - the console create, through its `409 repository-not-in-product`.

  Two other writers check no membership: the operator's own `ccd ws-add --product` by hand, and a top-level session's own
  `ccd ws-add --product`, since only a child is refused `ws-add`. Neither the flag parse nor the write checks membership.
  Their sessions, and sessions minted before this build, keep the project's pool under an unmeasured read (while
  `product-pools` is whole, in its lease and names the project with a source repository), and are placed
  by their repository on a measured read once the sibling arrives (see Review Focus 5).
- **D-9889** — the sibling's one reader, `_product_repos_member`, grows `ccd/lib/pool-set.sh` past the growth limit
  (+43 net code lines against the merge-base, and the ccd program row +43), a waiver entry
  (`server/test/growth-waivers/D-9889-ccd-lib-pool-set-sh.json`). It sits beside `_product_pool_source`, its pairing
  partner, in the library that owns the project arm, and is not moved to a new file.
- **D-9890** — a known limit, not fixed in this wave (call 6186). A session row with a `.product` but no `.project` field
  gives `_product_pool_source` an empty repository. `_product_repos_member` then answers not-member for a membership file
  that names the project, because no `repo <id> <repository>` pair can match an empty repository. `_session_pool_side`
  falls to `_project_pool_state` of the empty name, which reads `untagged`, not unmeasured. Before this wave such a row
  got its project's pool, so this one case loosens where tagging should only tighten. No placement decision sees an
  unreadable `.project` with an empty repository: each placement caller guards the `.project` read itself before it asks
  `_session_pool_side`. It is reached only through a failed or purged `.project` write or a hand-made row: `cmd_ws_add`
  writes `.project` before `.product` and does not check that write. The fix (an empty repository read
  as unmeasured in `_product_pool_source`, or the project arm skipped for an empty project) is a ccd change, and
  `ccd/lib/pool-set.sh` is at its growth waiver, so it is a follow-up wave.
