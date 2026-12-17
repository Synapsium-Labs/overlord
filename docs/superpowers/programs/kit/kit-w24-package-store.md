# Kit wave 24: the package store

**Task note** · 2026-12-17 · Plan: `docs/superpowers/plans/2026-12-17-kit-w24-package-store.md` (Tasks 1 to 9) · Spec:
`docs/superpowers/specs/2026-11-27-kit-design.md` (the store, the layers, the pin) and
`docs/superpowers/specs/2026-12-08-kit-open-install-design.md` (§1, §3, §9) · Earlier note:
`docs/superpowers/programs/kit/kit-w6-flow.md` (§7)

## In short

Install and update now create the kit package store, `~/.ccrc/kit` (mode 0700), and fill it with every plugin version
they can prove from the lanes' own plugin caches. The server learns what the store holds from the census it already
reads. A package the store cannot hold is now refused when the seed records it, when a layer write carries it, and when a
Kit launch row is armed Live. Before this wave it was refused at every spawn. Publish, the default door and Move also
refuse a flow version whose packages alone cannot fit the kit route (`kit-flow-budget-1`).

No new ccd verb, no new server door and no capability token. A server newer than its fleet box reads the missing field as
`unmeasured`, never as an empty store.

## What the operator does before arming a Kit launch row (items 842, 958, 959, 979)

1. Update the fleet box with `overlord rollout`, fleet box first as usual. The update installs the store and stages the
   plugin versions the homes can prove. Its last lines say how many versions it staged and how many it kept.
2. Open Settings, then Debug, then Shadow lanes, and press Live on the row.
3. If the row answers that packages are missing, open the Kit page. Then, for each package it names:
   - remove the package from the layer that names it; or
   - for a package that is catalogued but not staged, install it in a lane and run `overlord update` on the fleet box
     again, so the store picks it up. Wave 25 adds an install door.
4. A package recorded at a version that is not concrete (a branch name or a word such as `unknown`, anything outside the
   concrete grammar) must be removed from every layer that names it. The seed no longer records such a package, and a
   layer write that carries one is refused, but a layer written earlier may still name one.
5. Press Live again. If the answer says the fleet box's ccd does not report the package store yet, the fleet box has not
   been updated: go back to step 1.

## 1. What changed, decision by decision

| D | What it does |
|---|---|
| D-9903 | Install and update create `~/.ccrc/kit` (0700) and stage every installed plugin version they can prove, not only what a layer names (Decision 1). A new ccrc-only library, `ccd/lib/ccrc-kit-store.sh`, holds the staging rules; `ccd/ccrc` gains a source line and the install step `_inst_kit_store`. Doctor's `kit-store` check FAILs on an absent store, and `overlord doctor --fix` creates and fills it. A server-role box skips all of it. |
| D-9904 | `ccd kit-homes --all` gains an optional `packageStore` field: `read` with the names and versions, `absent`, or `unreadable`. The server reads it through `packageStoreOf`. A census with no such field reads as `unmeasured`, which is its own word. It is never taken for an empty store (Decision 2). |
| D-9905 | A concrete version is an allow grammar, `KIT_CONCRETE_VERSION_RE` (a dotted number with an optional `-` or `+` suffix, or 7 to 40 lowercase hex), with a bash twin held equal by a parity test. The seed records only a concrete version and lists any other package as left out, and a layer write that carries one is refused `version-not-concrete` (Decision 5). |
| D-9906 | Live on a Kit launch row is refused `kit-store` while a layer the row composes names a package the store does not hold. It checks the role layer, every project layer and, for the reviewer and worker rows, the met packages of every pinned flow version. The decider is `kitArmVerdictOf`, inside `laneArmRowRefusal`, with a required kit read. The card door, the switch item act and the settings writer all ask it. A store that cannot be read refuses as unreadable, never as a pass (Decision 3). |
| D-9907 | A layer write that adds a package a Live row composes is checked against the store with the same decider, so a later edit cannot bring back the spawn refusal the arming check prevents. A row whose state cannot be read counts as Live for this check. A narrowing write is never refused for the store (Decision 4). |
| D-9908 | `kit-flow-budget-1`: Publish, the default door and Move refuse a flow version whose packages alone make a route over 1024 bytes (`flow-too-large`). One decider, `flowLayerBudgetOf`, measures it through the same route assembly as `encodeKitRoute`; `needsRefusalOf` reads it. |
| D-9909 | A growth waiver for the new library (Decision 6). The staging rules are all new code, so the library measures +180 net code lines while `ccd/ccrc` stays under its limit. |

## 2. The guards, and what went red

Each guard shipped with a test that goes red when the guard is removed, measured by removing it, running, and restoring it.

| Task | Guard | Red when removed |
|---|---|---|
| 1 | The census shape check for `packageStore` | The case "a packageStore that is not one of its three shapes makes the line unreadable" fails. |
| 2 | The store listing refuses an unreadable name directory | The case with a name directory set to mode 000 fails: it would read as a smaller store, not unreadable. |
| 2 | Versions go to jq after `--` | The dash-version case (`-x`, `-h`, `-rc1`) and two siblings fail: the census blanked. |
| 3 | Rule 1, name (route grammar) | The name-outside-grammar case fails. |
| 3 | Rule 1, version (concrete grammar) | The version-not-concrete case and the parity behaviour case fail. |
| 3 | Rule 2, resolved install path | The install-path-mismatch case fails. |
| 3 | Rule 3, manifest version | The manifest-version-mismatch case fails. |
| 3 | Rule 4, commit prefix | The commit-mismatch case fails. |
| 3 | Rule 5, a version in the store is kept | Seven cases fail: second run, mode 000, a gained file, the digest decides, a tampered digest, the same-size limit, and 1.1.0 beside 1.0.0. |
| 3 | Rule 6, copies must agree | The copies-differ and the link-target cases fail. |
| 3 | A kept copy is listed, never digested | Three cases fail, including the mode-000 case of condition A. |
| 3 | Condition B, no backup row names the store | Each of three added rows (the store, `~/.ccrc` whole, a whole-tree copy) gives one violation in the test. |
| 4 | Name and version stricter than the route grammar | The `..@..`, `-x@src-a` and `1.0-..` records fail. |
| 4 | Stale work areas are swept | The stale-area case fails. |
| 4 | The rename never nests (`_plat_mv_notdir`, plus a nested-stage check) | The race case fails only when both guards are off; with one off, the other still catches it. |
| 4 | Doctor FAILs an absent store | The absent case and the end-to-end `--fix` case fail. |
| 5 | The seed's concrete rule | Four seed cases fail. |
| 5 | The seed's store rule (not staged, absent, unmeasured, unreadable) | Nine seed and route cases fail. |
| 6 | The Kit arm inside `laneArmRowRefusal` | Seven cases fail across the arm, the card door, the switch item act and the settings writer. |
| 6 | A Shadow arm never reads the census | Two cases fail: the census stub was called. |
| 6 | Flow packages only for the reviewer and worker rows | The "plain and overlord take no flow packages" case fails. |
| 6 | The door's census read | Seven card-door cases fail. |
| 6 | The switch item act's kit read | The case "a layer names a package the store lacks" fails: the act armed the row. |
| 7 | A non-concrete version in a layer write | Two decider cases and two route cases fail. |
| 7 | A layer write checked when a Live row composes it | Four route cases fail. |
| 7 | Only added names are checked | Three cases fail. |
| 7 | A row in doubt composes the layer | Three cases fail (one decider, two route). |
| 8 | The flow budget refusal in `needsRefusalOf` | Three cases fail: Publish, the default door, and Move (preview and apply). |

## 3. Condition A: staging is idempotent

A second install or update copies nothing for a `name@version` the store holds. It prints
`install: kit store: 0 staged (0 bytes), <k> kept, 0 not staged at ~/.ccrc/kit (no home written)`.

A kept copy is checked by its size listing (`_kit_tree_listing`, sorted `<path> <bytes>` lines from `find`), compared with
the listing recorded at staging. No file's content is read. A lane whose listing differs is digested once, and the digest
decides: equal to the recorded one is kept, different is `store-differs`, reported and never rewritten.

The tests, all in `server/test/kit-store-stage.test.ts`:

- "a second run keeps every staged version, copies nothing, and reads as 0 staged (0 bytes)" checks the printed counts,
  that each version directory keeps its inode, and that the whole store hashes the same before and after.
- "a second run with every file of a kept copy unreadable (sizes unchanged) is still kept: no kept copy was read" proves
  that no content was read: every file is set to mode 000 and the copy is still kept.

## 4. Condition B: what was measured

`ccrc update`'s backup step and `overlord backup` run one function, `_upd_backup`. It copies by a list, never `~/.ccrc`
whole: the two database snapshots by file, then the rows of `_upd_backup_set`, then two named sidecars. No row names the
store, so the store (about 451 MiB on the measured fleet) is never copied into the backups directory.

Nothing changed there. The test "condition B: no backup row copies the store or ~/.ccrc whole" pins it: the real
`_upd_backup_set` and `_upd_backup` name neither, and a row added for the store, for `~/.ccrc` whole, or a whole-tree copy
makes the same test report one violation each.

`uninstall --purge` removes the store with the rest of `~/.ccrc`. That is fine, because install rebuilds the store from the
homes.

## 5. Limits worth knowing

- **Rule 5's size listing has a blind spot.** A same-name, same-size content change in a kept copy is not detected without
  a digest. The staged bytes stay as they were, so a pinned session keeps its bytes. The test "the stated limit: a
  same-size change to a kept copy is not seen" pins the behaviour. A dotted version is not immutable upstream (4 of 58
  versions measured differ in content once the runtime markers are left out), so the real fix is to record the content
  digest in the catalogue: follow-up `kit-store-digest-1`.
- **Staging is stricter than the route grammar.** A name may not start with `-` or `.`, and a version may not contain
  `..`, because both become directory names and a dot name is invisible to the census. A route-valid package that breaks
  these rules is simply not staged. That fails closed: the seed lists it `not-staged`, and compose finds it absent. The
  operator renames it if they want it.
- **A killed run can leave work areas behind.** `.stage.<pid>` and `.work.<pid>` are swept at the next staging when their
  pid is dead. A live, recycled pid is left alone.
- **The macOS arms of the staging library are not measured.** `stat -f`, `shasum` and the macOS nesting check were never
  run. Only the Linux forms were.
- **The shellcheck ratchet was not run by the implementers**, because it ran out of memory on the loaded test box. The
  new library lints clean on its own, which is what the ratchet requires of a new file. The controller runs the ratchet
  before the push.
- **The last batch of doctor suites** was still queued when Task 4 committed. The final suite run covers it.
- **The condition B test reads two function bodies as text.** A backup row that reaches the store through a variable alias of
  `~/.ccrc`, or through another backup helper, would not be seen. It is a speed bump, not a wall (final review M9).
- **The lane-arm door and the layer door word one condition twice.** The lane-arm door answers a store it could not measure as
  409 `kit-store` with no gaps, while the layer door answers `store-unmeasured` (409) or `store-unreadable` (503). The detail
  tells them apart, and a transient census failure reads as a 409 state on the lane-arm door (final review M6).
- **A version directory that cannot be searched reads as held.** `_kit_store_list` lists it, and the compose's `-d` agrees, so
  the two are consistent; only a name directory that cannot be searched is tested as unreadable (final review M7).

## 6. Follow-ups

| Slug | What |
|---|---|
| `kit-store-flow-doors-1` | By the coordinator's ruling: the Flows default door and a move do not check the fleet box's store while a Kit row is Live. A flow whose met package is catalogued but not staged is still refused at that run's spawn. |
| `kit-store-digest-1` | The catalogue records a version, not its content digest. A seed could record the staged digest so a pin binds bytes. This also closes the size-listing limit in section 5. |
| `kit-store-collect-1` | Nothing removes a version that no pin and no layer names (wave 25 or later). |

## 7. Deferred minors for the review

From the per-task reviews, one line each. None blocks a merge.

- The digest ignores file modes and empty directories (`_kit_tree_digest`).
- The sidecars were written before the directory was renamed into place; the final review moved them after the rename, so a
  lost race no longer rewrites the winner's. A symlinked store or name directory is now refused at create, put and sweep.
  If the `.sha256` write fails after a won rename, the version stays in place and every later run reports it
  `store-differs` until the sidecar is rewritten (noisy, not open: the copy was digest-checked before the rename). A
  missing `.list` alone falls back to the digest. The loser of a race between two staging runs still reports
  `store-differs` when both copies were equal, and a link planted between create and stage is not refused.
- The summary's `not staged` count mixes refusals of different kinds.
- The stale sweep reads an EPERM from `kill -0` as a dead pid, and runs only after the roster is read.
- The crafted-record table has no row for a leading-dot name or a mid-string `..` version; one test pid comes from a
  finished `true`.
- Doctor's PASS line reads "1 package versions".
- An all-numeric version of 7 to 40 digits reads as concrete, and duplicate catalogue names are not refused.
- A package whose versions are all outside the grammar is left out of the store listing (it was `versions: []` once).
- The `store-unreadable` console word covers two causes on the seed doors; the door's detail tells them apart.
- `seedLeftOutLines`' doc comment and a dead `?? 'it was left out'` fallback in the PWA words.
- An unknown future left-out reason blanks the seed preview (the PWA ships with its server, so the same build).
- The quiz door and the Overlord start use `laneArmBaseRefusal` rather than `not-asked`; the final review pinned that the
  W1a rows and `KIT_ROLE_LANES` stay disjoint, and that both doors answer `not-w1a` for a Kit lane (`kit-arm.test.ts`).
- On a Kit Live request the census is read before the sign-in refusal, and the comment "before any read" is stale.
- `kitArmReadFor` has no try/catch, so a throw is a 500 (fail closed).
- The settings writer answers `state-unreadable` for a Kit Live line, with the wording `kitStoreNotMeasured`.
- The layer door computes the before layer, whether the write widens, and the step-up before it awaits the census, so a
  concurrent layer write could make them stale. A widening could then miss its step-up.
- `layerStoreWordOf` has an unreachable `ccrc-package-absent` arm.
- No route test pins that a keep-list write with a Live row reads no census, nor that an absent row reads none.
- The `version-not-concrete` words did not name the package, and told the operator to update, which cannot fix it; the final
  review changed the sentence to say remove the package from the layer, and the console draws the packages beside it.
- The default-door flow test uses a one-version flow, so newest-versus-any version is not pinned.
- Rule slips by one implementer in Task 4: one `sed -i` on a test import line and two `cp` restores after red
  measurements. The content is what the Edit calls produced; one empty append in Task 5 wrote nothing.
