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

Also ruled: characterize first in Tasks 2 and 3 too (green-before pins of today's `--product` argv and today's
`ccd-product-pool` placements); no growth waiver is pre-ruled, so a growth-check trip is mailed to the coordinator with the
measured growth.

## Mixed versions (fix 2's ccd side, Ruling 1)

| Box | Answer |
|---|---|
| newer server, older ccd | the server withholds `--product` for a repository the project does not hold; an older ccd places as P2 does |
| older server (P2 or later), newer ccd | P2's epoch already carries `repositories`, so the newer writer writes `repo` lines and the reader tests membership |
| server before P2 | no `products` key: no products file, every session placed by its repository, as before |
| newer file, older reader (a rollback before the next sync) | the older reader reads `repo` as an unknown key, the whole projection `malformed`, and places every session by its repository until the older writer rewrites the file (at most one pull, 60 s): the pre-P2 placement, never a refusal |
| older file, newer reader (an upgrade before the next sync) | no `repo` lines: every project session is `does not hold repository`, placed by its repository until the next pull |

No new capability token: the server neither sends nor reads anything new from ccd.

## Review Focus

1. Two team keys equal but for case (`abc` and `ABC`): one fact, the answer of today.
2. A private repository whose handed issue sits in another team: the text passes (the issue's key is judged under the
   repository's mode, which is the owner's; D-9886).
3. A project with no repositories (just created, or every repository removed): dispatch sends no `--product` and journals
   `product-omitted:repository-not-in-product`.
4. A projection without `repo` lines read by the newer reader: placed by the repository, noted once, never refused.
5. A repository removed from a project after a session was minted with its `.product`: the next read places it by its
   repository, noted once.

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
  names `BBB-12`, is refused `linear-text-public`, detail `tracker id: BBB-12`.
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
  `409 repository-not-in-product` and runs no ccd. `products-routes.test.ts` (Ruling 1c): a repository added through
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
- Modify: `ccd/ccd-pool-sync` (render `repo` lines), `ccd/lib/pool-set.sh` (`_product_pool_source` takes the repository),
  `ccd/ccd` (the `ws-add` call site passes `"$project"`)
- Test: `server/test/ccd-pool-sync.test.ts`, `server/test/ccd-product-pool.test.ts`, `server/test/pool-accounts-route.test.ts`

**Interfaces:**
- Grammar: `epoch <n> / issued <n> / lease <n> / prod <id> <repository|-> ... / repo <id> <repository> ... / end`;
  `<repository>` matches the `prod` source grammar; a repeated `repo` pair is malformed.
- `_product_pool_source <project-id> <repository>`: as today, then `PRODUCT_POOL_WHY="does not hold repository <repository>"`
  when no `repo <id> <repository>` line stands (checked before the `-` source test, after `is not in the products projection`).
- Writer: `row["repositories"]` absent → no `repo` lines for that project; present and not a list of strings → the row is
  unrenderable (file unchanged, as today); an entry off the grammar is skipped.

- [ ] **Step 0: characterize and measure.** Confirm `ccd-product-pool.test.ts` pins today's placements (a projection naming
  the project places by its source's tag; every fall-back reason places by the repository's tag) green on this branch.
  Measure (a): does `ccd-pool-sync` rewrite `$REG/product-pools` when the epoch is unchanged and the rendered content
  differs? Measure (b), through the harness: a live session whose `.product` placed it on its project's pool meets the newer
  reader with an older-format file, so its pool side becomes its repository's; what does one supervisor tick do (note only,
  strand, or swap)? Write both answers in the report. **A strand or a swap stops this task:** report BLOCKED with the
  measurement, and the controller mails the coordinator before any of Steps 1 to 6.
- [ ] **Step 1: failing tests** (fixture HOMEs through `makeCcdHarness`). Convergence (a): with an epoch unchanged and an
  older-format file on disk, one pull leaves the `repo` lines in it (red first if the write is gated on the epoch, fixed in
  Step 3). `ccd-pool-sync.test.ts`: products with
  `repositories: ['repo-a','repo-b']` render `repo <id> repo-a` and `repo <id> repo-b`; `repositories: 'x'` leaves the file
  unchanged and still writes the epoch. `ccd-product-pool.test.ts`: a session of `repo-a` with `.product` naming a project
  whose source is `repo-b` and which holds `repo-a` places by `repo-b`'s tag; the same project without a `repo <id> repo-a`
  line places by `repo-a`'s own tag (named, untagged, unreadable, malformed each as `repo-a`'s file says) with one note
  naming `does not hold repository repo-a`; a projection with no `repo` lines does the same; `ws-add --product` of a
  repository the project does not hold places by the repository's tag and still writes `.product`.
  `pool-accounts-route.test.ts`: the cross-side case's rendered file carries the `repo` lines.
- [ ] **Step 2: run, see red.**
- [ ] **Step 3: implement.** Reader and writer as the interface says; both call sites pass the session's repository.
- [ ] **Step 4: run green**, plus `test/ccd-auto-swap-pool.test.ts`.
- [ ] **Step 5: measure red.** Drop the membership test from `_product_pool_source`; the not-held cases go red; restore.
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
  either team. With no owner the issue's team stays `unknown`, as before.
- **D-9887** — dispatch's `--product` is decided by `productArgvOf` (L1, `workspaceCreate.ts`, beside `planCreateProduct`)
  from `productOfProgramme` and the new `productRepositoriesOf`; a withheld project journals
  `product-omitted:repository-not-in-product` beside `product-omitted:no-product-argv-cap`, membership first.
- **D-9888** — a project's repositories reach the fleet box as `repo <id> <repository>` lines in
  `$REG/product-pools`, from the same `ccd-pool-sync` pull, and `_product_pool_source` tests the session's repository against
  them; a missing line is one more fall-back reason, never a refusal.
