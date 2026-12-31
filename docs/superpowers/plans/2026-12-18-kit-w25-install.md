# Kit wave 25: install a package Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The operator names a GitHub repository (with an optional path to a skill folder), a plugin in a marketplace
repository, or a whole marketplace repository. The test box fetches it, pins a commit and checks it. A confirm screen in
the Kit page shows what it brings. Only on Confirm are the checked bytes copied to the fleet box and placed in the
package store at `name@version`, and the catalogue records the package. A layer naming it stays a separate act.

**Architecture:** Fetch and check are a new job kind on the test box service (`kit.submit` and `kit.state`, the test box
frame family), sent by a new fleet agent op, `testbox-kit`, exactly as `testbox-capture` sends a capture. The box packs
the checked tree into one tar and keeps it in its own `captures/kit/<installId>/`. That is where the checked bytes wait
until the operator confirms or declines. Delivery is a new admin lane sub, `ccrc testbox-admin kit-pull`. It is the
reverse of `build-copy`: it streams that one tar from the box, proves its hash and its tree listing, and places it
through the store library's own writer. The server holds the install record (`kit_installs`) and the doors. One L1
decider (`shared/kitCheck.ts`) reads a fetched tree, and the store's holdability rules gain their TypeScript twin, held
equal to the bash rules by the existing parity test.

**Tech Stack:** TypeScript (shared, agent and its test box service, server, pwa), bash (`ccd/ccrc-testbox-admin` and a
new sourced sub file, `ccd/lib/ccrc-kit-store.sh`, one cap line in `ccd/ccd`), git on the test box, vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-kit-open-install-design.md` §3, §8 (K19), §9 (wave 25, done-condition 1);
`docs/superpowers/specs/2026-11-27-kit-design.md` (the store, K10, K14, K15, §9, §10); wave 24's plan
`docs/superpowers/plans/2026-12-17-kit-w24-package-store.md` and note `docs/superpowers/programs/kit/kit-w24-package-store.md`;
wave 19's note `docs/superpowers/programs/kit/kit-w6-flow.md` §7. The brief is mail 67391 (run 6384), with addendum 67396.

## In short

| What | Where it is decided | Where it acts |
|---|---|---|
| The source the operator names | `readKitInstallSource` (`shared/kitInstall.ts`), one reader | `POST /api/kit/installs` |
| Fetch, pin, check, pack | `checkKitTree` (`shared/kitCheck.ts`, L1); the store's holdability, `isKitStoreHoldable` (`shared/kit.ts`, twin of the bash rules) | the test box's kit runner (`agent/src/testbox/kitFetch.ts`), reached through agent op `testbox-kit` |
| Where the checked bytes wait | the box: `<box root>/captures/kit/<installId>/package.tar`, with its sha256 and tree listing in the server's `kit_installs` row | until Confirm, Decline or expiry (24 h) |
| Confirm, decline, expiry | `installActOf` (`server/src/kit/installDecide.ts`, L1) | `server/src/kit/installRoutes.ts` (L4) |
| Delivery and placement | `kit-pull` (`ccd/testbox-kit-pull`, sourced by `ccd/ccrc-testbox-admin`) and `_kit_store_place` (store library) | the server's lane after Confirm, over the admin lane |
| The catalogue row | `recordInstall` (`server/src/kit/kitStore.ts`, the one writer), origin `install` | in the same transaction that marks the install `stored` |
| The confirm screen | `kitInstallWords.ts` (L1 words) | `pwa/src/kit/KitInstallPart.tsx` |

## Measured in code (2026-12-18, this branch's base `52c16e75dd`)

- **The capture delivery cannot carry a package today (the brief's "verify in code").** `capture.submit` requires a
  Claude Code build (`isClaudeVersion`), and its recipes are build trust, delivery (paste cases), frames and own-lists
  (`shared/claudeBuildCapture.ts#CaptureRecipe`). A capture's answer is a JSON verdict, never bytes. The only byte path
  over the admin lane is `build-copy` (`ccd/testbox-build-copy`), and it runs fleet box to test box. No path copies bytes
  from the box to the fleet box. So this wave needs one new box job kind, one new agent op and one new admin sub.
  Decision 1 asks the coordinator to rule on that.
- The agent advertises its ops in its `ready` frame (`agent/src/server.ts`, `ops: [...]`), and the server answers `no-op`
  for an op the agent did not advertise (`server/src/remote/io.ts`, the capture arm). An older agent therefore answers a
  new op with a word, never a hang.
- `ccrc testbox-admin` sources `ccd/ccrc` whole (`ccd/ccrc-testbox-admin`, `. "$TBA_HERE/ccrc"`), which sources
  `ccd/lib/ccrc-kit-store.sh`. A sub file sourced by the admin verb therefore has the store's writer, `_plat_sha256`,
  `_plat_mv_notdir` and `_set_df`, and `ccd/ccrc` is not edited (claim 11450, settings S5, holds it).
- The operator's admin route `POST /api/testbox/admin/:sub` accepts every sub but `status`
  (`server/src/testboxAdmin.ts`, `isTestboxAdminSub(raw) && raw !== 'status'`). `kit-pull` must be kept off it (Task 6).
- `ccrc testbox-admin` is not refused to a session today: no row names it in `server/src/coord/approvalguard.ts`,
  `ccd/session-hook.sh` or `shared/api.ts`, and all three are claimed by S5 (claim 11450). See Decision 7.
- Git on the box: the service already runs git through `realGit` (`agent/src/testbox/main.ts`) with
  `GIT_CONFIG_NOSYSTEM=1`, an environment built from empty and `-c safe.directory`, for its mirrors (`mirror.ts`). It
  already reaches the network (`registry.ts` fetches the npm packument).
- The store's layout is `~/.ccrc/kit/<name>/<version>/` with `.<version>.sha256` and `.<version>.list` sidecars, and
  `_kit_store_put` is its one placing writer (wave 24). Compose passes each version directory as `--plugin-dir` and asks
  nothing of its contents (`ccd/ccd#_kit_live_compose`), so a plugin directory with `.claude-plugin/plugin.json` is what
  a package must be.
- `kit_packages.name` is the primary key (one catalogue version per name). An update is therefore the same row moved to a
  new version. Pinned sessions keep their old version directory, and new launches take the new one (K10).
- Wave 24's round 5 review report (`review-6367-02b9037d.md`) is no longer on disk (its clips directory was reclaimed).
  Task 1 works from the findings' text the coordinator mailed with the ruling (mail 67404, item 6).
- **A placed version with no catalogue row reaches no session** (ruling item 2(d)). The kit a launch gets is built by
  `decideKit` (`server/src/kit/decideKit.ts`): a layer names a package by its name, a name with no `kit_packages` row is
  refused `unknown-package`, and every entry's version is the catalogue row's `version`, never a store listing. ccd's
  compose passes one `--plugin-dir` per kit entry at that entry's version (`ccd/ccd#_kit_live_compose`). So a version the
  store holds and no row names is never composed. Nothing turns a store-only version into a row:
  - the seed (`seedOf`, applied by `applySeed`) builds its package rows from the homes' installed plugins only
    (`seedOf.ts`: `packages` come from each read home's `installedPlugins`), and reads the store census (`packageStoreOf`) at one
    place: whether a name the majority of homes enable is staged at the version the seed would record (`reasonOf`:
    `staged.get(name)?.has(version)`), which decides `majority` (named by the seeded role layers) or `leftOut` `not-staged`.
    A store-only version is never a home's plugin, so it adds no package row, and it changes a `not-staged` mark only when a home
    records the very same `name@version` (then the bytes are the same or `store-differs`, Decision 14). The seed runs once and refuses
    `already-seeded` once any `kit_packages` row exists or a seed event was recorded, so it never reads the store to create a row;
  - doctor's `--fix` (`_fix_kit-store`) runs only when `_check_kit-store` FAILs, which is when `~/.ccrc/kit` is absent: it
    makes the directory and calls `_kit_store_stage`, which stages the versions the lanes' plugin caches prove and never
    removes, rewrites or catalogues a version it did not stage. It runs on the fleet box, and `coord.db` is on the server's.
    Doctor's `kit-store` line only counts version directories, so a store-only version is counted and nothing else;
  - the store census (`ccd kit-homes --all`'s `packageStore`) is a read, consumed by the seed's `staged` check (above), the
    layer door's store refusal (`layerStoreRefusalOf`, over the names the layer being written names) and the arm's hold
    reading (`kitArmRead.ts`, over the names the role's layers and flows name): a store-only name is read only when a layer
    names it, and a layer cannot name it (`unknown-package`, no row). None of them writes a row;
  - since D-9971 a store-only version before the seed cannot come from a Confirm either: the start refuses `seed-first`, and
    a Confirm's `recordInstall` refuses to write on an unseeded store. A version a pull placed whose record then failed stays
    store-only until a second Confirm writes its row.

  `recordInstall` (Task 7) is the only new writer of a row, and only on Confirm. Task 7 puts an anchor on `decideKit`'s
  entry line (`@kit-version-from-catalogue`) and a case that a store holding versions `v1` and `v2` of `pkg-a@market-a`,
  with the row at `v1`, composes `v1`, and a layer naming a store-only name is refused `unknown-package`.
- Wave 24's lane staging copies a lane's whole version directory, less Claude Code's three marker files (`.in_use`,
  `.links_materialized`, `.orphaned_at`; `_kit_store_put`). Its version is the lane's recorded version, which for a git
  plugin with no manifest version is the commit's first 12 hex, the form this wave's installs use. See Decision 14.

## Decisions

| # | Decision | Options | Chosen, and why |
|---|---|---|---|
| 1 | How fetch, check and delivery travel (the brief's "propose the smallest one; I rule first") | (a) everything over the admin lane: `kit-fetch` runs git as the service user over ssh, plus a box-side check program; (b) a new box job kind for fetch and check, over the box's own link, and an admin sub for the bytes; (c) the bytes back over the box link as base64 frames to the agent | **(b)**. The box service already owns guarded git, network, a one-at-a-time desk and the service user's `captures/`. Its answer is JSON, which is what the check produces. The agent cannot write under `~/.ccrc` (wave 24, decision 2), so (c) would still need a ccd or ccrc writer. The admin lane is the one byte path between the boxes, and `kit-pull` is `build-copy` reversed, under the same lock, privilege drop and hash proof. New surface: frames `kit.submit`/`kit.state` (test box family, `TESTBOX_PROTO` unchanged, additive), agent op `testbox-kit`, admin sub `kit-pull`, ccd cap `kit-install-v1`. No new ccd verb |
| 2 | Name and version of an installed package | the manifest's version; the commit | **Version = the first 12 hex of the pinned commit**, the form Claude Code gives a git plugin with no version and rule 4 of wave 24 already proves. A manifest version can be reused across commits, and the store never rewrites a version (wave 24, decision 7). The full commit is recorded in `kit_installs`. **Name = `<plugin>@<source>`**, the catalogue's existing key form. The plugin is the manifest `name` (a marketplace entry's `name`; a plain skill folder's directory name) |
| 3 | The source's name and kind | the repository verbatim; a derived name | A marketplace repository's source is **its `marketplace.json` `name`**, the name lanes already use for it. A plain repository's source is **`<owner>-<repo>`, lowercased**. Both must fit the store's name grammar, or the check refuses `unholdable`. The source row is `kind: github`, `location: <owner>/<repo>`. A name already held by a source at another location refuses `source-name-taken` at the check |
| 4 | A plain skill folder | refuse; wrap it | **Wrap it** (spec §3). The box packs `skills/<skill>/…` plus a generated `.claude-plugin/plugin.json` `{"name":<skill>,"version":<12 hex>}`, so compose's `--plugin-dir` takes it as it is. The check marks it `wrapped: true`, and the confirm screen says so |
| 5 | Limits and failure words | — | Fetch and check refuse with one word each, never folded: `fetch-failed` (git or the network), `not-found` (no such ref, path or plugin), `no-manifest` (no plugin, marketplace or `SKILL.md` where named), `manifest-unreadable` (a manifest that is not the JSON it must be), `over-size` (regular-file bytes over **64 MiB** per install, or over **2,000 files**), `unholdable` (name or version outside the store's rules), `external-plugin-source` (a marketplace entry whose source is not a path inside the same repository: follow-up `kit-install-external-1`), `source-name-taken`. Two refusals the SERVER makes after the box answered keep their own words too (M7), never `fetch-failed`: `check-mismatch` (the box checked something other than what the operator asked for: another repository, or packages that do not fit the kind) and `store-unreadable` (the kit store could not be read at the source-name check). `fetch-failed` stays a git, network or hash-of-the-listing failure. A box that is busy, is not the test box, or does not know the frame answers its own word (`box-busy`, `not-test-box`, `box-unsupported`) |
| 6 | Trust and the step-up (amended by ruling item 3) | confirm always steps up; never; when it widens | **Confirm takes the step-up when it widens**, by THREE arms, any one of which asks it: (1) the body asks to trust the source (K15, trust set in the same transaction); (2) any layer already names one of the install's package names (`kit_packages.name` is the key, so confirming an update moves the version that every session whose layer names it launches next, hooks included); (3) **any programme's flow already draws on one of the install's packages** (D-9972, the third arm, which the first build added without recording it: the update moves the version a running programme's prompts come from). The third arm **fails closed**: `facts.flowNamed` is read through the Kit page's flow-layer reader (`pinnedFlowLayersOf`), and a flow read that fails, or a store that cannot be read, names every package of the install, so the step-up asks rather than reading "names nothing". With no flow reader wired there is no arm, as in `kit/routes.ts`. A first install that no layer and no flow names, and whose body does not trust its source, asks the account gate with no step-up. All three arms are `installActOf`'s (`stepUp` true in any), each with a red-first case. A package from an untrusted source may be stored: `decideKit` refuses `untrusted-source` at compose, so it reaches no session until the source is trusted. A hook gets a warning line and no step-up of its own. The Overlord's role layer keeps its `overlord-hook` refusal |
| 7 | A session that runs `ccrc testbox-admin kit-pull` (amended by ruling item 2) | a speed bump only; the three refusal rows; the box refusing an unreleased pull | **All three, in this PR.** (a) The classifier's forbidden row, the session hook's arm and the child deny rule name `ccrc testbox-admin kit-pull` under every name (Task 10, last, placed as the coordinator's mail 67408 says, with no claim on the three files). (b) The sub refuses inside a Claude Code session (`CLAUDECODE` set), a speed bump like `_ccrc_operator_only`. (c) The box refuses a pull of an install the server has not released on Confirm (Decision 11). So a run past every accident guard still cannot place a tar the operator declined or never confirmed, and a placed version reaches no session until the server writes its catalogue row |
| 8 | Where checked bytes wait, and how long (amended by ruling item 2(b)) | the server; the fleet box; the test box | **The test box**, `captures/kit/<installId>/package.tar` (service user, 0640). Nothing reaches the fleet box before Confirm. **A Decline drops the tar at once**: the lane sends `kit.act drop` after marking the row, and the box removes the install's directory. **Expiry drops it within a minute**: the box service's reaper runs every minute and removes an unreleased install 24 h after its check (the same `KIT_INSTALL_TTL_MS` the server reads `expired` by). A released install is kept until the server drops it after `stored`, or 26 h after its check (`KIT_BOX_KEEP_MS`, the backstop for a drop that never arrived). A drop that fails leaves the reaper to it and is logged, never retried in a loop. **A refusal the server makes after the box has packed and kept the tar also sends the drop** (M8): a check that does not match the source asked for (`check-mismatch`), an unreadable store (`store-unreadable`), a source name that stands for another repository (`source-name-taken`), a listing that does not hash to its `listingSha256` when this side re-takes it (`fetch-failed`), and an older box's check that the strict reader refuses (`box-unsupported` on the fetch), and any error this side throws after a check came back (the `runFetch` catch). **A record-time `source-name-taken` at Confirm sends the drop too**: no door changes a source row, so no later Confirm of that install can succeed, and one answers `kit-tar-absent`; a record-time `seed-first` keeps the tar, so the operator can apply the seed and Confirm again. Not those where the box kept nothing this side knows of: the box's own refusal, a lost link or a timeout (the box's reaper removes what remains at its own age), and `fleet-not-ready` (nothing was sent). **One exception: a drop is sent after every `box-unsupported`**, including a 1008 close on `kit.submit`, where the box kept nothing; the lane cannot tell that close from an older box's refused check, and the drop is harmless where the box kept nothing (no answer: a box that predates `kit.submit` refuses the drop's frame with 1008 too, which the agent reads as `box-unsupported`; the drop is sent once, logged, never retried) |
| 9 | Wave 19's three carries | — | The check returns each package's `flows/<stem>.json` texts (at most 16 per package, 64 KiB each). Confirm records them in `kit_package_templates`, and the `packageTemplateFiles` port reads them for the catalogue's current versions, with a failure arm (`{ kind: 'unreadable' }`) that refuses where a template is named, never reading as "no packages". `GET /api/flows` joins `MASKED_GET_ROUTES`. The catalogue is built only when a request names a template (create and hide), or lists them (`GET /api/flows`) |
| 10 | The door file and the census | kit/routes.ts; its own file | **Its own file**, `server/src/kit/installRoutes.ts`, with a hand-kept `KIT_INSTALL_DOORS` in `box-token-census.test.ts`, checked against it in both directions, the `KIT_OAUTH_DOORS` shape. The four doors are session-gated, behind the account gate, and none is EXEMPT. CLAUDE.md's Kit sentence gains them (the census reads it) |
| 11 | How the box knows Confirm released an install (ruling item 2(c)) | a signed token; a release marker the box service writes | **A release marker.** One new frame pair in the test box family: `kit.act { installId, act: 'release' \| 'drop', tarSha256 }` and its answer `kit.acted { installId, act, outcome: 'done' \| 'absent' \| 'mismatch' }`, carried by the same agent op (`testbox-kit`, whose request becomes a union of fetch, release and drop). On `release` the box service hashes its `package.tar`, and only when it equals `tarSha256` writes `captures/kit/<id>/released` (service user, 0640) holding that hash (`mismatch` otherwise, `absent` when the install is gone). The box side of `kit-pull` refuses `kit-not-released` unless `released` is a regular file, not a link, owned by the service user, holding exactly the `--sha256` it was given. Confirm's order is release, pull, record, drop. The release travels over the box link, and the agent holds that link's token, but a session can read the same token file (`~/.ccrc/testbox.token`) and speak the box protocol itself, so the marker is an accident guard, not a credential wall: a session that runs `kit-pull` by hand is stopped by it, a session that sends `kit.act release` on purpose is not. The marker is not a credential: it records the operator's Confirm where the bytes wait. (Final review M5; follow-up: accept `kit.*` frames only under a credential the agent alone holds.) It adds two frames and a marker file, and no new op, sub or verb |
| 12 | How an in-flight row ends after a server restart (ruling item 5) | a timeout read on every request; a boot settle | **A boot settle.** `settleInterruptedInstalls(db, now)` (kitStore, the one writer) runs once at server start, before the doors register: a `fetching` row becomes `refused` with word `interrupted`, and a `placing` row becomes `delivery-failed` with word `interrupted`. Within one process the lane always ends its row: every op and pull is bounded by its deadline, and a throw is caught and recorded as `interrupted`. So the start door's `busy` (one row `fetching` or `placing`) never stands forever. A `delivery-failed` install may be confirmed again while it is within its TTL: the box still holds its released tar, and a pull of a version already placed answers `kept`, so a restart between placing and recording is recovered by a second Confirm, which writes the row |
| 13 | The trust write and the fetch bounds (ruling item 5) | — | **Trust goes through the existing writer.** `recordInstall` writes a missing source row (kind `github`, untrusted, origin `install`), and trust is set by the body of `setSourceTrust`, factored into an inner function the same file calls inside the one transaction (one statement, one `trust` event), never a second `UPDATE`. A source row that exists untrusted is moved to trusted by that writer when `trustSource` is true, and left as it is otherwise. A source row at another location never gets here (`source-name-taken` at the check). **The fetch is bounded before bytes land**: every git process on the box runs under a per-file write cap (`ulimit -f`, `KIT_FETCH_MAX_FILE_BYTES` = 256 MiB) so a pack or a checked-out file past it stops the process (`over-size`, by its SIGXFSZ exit); before any checkout, `git ls-tree -r -l -z` of the pinned commit is read with a bound, and more than 2,000 entries or 64 MiB of blob bytes is `over-size` with nothing checked out. **Nothing from the package runs on the box**: no submodule is fetched (a gitlink entry is left out of the package and named in the check's `detail`), LFS smudge is off (`GIT_LFS_SKIP_SMUDGE=1`, and no filter is configured anywhere), the repository's own hooks and config never reach the box (`git init --template=` empty, `core.hooksPath=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, an empty `HOME`), protocols other than https are refused (`protocol.allow=never`, `protocol.https.allow=always`; `file` only through the test seam), and the check reads texts and never executes a file |
| 14 | A lane's staged copy of the same version (ruling item 4) | rewrite it; refuse; keep it | **Refuse, never rewrite**, as wave 24's store rule says. A plugin with no manifest version that a lane already holds at the same commit was staged by wave 24 at the same `name@version`. `_kit_store_place` compares listings, then digests: equal answers `kept` (the catalogue then records the version the store already holds, the same bytes); different answers `kit-store-differs`, and the store is unchanged. Task 6 measures the two copies in fixtures (a git checkout of the commit copied as a lane copy is, against the box's tar of the same commit). Where they differ, the cause is a file one side has and the other has not: a `.git` or other untracked file in the lane's copy, or a line-ending conversion from that home's own git config. The operator sees "The store already holds this version with other files, from an account's plugin folder. Nothing was changed." The remedy is to install the package at another commit (a newer ref), which is a new version; the lane's copy stays, as every stored version does until `kit-store-collect-1` |
| 15 | An install needs a seeded store (D-9971, F4) | refuse at the start; let the seed accept `install`-origin rows; leave it | **Refuse at the start and again at record.** `applySeed` refuses `already-seeded` once any `kit_packages` row exists, and an install is the first writer of one on an unseeded store, so an install before the seed would shut the seed for good while `seededOf` then reads seeded and opens the role-layer gate with none of the homes' packages in the store. `POST /api/kit/installs` therefore answers `seed-first` (409) while `seededOf` (the one reading of "seeded") is false, `recordInstall` asks `seededOf` again inside its transaction (a Confirm on a store that is not seeded, such as one started before this rule, ends `delivery-failed` `seed-first`, writing nothing; the tar the pull placed stays in the package store, which no session reads without a row, and a second Confirm after the seed answers `kept`), and the Install part says to apply the seed first and holds Check it. The seed and `seededOf` are unchanged: a seed of homes with no plugin records a seed event, so one Apply seed unlocks installs on any box |

## Mixed versions

Each row was read against the code (fix round 1; round 2 reads it cell by cell). "Start" is `POST /api/kit/installs`, which first
needs a seeded store (Decision 15: `seed-first` otherwise, whatever the boxes are).

| Server | Fleet box | Test box | What answers |
|---|---|---|---|
| this wave | agent older (its `ready.ops` lacks `testbox-kit`) | any | `FleetIO.testboxKit` answers `no-op` without sending anything (`server/src/remote/io.ts`), so the start's fetch ends `refused` `fleet-not-ready` ("The fleet box is not ready to take packages yet."). Confirm is never reached (no `checked` row) |
| this wave | agent this wave, `ccd caps` without `kit-install-v1` (an older ccd) | this wave | Fetch and check work and the row reads `checked`. Confirm is refused `fleet-not-ready` (503) by `installActOf` before any step-up, release or pull |
| this wave | this wave | older (its frame reader does not know `kit.submit`) | The box closes the connection with the policy code 1008. The agent (`agent/src/testboxKitOp.ts`) maps a 1008 close after the frame was sent to `box-unsupported`, and the start's fetch ends `refused` `box-unsupported` ("The test box is too old to fetch packages."), and the lane then sends the drop to a box that kept nothing. That box does not know `kit.act` either, so it refuses the drop's frame with 1008 too, which the agent reads as `box-unsupported`: the drop is sent once, logged, never retried. **Any other close with no `kit.state` is `transport`**, which the lane records as `refused` `fetch-failed` ("the test box could not be reached"), never `box-unsupported` (M4) |
| this wave | this wave | older (its check lacks a field this wave's reader needs: `lspServers`, `monitors`, `otherLocations`, `unknownEntries`, `outputStyles`, a package's `manifestName`) | The box answers `kit.state` `ended` with a check the strict reader (`readKitCheck`) refuses (a part list without `unknownEntries` among them, D-9980, or without `outputStyles`, D-9996), so the agent answers `box-unsupported`, and the lane ends the fetch `refused` `box-unsupported`, stores nothing, and, since the box has packed and kept its tar, sends the drop (M8). D-9970: no stored row needs a migration |
| this wave, local mode (no agent link) | none | any | `localIO.testboxKit` answers `no-op` (`server/src/io.ts`), so the lane ends every fetch `refused` `fleet-not-ready`, which on a server with no agent link reads as "update the fleet box". Nothing is sent and no package or check is stored (the install row is kept, `refused`) |
| older | this wave | any | Nothing sends `testbox-kit` or `kit-pull`, and an older server's `ccd caps` reader ignores the cap line |
| this wave | this wave | older (knows `kit.submit`, not `kit.act`) | Cannot happen: the four frames ship together in one box build. Were it to, the release frame is closed on with 1008, the agent answers `box-unsupported`, and Confirm records `delivery-failed` `box-unsupported` ("too old to take part in this delivery"), with no pull run and nothing placed. A release closed any other way is `transport`: `delivery-failed` `box-unreachable`, with the release's outcome unknown (a second Confirm re-runs it) |
| this wave | this wave | this wave | as designed |

## Global Constraints

- This repository is public: no project, lane, account, host, plugin vendor or skill vendor name in the plan, the note,
  tests, commits or the PR. Fixtures use `pkg-a`, `owner-a/repo-a`, `market-a`, `skill-a`. The first real package the
  operator installs is never named in tracked text.
- No session writes `~/.ccrc/kit/` or `~/.cc-sessions/kit/`. Every write test runs in a fixture HOME (`makeCcdHarness` or
  `mkTmp`). Never run install, update, doctor, a test box fetch or a pull against a live box. Tests that fetch use a local
  fixture repository through the runner's URL seam (`remoteUrlOf`), never the network.
- R7: no home is edited. A pull writes only under `~/.ccrc/kit/`.
- Do not edit `ccd/coordinator-skill/`, `ccd/ccrc`, or the tests and corpus S5 holds (`server/test/approvalguard.test.ts`,
  `server/test/session-hook-approval-deny.test.ts`, `server/test/fixtures/approvals/guard-corpus.json`). The three refusal
  rows go into `server/src/coord/approvalguard.ts`, `ccd/session-hook.sh` and `shared/api.ts` in Task 10 only, last (and
  with them `ccd/install-session-hooks.sh`, the bash twin of the child deny rules, and `shared/hook-deny-arms.ts`, the
  `kit-pull` arm of the hook's deny table), with
  no claim on those files, as the coordinator's mail 67408 sets out (S5 agreed, their call 6525). Before editing any other
  file, take a claim on it (`ccrc-api claims take`); a 409 stops the task and is reported.
- Growth check: `ccd/ccd` (+1 cap line), `ccd/ccrc-testbox-admin` (a source line and a dispatch row) and
  `ccd/lib/ccrc-kit-store.sh` (`_kit_store_place`, expected about +35 net code lines). If the library goes over the
  limit, add `server/test/growth-waivers/D-9955-ccd-lib-ccrc-kit-store-sh.json` (D-9955), with the measured delta. Task 10 grows
  `ccd/session-hook.sh` by one arm; if that is over its limit, the coordinator is told before the push (no waiver was needed;
  D-9960 was first reserved for one and now records the check's link rule).
  Run growth-check armed (`GROWTH_CHECK=1`) before the push.
- Wire discipline: every new field and frame is additive. `FLEET_PROTO` and `TESTBOX_PROTO` are unchanged. Each frame and
  each reply has one reader.
- Rings: `shared/kitInstall.ts` and `shared/kitCheck.ts` import only `shared/` siblings (the PWA bundles them). Policy
  makes no I/O, and routes and lanes decide nothing.
- Tests through `ccrc test --`, vitest with `--maxWorkers=2`. Every new guard is measured red with its change removed,
  and the task report says which.
- Every tree edit goes through the Edit or Write tools (no `sed -i`, heredoc appends or scripts). Subagent briefs carry
  that sentence first.

## Review Focus

1. **A declined or abandoned confirm leaves the fleet box's store unchanged.** Decline, expiry and a Confirm refused for
   any reason (gate, step-up, stale revision, fleet not ready) run no `kit-pull` and send no release. Task 7 pins it with
   pull and box ports that count calls, Task 6 with the store's tree hash, and Task 6's box side refuses a pull of an
   unreleased install (`kit-not-released`), so even a pull run by hand places nothing the operator did not confirm.
2. **The bytes placed are the bytes checked.** A tar whose sha256 differs, or whose unpacked listing differs from the
   check's, is refused before the store is touched. So is a member with `..`, an absolute path, a hard link or a device.
   Task 6 carries each.
3. **A repository that moves between check and confirm.** The commit is pinned at the check, and Confirm places the box's
   tar of that commit, never a re-fetch. An update is a new install, which yields a new version beside the old one. Tasks
   4 and 7 carry it.
4. **Each failure keeps its own word.** A network failure, a missing ref, a repository with no manifest, an over-size tree
   and an unholdable name are five different answers, and none reads as a success with no packages. Tasks 3 and 4 carry a
   case each.
5. **An unreadable template source never reads as "no packages".** A `kit_package_templates` row that fails to parse
   makes `POST /api/flows` with a template refuse `template-source-unreadable`, while a create with no template is
   unaffected. Task 9 carries it.

---

### Task 1: Wave 24's review carries (F1 to F5, F9), one commit

**Files:**
- Modify: `server/test/kit-store-stage.test.ts`, `ccd/lib/ccrc-kit-store.sh` (the staged-bytes caller in `_kit_store_put`, a `KIT_STORE_UNMEASURED` count in the summary only when it is above 0, and the comments F4 and F5 name), `ccd/ccrc-doctor-checks` (`_fix_kit-store`'s rc 4 line)

- [ ] **Step 1: F1.** Add the case "a staging case with a regular file named `blob -> x` reports the summary's staged
  bytes": a lane copy holding a 3,000,000-byte regular file named `blob -> x` stages, and the summary line carries the
  exact bytes of every regular file in the fixture. This pins the summary caller of `_kit_tree_bytes` (measured red with
  that caller put back to the old listing sum). The caller's `|| bytes=0` no longer folds a placed version it cannot walk
  into 0: an unwalkable version's bytes are not counted, and the summary says how many versions went unmeasured (a case
  with a version made unreadable after placing asserts that wording, red with the fold put back).
- [ ] **Step 2: F2.** Give the fixture `df` a variant that answers by its path argument: ample space for a path under
  `$HOME/.ccrc/kit`, and 1000 KiB for any other path or for none. Run one staging case with it, which stages. Measure red:
  with `_kit_store_room` calling `_set_df` with no argument, the case reads `disk-low`. Record the result.
- [ ] **Step 3: F3.** Add a `CCD_OS=darwin` case with a `stat` stand-in first on the PATH (it answers `%N %z`, `%N -> %Y`
  and `%z` from the fixture's GNU `stat -c`). It checks that `_kit_tree_entries`, `_kit_tree_bytes` and the summary bytes
  agree with the Linux arm for the same tree. Add a case with a link and an exact floor: a version holding one regular
  file and one link stages when free space equals the floor exactly, and is `disk-low` one KiB under it. The link counts
  0 bytes.
- [ ] **Step 4: F4, F5.** In the library header, "ccrc's one reader of free space" becomes "the one reader the floor and
  the settings read share" (both places). "A refusal never stops the rest." becomes "A per-package refusal never stops the
  rest; only a stop does."
- [ ] **Step 5: F9.** `_fix_kit-store` prints "staging stopped, see its line above" for rc 4. Add a doctor case (fixture
  `df` at 1000 KiB) that asserts the line.
- [ ] **Step 6:** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/kit-store-stage.test.ts` from
  `server/`. Expected: PASS, with F2 and F9 each measured red first.
- [ ] **Step 7:** Commit by path: `test(kit): wave 24 review carries F1-F5, F9 (D-9953)`.

### Task 2: The install vocabulary, the holdability twin, and the frames (L0)

**Files:**
- Create: `shared/kitInstall.ts`
- Modify: `shared/kit.ts` (`KIT_STORE_NAME_RE`, `isKitStoreHoldable`), `shared/testbox.ts` (frame types `kit.submit`, `kit.state`, in `readTestboxFrame`), `shared/agent-protocol.ts` (`TESTBOX_KIT_OP`, `TestboxKitReq`, `readTestboxKitReply`, `TESTBOX_KIT_DEADLINE_MS = 10 * 60_000`)
- Test: `server/test/kit-install-vocab.test.ts`, `server/test/kit-concrete-version.test.ts` (extend the parity)

**Interfaces:**
- Produces, in `shared/kitInstall.ts`:
  - `type KitInstallSource = { kind: 'repo'; repo: string; path: string | null; ref: string | null } | { kind: 'marketplace-plugin'; repo: string; plugin: string; ref: string | null } | { kind: 'marketplace'; repo: string; ref: string | null }`
  - `KIT_REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/` (a repository named `.` or `..` is refused); `KIT_REF_RE`: 1 to 128 of `[A-Za-z0-9._/-]`, no `..`, no leading `-` or `/`, no `//`; `KIT_PATH_RE`: relative `/`-separated segments of `[A-Za-z0-9._-]`, no `.` or `..` segment, at most 256 bytes.
  - `readKitInstallSource(v: unknown): KitInstallSource | null`, the one reader of a source on every side.
  - `type KitFetchRefusal = 'fetch-failed' | 'not-found' | 'no-manifest' | 'manifest-unreadable' | 'over-size' | 'unholdable' | 'external-plugin-source' | 'source-name-taken' | 'box-busy' | 'not-test-box' | 'box-unsupported' | 'fleet-not-ready' | 'interrupted' | 'check-mismatch' | 'store-unreadable'` (the last two are the server's own, M7), with `KIT_FETCH_REFUSAL_MAP` and `KIT_FETCH_REFUSAL_SENTENCE`.
  - `interface KitCheckedPackage { name: string; plugin: string; manifestName: string | null; version: string; bytes: number; files: number; wrapped: boolean; parts: KitCheckedParts; templates: { path: string; text: string }[] }`
  - `interface KitCheckedParts { skills: string[]; agents: string[]; commands: string[]; hookEvents: string[]; mcpServers: string[]; scripts: string[]; unreadKeys: string[]; lspServers: string[]; monitors: string[]; otherLocations: string[]; unknownEntries: string[]; outputStyles: string[] }` (D-9970, D-9980, D-9996; `manifestName` is the plugin manifest's own name when a marketplace entry names it otherwise, D-9957). `readKitCheck` is strict about all of them: a check from a box that lacks one is refused.
  - `interface KitCheck { commit: string; source: { name: string; location: string }; packages: KitCheckedPackage[]; tarSha256: string; tarBytes: number; listing: string; listingSha256: string }`. `listing` is the sorted `<path> <bytes>` and `<path> -> <target>` lines of the unpacked tree, prefixed by `<name>/` per package, in exactly `_kit_tree_listing`'s form: each package's
    lines in `LC_ALL=C` sort order, the packages in `LC_ALL=C` order of their names, every line ending `\n`. The box computes
    them with the same `find` arguments the library uses. `--listing-sha256` (Task 6) is the sha256 of exactly that text. The
    text's one TypeScript definition is `kitListingText(perPackage)` in `shared/kitInstall.ts`. The hash is taken where
    `node:crypto` may be imported: the box's runner records it in the check as `listingSha256`, and the server passes that
    value to the pull.
  - `readKitCheck(v: unknown): KitCheck | null`, the one reader.
  - `type KitDeliveryRefusal = 'kit-not-released' | 'kit-tar-absent' | 'kit-hash-mismatch' | 'kit-listing-mismatch' | 'kit-member-refused' | 'kit-store-differs' | 'kit-disk-low' | 'kit-disk-unmeasured' | 'kit-disk-full' | 'kit-place-failed' | 'in-session' | 'box-unsupported' | 'box-unreachable' | 'fleet-not-ready' | 'pull-failed' | 'interrupted' | 'seed-first'`, with its map and sentences (`pull-failed` is any other admin-lane code, which rides in `detail`). `interrupted` is in both vocabularies (Decision 12).
  - `type KitInstallState = 'fetching' | 'checked' | 'refused' | 'placing' | 'stored' | 'delivery-failed' | 'declined' | 'expired'`, its map, and `KIT_INSTALL_TTL_MS = 24 * 3_600_000`.
  - `interface KitInstallView { id: string; at: number; actor: string; source: KitInstallSource; state: KitInstallState; refusal: KitFetchRefusal | KitDeliveryRefusal | null; detail: string | null; check: KitCheck | null; sourceTrusted: boolean | null; layered: readonly string[]; revision: number }`. `layered` is the install's package names that some layer already names (an update; Decision 6).
- Produces, in `shared/kit.ts`: `KIT_STORE_NAME_RE = /^[a-z0-9_@][a-z0-9._@-]{0,95}$/` and `isKitStoreHoldable(name: string, version: string): boolean`, the twins of `_kit_store_name_ok` and `_kit_store_version_ok` (concrete, no `..`, at most 64 bytes).
- Produces, the frames: `kit.submit { installId: 32 hex; source: KitInstallSource }` and `kit.state { installId; state: 'refused' | 'queued' | 'running' | 'ended'; refusal: KitFetchRefusal | null; detail: string | null; check: KitCheck | null }`; `kit.act { installId; act: 'release' | 'drop'; tarSha256: 64 hex | null }` (a hash for `release` only) and `kit.acted { installId; act; outcome: 'done' | 'absent' | 'mismatch' }` (Decision 11).
- Produces, in `shared/agent-protocol.ts`: `type TestboxKitReq = { act: 'fetch'; installId; source } | { act: 'release'; installId; tarSha256 } | { act: 'drop'; installId }`, read by one reader, `readTestboxKitReq`.

- [ ] **Step 1: Failing tests.** One reader per shape: a source with any extra field, an owner/repo off the grammar, a
  ref holding `..` or a leading `-`, and a path with a `..` segment each read `null`. Every `KitFetchRefusal` and
  `KitDeliveryRefusal` has a sentence (derived from the map). A `kit.submit` frame with an extra field, and a `kit.act`
  `release` with no hash or a `drop` with one, are refused by `readTestboxFrame`. The parity:
  `KIT_STORE_NAME_RE` and `isKitStoreHoldable` agree with the bash `_kit_store_name_ok` and `_kit_store_version_ok` over
  the existing table plus `-x`, `.x`, `1.0-..` and a 65-byte version.
- [ ] **Step 2:** Run them. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement the vocabulary above.
- [ ] **Step 4:** Run the two suites and `npx tsc --noEmit -p .` in `server/`. Expected: PASS. Measure red: with
  `isKitStoreHoldable` allowing a leading `-`, the parity case fails.
- [ ] **Step 5:** Commit: `feat(kit): the install vocabulary, the frames and the holdability twin (D-9954)`.

### Task 3: The check, one decider (L1)

**Files:**
- Create: `shared/kitCheck.ts`
- Test: `server/test/kit-check.test.ts`

**Interfaces:**
- Consumes: Task 2's types, `isKitStoreHoldable`.
- Produces: `interface KitTreeEntry { path: string; kind: 'file' | 'link' | 'dir' | 'other'; bytes: number; exec: boolean; target: string | null }`; `interface KitTree { entries: KitTreeEntry[]; texts: ReadonlyMap<string, string> }` (texts of the files the check asks for: every `.json` file of at most 64 KiB in the tree, which covers `.claude-plugin/*.json`, `hooks/hooks.json`, `.mcp.json`, `flows/*.json` and a hooks or MCP file a manifest names by path, and the first 4 KiB of every `SKILL.md` and `agents/*.md`, whose frontmatter `hooks:` children are hook events). A manifest `hooks` or `mcpServers` given as a path (or a list of paths) is read from `texts`; a named file that is absent, over 64 KiB or not the JSON it must be is `manifest-unreadable`, so a hook never goes unshown; `checkKitTree(source: KitInstallSource, commit: string, tree: KitTree): { ok: true; packages: KitCheckedPackage[]; sourceName: string } | { ok: false; refusal: KitFetchRefusal; detail: string }`; `sourceNameTakenOf(source: { name: string; location: string }, held: { kind: string; location: string } | undefined): boolean` (`installDecide.ts`, L1: `held` is the stored row of that name; the box cannot see the catalogue, so Task 7's lane applies this rule when a check arrives, and the install is then `refused` `source-name-taken`); `KIT_INSTALL_MAX_BYTES = 64 * 1024 * 1024`; `KIT_INSTALL_MAX_FILES = 2000`; `KIT_TEMPLATE_MAX = 16`; `KIT_TEMPLATE_MAX_BYTES = 65536`.

Rules, in this order: the size caps (`over-size`). Then the source kind: a `marketplace` or `marketplace-plugin` needs
`.claude-plugin/marketplace.json` (absent is `no-manifest`; not JSON or not `{name, plugins: [{name, source}]}` is
`manifest-unreadable`). An entry's `source` must be a relative path inside the repository (else
`external-plugin-source`), and `marketplace-plugin` names one entry (absent is `not-found`). A `repo` with `path` takes
the subtree at `path` (absent is `not-found`). There, `.claude-plugin/plugin.json` makes a plugin, a `SKILL.md` makes a
wrapped skill (Decision 4), and neither is `no-manifest`. Each package's name is `<plugin>@<source name>` and its version
is `commit.slice(0, 12)`, and both must pass `isKitStoreHoldable` (`unholdable`). A source name another source holds at
another location is `source-name-taken`, decided by `sourceNameTakenOf` on the server (Task 7). Parts: skill directories (with `SKILL.md`), `agents/*.md`, `commands/*.md`,
the hook events in `hooks/hooks.json` (or the manifest's inline `hooks`), the server names in `.mcp.json` (or the
manifest's `mcpServers`), the language servers in `.lsp.json` (or `lspServers`), the monitors in `monitors/monitors.json` (or
`monitors`), and scripts (regular files with the exec bit, plus anything under `scripts/` or `bin/`), and `otherLocations`
(`output-styles/`, `workflows/`, `themes/`, a root `SKILL.md`), D-9970, with the output styles among them also listed apart as
`outputStyles` (D-9996: a package with one is stored unmeasured). The manifest keys `commands`, `agents`,
`outputStyles`, `workflows` and the themes and monitors keys REPLACE their default location (content left in a replaced
default is `manifest-unreadable`); `hooks`, `mcpServers` and `lspServers` merge with theirs and `skills` adds. A root
`SKILL.md` that is present is always read for frontmatter hooks and listed, whatever a `skills` key or a `skills/` folder
says (D-9997), so no default that is present goes unread. No link
stands on any path the check reads or on the way to one (`manifest-unreadable`, naming the path), and a link target the pull
refuses is `unholdable` (`linkTargetRefusal`, one rule with the pull; D-9960). A part name must pass `isShowableName`
(`unholdable`, D-9957). A marketplace's bounds count the sum of the packed scopes, and a wrapped skill's count the one generated `.claude-plugin/plugin.json` too, so a check never passes a tar the pull refuses.
Templates are `flows/*.json` up to the caps; past a cap the package still checks, and its `templates` is truncated with
`detail` saying so.

- [ ] **Step 1: Failing tests**, one per rule and one per refusal word. Each refusal asserts its word and that no
  `packages` field is answered. Positive cases: a plugin; a skill folder at `skills/skill-a` wrapped as
  `skill-a@owner-a-repo-a` with version `abcdef012345`; a marketplace `market-a` with two plugins; a plugin with a hook
  listing `PreToolUse`; a script with the exec bit; a template `flows/flow-a.json`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `checkKitTree`. It is pure: no `node:*` import.
- [ ] **Step 4:** Run. Expected: PASS. Measure red: with `over-size` removed, its case reads a success.
- [ ] **Step 5:** Commit: `feat(kit): the install check, one decider (D-9954)`.

### Task 4: The test box fetches, checks and packs (`kit.submit`)

**Files:**
- Create: `agent/src/testbox/kitFetch.ts` (the runner), `agent/src/testbox/kitDesk.ts` (one at a time, refusals, reaper)
- Modify: `agent/src/testbox/service.ts` (route `kit.submit` and `kit.act`), `agent/src/testbox/main.ts` (wire the desk with `realGit`, `remoteUrlOf`, and the reaper's minute timer)
- Test: `agent/test/testbox-kit-fetch.test.ts`, `agent/test/testbox-kit-desk.test.ts`

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces: `class KitDesk { submit(f: KitSubmit, send: (s: KitState) => void): void; act(f: KitAct): Promise<KitActed>; reap(now: number): void }`; `runKitFetch(deps: { git: Git; remoteUrlOf: (repo: string) => string; root: string; tar: Exec; now: () => number; maxFileBytes: number }, installId: string, source: KitInstallSource): Promise<KitState>`; `KIT_BOX_KEEP_MS = 26 * 3_600_000`; `KIT_FETCH_MAX_FILE_BYTES = 256 * 1024 * 1024`; `KIT_REAP_EVERY_MS = 60_000`.

The runner works in `<root>/captures/kit/<installId>/` and records the check's time there (`checked-at`). It runs
`git init --template=` (no hooks), then resolves the ref: a 40-hex ref is taken as given, and anything else goes through
`git ls-remote <url> <ref>` (no match is `not-found`, and a git or network failure is `fetch-failed`). Then
`git fetch --depth 1 --no-recurse-submodules origin <commit>`. Before any checkout it reads `git ls-tree -r -l -z <commit>`
with a bound: more than `KIT_INSTALL_MAX_FILES` entries, or more than `KIT_INSTALL_MAX_BYTES` of blob bytes, is
`over-size` with nothing checked out; a gitlink entry is left out and named in `detail` (Decision 13). Only then
`git checkout --detach FETCH_HEAD` in a work tree. Every git process runs under the per-file write cap
(`/bin/sh -c 'ulimit -f "$1" && shift && exec "$@"' sh <blocks> git …`, arguments passed, never interpolated); an exit by
SIGXFSZ is `over-size`, any other failure `fetch-failed`. Git's guards (Decision 13): an environment built from empty with
an empty `HOME`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null`, `GIT_TERMINAL_PROMPT=0`, `GIT_LFS_SKIP_SMUDGE=1`,
and `-c core.hooksPath=/dev/null -c protocol.allow=never -c protocol.https.allow=always -c credential.helper=
-c transfer.fsckObjects=true -c submodule.recurse=false` (the test seam adds `protocol.file.allow=always`). The `.git`
directory is never packed. It reads the tree into a `KitTree` (no link is followed out of the tree) and
calls `checkKitTree`. On success it builds each package's directory under `pkg/<name>/` (the wrapped skill's manifest
written there) and packs `pkg/` with
`tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --format=gnu -cf package.tar -C pkg .`. It answers the
check with `tarSha256`, `tarBytes` and the `listing` of `pkg/`. The work tree is removed, and only `package.tar` stays.
The URL is `https://github.com/<repo>.git` from `remoteUrlOf`, and tests pass a `file://` fixture. The whole run is
bounded by `TESTBOX_KIT_DEADLINE_MS`. The desk refuses a second submit while one runs (`box-busy`) and refuses on a node
whose config is not the test box's (`not-test-box`). `act` serves `kit.act` (Decision 11): `release` hashes the install's
`package.tar` and writes `released` holding the hash (64 hex and one newline, the exact bytes Task 6 compares) when it equals `tarSha256` (`mismatch` otherwise); `drop` removes the
install's directory; either answers `absent` when the directory is gone. The service calls `reap` every
`KIT_REAP_EVERY_MS`: it removes an unreleased install `KIT_INSTALL_TTL_MS` after its `checked-at`, a released one after
`KIT_BOX_KEEP_MS`, and a directory with no readable `checked-at` after `KIT_BOX_KEEP_MS` by its mtime. Every removal is by
a literal prefix and an all-hex id only.

- [ ] **Step 1: Failing tests** against local fixture repositories (made in `mkTmp` with `git init`): a branch ref
  resolves and is recorded as the full commit; a 40-hex ref fetches that commit; a missing branch is `not-found`; an
  unreachable remote (a `file://` path that does not exist) is `fetch-failed`; the tar holds no `.git`; the `listing`
  equals a `find`-derived listing of `pkg/`; the commit moves after the check and the tar is unchanged (Review Focus 3); a
  second submit while one runs is `box-busy`. The bounds: with `maxFileBytes` lowered to 100 KiB, a fixture holding a
  300 KiB file is `over-size` (red with the `ulimit` wrapper removed); with the file cap lowered, a fixture with one entry
  too many is `over-size` and no work tree file was written (red with the `ls-tree` pre-check removed). Nothing runs: a
  fixture commit whose `.gitattributes` names `filter=probe`, fetched while the test process's own git config defines
  `filter.probe.smudge` to touch a marker file, leaves no marker (red with the caller's `HOME` passed through); a fixture
  with a submodule entry checks, and its package holds no directory for it. The acts: `release` with the right hash writes
  `released`, with another hash answers `mismatch` and writes nothing, and on a dropped id answers `absent`; `drop` removes
  the directory. The reaper removes an unreleased install at 24 h and 1 min and keeps one at 23 h 59 min, keeps a released
  one at 25 h and removes it at 27 h, and never touches a non-hex name.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the runner and the desk, and route the frame in `service.ts`.
- [ ] **Step 4:** Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/testbox-kit-fetch.test.ts test/testbox-kit-desk.test.ts`
  in `agent/`. Expected: PASS. Measure red: with `.git` not excluded, the no-`.git` case fails.
- [ ] **Step 5:** Commit: `feat(testbox): fetch, pin, check and pack a kit package (D-9954)`.

### Task 5: The fleet agent op `testbox-kit`

**Files:**
- Modify: `agent/src/testboxOp.ts` (or create `agent/src/testboxKitOp.ts` beside it if the file passes 500 lines), `agent/src/server.ts` (validate the req, advertise the op, dispatch)
- Modify: `server/src/remote/io.ts` and `server/src/io.ts` (the `FleetIO` method `testboxKit(source)`, `no-op` when not advertised)
- Test: `agent/test/testbox-kit-op.test.ts`, `server/test/remote-io-testbox-kit.test.ts`

**Interfaces:**
- Produces: `FleetIO.testboxKit(req: TestboxKitReq): Promise<{ ok: true; reply: KitStateFrame | KitActedFrame } | { ok: false; reason: 'no-op' | 'timeout' | 'transport' | 'box-unsupported' }>`.

It is the `captureTestbox` pattern: the same settings read, connection, hello and status, then one `kit.submit` (waiting
up to `TESTBOX_KIT_DEADLINE_MS` for `refused` or `ended`) or one `kit.act` (waiting up to 60 s for `kit.acted`). A close or
a frame-reader refusal with no answer is `box-unsupported` only when the box closed with the policy code 1008 after the frame was sent (its refusal of a frame it
does not know) or its own frame reader refuses the answer; **any other close with no `kit.state` is `transport`** (a restart, a network fault or a proxy timeout:
the box may have acted), so it is never read as "update the test box" (M4; `FleetIO.testboxKit`'s failure contract in `server/src/io.ts` says the same). The request is validated by `readTestboxKitReq` in
`validateReq`, and it reaches no spawn, path or environment on the fleet box.

- [ ] **Step 1: Failing tests:** an op request with an off-grammar source, or a `release` with no hash, is refused before
  any connection; an advertised op round-trips a stub box's `ended` and a stub box's `kit.acted`; a stub box that closes on
  `kit.submit` with the policy code 1008 answers `box-unsupported`, and one that closes any other way (going away, a clean
  close, a dropped connection) answers `transport`; the server's arm answers `no-op` for an agent whose `ops` lack it.
- [ ] **Step 2 to 4:** Implement, then run both suites. Expected: PASS. Measure red: with the `ops` check removed, the
  `no-op` case fails.
- [ ] **Step 5:** Commit: `feat(agent): the testbox-kit op (D-9954)`.

### Task 6: Delivery: `kit-pull` and `_kit_store_place`

**Files:**
- Create: `ccd/testbox-kit-pull` (sourced by `ccd/ccrc-testbox-admin`, the `testbox-build-copy` shape)
- Modify: `ccd/ccrc-testbox-admin` (source line, `TBA_SUBS` row), `ccd/testbox-admin-fields` (`kit-pull` fields), `shared/testbox-admin.ts` (`kit-pull` sub spec, `act: null`, its codes), `ccd/lib/ccrc-kit-store.sh` (`_kit_store_place`), `ccd/ccd` (`echo kit-install-v1` in `cmd_caps`), `server/src/testboxAdmin.ts` (the operator route refuses `kit-pull`), `server/test/ccdCapTokens.ts`
- Test: `server/test/testbox-kit-pull.test.ts`, `server/test/kit-store-place.test.ts`, `server/test/testbox-admin-routes.test.ts` (one case)

**Interfaces:**
- Produces: `ccrc testbox-admin kit-pull --install=<32 hex> --sha256=<64 hex> --listing-sha256=<64 hex> --commit=<40 hex>`
  (`--commit` is required: the tar carries no version, and a version is the first 12 hex of the pinned commit). Its last line
  is `{"ok":true,"install":"<id>","placed":[{"name":…,"version":…,"outcome":"staged"|"kept"}]}`, or `{"ok":false,"code":<word>}`
  with the codes `kit-tar-absent`, `kit-hash-mismatch`, `kit-listing-mismatch`, `kit-member-refused`,
  `kit-store-differs`, `kit-disk-low`, `kit-disk-unmeasured`, `kit-disk-full` (a copy the store could not finish: M3), `kit-place-failed`, `kit-not-released` and `in-session`. The admin lane's
  `not-connected`, `no-access-key`, `auth-refused`, `host-key-changed` and `host-key-unknown` codes, and the rest of its
  own, keep their meaning.
- Produces: `_kit_store_place <src dir> <name> <version>`: it prints `staged`, `kept` or `not staged — <word>`. It is
  rc 0 for staged or kept, 1 for a refusal and 4 for a stop. It sets the `_KS_*` globals and calls `_kit_store_room` and
  `_kit_store_put`, and a version already present is compared by its listing, then its digest (`kept`, or
  `store-differs`, never rewritten). A present version whose source's listing or digest cannot be read is `copy-unreadable`
  (unmeasured, the new-version arm's word), never `store-differs` (M2).
- Produces: `KIT_INSTALL_CAP = 'kit-install-v1'` (`server/src/ccdargv.ts`).

The box side (one ssh call, as root, privilege drop to the service user exactly as `build-copy` does) refuses
`kit-not-released` unless `<root>/captures/kit/<id>/released` is a regular file, not a link, owned by the service user,
holding exactly the `--sha256` given (Decision 11), and `kit-tar-absent` unless `package.tar` there is a regular file,
not a link, owned by the service user, whose sha256 is that same value. It then streams it. The fleet side refuses first, before any ssh, when `CLAUDECODE` is set
(`in-session`, Decision 7). It writes the stream to `~/.ccrc/kit/.work.<pid>/package.tar`, checks its sha256, and lists
its members with `tar -tvf`. It refuses `kit-member-refused` for any absolute name, `..` segment, hard link, device, FIFO
or a link whose target is absolute or climbs out of its package. It unpacks with
`tar -xf --no-same-owner --no-same-permissions -C`, and checks that the sha256 of the unpacked listing
(`_kit_tree_listing` per package, prefixed by its name) is `--listing-sha256`. Only then does it call `_kit_store_place`
per package. `.work.<pid>` is removed on every exit and swept by `_kit_store_sweep` after a kill.

- [ ] **Step 1: Failing tests**, in a `makeCcdHarness` fixture HOME with a stub `ssh` on the PATH that serves a fixture
  tar. A good tar places each package (`staged`) and writes both sidecars. A second pull answers `kept` and the store's
  tree hash is unchanged. A changed byte gives `kit-hash-mismatch` with the store untouched. Members `../x`, `/abs`, a
  hard link and a link to `/etc` each give `kit-member-refused`. A listing that differs gives `kit-listing-mismatch`.
  `CLAUDECODE=1` gives `in-session` with no `ssh` call. A floor stub gives `kit-disk-low`. An existing version with
  other bytes gives `kit-store-differs` and is never rewritten. The operator route `POST /api/testbox/admin/kit-pull` is
  refused (`bad-sub`). `ccd caps` prints `kit-install-v1`. The box side's script, run against a fixture box root (no
  ssh), refuses `kit-not-released` with no `released` file, with one holding another hash, and with `released` a link,
  and streams nothing in each (red with the marker check removed).
- [ ] **Step 1b: Measure the lane collision (Decision 14, ruling item 4).** In one fixture HOME: a fixture git repository
  holds a marketplace `market-a` with plugin `pkg-a` and no manifest version; a "lane copy" is a `git clone` of it whose
  plugin directory at the commit is copied into a fixture lane's `plugins/cache/market-a/pkg-a/<12 hex>/`, with its
  `installed_plugins.json` record, and staged by `_kit_store_stage` (wave 24's path). Then a tar of the same commit, built
  in the test exactly as Task 4's runner builds one (its `pkg/<name>/` layout and its tar flags), is pulled. Assert `kept`, the store's tree hash unchanged,
  and record the measurement in the task report. A second case adds an untracked file to the lane copy before staging and
  asserts `kit-store-differs`, with the store unchanged. The limit, said in the note: the fixture's lane copy is made as
  this test makes it, not by Claude Code, so it measures this wave's side of the comparison, not Claude Code's copy.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the three suites, the `shellcheck` ratchet and growth-check (`GROWTH_CHECK=1`). Expected: PASS. Add
  the D-9955 waiver only if the library's measured delta is over the limit. Measure red: the hash check, the member check,
  the listing check and the `CLAUDECODE` check, one at a time.
- [ ] **Step 5:** Commit: `feat(kit): kit-pull places a checked package in the store (D-9955, D-9959)`.

### Task 7: The install record, the lane and the doors

**Files:**
- Modify: `server/src/coord/schema.ts` (migration: `kit_installs`, `kit_package_templates`), `server/src/kit/kitStore.ts` (`startInstall`, `recordCheck`, `markInstall`, `recordInstall`, `settleInterruptedInstalls`, `installsView`; `setSourceTrust`'s body moved into an inner function both call), `server/src/kit/decideKit.ts` (the anchor only), `server/test/kit-store.test.ts` (the writer census learns the new writers)
- Create: `server/src/kit/installDecide.ts` (L1), `server/src/kit/installLane.ts` (L4: runs the op and the pull), `server/src/kit/installRoutes.ts` (L4 doors), `server/src/kit/kitPull.ts` (L3: the `kit-pull` adapter over `TestboxAdminOps`)
- Modify: `server/src/server.ts` (register; `/api/kit/installs` in `MASKED_GET_ROUTES`), `server/test/box-token-census.test.ts` (`KIT_INSTALL_DOORS`), `CLAUDE.md` (the Kit doors sentence)
- Test: `server/test/kit-install-decide.test.ts`, `server/test/kit-install-routes.test.ts`, `server/test/kit-install-store.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 5, 6.
- Produces: the tables `kit_installs (id TEXT PRIMARY KEY, at, actor, source JSON, state, refusal, detail, "check" JSON, revision INTEGER, endedAt)` and `kit_package_templates (name, version, path, text, PRIMARY KEY (name, version, path))`.
- Produces: `installActOf(view: KitInstallView, act: 'confirm' | 'decline', body: { revision: number; trustSource: boolean }, now: number, facts: { capKitInstall: boolean; sourceTrusted: boolean | null; layered: readonly string[]; flowNamed: readonly string[] }): { ok: true; pull: boolean; trust: boolean; stepUp: boolean } | { ok: false; refusal: 'not-checked' | 'expired' | 'stale-revision' | 'fleet-not-ready' | 'busy' }`. `stepUp` is true when `trustSource` is, when `layered` is not empty, and when `flowNamed` is not empty (Decision 6, three arms, D-9972; `facts` carries `flowNamed` too). Confirm is accepted from `checked` and from `delivery-failed` within the TTL (Decision 12).
- Produces: `recordInstall(db, install: KitInstallView, placed: …, trust: boolean, actor: string, at: number): KitWrite`. It writes, in one `tx()`: each package's `kit_packages` row (origin `install`; a row of the same name moves to the new version), the source row if absent (kind `github`, untrusted, origin `install`), trust through the inner function `setSourceTrust` and it share when `trust` (Decision 13), each package's templates, and the install's `stored` state.
- Produces: `settleInterruptedInstalls(db, now): number` (Decision 12), called once at server start before the doors register.
- The doors (all session-gated, behind the account gate, refusing `auth-off` while sign-in is dark, none EXEMPT, none consulting the box token):
  - `POST /api/kit/installs` `{ source }`: starts one install. It refuses `busy` while one is `fetching` or `placing`, `bad-source` for a source the reader refuses, `seed-first` while the store is unseeded and `store-unreadable` when the store cannot be read (`installStartRefusalOf`, D-9971). It answers `{ id }` and runs the op off the request.
  - `GET /api/kit/installs`: the newest 20 installs as `KitInstallView[]`, an install past its TTL read as `expired`.
  - `POST /api/kit/installs/:id/confirm` `{ revision, trustSource }`: the step-up when `installActOf` says. It moves to `placing`, then, in this order: `kit.act release` (an answer other than `done` is `delivery-failed` with `kit-tar-absent`, `kit-hash-mismatch` or `box-unsupported`), `kit-pull` (the lane passes `check.commit` as its `--commit`), `recordInstall`, then `kit.act drop` (a failed drop is logged; the box's backstop removes it). A failed pull is `delivery-failed` with the pull's word. A `recordInstall` refused `source-name-taken` also sends the drop (Decision 8); one refused `seed-first` keeps the tar.
  - `POST /api/kit/installs/:id/decline` `{ revision }`: `declined`, then `kit.act drop` (Decision 8). It sends no release and runs no pull.

- [ ] **Step 1: Failing tests.** The decider's table: every refusal; `stepUp` true when `trustSource` is (red with that
  arm removed), when `layered` is not empty and when `flowNamed` is not empty (each red with its arm removed), false for a
  first install with none of them.
  Routes: dark is `auth-off` on all four. Decline, expiry, a stale revision, a refused step-up and a fleet with no
  `kit-install-v1` each make **zero** pull calls and zero `release` calls (counting `kitPull` and box ports; Review Focus
  1). Decline sends exactly one `drop` for its id (red with the drop removed). Confirm sends release, pull and drop in that
  order; a second Confirm after `stored` runs nothing. A pull that fails, then a second Confirm, runs a second pull and
  records the row. `settleInterruptedInstalls` moves a `fetching` row to `refused`/`interrupted` and a `placing` row to
  `delivery-failed`/`interrupted`, after which the start door answers, not `busy` (red with the settle not called). An
  update (a second install of the same plugin at another commit) moves the catalogue row and leaves the earlier store
  version in the store. `recordInstall` with `trust` on a source row that exists untrusted sets it trusted with one
  `trust` event; without `trust` it leaves it untrusted; and the `kit-store.test.ts` writer census still finds one writer
  per table. The version reaches sessions only from the catalogue (Measured above): `decideKit` over a store census
  holding `v1` and `v2` of `pkg-a@market-a`, with the row at `v1`, composes `v1`; a layer naming a store-only name is
  refused `unknown-package`; the anchor `@kit-version-from-catalogue` sits on `decideKit`'s entry line, and `anchors`
  passes. `GET /api/kit/installs` goes through the answer hook's mask. The census holds `KIT_INSTALL_DOORS` equal to the
  file in both directions, and none of them in `SESSION_ONLY` or the box-token lanes.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The migration refuses to start rather than open empty, as every coord.db migration does.
- [ ] **Step 4:** Run the suites, `box-token-census`, `secret-mask`, `single-definition`, `kit-store` and `anchors`.
  Expected: PASS. Measure red: with Decline running the pull, its zero-calls case fails; with each step-up arm skipped,
  its case fails; with the drop or the settle removed, its case fails.
- [ ] **Step 5:** Commit: `feat(kit): the install record, its lane and its four doors (D-9956)`.

### Task 8: The confirm screen

**Files:**
- Create: `pwa/src/kit/KitInstallPart.tsx`, `pwa/src/kit/kitInstallWords.ts` (L1)
- Modify: `pwa/src/kit/KitScreen.tsx` (a fifth part, `install`, above `packages`), `pwa/src/lib/api.ts` (`kitInstalls`, `startKitInstall`, `confirmKitInstall`, `declineKitInstall`), `pwa/src/kit/kit.css`
- Test: `pwa/test/kit-install.test.tsx`, `pwa/test/kit-install-words.test.ts`

**Interfaces:**
- Consumes: `KitInstallView`, `KitFetchRefusal` (Task 2), the doors (Task 7), `useCardDoor` and `useStepUp` as the
  screen already uses them.

The form has three choices ("A repository", "A plugin in a marketplace", "A whole marketplace"). The fields are
owner/repo, path or plugin, and an optional branch, tag or commit. While an install is `fetching` or `placing`, the part
polls `GET /api/kit/installs` every 2 s (`usePoll`). A `checked` install shows, per package: name, the pinned commit (12
hex), size, and the lists of skills, agents, commands, hooks, MCP servers and scripts. Each package with a hook gets the
line "This package has a hook. A hook runs in every session that has the package." Each package whose
`parts.unreadKeys` is not empty gets the line "This package declares parts the check does not read: <keys>. They may
run code in every session that has the package." beside it, styled as the hook line is. A wrapped skill gets "This skill
folder was packed as a package with one skill." When the source is not trusted, the K15 notice reads "This source is not
trusted yet. You can trust it now; you will not be asked again for it." It sits beside a checkbox, "Trust <source>",
which makes Confirm take the step-up. When `layered` names a package, the screen says "This is an update. Sessions
whose layers name <name> get this version at their next launch." and Install takes the step-up. The buttons are Install
and Not now. After `stored`, the screen says "Stored. Add
it to a role or project layer to give it to sessions." Nothing here edits a layer. Every refusal word draws its own
sentence from `KIT_FETCH_REFUSAL_SENTENCE`.

- [ ] **Step 1: Failing tests:** the hook line appears exactly for packages with hooks, and the unread-parts line exactly for packages with
  `unreadKeys` (measured red with its condition inverted); the trust checkbox appears only
  for an untrusted source; Not now calls decline and never confirm; Install with the box checked runs the step-up path, and so does Install on an install whose `layered` is not empty, with
  the update line shown;
  each refusal word draws its sentence (derived from the map); polling stops at a final state.
- [ ] **Step 2 to 4:** Implement, then run the two suites plus `literal-census`, `contrast` and `kit-screen`. Expected:
  PASS. Measure red: with the hook line's condition inverted, its case fails.
- [ ] **Step 5:** Commit: `feat(pwa): install a package from the Kit page (D-9957)`.

### Task 9: Wave 19's carries: the template source

**Files:**
- Modify: `server/src/flows/routes.ts` (the port's failure arm; build the catalogue only where named), `server/src/flows/templates.ts`, `server/src/flows/doors.ts`, `server/src/server.ts` (wire the adapter; `/api/flows` in `MASKED_GET_ROUTES`), `server/test/secret-mask.test.ts` (move `/api/flows` out of its own-reason inventory)
- Create: `server/src/kit/templateSource.ts` (L3: reads `kit_package_templates` for the catalogue's current versions)
- Test: `server/test/flows-template-source.test.ts`

**Interfaces:**
- Produces: `packageTemplateFiles?: () => { kind: 'read'; files: readonly PackageTemplateFile[] } | { kind: 'unreadable'; detail: string }`, and the refusal `template-source-unreadable` (503) on create and hide.

- [ ] **Step 1: Failing tests:** a stored package's `flows/flow-a.json` appears in `GET /api/flows`'s templates as
  `pkg-a@owner-a-repo-a:flow-a`; a row that fails to parse makes create-with-template refuse
  `template-source-unreadable`, and create without a template still succeeds with the port never asked (a counting port);
  `GET /api/flows` goes through the mask (the case uses a template text holding a secret-shaped string and asserts it
  masked).
- [ ] **Step 2 to 4:** Implement, then run the suite and `secret-mask`. Expected: PASS. Measure red: the failure arm read
  as an empty list makes the unreadable case read `not-found`; the mask removed exposes the secret-shaped string.
- [ ] **Step 5:** Commit: `feat(flows): the package template source, its failure arm and the masked list (D-9958)`.

### Task 10: The three refusal rows for `kit-pull` (last; ruling items 2(a), mail 67408)

**Files (no claim, by the coordinator's arrangement with S5; additive hunks only):**
- Modify: `server/src/coord/approvalguard.ts` (one row and one line of its own in the forbidden list, after the account or
  kit rows, never beside the `ccrc sizing apply` row), `ccd/session-hook.sh` (one arm of its own beside the kit-run arm,
  `CCD_KITRUN_RE`, never inside the `atcmd(… "sizing" …)` jq line), `shared/api.ts` (one spread line of its own in
  `childDenyRules`, never a word in the `['update', 'rollback', 'rollout', 'setup', 'sizing apply']` list),
  `ccd/install-session-hooks.sh` (the bash twin of the child deny rules, held equal to `childDenyRules` by iteration) and
  `shared/hook-deny-arms.ts` (the `kit-pull` arm of the hook's deny table, `HOOK_DENY_ARMS`)
- Create: `server/test/kit-pull-session-deny.test.ts` (S5's `approvalguard.test.ts`, `session-hook-approval-deny.test.ts`
  and `fixtures/approvals/guard-corpus.json` are not edited)

The names covered, for every layer: `ccrc testbox-admin kit-pull` and `overlord testbox-admin kit-pull` (through
`commandNames('ccrc')`), each path-qualified (`~/.local/bin/ccrc …`, `/usr/local/bin/overlord …`), with flags between the
head and the sub, and the direct script `ccrc-testbox-admin kit-pull` in any path. `ccd` and `ovd` have no `testbox-admin`
verb (it is `ccd/ccrc`'s dispatch alone), so they have no row. Other `testbox-admin` subs (`status`, `build-copy`, …) stay
open: a case pins `ccrc testbox-admin status` allowed in each layer. The hook arm refuses on every session, not only a
child, because a top-level session runs with permissions bypassed and the hook is the layer that sees it (the account
arm's reach); it is an accident guard, as the account arm is, and the note says so.

- [ ] **Step 1: Failing tests** in the new file: the classifier marks each name forbidden; the hook (run as the existing
  hook tests run it, in a fixture HOME) denies each name for a top-level session and a child; `childDenyRules` holds a
  rule matching each name; `status` passes all three.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Add the three rows where mail 67408 places them. If `ccd/session-hook.sh`'s generated region is
  touched, restamp with `~/.local/bin/ccrc restamp`; growth-check armed covers the hook.
- [ ] **Step 4:** Run the new file, `approvalguard`, `session-hook-approval-deny` and `account-deny` suites. Expected: PASS.
  Measure red: each of the three rows removed in turn reds its own cases.
- [ ] **Step 5:** Commit: `feat(kit): kit-pull is refused to sessions in all three layers (D-9959)`.

### Task 11: The task note, the whole-branch checks and the push

**Files:**
- Create: `docs/superpowers/programs/kit/kit-w25-install.md`

- [ ] **Step 1:** Write the note: what changed by D number; the guards and what went red (as measured); the mixed-version
  table; and, in words the operator can follow, how to install the first package and give it to the worker and reviewer
  roles (Kit page, Install a package, the repository and the skill folder's path, read the confirm screen, trust the
  source with the passkey, Install; then the worker and reviewer role layers, add the package, save; sessions get it at
  their next launch, and coordinators are not given it). It also says what the operator sees when a lane already holds
  the same version with other files, and the remedy (Decision 14), with Task 6's measurement and its limit, and lists the
  follow-ups below.
- [ ] **Step 2:** Run the whole-tree guards before the push: `deviation-refs`, `anchors`, `citations`, `topology-clean
  --local`, `box-token-census`, `single-definition`, `growth-check` armed, the shellcheck ratchet, and `typecheck-tests`
  in `server/`, `agent/` and `pwa/`.
- [ ] **Step 3:** Run the full server, agent and pwa suites once (`ccrc test --`). Record the first full run's result for
  the wave-done's `suite:` line.
- [ ] **Step 4:** Push once and open the PR as a draft.

## Follow-ups

| Slug | What |
|---|---|
| `kit-install-external-1` | A marketplace entry whose source is another repository or a URL is fetched as its own pinned source, not refused |
| `kit-store-collect-1` | (carried from wave 24) a version no pin and no layer names is removed; an update now leaves the old version behind by design |

## Deviations found

- **D-9953** — Wave 24's review round 5 carries F1 to F5 and F9 (Task 1). The report file is gone, so the work follows
  the brief's text.
- **D-9954** — The capture delivery could not carry a package (measured above). Fetch and check are a new box job kind
  (`kit.submit`/`kit.state`, and `kit.act`/`kit.acted` for release and drop) and a new agent op (`testbox-kit`), not a
  capture recipe, because a capture names a Claude Code build (Decision 1). Approved by the coordinator as a big call
  (mail 67404); the spec's "the existing capture delivery copies it" is amended on the coordinator's ledger PR.
  The check reads a carrier's frontmatter in `frontmatterEvents` (`shared/kitCheck.ts`), the one reader of every carrier
  (skills, agents, commands, the paths the `skills`, `agents` and `commands` keys name, a root `SKILL.md`, all through
  `buildPlugin`, and `buildWrapped`'s skill). The rules there are recorded under this number:
  - *The cut (fix round 6, H).* The box carries the first 4 KiB of a `.md`, so when a carrier's file holds more bytes than
    its carried text, a frontmatter close on the last carried line counts as not closed (it may be the head of a longer
    line, `---xyz`) and the carrier is refused `manifest-unreadable` as never closed; a close a line break follows in the
    text still counts. The text is counted fail-closed (`carriedBytesAtLeast`): the raw text, byte-order mark included, in
    UTF-8, with a U+FFFD as one byte, and a lone surrogate as one byte too. The box decodes with `Buffer#toString('utf8')`,
    which writes one U+FFFD per maximal subpart: one for each byte that starts no valid sequence, and one for the one to
    three bytes of a truncated prefix of a valid sequence (the cut makes one at its edge; a one-byte prefix, `E3` then ASCII,
    is counted exactly). So only a whole file holding a real
    U+FFFD or a truncated prefix (two or three bytes written as one U+FFFD), whose frontmatter closes on its last line with
    no line break after it, reads as cut and is refused: the cost errs closed. Any other invalid byte is counted exactly
    (fix round 8, review 6489's I2, measured: `C0 80` decodes to two U+FFFD, `ED A0 80` to three, `E3 80` then ASCII to one). Pinned in `server/test/kit-check.test.ts` by the reviewer's shape, its control, the
    eight "the same rule on …" cases (one per route), the UTF-8 counting case and the lone-surrogate case. With the bytes
    compare removed, 11 red of 516 in that file (fix round 6 measured 10 of 502, and 0 of 72 in the agent's three files,
    before the lone-surrogate case); a U+FFFD counted as three bytes, the count taken after the mark is stripped, every
    close refused when cut, and a lone surrogate counted as three bytes, 1 red each.
  - *The encoding (fix round 7, F1).* The box decodes a carrier's head as UTF-8, so a carrier in UTF-16 or UTF-32 reads as
    NUL-separated text whose `---` does not match, and was skipped as having no frontmatter, stored measured with no hook
    events. A carried text that holds a NUL is refused `manifest-unreadable` before any test of the text; a UTF-8 carrier
    that starts with the mark still reads, and a clean one with no frontmatter is still skipped. Pinned by twelve UTF-16 cases
    (LE with a mark, LE with none and BE with none, on a skill, an agent, a command and a wrapped skill) and two negatives;
    UTF-32 needs no case of its own, because every UTF-32 code unit holds a zero byte, so every UTF-32 head holds a NUL. With
    the NUL test removed, 12 red of 516, exactly those twelve (12 of 553 at fix round 8's tip).
  - *Filler past the cut (fix round 7, the scoped re-review's N1).* A `---` line that only whitespace, marks or blank lines
    come before is already refused, as a frontmatter to a looser reader. Filler that runs past the 4 KiB cut left no
    frontmatter in the carried text for that rule to see, so the carrier was skipped and stored measured with no hook
    events. A cut text that holds nothing but that filler (or the head of a `---`, or the one U+FFFD of a character the cut
    split, with any whitespace after it trimmed as line 1's is) is now refused `manifest-unreadable` ("holds only blank text
    within the text carried, and the file may run on past it"); a cut text with words after its filler, and a whole file of
    blank text, are still skipped, except a whole blank file that ends in a real U+FFFD or a truncated prefix, which the
    count reads as cut and so refuses: that errs closed (fix round 8, M1). Pinned by twenty-four cases (six fillers: line breaks, spaces, marks the cut splits,
    no-break spaces the cut splits, line breaks that leave the head of the `---`, and line breaks then a `--- ` whose next
    character the cut splits; each on a skill, an agent, a command and a wrapped skill) and one control case. With the
    guard removed, 24 red of 543, exactly those twenty-four; without the U+FFFD strip, 12 (the three split fillers); without
    the trim, 4 (the last filler); with an empty text alone in place of the head of a `---`, 8; refusing every cut text, 1
    (the control); refusing a whole blank file too, 2 (the control and the case of a text with no frontmatter). With the
    bytes compare removed, 35 red of 543: the eleven above and these twenty-four. A UTF-16 file whose filler holds no NUL byte
    (a mark then U+2003s, say) still decodes to text that is not blank and is skipped: that needs a reader that decodes
    UTF-16 and strips filler too, which nothing here shows. The coordinator accepted it as a residual (call 6894), tracked as
    the follow-up `kit-check-utf16-filler-1`, which also covers filler that only a reader other than JavaScript's counts as
    blank (U+001C, U+200B). The looser-reader rule itself now judges
    the line after the filler as line 1 is judged, by `trimEnd`, so whitespace after its `---` (a no-break space, an em
    space) no longer lets it pass; with the old pattern (`---` then spaces and tabs only), 2 red of 543, the two cases that
    say so. Every count in this part measured of 543 at fix round 7's last tip is the same at fix round 8's tip, of 553.
  - *Whitespace in the frontmatter (fix round 8, review 6489's I1, I1b, M-hostile3 and M10; call 6893).* `refuseUnreadYaml`
    measured indentation by `trimStart`, which takes any Unicode whitespace, so a `hooks:` led by a tab, a space then a
    tab, a no-break space, an ideographic space or a mark, after another key, was indented to this check and skipped
    (stored measured with no hook events), though a loader that reads that line as a top-level key would load its hooks;
    an event under `hooks:` led by a space then a tab was skipped the same way. Rule 1: a frontmatter line whose leading
    whitespace is anything but ASCII spaces is refused `manifest-unreadable` ("has a line indented with something other
    than spaces"). Rule 2: a closing `---` that `trimEnd`s to `---` but is not `---` then only spaces, tabs or a CR is
    refused ("closes on a --- line with whitespace after it this check does not read"), since a loader whose close allows
    only spaces and tabs reads on past it. The opener's `trimEnd` judgement stands. Pinned in `server/test/kit-check.test.ts`
    by six cases for rule 1 (tab, space then tab, no-break space, ideographic space and mark before `hooks:`, and a space then
    a tab before an event; each on a plugin skill, an agent and a wrapped skill), three for rule 2 (a no-break space, an em
    space and a mark after the close, around a quoted scalar, on a skill, an agent and a command) and one negative (a
    space-indented hooks block, a frontmatter with no indented lines, and a close with spaces, a tab and a CR after it).
    With rule 1 removed, 6 red of 553, exactly its six; with rule 2 removed, 3, exactly its three. The cost of rule 1,
    measured read-only with the check before and after the round: of the 7 carriers this repository ships, the 100 installed
    skill files in this box's homes (7 distinct) and the 3,749 carriers of the plugins installed there (301 distinct, 3,725
    of them accepted before, 14 with hooks), none is newly refused. Its shape: rule 1 refuses some legal YAML that carries no key, a spaces-then-tab
    line inside a block scalar, a blank line holding a tab and a tab-led comment; none was found among them.
    It also refuses legal YAML that does carry meaning (review 6494, F3): a continuation line led by spaces and then a tab,
    a no-break space inside a block scalar, and a line led by a no-break space or an ideographic space. A planted tab-led `hooks:` was refused by the same run.
- **D-9955** — Delivery is a new admin lane sub, `kit-pull`, the reverse of `build-copy`, and the store library gains
  `_kit_store_place`. A growth waiver for the library is added under this number only if the measured delta needs one.
  The new cap is `kit-install-v1`.
- **D-9956** — The install record (`kit_installs`), its lane and four doors in their own file, with a hand-kept census
  list (`KIT_INSTALL_DOORS`). `kit_packages` gains the origin `install`, and an update moves the row's version (K10).
- **D-9957** — The confirm screen. Trust is offered as a checkbox on Confirm, so trusting and installing are one
  step-up act, and an update of a package a layer already names takes the step-up too (Decision 6, ruling item 3). The
  existing per-source trust door is unchanged. Fix round 1 adds to this entry: M1, the check's 64 MiB and 2,000-file bounds
  also bound the SUM of the packed scopes (`over-size`), since the tar holds a nested plugin's bytes twice; M9, a marketplace
  plugin whose own manifest names it otherwise carries `manifestName` and the screen shows both names; M10, one predicate,
  `isShowableName`, refuses a part name with a control character, a Unicode format character, a line or paragraph
  separator, an invisible filler, a default-ignorable, unassigned, private-use or surrogate code point, or no visible base
  character. U+FE0F directly after an emoji-class character stays (an emoji presentation selector) and every other selector
  is refused (a keycap or joined emoji sequence is refused too, U+200D being a format character).
- **D-9958** — Wave 19's three carries: the template source's adapter with a failure arm, `GET /api/flows` masked, and the
  catalogue built only where a template is named or listed.
- **D-9959** — A pull of an install the operator did not confirm places nothing: the box side of `kit-pull` refuses
  without the release marker Confirm writes (Decision 11), Decline and expiry drop the box's tar (Decision 8), the sub
  refuses inside a session, and the classifier, the session hook and the child deny file each refuse `ccrc testbox-admin
  kit-pull` under every name (Task 10).
- **D-9960** — (Fix round 1, F1 and F3; this number was first reserved for a growth waiver that was never needed.) No link
  stands on the path to anything the check reads: a link at any default component location or one named by a manifest, at a
  directory on the way to one, at `.claude-plugin` or under a named directory, is refused `manifest-unreadable`, naming the
  path, and the tree reader never follows a link. And one link-target rule, `linkTargetRefusal` (`shared/kitCheck.ts`),
  mirrors the pull's (`_tba_kit_members_ok`, `_tba_kit_tree_ok`: empty, absolute, `//`, backslash, control character, ` -> `,
  `..` after a named segment, `..` past the package root). One case table, `server/test/kitLinkTargets.ts`, is run by the
  check's suite and by the pull's suite, so a target the pull refuses fails at the check.
- **D-9970** — (Fix round 1, F2.) The confirm screen shows the default locations the check reads in a plugin root (it does
  not claim that these are every location Claude Code loads from one: D-9980 lists everything else), from
  the plugins reference's "Standard layout" and "How each key combines with its default location", pinned once beside
  `PLUGIN_DEFAULT_DIRS` in `shared/kitCheck.ts`: `.lsp.json` and `lspServers`, `monitors/monitors.json` and `monitors`, and
  every file under `bin/` are code-running parts shown with their names and, when present and unreadable, refused
  `manifest-unreadable`; `output-styles/`, `workflows/`, `themes/` and a root `SKILL.md` are named as `otherLocations` (an
  output style is not only named: since D-9996 a package with one is stored `unmeasured`, since D-9974 a workflow file is a
  script, and a root `SKILL.md` that is present is read for frontmatter hooks whatever a `skills` key or a `skills/` folder
  says, D-9997). The
  keys `hooks`, `mcpServers` and `lspServers` merge with their default file, `skills` adds, and `commands`, `agents`,
  `outputStyles`, `workflows`, `experimental.themes` and `experimental.monitors` replace, and content left in a replaced
  default location the key does not name is refused. So a default that is present is never left unread: a merging or adding
  key's default is read beside the key, and a replacing key's default, if it still holds content, is refused (D-9997 probed
  every key through a marketplace entry and a plugin.json). `KitCheckedParts` gained `lspServers`, `monitors` and `otherLocations`
  and `KitCheckedPackage` gained `manifestName`; **no install row exists live yet, so no stored row needs a migration**, and
  `readKitCheck` stays strict: a check from an older test box lacks those fields, is refused by the one reader, and reaches the
  console as `box-unsupported` ("The test box is too old to fetch packages."), with nothing checked or stored (Mixed versions).
  The catalogue summary counts a language server, a monitor and every script the check lists (any executable regular file in
  the package, and any file or link under `scripts/` or `bin/`) as code that may run without being asked for, as it counts
  hooks: such a package's catalogue parts are `unmeasured`, which `mayCarryHook` fails closed on, so the Overlord's role
  layer refuses it `overlord-hook` (A's carry). A skill with one executable script is therefore refused for the Overlord role.
- **D-9971** — (Fix round 1, F4; Decision 15.) An install needs a seeded store: the start door refuses `seed-first` while
  `seededOf` is false, `recordInstall` asks it again in its own transaction, and the Install part says to apply the seed
  first. The seed and `seededOf` are unchanged.
- **D-9972** — (Fix round 1, M5.) The Confirm step-up has a third arm, which the first build added without recording it: it
  is asked when a programme's flow already draws on one of the install's packages (`facts.flowNamed`), failing closed on an
  unread flow. It is the third arm of Decision 6, named in the header of `installDecide.ts` and of `installRoutes.ts`.
- **D-9973** — (Fix round 2, F1.) A hooks file (`hooks/hooks.json`, or a file the manifest's `hooks` names) is refused when it
  holds any top-level key other than `hooks` and `description`, naming the key and the path. The manifest's inline hooks
  refuse a sibling key only beside a `hooks` wrapper: with no wrapper every key is an event, so an inline
  `{"modules":[...]}` reads as an event named `modules` and is shown as a hook (nothing is hidden; pinned by
  `server/test/kit-check.test.ts`, "the manifest's inline hooks with no wrapper: a modules list is read as a hook event named
  modules", red with `modules` filtered out of the names: the note's section 2). The hooks-FILE rule is unchanged. A `modules` key makes the plugin a mod, which runs JavaScript in every session and which the
  confirm screen cannot show. Follow-up `kit-install-mods-1`: list and show mods instead of refusing them. The note's section 6
  has the table of what an unknown key does in every file the check parses.
- **D-9974** — (Fix round 2, F7 second half.) A `workflows/` script, or a file under a path the manifest's `workflows` names, is
  a code part, as a script, a language server and a monitor are: it is listed with the scripts, so the package is stored
  `unmeasured` and the Overlord's role layer refuses it. A manifest `workflows` value that is not a path or a list of paths is
  refused `manifest-unreadable` naming the key, never read as no workflows. The over-refusal goes into follow-up
  `kit-install-code-parts-1`.
- **D-9975** — (Fix round 2, CI.) The agent's request union gained `TestboxKitOpReq` (the `testbox-kit` op, D-9954), and the
  delegation wave 3 closed-scope census records it as the twenty-sixth member, citing this number. No delegation word.
- **D-9980** — (Fix round 3, F1; the review's `settings.json` finding and the class it belongs to.) A root entry the check
  does not know is listed on the confirm screen and the package is stored `unmeasured`, so the Overlord's role layer refuses it
  as it refuses a hook. `KitCheckedParts` gained `unknownEntries: string[]`, read by `readKitCheck` as strictly as the other
  lists (a check from an older box lacks it, is refused, and reaches the console as `box-unsupported`); the rule is
  `shared/kitCheck.ts#unknownRootEntries`, called by `buildPlugin` for a plugin root, and `CATALOGUE_PARTS`
  (`server/src/kit/kitStore.ts`) stores `unmeasured` when the list is not empty. What is known (not listed): the default
  directories (`PLUGIN_DEFAULT_DIRS`, `.claude-plugin` included) and `flows/`, matched as folders; the default files
  (`PLUGIN_DEFAULT_FILES`), matched as files; the first segment of every path a manifest key names (`PATH_NAMING_KEYS`);
  and the inert list: names beginning `README`, `LICENSE`, `LICENCE`, `CHANGELOG` or `NOTICE`, `.gitignore` and
  `.gitattributes`. Everything else is listed, sorted and de-duplicated, and passes `refuseUnshowable`. **A root
  `settings.json` and `CLAUDE.md` are always listed, whatever a manifest names** (`ALWAYS_LISTED_ROOT_NAMES`), compared
  through one fold (`rootNameFold`: NFKC, upper, lower), so a case or Unicode variant such as `ſettings.json` is listed too;
  Claude Code loads the plugin's own `settings.json`, which can make it run a command and choose an agent, so the screen adds a
  sentence about it when `settings.json` or a variant of it is listed, matched through the same fold (fix round 6, F4; the
  variant is listed under its own name). The rule does not apply to a wrapped skill folder (`buildWrapped` sets `[]`: nothing sits at a plugin root of
  a package the box packs under `skills/<skill>/`) and no `.git` entry reaches it (`readKitTree` never walks it). A marketplace
  repository's root is a plugin root only for a `./` source. Kept as measured, not defects: a `scripts/` folder is listed too
  (the row is unmeasured through its scripts already), and a `./` marketplace plugin lists its sibling plugins' folders and is
  stored unmeasured (an over-refusal for the Overlord's role only). Follow-ups `kit-check-loader-census-1` and
  `kit-check-frontmatter-name-1` (the note's section 7).
- **D-9996** — (Fix round 4, M15; the coordinator's call 6767.) An output style is not inert: it changes the instructions
  Claude Code gives Claude, and a plugin output style with `force-for-plugin: true` applies itself whenever the plugin is
  enabled, over the user's `outputStyle` setting (Claude Code's output styles documentation, the frontmatter reference). So a
  package with a non-empty output-styles part, the default `output-styles/` folder or any path the manifest's `outputStyles`
  names, is stored `unmeasured` whatever its frontmatter says, and the Overlord's role layer refuses it as it refuses a hook;
  other roles can still be given it. `otherLocations` could not carry the decision: it lists a path the `outputStyles` key
  names exactly as it lists one the `workflows` or `themes` key names (`["os", "th", "wf"]`), so the store could not tell an
  output style from a theme. `KitCheckedParts` therefore gained `outputStyles: string[]` (`output-styles/`, each path the key
  names, or `outputStyles (in the manifest)` for another form; each also stays in `otherLocations`), decided in the check alone
  (`buildPlugin` collects it beside `otherLocations`; `buildWrapped` sets `[]`, a wrapped skill folder having no plugin root),
  read by `readKitCheck` as strictly as the other lists (one reader; a check from an older box lacks it, is refused, and
  reaches the console as `box-unsupported`, Mixed versions), and passed through `refuseUnshowable`. `CATALOGUE_PARTS` (`server/src/kit/kitStore.ts`) stores `unmeasured` when it is not empty. The
  confirm screen's warning line (`unreadLineOf`) names the output styles and says that one can apply itself to every session
  that has the package and replace its instructions. No install row exists live yet, so no stored row needs a migration.
- **D-9997** — (Fix round 5, F2 of review 6469.) The box places a package's files as they are and writes no manifest for a
  marketplace entry, so a key that stands for a default location on the entry does not travel with the files: a default file
  that is present is live once placed. A root `SKILL.md` was read for frontmatter hooks only when no `skills/` folder and no
  `skills` key stood beside it. Beside either (a `skills` path, an empty `skills` list, or a `skills/` folder with no key, on a
  marketplace entry or a plugin.json) its hooks were shown nowhere and the row was stored measured. Now a root `SKILL.md` that
  is present is always a frontmatter hook carrier (`shared/kitCheck.ts#buildPlugin`, its `rootSkill`): its hooks are counted,
  and one whose frontmatter the check cannot read, or whose text is not carried, is refused `manifest-unreadable`, as every
  carrier is. It is listed in `otherLocations` unless a `skills` key names it, which lists it under `skills` as the plugin's
  name. This over-reads on purpose: where a plugin.json's `skills` key or a `skills/` folder travels with it, Claude Code does
  not load it as a skill, yet a package whose root `SKILL.md` has a frontmatter the check cannot read is now refused where it
  used to pass. A root `skill.md` in another case is no default file (those are matched by exact case), so it is an entry the
  check does not know: listed in `unknownEntries`, its hooks not counted, and the row stored `unmeasured` (fails closed). Every
  other key that can stand for a default was probed through a marketplace entry, an entry beside a plugin.json that lacks the
  key, and a plugin.json: `hooks`, `mcpServers`, `lspServers` and a `skills` path already read their default beside the key,
  and `agents`, `commands`, `outputStyles`, `monitors`, `experimental.monitors`, `workflows`, `themes` and
  `experimental.themes` already refused content left in their default (D-9970's replace rule). The root `SKILL.md` was the only
  hole in the class; the note's section 2 has the probe table. No wire change: `KitCheckedParts` keeps its shape, only what
  `hookEvents` and `otherLocations` hold changed, and `CATALOGUE_PARTS` is unchanged (the hook now reaches `hookEvents`, so
  the stored row carries it and `mayCarryHook` reads true).
- **D-9970 (clarified, fix round 2, F5)** — Skills, agents and commands are listed by name for the direct children of
  `skills/`, `agents/` and `commands/` (and the manifest's paths) only. Nested agents, commands and skills are read for
  frontmatter hooks, and an unreadable one is refused, but they are not listed. Follow-up `kit-check-nested-names-1`.
