# Kit wave 25: install a package

**Task note** · 2026-12-19 · Plan: `docs/superpowers/plans/2026-12-18-kit-w25-install.md` (Tasks 1 to 11) · Spec:
`docs/superpowers/specs/2026-12-08-kit-open-install-design.md` (§1, §3, §9) · Earlier note:
`docs/superpowers/programs/kit/kit-w24-package-store.md`

## In short

The Kit page can now install a package from a GitHub repository. You name a source. The test box fetches it and checks
it, and you see what it brings before anything is stored. When you press Install, the package is copied to the fleet
box's store, `~/.ccrc/kit`. Nothing runs from it until you add it to a role or project layer.

Four new doors carry this: `POST /api/kit/installs`, `GET /api/kit/installs`, `POST /api/kit/installs/:id/confirm` and
`POST /api/kit/installs/:id/decline`. All four are session-gated, behind the account gate. None takes the box token. The
fetch needs the test box; without it the page says so.

## 1. What changed, by D number

| D | What |
|---|---|
| D-9953 | Wave 24's review round 5 carries (F1 to F5, F9): the store summary's bytes and unmeasured count, the free-space reader's path, the darwin size arm, the doctor fix's stop line. The old report file is gone, so the work followed the brief's text. |
| D-9954 | Fetch and check are a new box job kind (`kit.submit`/`kit.state`, and `kit.act`/`kit.acted` for release and drop) and a new agent op, `testbox-kit`. They are not a capture recipe, because a capture names a Claude Code build. The coordinator approved this as a big call; the spec's "the existing capture delivery copies it" is amended on the coordinator's ledger PR. The check itself (`shared/kitCheck.ts`) is one decider over a tree listing. |
| D-9955 | Delivery is a new admin lane sub, `kit-pull`, the reverse of `build-copy`. The store library gains `_kit_store_place`. The new capability token is `kit-install-v1`. The growth waiver stayed unneeded (see D-9960). |
| D-9956 | The install record (`kit_installs`, schema version 191), its lane and the four doors in `server/src/kit/installRoutes.ts`, with a hand-kept census list `KIT_INSTALL_DOORS`. `kit_packages` gains the origin `install`; an update moves the row's version. |
| D-9957 | The confirm screen: the fifth Kit part, "Install a package". Trust is a checkbox on Confirm, so trusting and installing are one step-up act. An update of a package a layer already names takes the step-up too. |
| D-9958 | Wave 19's three carries: the package template source with a failure arm, `GET /api/flows` masked, and the template catalogue built only where a template is named or listed. A flow copied from a package template is masked at the create door. |
| D-9959 | A pull of an install the operator did not confirm places nothing. The box side of `kit-pull` refuses without the release marker Confirm writes. Decline and expiry drop the box's tar. The sub refuses inside a session, and the classifier, the session hook and the child deny file each refuse `ccrc testbox-admin kit-pull` under every name. These are accident guards, not a credential wall: the release marker records the operator's Confirm where the bytes wait, but a session can read the test box token (`~/.ccrc/testbox.token`, the file its own `ccrc test` uses) and speak the box protocol on purpose, so it could send `kit.submit`, `kit.act drop` or `kit.act release` itself. Nothing it places reaches a session without a catalogue row. Follow-up: accept `kit.*` frames only under a credential the agent alone holds. |

D-9960 was reserved for a growth waiver on a hook file. It is unused: the growth check passed without one.

## 2. The guards, and what went red when each was removed

Each row is a mutation made on its own, the named test run, the exact original restored, and the test run green again.
Nothing here is a comment.

| Guard | What was removed or changed | What went red |
|---|---|---|
| Store summary bytes (T1) | the caller put back to a listing sum | a `blob -> x` case read `1 staged (64 bytes)` where `(3000064 bytes)` was expected |
| Unmeasured count (T1) | the fold put back to `|| bytes=0` | the unmeasured case read `(0 bytes)` and not `(0 bytes, 2 unmeasured)` |
| Free-space path (T1) | `_set_df "$_KS_STORE"` made bare | `disk-low` in the path df case |
| Darwin and linux size arms (T1) | an arm widened to count links | the floor case and the agreement case, on each arm |
| Doctor fix stop line (T1) | the rc 4 line put back | the "staging stopped" case |
| Name and version holdable (T2) | the name class widened to allow a leading `-` | the parity cases in `kit-concrete-version` |
| Frame fields exact (T2) | `exact(...)` dropped from `readKitSubmit` | the round-trip case that refuses an extra field |
| Check detail on an ended check (T2) | the old detail rule put back | the `kit.state` cross-field case |
| Package name equals `<plugin>@<source>` (T2) | a `startsWith` check instead | the other-source case |
| Template bounds in UTF-8 bytes, 16 per package (T2) | `.length` instead of bytes; limit 32 | the byte-measure case and the 17th-template case |
| Repository name `.` or `..` (T2) | the lookahead removed | three repo-name cases |
| Size and file caps (T3) | the caps removed | the 64 MiB, 2,000-file and cap-order cases |
| Hooks, MCP servers and unread keys are shown (T3) | each reader removed in turn, over four review rounds | the matching group each time: nested frontmatter, quoted keys, anchors, flow forms, carriage returns, links, custom paths |
| `ulimit -f` on every git process (T4) | the wrapper removed | a 300 KiB file under a 100 KiB cap was not `over-size` |
| `ls-tree` bound before checkout (T4) | both `over-size` throws disabled | a checkout call was recorded for 2,001 entries |
| Caller's HOME and git config kept out (T4) | `HOME` and `GIT_CONFIG_GLOBAL` passed through | a smudge-filter marker file was touched |
| `.git` kept out of the tar (T4) | the exclude broken | the tar held 13 `.git` names |
| Reaper keeps released and unreleased installs apart (T4) | each limit swapped | the 25 h and 24 h cases |
| `protocol.allow=never`, `unpackLimit`, `env -i`, no-redirect (T4) | each removed | its own case (a `file://` fetch, the pinned git config, the smudge marker) |
| The fleet agent has no `ready.ops` entry, so `no-op` (T5) | the check removed | `no-op` read as `transport` |
| Tar hash checked on the fleet side (T6) | the hash check replaced by `true` | "a changed byte is `kit-hash-mismatch`" |
| Listing hash checked (T6) | replaced by `true` | "a listing that differs" placed |
| `kit-pull` refuses inside a session (T6) | the `CLAUDECODE` check removed | "inside a Claude Code session it answers `in-session`" |
| Hostile tar members (T6) | the member check made to pass | all 14 hostile-member cases |
| Box refuses an unreleased pull (T6) | the marker compare removed | the "released holds another hash" cases |
| Plain tar only, entry and size bounds at unpack (T6) | the `ustar` magic, the compression signatures, the checksum, the 2,000 and 64 MiB limits and the unpack `ulimit` each removed | one case group each; with both the signature and the checksum off, 11 cases, and the attack was placed |
| Numeric owner, link containment, UTF-8 names (T6) | each removed | its own case |
| Decline sends one drop and no release (T7) | a `runPlacing` call, or no drop | the Decline route case |
| Confirm's order: release, pull, record, drop (T7) | the final drop removed | three route cases |
| Step-up when trusting or when a layer names the package (T7) | each arm removed | the decide case and the route case for each |
| Step-up when a flow names the package (T7) | the flow arm removed | four cases |
| Source row at another location (T7) | the compare removed, in the lane and in `recordInstall` | the store and route cases |
| Place check: what the pull placed equals what was checked (T7) | the check returns true | "a pull that placed other packages" |
| Release answer keeps its distinctions (T7) | wrong frame folded into `mismatch` | four cases |
| One install at a time (T7) | the busy arm removed | the store and route cases |
| Account gate on each door (T7) | removed from the start, list, confirm and decline doors | "dark: each door refuses `auth-off`" |
| Compare-and-set on Confirm (T7) | removed | 14 cases, including two Confirms and Confirm racing Decline |
| Boot settle of in-flight rows (T7) | not called | the "row left by a restart" case |
| Hook line shown for a package with a hook (T8) | the test inverted | two cases |
| Unread-parts line (T8) | the test inverted | the words case and the screen case |
| Trust box for a first-time source (T8) | `=== false` for `!== true` | two cases |
| A failed poll keeps the list (T8) | newest derived from the latest read | the failed-poll case |
| Template catalogue is read lazily (T9) | made eager on create and on hide | "create without a template never asks the port" and "a hide asks, a show never does" |
| An unreadable template source refuses (T9) | read as an empty list | the 503 cases |
| `/api/flows` masked (T9) | removed from `MASKED_GET_ROUTES` | a credential leaked in the mask case, and the egress inventory |
| A flow copied from a package template is masked (T9) | the masking line removed | the raw string appeared in the detail read |
| `kit-pull` refused to sessions (T10) | the classifier row; the deny-file line; the hook arm | 11, 2 and 22 cases, each only its own layer. Before the work, 35 of 44 failed |

## 3. Mixed versions

| Server | Fleet box (agent, ccd, ccrc) | Test box | What answers |
|---|---|---|---|
| this wave | older | any | The agent did not advertise `testbox-kit`, so the start door's lane gets `no-op`, and the install reads `refused` `fleet-not-ready` ("update the fleet box"). Confirm is never reached. Without `kit-install-v1` in `ccd caps`, Confirm also refuses `fleet-not-ready` before any pull |
| this wave | this wave | older | The box's frame reader refuses `kit.submit`, and the agent maps a refusal, or a close with the policy code (1008), to `box-unsupported` (any other close or drop is `transport`) ("update the test box") |
| older | this wave | any | Nothing sends `testbox-kit` or `kit-pull`. The cap line is ignored |
| this wave | this wave | older (knows `kit.submit`, not `kit.act`) | Cannot happen: the four frames ship together in one box build. Were it to, a release answers `box-unsupported` and Confirm records `delivery-failed`, with nothing placed |
| this wave | this wave | this wave | as designed |

Update the fleet box first, then the server, as `overlord rollout` does: it moves those two boxes only and names no test
box. The test box is moved by its own path: its tool sync (the console's button, or `ccrc-api testbox tools-sync`, which
`ccrc update` also sends) switches its installed tree to the fleet host's release, and `ccrc testbox-admin apply-release`
then re-runs that tree's installer. Do that before the first install, since a test box that has not taken this wave's
build answers `box-unsupported`.

## 4. Installing the first package, and giving it to workers and reviewers

You do this from the console. Have the repository as `owner/repo` and, for a skill, the folder's path inside it. The
examples below use `owner-a/repo-a`, a package called `pkg-a` and a marketplace called `market-a`.

1. Open the Kit page. Find the part titled **Install a package**.
2. Choose **What the source is**:
   - **A repository** holds a plugin, or a plain skill folder. Fill **Repository (owner/repo)**, for example
     `owner-a/repo-a`. For a skill that sits in a folder, fill **Path inside the repository (optional)**.
   - **A plugin in a marketplace** needs the **Repository (owner/repo)** and the **Plugin** name, for example `pkg-a` in
     `owner-a/repo-a`.
   - **A whole marketplace** needs the repository only, and installs every plugin it lists.
   - For a third-party skill, use **A repository** and give the skill folder's path. The package is then stored under the
     folder's name, packed as a package with one skill.
   - **Branch, tag or commit (optional)** pins a ref. Blank means the default branch. The version the store records is the
     first 12 hex of the commit that was fetched.
3. Press **Check it**. The page says "The test box is fetching and checking the package." This takes a short while.
4. Read the confirm screen. It lists each package, its skills, agents, commands, hooks, MCP servers and scripts, and its
   size. Read these lines with care:
   - "This package has a hook. A hook runs in every session that has the package."
   - "This package declares parts the check does not read: <names>. They may run code in every session that has the
     package."
   - "This skill folder was packed as a package with one skill."
   If a refusal shows instead (for example "The package is larger than the store takes (64 MiB or 2,000 files)."), nothing
   was fetched past the check and nothing is stored.
5. If the source is new, the box **Trust <source>** is shown with "This source is not trusted yet. You can trust it now; you
   will not be asked again for it." Tick it to trust the source in the same act. A package from a source you do not trust
   may still be stored, but it reaches no session until the source is trusted.
6. Press **Install**. The page asks for your passkey when the act widens anything: trusting the source, or an update of a
   package a layer or a flow already names (the page then says "This is an update. Sessions whose layers name <name> get
   this version at their next launch."). A first install of a package that nothing names takes no passkey beyond being
   signed in. If it asks, confirm with the passkey and press **Install** again.
7. The page says "The package is being placed in the store." and then "Stored. Add it to a role or project layer to give it
   to sessions." The package is in the store and in the catalogue. No session has it yet.
8. In the same Kit page, open the layers. Open the **worker** role layer. Press "Add a package…", choose the package, and
   save ("Saved."). Do the same for the **reviewer** role layer. Do not add it to the coordinator role layer: coordinators
   are not given the package. A project layer also works for one project only.
9. Sessions get the package at their next launch. A session already running keeps what it started with.

**Not now** declines: "Declined. Nothing was stored." and the box drops its copy at once. An install you leave alone
expires after 24 hours ("This install waited too long and expired. Start it again.").

## 5. When a lane already holds the same version with other files

A plugin with no manifest version is stored under the first 12 hex of its commit. Claude Code's lanes use the same form.
So a lane that already installed the package at that commit may have staged the same `name@version` in an earlier update.

On Confirm the fleet box compares the two copies, first the file listing, then the digests. The same files answer `kept`:
the catalogue records the version the store already holds. Other files refuse, and the store is not changed. The page says:
"The store already holds a different copy of that package version." (`kit-store-differs`). The cause is a file one side has
and the other has not: a `.git` or other untracked file in the lane's copy, or a line-ending conversion from that home's own
git config.

**Remedy (Decision 14):** install the package at another commit, a newer branch, tag or commit in **Branch, tag or
commit**. That is a new version and is stored beside the old one. The lane's copy stays, as every stored version does until
follow-up `kit-store-collect-1`. The store never rewrites a version.

**What was measured (Task 6), and its limit.** In a fixture home, a repository was cloned and the plugin directory at the
commit was copied to a lane's plugin cache path and staged. A tar of the same commit, built the way the box builds it, was
then pulled. The same files gave `kept` and left the store's tree hash unchanged. A lane copy with one extra untracked file
gave `kit-store-differs` and left the store unchanged. **The limit:** the lane copy was made by the test, a copy of a
clone's plugin directory, not by Claude Code. So this measures our side of the comparison, not whether Claude Code's own
copy matches byte for byte. That stays open until a real lane is compared.

## 6. Limits an operator can meet

- **A large repository refuses `over-size`.** The cap is on the whole fetched tree, not on one package: 64 MiB of regular
  files or 2,000 files. A marketplace repository with many plugins can refuse although one plugin in it is small. Nothing is
  checked out past the bound.
- **The pull runs under the agent's 60 second bound.** A package near 64 MiB needs about 1 MiB a second, so delivery may
  fail (`delivery-failed`). The box still holds the released tar, and a second **Install** (Confirm) retries within the
  day. A pull of a version already placed answers `kept`.
- **One unreadable stored template row refuses the whole Flows list.** `GET /api/flows` answers 503
  (`template-source-unreadable`) rather than show a list that silently leaves templates out. This was chosen: it fails
  closed.
- **Expiry relies on the test box's reaper.** An unreleased install is dropped 24 hours after its check, within about a
  minute, by the box service's reaper. A released one is kept 26 hours as a backstop for a drop that never arrived.
- A marketplace plugin whose files live in another repository is refused `external-plugin-source` (follow-up below).
- A package whose manifest shows a key the check cannot read is shown with the "parts the check does not read" line and is
  stored with its parts as `unmeasured`, so it reaches no Overlord role layer.
- The fleet box must be on this wave's build, and so must the test box. Section 3 shows what the page says if not.

## 7. Follow-ups

| Slug | What |
|---|---|
| `kit-install-external-1` | A marketplace entry whose source is another repository or a URL is fetched as its own pinned source, not refused |
| `kit-store-collect-1` | (carried from wave 24) a version no pin and no layer names is removed; an update now leaves the old version behind by design |

## 8. Left for the coordinator

- CLAUDE.md's box-token bullet needs one sentence naming the four install doors (`POST /api/kit/installs`,
  `GET /api/kit/installs`, `POST /api/kit/installs/:id/confirm`, `POST /api/kit/installs/:id/decline`) and
  `KIT_INSTALL_DOORS`. Another session holds CLAUDE.md, so the census case for that sentence is skipped (`it.skip`, in
  `server/test/box-token-census.test.ts`) until it lands. When it does, un-skip it, and the existing kit-doors bullet case
  must add the install doors to its union.
- The wave's ledger-PR amendment of the spec's "the existing capture delivery copies it" (D-9954).

Deferred minors a later wave should pick up:

- A source-name clash found only at record time (`recordInstall`'s re-check) comes after the bytes are placed; the lane's
  own check before Confirm already refuses a clash standing at that time (final review M3, ruled: left as it is).
- A `lost` pull can still place after a Decline, though no catalogue row is written, so no session gets it (final review M6,
  ruled: left as it is).
- Frames `kit.*` are accepted under the test box token, which sessions can read: only an agent-held credential would make the
  release marker a wall (final review M5).

- The reply reader ignores the agent envelope's `ok` (`readTestboxKitReply`).
- The 32-hex and 64-hex rules are written in parallel in `shared/kitInstall.ts`, `shared/testbox.ts` and
  `shared/agent-protocol.ts`.
- A wrapped skill's size and file counts count the source entries, not the generated manifest.
- The check decider accepts manifest keys the reader refuses (empty, over 256, control characters): the whole check then
  fails closed as `unholdable`.
- `hooks/hooks.json`, `.mcp.json`, `agents/` and `commands/` are matched case-sensitively.
- A failed `for-each-ref` folds to `not-found`; a very large history answers the `over-size` word for its ancestry check;
  the chmod-000 tests run non-root only.
- A lane copy whose link target does not resolve passes on the lexical check alone, with no test for that branch. Directory
  entries do not count toward the 2,000-entry limit (the 100 MiB tar cap bounds them). The tar helper reads the file four
  times. The tar header's stored checksum parse is slightly lenient.
- A `kit-pull` that places nothing should refuse `kit-place-failed` (unreachable behind the release gate).
- No `kit_events` row records a catalogue move at install (needs a migration).
- `GET /api/kit/installs` returns full checks, template texts included, for up to 20 rows: consider a lighter list view.
- The race tests accept three loser error words; a skill need with no source is matched by plugin name only.
- The pwa has no sentence for `template-source-unreadable` (the generic word shows), and the install part has a generic
  fallback for a refusal word in neither map. The role radiogroup is labelled twice.
- A hide of a built-in template refuses 503 on an unreadable package source.
- A secret-shaped id or key in a masked package copy fails only at Publish, not at create.
- A `whitelist-subset` layer 4c row for the separate-module `testbox-kit` op (its own source scan stands in for it).
- `shared/kitCheck.ts`'s class fields were made explicit for the pwa's `erasableSyntaxOnly` (carried, done in `b5c9219`).
- Run `typecheck-tests` and the full shellcheck ratchet on a quiet box: they could not finish in the test-box runs of
  Tasks 1, 5, 6 and 10 and were measured by hand or by plain `tsc`.
