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
  Task 1 works from the brief's text of F1 to F5 and F9.

## Decisions

| # | Decision | Options | Chosen, and why |
|---|---|---|---|
| 1 | How fetch, check and delivery travel (the brief's "propose the smallest one; I rule first") | (a) everything over the admin lane: `kit-fetch` runs git as the service user over ssh, plus a box-side check program; (b) a new box job kind for fetch and check, over the box's own link, and an admin sub for the bytes; (c) the bytes back over the box link as base64 frames to the agent | **(b)**. The box service already owns guarded git, network, a one-at-a-time desk and the service user's `captures/`. Its answer is JSON, which is what the check produces. The agent cannot write under `~/.ccrc` (wave 24, decision 2), so (c) would still need a ccd or ccrc writer. The admin lane is the one byte path between the boxes, and `kit-pull` is `build-copy` reversed, under the same lock, privilege drop and hash proof. New surface: frames `kit.submit`/`kit.state` (test box family, `TESTBOX_PROTO` unchanged, additive), agent op `testbox-kit`, admin sub `kit-pull`, ccd cap `kit-install-v1`. No new ccd verb |
| 2 | Name and version of an installed package | the manifest's version; the commit | **Version = the first 12 hex of the pinned commit**, the form Claude Code gives a git plugin with no version and rule 4 of wave 24 already proves. A manifest version can be reused across commits, and the store never rewrites a version (wave 24, decision 7). The full commit is recorded in `kit_installs`. **Name = `<plugin>@<source>`**, the catalogue's existing key form. The plugin is the manifest `name` (a marketplace entry's `name`; a plain skill folder's directory name) |
| 3 | The source's name and kind | the repository verbatim; a derived name | A marketplace repository's source is **its `marketplace.json` `name`**, the name lanes already use for it. A plain repository's source is **`<owner>-<repo>`, lowercased**. Both must fit the store's name grammar, or the check refuses `unholdable`. The source row is `kind: github`, `location: <owner>/<repo>`. A name already held by a source at another location refuses `source-name-taken` at the check |
| 4 | A plain skill folder | refuse; wrap it | **Wrap it** (spec §3). The box packs `skills/<skill>/…` plus a generated `.claude-plugin/plugin.json` `{"name":<skill>,"version":<12 hex>}`, so compose's `--plugin-dir` takes it as it is. The check marks it `wrapped: true`, and the confirm screen says so |
| 5 | Limits and failure words | — | Fetch and check refuse with one word each, never folded: `fetch-failed` (git or the network), `not-found` (no such ref, path or plugin), `no-manifest` (no plugin, marketplace or `SKILL.md` where named), `manifest-unreadable` (a manifest that is not the JSON it must be), `over-size` (regular-file bytes over **64 MiB** per install, or over **2,000 files**), `unholdable` (name or version outside the store's rules), `external-plugin-source` (a marketplace entry whose source is not a path inside the same repository: follow-up `kit-install-external-1`), `source-name-taken`. A box that is busy, is not the test box, or does not know the frame answers its own word (`box-busy`, `not-test-box`, `box-unsupported`) |
| 6 | Trust and the step-up | confirm always steps up; never | **Confirm asks the account gate with no step-up, unless the body asks to trust the source**, which is the step-up (K15) and sets trust in the same transaction. A package from an untrusted source may be stored: `decideKit` already refuses `untrusted-source` at compose, so it reaches no session until the source is trusted. A hook gets a warning line, as the spec says, and no step-up of its own. The Overlord's role layer keeps its `overlord-hook` refusal |
| 7 | A session that runs `ccrc testbox-admin kit-pull` | add it to the classifier, hook and child deny file now; an accident guard in the sub | **The sub refuses inside a Claude Code session (`CLAUDECODE` set) and without the server's composed fields**, a speed bump like `_ccrc_operator_only`. The three refusal layers are in files S5 holds (claim 11450), so the classifier, hook and deny rows are follow-up `kit-install-session-deny-1`, filed for after S5 releases them. What a pull can place is bounded: only a tar the box checked, at its recorded hash, and a placed version reaches no session until the server writes its catalogue row on Confirm |
| 8 | Where checked bytes wait, and how long | the server; the fleet box; the test box | **The test box**, `captures/kit/<installId>/package.tar` (service user, 0640), until 24 h after the check. Then the server reads the install as `expired`, and the box's reaper removes the directory at 26 h. Nothing reaches the fleet box before Confirm. A Decline marks the row and sends nothing |
| 9 | Wave 19's three carries | — | The check returns each package's `flows/<stem>.json` texts (at most 16 per package, 64 KiB each). Confirm records them in `kit_package_templates`, and the `packageTemplateFiles` port reads them for the catalogue's current versions, with a failure arm (`{ kind: 'unreadable' }`) that refuses where a template is named, never reading as "no packages". `GET /api/flows` joins `MASKED_GET_ROUTES`. The catalogue is built only when a request names a template (create and hide), or lists them (`GET /api/flows`) |
| 10 | The door file and the census | kit/routes.ts; its own file | **Its own file**, `server/src/kit/installRoutes.ts`, with a hand-kept `KIT_INSTALL_DOORS` in `box-token-census.test.ts`, checked against it in both directions, the `KIT_OAUTH_DOORS` shape. The four doors are session-gated, behind the account gate, and none is EXEMPT. CLAUDE.md's Kit sentence gains them (the census reads it) |

## Mixed versions

| Server | Fleet box (agent, ccd, ccrc) | Test box | What answers |
|---|---|---|---|
| this wave | older | any | The agent did not advertise `testbox-kit`, so the start door's lane gets `no-op`, and the install reads `refused` `fleet-not-ready` ("update the fleet box"). Confirm is never reached. Without `kit-install-v1` in `ccd caps`, Confirm also refuses `fleet-not-ready` before any pull |
| this wave | this wave | older | The box's frame reader refuses `kit.submit`, and the agent maps a refusal or a close with no `kit.state` to `box-unsupported` ("update the test box") |
| older | this wave | any | Nothing sends `testbox-kit` or `kit-pull`. The cap line is ignored |
| this wave | this wave | this wave | as designed |

## Global Constraints

- This repository is public: no project, lane, account, host, plugin vendor or skill vendor name in the plan, the note,
  tests, commits or the PR. Fixtures use `pkg-a`, `owner-a/repo-a`, `market-a`, `skill-a`. The first real package the
  operator installs is never named in tracked text.
- No session writes `~/.ccrc/kit/` or `~/.cc-sessions/kit/`. Every write test runs in a fixture HOME (`makeCcdHarness` or
  `mkTmp`). Never run install, update, doctor, a test box fetch or a pull against a live box. Tests that fetch use a local
  fixture repository through the runner's URL seam (`remoteUrlOf`), never the network.
- R7: no home is edited. A pull writes only under `~/.ccrc/kit/`.
- Do not edit `ccd/coordinator-skill/`, or the files claim 11450 holds (`ccd/ccrc`, `ccd/session-hook.sh`,
  `shared/api.ts`, `server/src/coord/approvalguard.ts` and its tests). Before editing any file, take a claim on it
  (`ccrc-api claims take`); a 409 stops the task and is reported.
- Growth check: `ccd/ccd` (+1 cap line), `ccd/ccrc-testbox-admin` (a source line and a dispatch row) and
  `ccd/lib/ccrc-kit-store.sh` (`_kit_store_place`, expected about +35 net code lines). If the library goes over the
  limit, add `server/test/growth-waivers/D-9955-ccd-lib-ccrc-kit-store-sh.json` (D-9955), with the measured delta.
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
   any reason (gate, step-up, stale revision, fleet not ready) run no `kit-pull`. Task 7 pins it with a pull port that
   counts calls, and Task 6 with the store's tree hash.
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
- Modify: `server/test/kit-store-stage.test.ts`, `ccd/lib/ccrc-kit-store.sh` (header comments only), `ccd/ccrc-doctor-checks` (`_fix_kit-store`'s rc 4 line)

- [ ] **Step 1: F1.** Add the case "a staging case with a regular file named `blob -> x` reports the summary's staged
  bytes": a lane copy holding a 3,000,000-byte regular file named `blob -> x` stages. The summary line reads
  `1 staged (3000000 bytes)` (the exact bytes of every regular file in the fixture). This pins the summary caller of
  `_kit_tree_bytes`.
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
  - `KIT_REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/`; `KIT_REF_RE`: 1 to 128 of `[A-Za-z0-9._/-]`, no `..`, no leading `-` or `/`, no `//`; `KIT_PATH_RE`: relative `/`-separated segments of `[A-Za-z0-9._-]`, no `.` or `..` segment, at most 256 bytes.
  - `readKitInstallSource(v: unknown): KitInstallSource | null`, the one reader of a source on every side.
  - `type KitFetchRefusal = 'fetch-failed' | 'not-found' | 'no-manifest' | 'manifest-unreadable' | 'over-size' | 'unholdable' | 'external-plugin-source' | 'source-name-taken' | 'box-busy' | 'not-test-box' | 'box-unsupported' | 'fleet-not-ready'`, with `KIT_FETCH_REFUSAL_MAP` and `KIT_FETCH_REFUSAL_SENTENCE`.
  - `interface KitCheckedPackage { name: string; plugin: string; version: string; bytes: number; files: number; wrapped: boolean; parts: { skills: string[]; agents: string[]; commands: string[]; hookEvents: string[]; mcpServers: string[]; scripts: string[] }; templates: { path: string; text: string }[] }`
  - `interface KitCheck { commit: string; source: { name: string; location: string }; packages: KitCheckedPackage[]; tarSha256: string; tarBytes: number; listing: string; listingSha256: string }`. `listing` is the sorted `<path> <bytes>` and `<path> -> <target>` lines of the unpacked tree, prefixed by `<name>/` per package, in exactly `_kit_tree_listing`'s form: each package's
    lines in `LC_ALL=C` sort order, the packages in `LC_ALL=C` order of their names, every line ending `\n`. The box computes
    them with the same `find` arguments the library uses. `--listing-sha256` (Task 6) is the sha256 of exactly that text. The
    text's one TypeScript definition is `kitListingText(perPackage)` in `shared/kitInstall.ts`. The hash is taken where
    `node:crypto` may be imported: the box's runner records it in the check as `listingSha256`, and the server passes that
    value to the pull.
  - `readKitCheck(v: unknown): KitCheck | null`, the one reader.
  - `type KitInstallState = 'fetching' | 'checked' | 'refused' | 'placing' | 'stored' | 'delivery-failed' | 'declined' | 'expired'`, its map, and `KIT_INSTALL_TTL_MS = 24 * 3_600_000`.
  - `interface KitInstallView { id: string; at: number; actor: string; source: KitInstallSource; state: KitInstallState; refusal: KitFetchRefusal | null; detail: string | null; check: KitCheck | null; sourceTrusted: boolean | null; revision: number }`
- Produces, in `shared/kit.ts`: `KIT_STORE_NAME_RE = /^[a-z0-9_@][a-z0-9._@-]{0,95}$/` and `isKitStoreHoldable(name: string, version: string): boolean`, the twins of `_kit_store_name_ok` and `_kit_store_version_ok` (concrete, no `..`, at most 64 bytes).
- Produces, the frames: `kit.submit { installId: 32 hex; source: KitInstallSource }` and `kit.state { installId; state: 'refused' | 'queued' | 'running' | 'ended'; refusal: KitFetchRefusal | null; detail: string | null; check: KitCheck | null }`.

- [ ] **Step 1: Failing tests.** One reader per shape: a source with any extra field, an owner/repo off the grammar, a
  ref holding `..` or a leading `-`, and a path with a `..` segment each read `null`. Every `KitFetchRefusal` has a
  sentence (derived from the map). A `kit.submit` frame with an extra field is refused by `readTestboxFrame`. The parity:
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
- Produces: `interface KitTreeEntry { path: string; kind: 'file' | 'link' | 'dir' | 'other'; bytes: number; exec: boolean; target: string | null }`; `interface KitTree { entries: KitTreeEntry[]; texts: ReadonlyMap<string, string> }` (texts of the files the check asks for: every `.claude-plugin/*.json`, `hooks/hooks.json`, `.mcp.json`, every `SKILL.md`'s first 4 KiB, `flows/*.json`); `checkKitTree(source: KitInstallSource, commit: string, tree: KitTree, sources: readonly { name: string; location: string }[]): { ok: true; packages: KitCheckedPackage[]; sourceName: string } | { ok: false; refusal: KitFetchRefusal; detail: string }`; `KIT_INSTALL_MAX_BYTES = 64 * 1024 * 1024`; `KIT_INSTALL_MAX_FILES = 2000`; `KIT_TEMPLATE_MAX = 16`; `KIT_TEMPLATE_MAX_BYTES = 65536`.

Rules, in this order: the size caps (`over-size`). Then the source kind: a `marketplace` or `marketplace-plugin` needs
`.claude-plugin/marketplace.json` (absent is `no-manifest`; not JSON or not `{name, plugins: [{name, source}]}` is
`manifest-unreadable`). An entry's `source` must be a relative path inside the repository (else
`external-plugin-source`), and `marketplace-plugin` names one entry (absent is `not-found`). A `repo` with `path` takes
the subtree at `path` (absent is `not-found`). There, `.claude-plugin/plugin.json` makes a plugin, a `SKILL.md` makes a
wrapped skill (Decision 4), and neither is `no-manifest`. Each package's name is `<plugin>@<source name>` and its version
is `commit.slice(0, 12)`, and both must pass `isKitStoreHoldable` (`unholdable`). A source name another source holds at
another location is `source-name-taken`. Parts: skill directories (with `SKILL.md`), `agents/*.md`, `commands/*.md`,
the hook events in `hooks/hooks.json` (or the manifest's inline `hooks`), the server names in `.mcp.json` (or the
manifest's `mcpServers`), and scripts (regular files with the exec bit, plus anything under `scripts/` or `bin/`).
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
- Modify: `agent/src/testbox/service.ts` (route `kit.submit`), `agent/src/testbox/main.ts` (wire the desk with `realGit`, `remoteUrlOf`)
- Test: `agent/test/testbox-kit-fetch.test.ts`, `agent/test/testbox-kit-desk.test.ts`

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces: `class KitDesk { submit(f: KitSubmit, send: (s: KitState) => void): void; reap(now: number): void }`; `runKitFetch(deps: { git: Git; remoteUrlOf: (repo: string) => string; root: string; tar: Exec; now: () => number }, installId: string, source: KitInstallSource, sources: ...): Promise<KitState>`; `KIT_BOX_KEEP_MS = 26 * 3_600_000`.

The runner works in `<root>/captures/kit/<installId>/`. It runs `git init`, then resolves the ref: a 40-hex ref is
taken as given, and anything else goes through `git ls-remote <url> <ref>` (no match is `not-found`, and a git or network
failure is `fetch-failed`). Then `git fetch --depth 1 origin <commit>` and `git checkout --detach FETCH_HEAD` in a work
tree. The `.git` directory is never packed. It reads the tree into a `KitTree` (no link is followed out of the tree) and
calls `checkKitTree`. On success it builds each package's directory under `pkg/<name>/` (the wrapped skill's manifest
written there) and packs `pkg/` with
`tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --format=gnu -cf package.tar -C pkg .`. It answers the
check with `tarSha256`, `tarBytes` and the `listing` of `pkg/`. The work tree is removed, and only `package.tar` stays.
The URL is `https://github.com/<repo>.git` from `remoteUrlOf`, and tests pass a `file://` fixture. Git runs with the
mirror's guards: an environment built from empty, `GIT_CONFIG_NOSYSTEM=1`, `GIT_TERMINAL_PROMPT=0`, and a
`TESTBOX_KIT_DEADLINE_MS` bound. The desk refuses a second submit while one runs (`box-busy`) and refuses on a node whose
config is not the test box's (`not-test-box`). `reap` removes `captures/kit/<id>` directories older than
`KIT_BOX_KEEP_MS`, by a literal prefix and an all-hex id only.

- [ ] **Step 1: Failing tests** against local fixture repositories (made in `mkTmp` with `git init`): a branch ref
  resolves and is recorded as the full commit; a 40-hex ref fetches that commit; a missing branch is `not-found`; an
  unreachable remote (a `file://` path that does not exist) is `fetch-failed`; the tar holds no `.git`; the `listing`
  equals a `find`-derived listing of `pkg/`; the commit moves after the check and the tar is unchanged (Review Focus 3); a
  second submit while one runs is `box-busy`; the reaper removes a 27 h directory and keeps a 25 h one and a non-hex name.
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
- Produces: `FleetIO.testboxKit(installId: string, source: KitInstallSource): Promise<{ ok: true; state: KitStateFrame } | { ok: false; reason: 'no-op' | 'timeout' | 'transport' }>`.

It is the `captureTestbox` pattern: the same settings read, connection, hello and status, then one `kit.submit`, waiting
up to `TESTBOX_KIT_DEADLINE_MS` for `refused` or `ended`. A close or a frame-reader refusal with no `kit.state` answers
`box-unsupported`. The source is validated by `readKitInstallSource` in `validateReq`, and it reaches no spawn, path or
environment on the fleet box.

- [ ] **Step 1: Failing tests:** an op request with an off-grammar source is refused before any connection; an
  advertised op round-trips a stub box's `ended`; a stub box that closes on `kit.submit` answers `box-unsupported`; the
  server's arm answers `no-op` for an agent whose `ops` lack it.
- [ ] **Step 2 to 4:** Implement, then run both suites. Expected: PASS. Measure red: with the `ops` check removed, the
  `no-op` case fails.
- [ ] **Step 5:** Commit: `feat(agent): the testbox-kit op (D-9954)`.

### Task 6: Delivery: `kit-pull` and `_kit_store_place`

**Files:**
- Create: `ccd/testbox-kit-pull` (sourced by `ccd/ccrc-testbox-admin`, the `testbox-build-copy` shape)
- Modify: `ccd/ccrc-testbox-admin` (source line, `TBA_SUBS` row), `ccd/testbox-admin-fields` (`kit-pull` fields), `shared/testbox-admin.ts` (`kit-pull` sub spec, `act: null`, its codes), `ccd/lib/ccrc-kit-store.sh` (`_kit_store_place`), `ccd/ccd` (`echo kit-install-v1` in `cmd_caps`), `server/src/testboxAdmin.ts` (the operator route refuses `kit-pull`), `server/test/ccdCapTokens.ts`
- Test: `server/test/testbox-kit-pull.test.ts`, `server/test/kit-store-place.test.ts`, `server/test/testbox-admin-routes.test.ts` (one case)

**Interfaces:**
- Produces: `ccrc testbox-admin kit-pull --install=<32 hex> --sha256=<64 hex> --listing-sha256=<64 hex>`. Its last line
  is `{"ok":true,"install":"<id>","placed":[{"name":…,"version":…,"outcome":"staged"|"kept"}]}`, or `{"ok":false,"code":<word>}`
  with the codes `kit-tar-absent`, `kit-hash-mismatch`, `kit-listing-mismatch`, `kit-member-refused`,
  `kit-store-differs`, `kit-disk-low`, `kit-disk-unmeasured`, `kit-place-failed` and `in-session`. The admin lane's
  `not-connected`, `no-access-key`, `auth-refused`, `host-key-changed` and `host-key-unknown` codes, and the rest of its
  own, keep their meaning.
- Produces: `_kit_store_place <src dir> <name> <version>`: it prints `staged`, `kept` or `not staged — <word>`. It is
  rc 0 for staged or kept, 1 for a refusal and 4 for a stop. It sets the `_KS_*` globals and calls `_kit_store_room` and
  `_kit_store_put`, and a version already present is compared by its listing, then its digest (`kept`, or
  `store-differs`, never rewritten).
- Produces: `KIT_INSTALL_CAP = 'kit-install-v1'` (`server/src/ccdargv.ts`).

The box side (one ssh call, as root, privilege drop to the service user exactly as `build-copy` does) refuses unless
`<root>/captures/kit/<id>/package.tar` is a regular file, not a link, owned by the service user, whose sha256 is the
`--sha256` given. It then streams it. The fleet side refuses first, before any ssh, when `CLAUDECODE` is set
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
  refused (`bad-sub`). `ccd caps` prints `kit-install-v1`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the three suites, the `shellcheck` ratchet and growth-check (`GROWTH_CHECK=1`). Expected: PASS. Add
  the D-9955 waiver only if the library's measured delta is over the limit. Measure red: the hash check, the member check,
  the listing check and the `CLAUDECODE` check, one at a time.
- [ ] **Step 5:** Commit: `feat(kit): kit-pull places a checked package in the store (D-9955, D-9959)`.

### Task 7: The install record, the lane and the doors

**Files:**
- Modify: `server/src/coord/schema.ts` (migration: `kit_installs`, `kit_package_templates`), `server/src/kit/kitStore.ts` (`startInstall`, `recordCheck`, `markInstall`, `recordInstall`, `installsView`)
- Create: `server/src/kit/installDecide.ts` (L1), `server/src/kit/installLane.ts` (L4: runs the op and the pull), `server/src/kit/installRoutes.ts` (L4 doors), `server/src/kit/kitPull.ts` (L3: the `kit-pull` adapter over `TestboxAdminOps`)
- Modify: `server/src/server.ts` (register; `/api/kit/installs` in `MASKED_GET_ROUTES`), `server/test/box-token-census.test.ts` (`KIT_INSTALL_DOORS`), `CLAUDE.md` (the Kit doors sentence)
- Test: `server/test/kit-install-decide.test.ts`, `server/test/kit-install-routes.test.ts`, `server/test/kit-install-store.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 5, 6.
- Produces: the tables `kit_installs (id TEXT PRIMARY KEY, at, actor, source JSON, state, refusal, detail, "check" JSON, revision INTEGER, endedAt)` and `kit_package_templates (name, version, path, text, PRIMARY KEY (name, version, path))`.
- Produces: `installActOf(view: KitInstallView, act: 'confirm' | 'decline', body: { revision: number; trustSource: boolean }, now: number, facts: { capKitInstall: boolean; sourceTrusted: boolean | null }): { ok: true; pull: boolean; trust: boolean; stepUp: boolean } | { ok: false; refusal: 'not-checked' | 'expired' | 'stale-revision' | 'fleet-not-ready' | 'busy' }`.
- Produces: `recordInstall(db, install: KitInstallView, placed: …, trust: boolean, actor: string): KitWrite`. It writes, in one `tx()`: each package's `kit_packages` row (origin `install`; a row of the same name moves to the new version), the source row if absent (kind `github`, untrusted unless `trust`), each package's templates, and the install's `stored` state.
- The doors (all session-gated, behind the account gate, refusing `auth-off` while sign-in is dark, none EXEMPT, none consulting the box token):
  - `POST /api/kit/installs` `{ source }`: starts one install. It refuses `busy` while one is `fetching` or `placing`, and `bad-source` for a source the reader refuses. It answers `{ id }` and runs the op off the request.
  - `GET /api/kit/installs`: the newest 20 installs as `KitInstallView[]`, an install past its TTL read as `expired`.
  - `POST /api/kit/installs/:id/confirm` `{ revision, trustSource }`: the step-up only when `trustSource` is true. It moves to `placing`, runs `kit-pull`, then `recordInstall`, or `delivery-failed` with the pull's word.
  - `POST /api/kit/installs/:id/decline` `{ revision }`: `declined`. It sends nothing to either box.

- [ ] **Step 1: Failing tests.** The decider's table: every refusal, and `stepUp` true exactly when `trustSource` is.
  Routes: dark is `auth-off` on all four. Decline, expiry, a stale revision, a refused step-up and a fleet with no
  `kit-install-v1` each make **zero** pull calls (a counting `kitPull` port; Review Focus 1). Confirm then a second
  Confirm runs one pull. An update (a second install of the same plugin at another commit) moves the catalogue row and
  leaves the earlier store version in the store. `GET /api/kit/installs` goes through the answer hook's mask. The census
  holds `KIT_INSTALL_DOORS` equal to the file in both directions, and none of them in `SESSION_ONLY` or the box-token
  lanes.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The migration refuses to start rather than open empty, as every coord.db migration does.
- [ ] **Step 4:** Run the suites, `box-token-census`, `secret-mask` and `single-definition`. Expected: PASS. Measure red:
  with Decline running the pull, its zero-calls case fails; with the step-up skipped for `trustSource`, its case fails.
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
line "This package has a hook. A hook runs in every session that has the package." A wrapped skill gets "This skill
folder was packed as a package with one skill." When the source is not trusted, the K15 notice reads "This source is not
trusted yet. You can trust it now; you will not be asked again for it." It sits beside a checkbox, "Trust <source>",
which makes Confirm take the step-up. The buttons are Install and Not now. After `stored`, the screen says "Stored. Add
it to a role or project layer to give it to sessions." Nothing here edits a layer. Every refusal word draws its own
sentence from `KIT_FETCH_REFUSAL_SENTENCE`.

- [ ] **Step 1: Failing tests:** the hook line appears exactly for packages with hooks; the trust checkbox appears only
  for an untrusted source; Not now calls decline and never confirm; Install with the box checked runs the step-up path;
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

### Task 10: The task note, the whole-branch checks and the push

**Files:**
- Create: `docs/superpowers/programs/kit/kit-w25-install.md`

- [ ] **Step 1:** Write the note: what changed by D number; the guards and what went red (as measured); the mixed-version
  table; and, in words the operator can follow, how to install the first package and give it to the worker and reviewer
  roles (Kit page, Install a package, the repository and the skill folder's path, read the confirm screen, trust the
  source with the passkey, Install; then the worker and reviewer role layers, add the package, save; sessions get it at
  their next launch, and coordinators are not given it). It also lists the follow-ups below.
- [ ] **Step 2:** Run the whole-tree guards before the push: `deviation-refs`, `anchors`, `citations`, `topology-clean
  --local`, `box-token-census`, `single-definition`, `growth-check` armed, the shellcheck ratchet, and `typecheck-tests`
  in `server/`, `agent/` and `pwa/`.
- [ ] **Step 3:** Run the full server, agent and pwa suites once (`ccrc test --`). Record the first full run's result for
  the wave-done's `suite:` line.
- [ ] **Step 4:** Push once and open the PR as a draft.

## Follow-ups

| Slug | What |
|---|---|
| `kit-install-session-deny-1` | The classifier's forbidden row, the session hook's arm and the child deny file name `ccrc testbox-admin kit-pull` (and its `ovd` and `overlord` names), once S5 releases the three files (Decision 7) |
| `kit-install-external-1` | A marketplace entry whose source is another repository or a URL is fetched as its own pinned source, not refused |
| `kit-install-box-drop-1` | Decline tells the box to remove the tar at once, rather than leaving it to the 26 h reaper |
| `kit-store-collect-1` | (carried from wave 24) a version no pin and no layer names is removed; an update now leaves the old version behind by design |

## Deviations found

- **D-9953** — Wave 24's review round 5 carries F1 to F5 and F9 (Task 1). The report file is gone, so the work follows
  the brief's text.
- **D-9954** — The capture delivery could not carry a package (measured above). Fetch and check are a new box job kind
  (`kit.submit`/`kit.state`) and a new agent op (`testbox-kit`), not a capture recipe, because a capture names a Claude
  Code build (Decision 1). Subject to the coordinator's ruling.
- **D-9955** — Delivery is a new admin lane sub, `kit-pull`, the reverse of `build-copy`, and the store library gains
  `_kit_store_place`. A growth waiver for the library is added under this number only if the measured delta needs one.
  The new cap is `kit-install-v1`.
- **D-9956** — The install record (`kit_installs`), its lane and four doors in their own file, with a hand-kept census
  list (`KIT_INSTALL_DOORS`). `kit_packages` gains the origin `install`, and an update moves the row's version (K10).
- **D-9957** — The confirm screen. Trust is offered as a checkbox on Confirm, so trusting and installing are one
  step-up act (Decision 6). The existing per-source trust door is unchanged.
- **D-9958** — Wave 19's three carries: the template source's adapter with a failure arm, `GET /api/flows` masked, and the
  catalogue built only where a template is named or listed.
- **D-9959** — `kit-pull` is refused inside a session by the sub itself only; the three refusal layers wait on claim
  11450 (Decision 7, follow-up `kit-install-session-deny-1`).
