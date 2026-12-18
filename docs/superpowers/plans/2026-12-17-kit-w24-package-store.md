# Kit wave 24: the package store Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Install and update create the kit package store and fill it from what the fleet box already holds. A package
the store cannot hold is refused when the seed records it, when a layer write carries it, and when a Kit launch row is
armed Live, never at every spawn. Publish, the default door and a move refuse a flow version whose flow layer alone cannot
fit the kit route (`kit-flow-budget-1`).

**Architecture:** The store stays where ccd's live compose reads it, `~/.ccrc/kit/<name>/<version>/` (`KIT_STORE_DIR`).
Install creates it and stages every installed plugin version it can prove, from the lanes' own plugin caches. The server
learns what the store holds through the census it already reads (`ccd kit-homes --all`), which gains one optional field,
`packageStore`. One L1 decider rules on that read beside the catalogue and the layers. The seed, the layer door and every
Live door of the Shadow lanes rows ask it. No new ccd verb, no new server door and no capability token.

**Tech Stack:** bash (ccd/ccd, ccd/ccrc, a new ccrc library), TypeScript (server, shared, pwa words), vitest.

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md` (the store, the layers, the pin, K10, K14), the open-install
spec `docs/superpowers/specs/2026-12-08-kit-open-install-design.md` §1, §3 and §9, the Kit ledger
`docs/superpowers/programs/kit.md` (2026-12-07 entries; `kit-flow-budget-1`), and wave 19's note
`docs/superpowers/programs/kit/kit-w6-flow.md` §7. The brief is mail 66165 (run 6272).

## In short

| What | Where it is decided | Where it acts |
|---|---|---|
| The store exists, mode 0700 | install's `_inst_kit_store` (ccd/ccrc), which calls the new library's `_kit_store_create` | `ccrc install`, `ccrc update`, `overlord doctor --fix` |
| What is staged | `_kit_store_stage` (new library): every installed plugin version whose bytes prove its version | install, after the ccrc package |
| What the store holds | ccd's census, field `packageStore` | read by `readHomeCensus` |
| A concrete version | `isConcreteKitVersion` (shared/kit.ts) and its bash twin, held equal | seed, layer write, arming |
| Arming a Kit row Live | `kitArmVerdictOf` (new `server/src/kit/kitArm.ts`), inside `laneArmRowRefusal` | the card door and the switch item act; the settings writer passes `not-asked`, which refuses a Kit row's Live line without reading the store (D-9906) |
| The flow budget | `flowLayerBudgetOf` (`kitRoute.ts`), inside `needsRefusalOf` | Publish, the default door, Move |

## Measured on the fleet box (2026-12-17, read only, names withheld)

Where each kind of named package can come from today, with no download:

| Kind | Source on the fleet box | How its version is proven |
|---|---|---|
| The `ccrc` package | `~/.cc-sessions/kit/ccrc/<v>/`, staged by `_inst_kit_ccrc` | its own content hash; never in `~/.ccrc/kit` (it is built in, and ccd reads it from the registry) |
| A gateway service's package (`ccrc-linear`, `ccrc-atlassian`) | none: built in at version `builtin` | not staged; ccd composes no directory for it |
| A lane's installed plugin | `<lane config>/plugins/cache/<marketplace>/<plugin>/<version>/`, named by that lane's `plugins/installed_plugins.json` | see the rules below |
| The capture delivery | carries Claude Code builds only; no package is captured until wave 25 | none today |

What the 17 rostered homes hold: 323 install records, 58 distinct `name@version`, 34 names, 451 MiB for all 58.

- Every record's `installPath` ends `<marketplace>/<plugin>/<version>`, the version as the record states it.
- 230 records carry a manifest (`.claude-plugin/plugin.json`) whose `version` equals the record's.
- 62 carry a manifest with no `version`. In 56 of them the version is the first 12 hex of the record's `gitCommitSha`.
- 29 carry no manifest. 2 carry a manifest whose `version` differs from the record's.
- Every name matches the route's name grammar, and every version is either a dotted number or hex. No `unknown` stands
  today, but the seed recorded one on 2026-12-07.
- **Copies of one `name@version` differ between homes.** 17 of the 58 differ by file list. Claude Code writes three
  runtime markers into a cached version: `.in_use/`, `.links_materialized` and `.orphaned_at`. With those excluded, 4 of
  the 58 still differ in content (`hooks/` or another code folder). Corrected by review 6339: the difference is each
  lane's `__pycache__/*.pyc` bytecode (the lanes ran the hooks under different interpreter versions), not a changed
  upstream release. 4 of the 48 name@version the reviewer measured are refused `copies-differ` or `store-differs` for it
  (follow-up `kit-store-pycache-1`).

**What a backup copies (condition B, measured in ccd/ccrc at this plan's base).** `ccrc update`'s backup step and
`overlord backup` run one function, `_upd_backup`. It copies by a list, never `~/.ccrc` whole: the coord.db snapshot and
the private store's snapshot, each by its file, then the rows of `_upd_backup_set` (dists, ccd and its libraries, the
hook's files, the units, `~/.ccrc/memory`), then the coordination snapshot of two named sidecars. No row names
`~/.ccrc/kit`, so the store (about 451 MiB here) is never copied into `~/ccrc-backups`. Nothing changes there; Task 3
adds a test that goes red if a row of that list ever names the store or `~/.ccrc` whole. `uninstall --purge` removes the
store with the rest of `~/.ccrc`, which is right: install rebuilds it from the homes.

So staging proves a version by the rules in Task 3: the record, the path, the manifest and the commit agree, and every
lane's copy agrees byte for byte once the three markers are left out. A version that fails any rule is reported by name and
not staged.

## Decisions

| # | Decision | Options | Chosen, and why |
|---|---|---|---|
| 1 | What install stages | (a) only what a layer names, read from the server; (b) every installed plugin version it can prove | **(b)**. The seed records only what is staged (Task 5), and the seed comes before any layer, so (a) would stage nothing on a fresh box. It would also need a new box-token door that a fleet box updated before its server (the rollout's default order) cannot reach. (b) covers every package a layer can name, since a layer names catalogue packages only and the catalogue comes from these same install records. The cost: 451 MiB on this fleet, copied once per version. The server's arming check still names what a layer needs and the store lacks |
| 2 | How the server measures the store | an agent `readdir` (the agent cannot read under `~/.ccrc`); `ccd caps`; a field on the census it already reads; a new read verb | **The census field** `packageStore`, beside `ccrcPackage`. `kit-homes --all` is an existing read-only verb and the server already runs it at the seed and the drift. No new verb, no new grant |
| 3 | The arming check's scope | the role layer only; role + every project layer + pinned flows | **Role layer + every project layer + the met packages of every pinned flow version** (flows for the reviewer and worker rows only, the rows whose mint reads a flow). Any project can start a session on the row, so every project layer is composed by it |
| 4 | A layer write after a row is Live | allow it; refuse it when a Live row composes the layer and the store lacks a name it adds | **Refuse**, with the same decider (Task 7), else a later edit brings back the spawn refusal the arming check prevents. The Flows default and move doors get no store check this wave (follow-up `kit-store-flow-doors-1`, below) |
| 5 | A concrete version | a deny list (`unknown`, `latest`, …); an allow grammar | **An allow grammar**: a dotted number with an optional `-` or `+` suffix, or 7 to 40 lowercase hex. A branch name (`main`) or a word is not concrete. It also fits `KIT_ROUTE_VERSION_RE` |
| 6 | Where staging lives | inline in ccd/ccrc; a new ccrc library | **A new library**, `ccd/lib/ccrc-kit-store.sh`, sourced the way ccrc sources its other `ccd/lib/ccrc-*.sh` (no ccd pin ceremony: ccd never runs it). Install and doctor both call it. ccd/ccd gains only the census listing |
| 7 | A copy that differs from one already staged | overwrite; keep and report | **Keep and report** (`store-differs`). A version directory is immutable once written (spec: the store's files are immutable, K8), so a pinned session keeps its bytes |

## The coordinator's yes (mail 66179, call recorded on run 6272)

Decisions 1 to 5 are approved as written; the store path stays `~/.ccrc/kit`. Two conditions:

- **A. Staging is idempotent.** A second install or update copies nothing for a `name@version` the store holds, and
  reads no file's content to prove it unchanged (rule 5 of Task 3 compares a size listing). Install and update print
  how many packages and bytes they staged this run and how many they kept. Task 3 tests that a second install copies
  nothing and reads no kept copy's content.
- **B. The backups stay small.** Measured above: no backup copies the store, and Task 3 pins it.

Item 4's follow-up `kit-store-flow-doors-1` is recorded in the task note.

## Mixed versions

The fleet box reads ccd and ccrc only after an install.

| Server | ccd on the fleet box | What answers |
|---|---|---|
| this wave | older | The census has no `packageStore`, which reads as `unmeasured`. Live on a Kit row is refused `kit-store` with "the fleet box's ccd does not report the package store yet: update the fleet box". A fresh seed is refused `store-unmeasured`, and a layer write that a Live row composes is refused the same way. Spawns are unchanged |
| older | this wave | The census's extra field is kept and not read (the reader tolerates unknown fields). Install creates and fills the store; nothing reads it but ccd's own compose, which already did |
| this wave | this wave | as designed |

No capability token: the field's absence is the evidence, and it reads as unmeasured, never as an empty store.

## Global Constraints

- This repository is public: no project, lane, account, host or plugin vendor name in the plan, the note, tests, commits
  or the PR. Fixtures use `pkg-a`, `pkg-b`, … and sources `src-a`, `src-b`.
- Every write test runs in a fixture HOME (`makeCcdHarness` or `mkTmp`); never the live HOME. Never run install, update
  or doctor against the live box.
- R7: no home is edited. Staging reads lane caches and writes only under `~/.ccrc/kit/`.
- Store path `~/.ccrc/kit/` (`KIT_STORE_DIR` in ccd/ccd), mode 0700; a version directory is never rewritten once present.
- The three runtime markers left out of a copy and of its digest: `.in_use`, `.links_materialized`, `.orphaned_at`, at
  the version directory's top level only.
- `KIT_ROUTE_MAX_BYTES` is 1024 (shared/kit.ts); the route is `v1:<mode>:<role>:<64 hex>:<name>=<version>,…`.
- Do not edit `ccd/coordinator-skill/`. Do not edit the files claim 11290 holds: `shared/fleetRoles.ts`,
  `server/test/ccd-launch-surface.test.ts`, `server/test/kit-live-argv-scenario.test.ts`,
  `server/test/launch-surface-plugins-off.test.ts`, `server/test/delegation-rig-w0.test.ts`, the delegation rig's README
  and its kit scenarios.
- ccd/ccd, ccd/ccrc and ccd/ccrc-doctor-checks are under the growth check (40 net code lines). Each is expected to stay
  under it; if one does not, a waiver file `server/test/growth-waivers/D-9909-<file>.json` is added and D-9909 defined.
- Tests through `ccrc test --`, vitest with `--maxWorkers=2`. Every new guard is measured red with its change removed.

## Review Focus

1. A store that cannot be listed (a version directory with no search permission) must refuse arming as unreadable, never
   read as an empty store or as `not-staged`. Task 2 and Task 6 each carry a case.
2. Install run twice, and install after a lane upgraded a plugin: the first version stays byte for byte, the new one is
   added beside it, and nothing is re-copied. Task 3 carries both.
3. A lane whose `installed_plugins.json` cannot be parsed: staging goes on with the other lanes, reports the lane, and
   stages no version that only that lane held with an unproven copy. Task 3 carries it.
4. A Live row, then the operator adds an unstaged package to a project layer: the write is refused naming it (Task 7). A
   narrowing write is never refused for the store.
5. The flow budget at the exact edge: a layer whose route is 1024 bytes fits, 1025 does not. Task 8 carries both.

---

### Task 1: The concrete version, and the census's `packageStore` (L0 and the census reader)

**Files:**
- Modify: `shared/kit.ts` (beside `KIT_ROUTE_VERSION_RE`; and `CensusLine`)
- Modify: `server/src/kit/homeCensus.ts`
- Test: `server/test/kit-concrete-version.test.ts` (new), `server/test/kit-home-census.test.ts`

**Interfaces:**
- Produces: `export const KIT_CONCRETE_VERSION_RE = /^(?:[0-9]+(?:\.[0-9]+)*(?:[-+][0-9A-Za-z.-]+)?|[0-9a-f]{7,40})$/;`
  and `export function isConcreteKitVersion(v: string): boolean` (the regex and `KIT_ROUTE_VERSION_RE` both).
- Produces: `export type PackageStoreState = { state: 'read'; packages: readonly { name: string; versions: readonly string[] }[] } | { state: 'absent' } | { state: 'unreadable'; detail: string };`
  and `CensusLine.packageStore?: PackageStoreState`.
- Produces: `export function packageStoreOf(line: CensusLine): PackageStoreState | { state: 'unmeasured' }` in
  `shared/kit.ts`, the one reader of the field: absent field is `unmeasured`.

- [ ] **Step 1: Write the failing tests.** `kit-concrete-version.test.ts`: accepts `1.0.0`, `2`, `1.2.3-beta.1`,
  `1.0.0+build`, `0123abc`, a 40-hex sha; refuses `unknown`, `''`, `main`, `latest`, `v1.0.0`, `1.0.0 `, `ABCDEF1`,
  a 41-hex string, and a 65-character dotted number (route grammar). `kit-home-census.test.ts`: a line with a valid
  `packageStore` of each state parses and keeps it; a line without it parses and `packageStoreOf` answers `unmeasured`;
  `packageStore: {state:'read', packages:[{name:'pkg-a@src-a', versions:[1]}]}` makes the line `unreadable` with detail
  naming `packageStore`.
- [ ] **Step 2: Run** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/kit-concrete-version.test.ts test/kit-home-census.test.ts` — FAIL.
- [ ] **Step 3: Implement** the regex, `isConcreteKitVersion`, `PackageStoreState`, `packageStoreOf` in `shared/kit.ts`
  (L0: no import), and the optional-field shape check in `homeCensus.ts` beside `ccrcPackage`'s (a name must match
  `KIT_ROUTE_NAME_RE`, each version `KIT_ROUTE_VERSION_RE`; `unreadable.detail` a string).
- [ ] **Step 4: Run** the same command — PASS. Measure red: drop the `packageStore` shape check, the bad-type case goes red.
- [ ] **Step 5: Commit** `feat(kit): a concrete version, and the census's package store field (Kit W24, D-9904, D-9905)`.

### Task 2: ccd's census lists the store

**Files:**
- Modify: `ccd/ccd` (`cmd_kit_homes`; a new `_kit_store_list` beside `_kit_ccrc_package`)
- Test: `server/test/ccd-kit-homes.test.ts`

**Interfaces:**
- Consumes: Task 1's `PackageStoreState` shape.
- Produces: `_kit_store_list` sets `_KIT_STORE` to the JSON of one `PackageStoreState`; `kit-homes --all` prints it as
  `packageStore`.

- [ ] **Step 1: Write the failing tests** in `ccd-kit-homes.test.ts` (fixture HOME through `makeCcdHarness`):
  no `~/.ccrc/kit` → `{state:'absent'}`; `~/.ccrc/kit/pkg-a@src-a/1.0.0/` and `.../pkg-b@src-b/{1.0.0,2.0.0}/` →
  `read` with names sorted and versions sorted; a `.stage.123` directory, a `.1.0.0.sha256` file and a regular file
  `pkg-c@src-c` are not listed; `pkg-a@src-a` chmod 000 → `unreadable` with a detail naming it; an empty store → `read`
  with `packages: []`; a name outside the grammar (`Pkg-A`) is not listed.
- [ ] **Step 2: Run** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/ccd-kit-homes.test.ts` — FAIL.
- [ ] **Step 3: Implement `_kit_store_list`** with `_kit_present` for the root (rc 2 is `unreadable`), and for each
  `<name>` directory `_kit_names "<dir>" dirs` (anything but `read` makes the whole store `unreadable`). Version names
  starting with `.` are skipped. Add `--argjson s "$_KIT_STORE"` and `packageStore: $s` to the final jq.
- [ ] **Step 4: Run** — PASS. Measure red: answer `absent` where `_kit_present` says 2; the chmod case goes red.
- [ ] **Step 5: Commit** `feat(ccd): kit-homes reports the package store (Kit W24, D-9904)`.

### Task 3: Install creates the store and stages what it can prove

**Files:**
- Create: `ccd/lib/ccrc-kit-store.sh`
- Modify: `ccd/ccrc` (source the library beside `ccrc-graphify-engine.sh` with a fallback that only warns;
  `_inst_kit_store` in the install spine after `_inst_kit_ccrc`)
- Test: `server/test/kit-store-stage.test.ts` (new), `server/test/kit-concrete-version.test.ts` (the parity case)

**Interfaces:**
- Consumes: Task 1's `KIT_CONCRETE_VERSION_RE` (the bash copy, `KIT_CONCRETE_VERSION_ERE`, held equal by a test that
  reads both texts).
- Produces (all in the library): `_kit_store_create` (rc 0 when `~/.ccrc/kit` stands as a directory of mode 0700 after
  it, creating it if absent; rc 1 and a reason line otherwise); `_kit_store_stage` (prints one line per staged,
  kept or refused `name@version`, then one summary line; rc 0 when it ran, whatever it staged or refused; rc 1 when the
  store is missing or its work directory cannot be made; rc 2 when no usable roster can be read, staging nothing; rc 3,
  `records-unwritable`, when the records file or its sorted copy cannot be written, staging nothing, since fix round 2;
  rc 4 when staging stopped, after the run's summary, with its stop word on each version it did not stage (`disk-full` after
  a failed copy, `disk-low` under the floor, `disk-unmeasured` when free space cannot be read), since fix round 4;
  every non-zero rc marks the install's `kit-store` step degraded);
  `_kit_tree_digest <dir>` (sha256 hex over sorted `<path> <sha256>` lines, the three markers left out);
  `_kit_tree_listing <dir>` (sorted `<path> <bytes>` lines, the markers left out, content never read);
  `_inst_kit_store` in ccd/ccrc (skips a server-role box, as `_inst_kit_ccrc` does).

The rules `_kit_store_stage` keeps, in this order, per install record of every rostered lane (`accounts.sh`,
`_ccrc_cfg_dir`):
1. The name matches the route's name grammar and the version is concrete, else `version-not-concrete` or
   `name-outside-grammar`.
2. `installPath`, resolved, lies under that lane's `plugins/cache/` and ends `/<marketplace>/<plugin>/<version>` for the
   record's key and version, else `install-path-mismatch`.
3. A manifest that states a `version` states this one, else `manifest-version-mismatch`.
4. A 12-to-40-hex version is a prefix of the record's `gitCommitSha` when one is recorded, else `commit-mismatch`.
5. A version already in the store is left as it is, and its content is not read (condition A). Each lane's copy is
   compared by its size listing, `_kit_tree_listing <dir>` (sorted `<path> <bytes>` lines, the markers left out, from
   `find -printf`, which reads no file's content), against the listing recorded at staging,
   `~/.ccrc/kit/<name>/.<version>.list`. Every listing equal: `kept`. A lane whose listing differs has that copy digested;
   equal to `.<version>.sha256` is `kept`, different is `store-differs` (reported, never rewritten). The limit, said in
   the note: a same-size change to a kept version is not seen until its listing changes; the bytes staged stay as they were.
6. Every proven copy of one `name@version` not yet staged has one `_kit_tree_digest` across the lanes, else
   `copies-differ` (reported by name with its reason, nothing staged).
7. Otherwise the copy goes to `~/.ccrc/kit/<name>/.stage.$$`, the markers left out, its digest is checked again, and it
   is renamed into place, with the digest written to `~/.ccrc/kit/<name>/.<version>.sha256` and the listing to
   `.<version>.list`.

A lane whose `installed_plugins.json` is absent adds nothing; one that cannot be parsed is reported
(`lane-unreadable: <account>`) and adds nothing. A refusal never stops the rest.

- [ ] **Step 1: Write the failing tests** in `kit-store-stage.test.ts`, sourcing the library in a fixture HOME with two
  lanes (`lane-a`, `lane-b`). Cases:
  - `pkg-a@src-a` 1.0.0 in both lanes, equal except `.in_use/x` in one: staged once, the marker not copied, digest
    file written, mode of `~/.ccrc/kit` is 0700.
  - `pkg-b@src-b` 1.0.0 whose `hooks/hooks.json` differs: `copies-differ`, not staged, `pkg-a` still staged.
  - `pkg-c@src-c` at `unknown`: `version-not-concrete`.
  - `pkg-d@src-d` 2.0.0 whose manifest says 1.9.0: `manifest-version-mismatch`.
  - `pkg-e@src-e` at `0123456789ab` with `gitCommitSha` `0123456789ab…`: staged; with `ffff…`: `commit-mismatch`.
  - an `installPath` outside `plugins/cache/`: `install-path-mismatch`.
  - a second run: every staged version `kept`, nothing copied (the directory's inode unchanged), and its summary reads
    `0 staged (0 bytes), <k> kept`.
  - a second run after every file of one lane's copy of a kept version is made unreadable (mode 000, sizes unchanged):
    still `kept`, so no lane copy's content was read (condition A).
  - a second run after every file of the STAGED copy is made unreadable, with the hashing tool counted: `kept`, no
    stderr and no digest call, so no kept staged copy was read (condition A; added in fix round 2, review 6339 F1).
  - a lane copy of a staged version that gains a file: that copy is digested, `store-differs`, the directory unchanged.
  - condition B: the body of `_upd_backup_set` and `_upd_backup` (cut from ccd/ccrc as text) names no row whose source
    is the store or `~/.ccrc` whole; the case goes red when such a row is added.
  - a run after `lane-a` moves `pkg-a` to 1.1.0: 1.1.0 staged, 1.0.0 untouched.
  - a staged 1.0.0 whose digest file no longer matches the lanes' copy: `store-differs`, the directory unchanged.
  - `lane-b`'s `installed_plugins.json` is `{` : `lane-unreadable: lane-b`, `lane-a`'s packages staged.
  - `_inst_kit_store` with `INST_ROLE=server` stages nothing and creates nothing.
  - a store that already exists with mode 0755: `_kit_store_create` sets 0700.
  - parity: `KIT_CONCRETE_VERSION_ERE` in the library equals `KIT_CONCRETE_VERSION_RE`'s source.
  - no file under either fixture lane's config directory changed (sha of the trees before and after).
- [ ] **Step 2: Run** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/kit-store-stage.test.ts` — FAIL.
- [ ] **Step 3: Implement** the library and the install step. Lines print as
  `install: kit store: <name>@<version> staged|kept|not staged — <reason>` and one summary
  `install: kit store: <n> staged (<bytes> bytes), <k> kept, <r> not staged at ~/.ccrc/kit (no home written)` (an update
  runs the same spine, so it prints the same lines, as `_inst_kit_ccrc` does). A failure to create the
  store prints a WARN and adds `kit-store` to `INST_DEGRADED`; it does not stop the install.
- [ ] **Step 4: Run** — PASS. Measure red, one mutant per rule 1 to 6 (each rule's case goes red), one that digests a
  kept copy instead of listing it (the mode-000 case goes red), and one that adds a store row to `_upd_backup_set`.
- [ ] **Step 5: Commit** `feat(ccrc): install creates the kit package store and stages the plugin versions it can prove (Kit W24, D-9903)`.

### Task 4: Doctor finds an absent store, and `--fix` cures it

**Files:**
- Modify: `ccd/ccrc-doctor-checks` (a `kit-store` row and `_check_kit_store`, `_fix_kit_store`)
- Test: `server/test/kit-store-stage.test.ts`

**Interfaces:**
- Consumes: Task 3's `_kit_store_create`, `_kit_store_stage`.
- Produces: doctor check `kit-store`: skip on a server-role box; FAIL "the kit package store ~/.ccrc/kit is absent"
  with the remedy `overlord doctor --fix`; WARN when its mode is not 0700; PASS "~/.ccrc/kit holds <n> package
  versions". `_fix_kit_store` runs create then stage.

- [ ] **Step 1: Write the failing tests:** an absent store reports FAIL with that sentence; `--fix` creates it and the
  re-measure passes; mode 0755 is WARN; a server role is skipped.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; measure red by making the check pass on
  absence. **Step 5: Commit** `feat(ccrc): doctor reports an absent kit package store (Kit W24, D-9903)`.

### Task 5: The seed records only a concrete version, and leaves an unstaged package out of the layers

**Files:**
- Modify: `shared/kit.ts` (`SeedPlan.leftOut` reasons), `server/src/kit/seedOf.ts`, `server/src/kit/routes.ts`
  (the two seed doors map the new refusals), `pwa/src/kit/kitWords.ts` (`LEFT_OUT_REASON`)
- Test: `server/test/kit-seed.test.ts`, `server/test/kit-routes.test.ts`, the pwa words test that covers
  `seedLeftOutLines`

**Interfaces:**
- Consumes: `isConcreteKitVersion`, `packageStoreOf`.
- Produces: `leftOut: readonly { name: string; reason: 'untrusted-source' | 'version-not-concrete' | 'not-staged' }[]`;
  `SeedRefusal = 'no-homes-read' | 'store-unmeasured' | 'store-unreadable'`; the doors answer 409 `store-unmeasured`
  and 503 `store-unreadable`, each with a detail.

Rules: a package whose chosen version is not concrete is not recorded at all (out of `packages`) and is listed
`version-not-concrete` when a majority enables it, or not at all when not. A majority package from a trusted source whose
`name@version` the store does not hold is recorded in `packages` and listed `not-staged`, so no seeded layer names it. An
absent store holds nothing. An `unmeasured` or `unreadable` store refuses the seed.

- [ ] **Step 1: Write the failing tests** for each rule above, plus the preview and the apply refusing with the two words.
  PWA: `seedLeftOutLines` words for the two new reasons: "its version is not a concrete version" and "it is not in the
  fleet box's package store yet: run ccrc update on the fleet box".
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; measure red for the concrete rule and the
  store rule separately. **Step 5: Commit** `feat(kit): the seed records concrete versions and layers only staged packages (Kit W24, D-9905)`.

### Task 6: Arming a Kit launch row Live asks the store

**Files:**
- Create: `server/src/kit/kitArm.ts` (L1), `server/src/kit/kitArmRead.ts` (L4 read composition)
- Modify: `server/src/coord/laneArm.ts` (`laneArmRowRefusal` and its two deciders take `kit`), `server/src/coord/laneArmAnswer.ts`
  (`laneArmVerdictOf` takes `kit`), the door's route (where `laneArmVerdictOf` is called), `server/src/coord/switchItem.ts`,
  `server/src/coord/coordSettingActs.ts`, `server/src/continuity/quizRoutes.ts`, `server/src/coord/overlordAutoStart.ts`,
  `shared/lane-arm.ts` (`LANE_ARM_TEXT`: the refusal's words), composition in `server/src/server.ts` only if a dep must be wired
- Test: `server/test/kit-arm.test.ts` (new), `server/test/lane-arm-route.test.ts`, `server/test/switch-item.test.ts`

**Interfaces:**
- Consumes: Task 1's `PackageStoreState`, `packageStoreOf`, `isConcreteKitVersion`; `KitStoreView`, `KitLayer`;
  `pinnedFlowLayersOf` rows' `packages`; the census's `ccrcPackage`.
- Produces (`kitArm.ts`):
  - `export type KitArmGap = { name: string; version: string | null; reason: 'unknown-package' | 'version-not-concrete' | 'not-staged' };`
  - `export type KitArmVerdict = { kind: 'ok' } | { kind: 'store-unmeasured'; detail: string } | { kind: 'store-unreadable'; detail: string } | { kind: 'ccrc-package-absent'; detail: string } | { kind: 'gaps'; gaps: readonly KitArmGap[]; storeAbsent: boolean };`
  - `export function kitArmNamesOf(role: KitLaunchRole, layers: readonly KitLayer[], flowPackages: readonly string[]): string[]`
    (the role layer, every project layer, and the flow packages for `reviewer` and `worker` only; `ccrc` and gateway
    packages dropped; sorted, unique).
  - `export function kitArmVerdictOf(i: { names: readonly string[]; store: KitStoreView; hold: PackageStoreState | { state: 'unmeasured' }; ccrc: CcrcPackageState | undefined }): KitArmVerdict`
    — order: `unmeasured`, `unreadable`, ccrc package not `read`, then per name `unknown-package`, `version-not-concrete`,
    `not-staged` (an `absent` store holds nothing, so every name is `not-staged` and `storeAbsent` is true; with no
    names an absent store is `ok`, since ccd reads no store directory for that kit); gaps sorted by name.
  - `export function kitArmWordsOf(v: Exclude<KitArmVerdict, { kind: 'ok' }>): string` — the detail sentence, naming each
    package and its reason.
- Produces (`kitArmRead.ts`): `export async function kitArmReadFor(deps, lane: LaneArmLane, live: boolean): Promise<LaneArmKitRead>`,
  where `export type LaneArmKitRead = { kind: 'not-asked' } | { kind: 'read'; verdict: KitArmVerdict }` is declared in
  `laneArm.ts` by its consumer. It answers `not-asked` for a non-kit lane or a Shadow choice, else reads the census
  (`readHomeCensus`), the catalogue (`kitStoreView`) and the pinned flows, and asks `kitArmVerdictOf`. A census that
  could not be read is `store-unreadable` with its detail; `ccd-too-old` is `store-unmeasured`.
- Changes: `laneArmRowRefusal(lane, row, live, baseline, recorded, kit: LaneArmKitRead)` — REQUIRED, like `recorded`.
  For a live request on a `KIT_ROLE_LANES` lane: `not-asked` refuses `unreadable` ("the kit package store was not
  measured"); a verdict other than `ok` refuses the new kind `{ kind: 'kit-store'; detail: string; gaps: readonly KitArmGap[] }`.
  `laneArmRefusalOf` maps it to the word `kit-store` (409) and the door's body carries `gaps`.

- [ ] **Step 1: Write the failing tests.** `kit-arm.test.ts`: `kitArmNamesOf` per role (flow packages only for reviewer
  and worker; project layers for all); each verdict kind from fixture views; an `unknown` catalogue version gives
  `version-not-concrete` with its version; a name the catalogue lacks gives `unknown-package` with `version: null`;
  an unreadable store never gives gaps. `lane-arm-route.test.ts`: Live on `kit-launch-worker` with a stub census whose
  store lacks `pkg-a@src-a/1.0.0` answers 409 `kit-store`, its detail naming `pkg-a@src-a`, and stores nothing; with the
  store holding it, the confirm/write path runs as today; Shadow on a kit row never reads the census (the stub counts
  calls); Live on a non-kit row never reads it. `switch-item.test.ts`: the act on a kit row's switch item refuses the
  same way. A decider case: `laneArmRowRefusal` with `kit: {kind:'not-asked'}` on a kit lane refuses.
- [ ] **Step 2: Run** `cd server && ccrc test -- npx vitest run --maxWorkers=2 test/kit-arm.test.ts test/lane-arm-route.test.ts test/switch-item.test.ts test/lane-arm-parity.test.ts test/lane-arm-record-floor.test.ts` — FAIL.
- [ ] **Step 3: Implement.** Every caller awaits `kitArmReadFor` before it takes the verdict, outside any coordination
  hold; a synchronous caller that admits no kit row (the quiz's coordinator door, the Overlord's start lane) passes
  `{ kind: 'not-asked' }`, which refuses a kit row and changes nothing else.
- [ ] **Step 4: Run** — PASS, plus `test/lane-record-count.test.ts`, `test/overlord-research-lane-arm.test.ts`,
  `test/coord-pause-route.test.ts` and the typecheck `ccrc test -- npx tsc --noEmit -p test/tsconfig.tests.json`.
  Measure red: remove the kit arm from `laneArmRowRefusal`; the route and switch item cases go red.
- [ ] **Step 5: Commit** `feat(kit): arming a Kit launch row Live is refused while the store lacks a package it composes (Kit W24, D-9906)`.

### Task 7: A layer write refuses a version that is not concrete, and an unstaged package a Live row composes

**Files:**
- Modify: `server/src/kit/decideKit.ts` (`layerRefusalOf`), `server/src/kit/routes.ts` (the layer door),
  `server/src/kit/kitArm.ts` (`layerStoreRefusalOf`), `pwa/src/kit/kitWords.ts` (the two refusal words)
- Test: `server/test/kit-decide.test.ts`, `server/test/kit-routes.test.ts`

**Interfaces:**
- Consumes: `isConcreteKitVersion`, Task 6's `kitArmVerdictOf`, `kitArmReadFor`'s census read.
- Produces: `layerRefusalOf` answers `{ word: 'version-not-concrete'; packages }` after `unknown-package` and before
  `overlord-hook`. `export function layerStoreRefusalOf(i: { before: KitLayer | null; after: KitLayer; liveRoles: readonly KitLaunchRole[]; store: KitStoreView; hold: PackageStoreState | { state: 'unmeasured' } }): KitArmVerdict`
  — `ok` when no Live row composes the layer (a role layer: its role's row; a project layer: any Kit row) or the write
  adds no name; else `kitArmVerdictOf` over the ADDED names only. The door answers 409 `kit-store` with `gaps`.

- [ ] **Step 1: Write the failing tests:** a role layer naming a package recorded at `unknown` is refused
  `version-not-concrete`; a narrowing write that keeps it is refused too (it carries it); with `kit-launch-worker` Live,
  adding `pkg-b@src-b` not staged to the worker layer is refused `kit-store`; with the row Shadow the same write passes
  and reads no census; removing a name with the row Live passes and reads no census; a project layer with any Kit row
  Live is checked.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; measure red for each of the two rules.
- [ ] **Step 5: Commit** `feat(kit): a layer write refuses a version that is not concrete, and an unstaged addition a Live row composes (Kit W24, D-9905, D-9907)`.

### Task 8: `kit-flow-budget-1` — a flow layer that cannot fit the route is refused at Publish, the default and Move

**Files:**
- Modify: `server/src/kit/kitRoute.ts` (`flowLayerBudgetOf`), `server/src/kit/flowLayerRead.ts` (`flowNeedsOf` carries
  the budget), `shared/kit.ts` (`FlowNeedsView`'s read arm), `server/src/flows/doors.ts` (`needsRefusalOf`), the Flows
  screen's refusal words if they are keyed by word (`pwa/src/flows/`)
- Test: `server/test/flows-routes.test.ts`, `server/test/flows-move-route.test.ts`, `server/test/kit-route.test.ts` (or
  the file that tests `encodeKitRoute`)

**Interfaces:**
- Produces: `export function flowLayerBudgetOf(packages: readonly string[], store: KitStoreView): { fits: true } | { fits: false; bytes: number; max: number }`
  — the length of `encodeKitRoute`'s grammar for mode `shadow`, the longest `KIT_ROLE_LANES` role, 64 zeros and the
  entries `ccrc=builtin` plus each package at its catalogue version, measured without the cap.
- Changes: `FlowNeedsView`'s read arm gains `overBudget?: { bytes: number; max: number }`, set by `flowNeedsOf` from its
  `flowLayerOf(...).packages`. `needsRefusalOf` answers 409 `flow-too-large` with detail
  "this version's packages alone make a kit of <bytes> bytes, over the launch limit of <max>" after the needs check.

- [ ] **Step 1: Write the failing tests:** `flowLayerBudgetOf` at exactly 1024 bytes fits and at 1025 does not (the
  fixture's names sized to land there); Publish of an over-budget draft answers 409 `flow-too-large`; the default door
  over a flow whose newest version is over budget answers the same; a move to an over-budget `to` version answers the
  same at the preview and the apply; a flow naming no package is never measured.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS; measure red by removing the
  `overBudget` arm from `needsRefusalOf` (all three doors go red).
- [ ] **Step 5: Commit** `feat(flows): Publish, the default and Move refuse a flow whose packages alone overflow the kit route (Kit W24, D-9908, kit-flow-budget-1)`.

### Task 9: The task note, the guards and the push

**Files:**
- Create: `docs/superpowers/programs/kit/kit-w24-package-store.md`
- Modify: this plan's Deviations found

- [ ] **Step 1: Write the note:** what changed per decision, the guards measured red, the follow-ups, and **what the
  operator does before arming a Kit launch row (items 842, 958, 959, 979)**, in plain steps: update the fleet box
  (`overlord rollout`, fleet box first as usual); open Settings › Debug › Shadow lanes and press Live on the row; if it
  answers that packages are missing, open the Kit page and either remove each named package from its layer or, for a
  package not staged, install it in a lane and run `overlord update` on the fleet box again (wave 25 adds an install
  door); a package recorded at a version that is not concrete must be removed from every layer that names it. The note
  also records the follow-ups below (`kit-store-flow-doors-1` by the coordinator's ruling), what condition B measured,
  and the limit of rule 5's size listing.
- [ ] **Step 2: Run the whole-tree guards before the push:** `deviation-refs`, `anchors`, `single-definition/*`,
  `typecheck-tests`, `topology-clean --local`, `box-token-census`, `ccd-contexts`, `rings`, and
  `GROWTH_CHECK=1 … growth-check.test.ts`; add the D-9909 waiver only if a listed file measures over 40.
- [ ] **Step 3: Run the server, pwa and agent suites** (`ccrc test --`) and record the first full run's word.
- [ ] **Step 4: Push once**, open the draft PR, measure the fingerprint, mail `wave-done`.

## Follow-ups

- `kit-store-flow-doors-1`: the Flows default door and a move do not check the fleet box's store while a Kit row is Live;
  a flow whose met package is catalogued but not staged is still refused at that run's spawn.
- `kit-store-digest-1`: the catalogue records a version, not its content digest; a seed could record the staged digest so
  a pin binds bytes, closing the size listing's same-size blind spot.
- `kit-store-collect-1`: nothing removes a version no pin and no layer names (wave 25 or later).
- `kit-store-pycache-1`: prune `__pycache__` at every depth in the listing, the digest and the copy, with a test that goes
  red when the prune is removed, so a version whose lanes differ only in bytecode stages (review 6339 F3).
- `kit-store-kept-commit-1`: apply the commit-prefix proof (rule 4) to a version the store already holds, so a kept version
  can report `commit-mismatch` (review 6346 F4).
- Review 6346's deferred minors, each with its follow-up: `kit-words-detail-1`, `kit-store-sidecar-1`, `kit-store-lock-1`,
  `kit-store-doctor-census-1`, `kit-store-installpath-1` (described in the task note's section 7).

## Deviations found

- **D-9903** — Install and update create `~/.ccrc/kit` (0700) and stage every installed plugin version they can prove,
  rather than only what a layer names (Decision 1); doctor's `kit-store` check finds an absent store.
  Design spec lines 225-226 and 290-292 ("written only by the store's own `ccd` verb", bytes from the capture delivery)
  are superseded by this install-time writer until wave 25's capture delivery.
  Departs from Task 3's rule order (review 6346 F4): a version the store already holds goes to `_kit_store_have` (rule 5)
  before rules 3 and 4. Skipping the manifest check there is what condition A needs, but the commit check reads only the
  record, so a kept version never reports `commit-mismatch`. Follow-up `kit-store-kept-commit-1`.
  Added in fix round 4 (review 6352 F1, call 6392): staging stops at the first failed copy (`disk-full`) and before any copy
  that would leave the store's filesystem under the copy's bytes plus 2 GiB free (`disk-low`, or `disk-unmeasured` when
  `df` cannot be read); every remaining version then reads not staged with that word, and the step returns 4 (degraded).
  Refined in fix round 5 (review 6355 F1, F2): the floor's bytes are the chosen copy's regular files, summed in a pass of their
  own (`_kit_tree_bytes`, not the size listing), and free space is read through ccrc's `_set_df` with the store's path (its
  10 s bound and anchored columns), the library's own `df` reader being removed.
- **D-9904** — The server measures the store through `ccd kit-homes --all`'s new optional `packageStore` field; absent is
  `unmeasured`, never empty (Decision 2).
- **D-9905** — A concrete version is an allow grammar (`KIT_CONCRETE_VERSION_RE`), refused at the seed and at a layer
  write (Decision 5).
- **D-9906** — Live on a Kit launch row is refused `kit-store` while a layer the row composes names a package the store
  does not hold, decided in `laneArmRowRefusal` with a required kit read (Decision 3).
  Departs from Task 6 (review 6346 F3): a second decider, `laneArmBaseRefusal`, takes no kit argument. Only the two
  W1a-only doors use it, the Overlord start lane and the quiz coordinator's Live, and each refuses a non-W1a row
  (`not-w1a`) first. The settings writer passes `not-asked`, which refuses a Kit row's Live line, rather than asking the
  store as Task 6 lists it. The reviewer traced every Live door: no Kit launch row reaches Live past the store check.
- **D-9907** — A layer write that adds a package a Live row composes is checked against the store (Decision 4).
- **D-9908** — `kit-flow-budget-1`: one budget decider in `needsRefusalOf`, read by Publish, the default and Move.
- **D-9909** — A growth waiver for the new `ccd/lib/ccrc-kit-store.sh` (Task 3, Decision 6): the staging rules live in the
  library, which is all new code (+180 net code lines after Task 4 and the final review's link refusal grew it, +185 after fix round 2's records-unwritable check, +203 after fix round 4's full-disk stop and free-space floor, +209 after fix round 5's regular-file size read and its one free-space reader, `_set_df`; the waiver's `maxDelta` is 209, within the 215 allowed by call 6392), so that
  ccd/ccrc stays under its limit.
- The block's eighth number was not used: it is left undefined, and this plan does not write it.
