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
   plugin versions the homes can prove. The counts come from the kit store step's summary line, which is printed in the
   middle of the update's output, not in its last lines (other install steps run after it):
   `install: kit store: <n> staged (<bytes> bytes), <k> kept, <r> not staged at ~/.ccrc/kit (no home written)`. The
   `<r> not staged` count matters most before arming: read each `install: kit store: <name>@<version> not staged —
   <reason>` line above it. A version refused `copies-differ` or `store-differs` because its lanes hold different
   `__pycache__` bytecode is refused again by every update until follow-up `kit-store-pycache-1` lands, so "stage it with
   an update" will not help for it: remove it from the layer instead (step 3). Lines that read `not staged — disk-full`,
   `disk-low` or `disk-unmeasured` mean staging stopped (section 5): free space on the fleet box (at least the package
   bytes plus 2 GiB) and update again.
2. Open Settings, then Debug, then Shadow lanes, and press Live on the row.
3. If the row answers that packages are missing, open the Kit page. Then, for each package it names:
   - remove the package from the layer that names it; or
   - for a package that is catalogued but not staged, install it in a lane and run `overlord update` on the fleet box
     again, so the store picks it up. Wave 25 adds an install door.
4. A package recorded at a version that is not concrete (a branch name or a word such as `unknown`, anything outside the
   concrete grammar) must be removed from every layer that names it. The seed no longer records such a package, and a
   layer write that carries one is refused, but a layer written earlier may still name one.
5. Press Live again. Every refusal on the card is the word `kit-store`; its detail says which case it is:
   - "the fleet box's ccd does not report the package store yet: update the fleet box" (or that the fleet box's ccd has
     no kit-homes verb): the fleet box has not been updated. Go back to step 1.
   - The package store could not be listed, naming a directory under `~/.ccrc/kit`: that directory cannot be read or
     searched. Fix its mode (0700) and press Live again.
   - The built-in ccrc package is not staged, could not be read, or was not reported: update the fleet box (step 1),
     which stages it, and press Live again.
   - "the census could not be read: <cause>". Press Live again once; if it repeats, the cause lasts until something
     changes: `caps-unmeasured` (the server has not yet measured the fleet box's ccd: wait for the agent link to report
     and press again), `ccd-threw`, `ccd-not-run` or `ccd-failed` (ccd on the fleet box could not run the census: run `overlord
     doctor` there), `empty-output` or `not-json`, or a line that fails the shape check (`shape: …`). This ccd cannot make
     the census field fail the shape check (a directory it cannot list answers `unreadable`, naming it, and names outside
     the grammar are skipped before they are emitted), so a `shape:` cause means a ccd that does not match this server (an
     older or newer build): update the fleet box (step 1).
   - "the kit catalogue could not be read" or "the pinned flows could not be read": the server's own Kit records could
     not be read. Open the Kit page and the Flows page; if either fails to load, that is the fault to fix first, then
     press Live again.

## 1. What changed, decision by decision

| D | What it does |
|---|---|
| D-9903 | Install and update create `~/.ccrc/kit` (0700) and stage every installed plugin version they can prove, not only what a layer names (Decision 1). A new ccrc-only library, `ccd/lib/ccrc-kit-store.sh`, holds the staging rules; `ccd/ccrc` gains a source line and the install step `_inst_kit_store`. Doctor's `kit-store` check FAILs on an absent store, and `overlord doctor --fix` creates and fills it. A server-role box skips all of it. |
| D-9904 | `ccd kit-homes --all` gains an optional `packageStore` field: `read` with the names and versions, `absent`, or `unreadable`. The server reads it through `packageStoreOf`. A census with no such field reads as `unmeasured`, which is its own word. It is never taken for an empty store (Decision 2). |
| D-9905 | A concrete version is an allow grammar, `KIT_CONCRETE_VERSION_RE` (a dotted number with an optional `-` or `+` suffix, or 7 to 40 lowercase hex), with a bash twin held equal by a parity test. The seed records only a concrete version and lists any other package as left out, and a layer write that carries one is refused `version-not-concrete` (Decision 5). |
| D-9906 | Live on a Kit launch row is refused `kit-store` while a layer the row composes names a package the store does not hold. It checks the role layer, every project layer and, for the reviewer and worker rows, the met packages of every pinned flow version. The decider is `kitArmVerdictOf`, inside `laneArmRowRefusal`, with a required kit read. The card door and the switch item act ask it. The settings writer passes `not-asked`, which refuses a Kit row's Live line as unreadable without reading the store. A store that cannot be read refuses as unreadable, never as a pass (Decision 3). |
| D-9907 | A layer write that adds a package a Live row composes is checked against the store with the same decider, so a later edit cannot bring back the spawn refusal the arming check prevents. A row whose state cannot be read counts as Live for this check. A narrowing write is never refused for the store (Decision 4). |
| D-9908 | `kit-flow-budget-1`: Publish, the default door and Move refuse a flow version whose packages alone make a route over 1024 bytes (`flow-too-large`). One decider, `flowLayerBudgetOf`, measures it through the same route assembly as `encodeKitRoute`; `needsRefusalOf` reads it. |
| D-9909 | A growth waiver for the new library (Decision 6). The staging rules are all new code, so the library measures +209 net code lines (+180 before fix round 2's records-unwritable check, +185 before fix round 4's full-disk stop and free-space floor, +203 before fix round 5's regular-file size read and its one free-space reader; the waiver's `maxDelta` is 209, under the 215 the coordinator allowed in call 6392) while `ccd/ccrc` stays under its limit. |

## 2. The guards, and what went red

Each guard shipped with a test that goes red when the guard is removed, measured by removing it, running, and restoring it.

| Task | Guard | Red when removed |
|---|---|---|
| 1 | The census shape check for `packageStore` | The case "a packageStore that is not one of its three shapes makes the line unreadable" fails. |
| 2 | The store listing refuses an unreadable name directory | The case with a name directory set to mode 000 fails: it would read as a smaller store, not unreadable. |
| 2 | Versions go to jq after `--` | The dash-version case (`-x`, `-h`, `-rc1`) fails, and only that one (review 6355 measured it): the census blanked. |
| 3 | Rule 1, name (route grammar) | The name-outside-grammar case fails. |
| 3 | Rule 1, version (concrete grammar) | The version-not-concrete case and the parity behaviour case fail. |
| 3 | Rule 2, resolved install path | The install-path-mismatch case fails. |
| 3 | Rule 3, manifest version | The manifest-version-mismatch case fails. |
| 3 | Rule 4, commit prefix | The commit-mismatch case fails. |
| 3 | Rule 5, a version in the store is kept | Seven cases fail: second run, mode 000, a gained file, the digest decides, a tampered digest, the same-size limit, and 1.1.0 beside 1.0.0. |
| 3 | Rule 6, copies must agree | The copies-differ and the link-target cases fail. |
| 3 | A kept copy is listed, never digested | Three cases fail, including the lanes' mode-000 case of condition A. |
| fix 2 (F1) | No kept STAGED copy is read | With `_kit_tree_digest` of the staged version inserted at the top of `_kit_store_have`, the staged-copy mode-000 case fails on its digest-call count (the mutant hides its own stderr, so the count is what catches it). Measured red, then green with the mutant reverted. |
| fix 2 (F2) | A version directory ccd cannot read and search makes the store unreadable | The mode-000 version-directory case in the census suite fails: the version read as held. |
| fix 3 (F2) | Each half of that probe | With the `-r` half removed, the mode-0311 case (searchable, not readable) fails; with the `-x` half removed, the mode-0644 case (readable, not searchable) fails. Measured red, then green with the probe restored. |
| fix 4 (F1a) | A copy that fails stops that version's copying (`break`) | "a copy that fails stops that version and every later one: no more copies, no stage left, rc 4, and the install step is degraded once, never stopped" fails on the copy count (`expected 5 to be 2`). |
| fix 4 (F1a) | After a stop, nothing else is staged or checked (`_KS_STOP` in `_kit_store_group`) | The same case fails: pkg-b reads `staged` instead of `not staged — disk-full`. The low and unmeasured cases stay green with this mutant, because `_kit_store_new` measures `df` again and stops again; the copy-failure case is this guard's test. |
| fix 4 (F1b) | The free-space floor | With the comparison made always true, "a free figure below the floor stops staging before any copy: every version not staged, disk-low, rc 4" and "the floor is the version's regular-file bytes in KiB, rounded up, plus the headroom: one KiB under it is disk-low, the figure itself stages" (titled "the listing's bytes" until fix round 5) fail (`staged`, and the one-KiB-under assertion). |
| fix 4 (F1b) | A `df` that cannot be read is never room | With an unreadable `df` read as room, the three cases of "a df that exits 1 with no output / answers a header and a line whose available field is not digits / answers only a header is never room" fail (`staged`). |
| fix 4 (F2) | The census matches the grammar in the C locale (`local LC_ALL=C` in `_kit_store_list`) | "under an en_US locale (skips without such a locale) a non-ASCII package name is refused, not listed, and the census line still reads" fails without the line: `pkgé@src-a` and the version `2.0é` are listed. |
| fix 4 (F3) | The listing and digest sorts run in the C locale (`LC_ALL=C` on both) | With both prefixes removed, "the listing and digest sorts in the C locale: a version staged by a run in the default locale is kept by a run under an en_US locale (skips without such a locale), for two file names that collate differently" fails: `not staged — store-differs (lane-a)` for files `ab` and `a-c`. The two prefixes are guarded together, as a pair: review 6355 measured each prefix alone and each stays green (the digest sort is reached only when a listing differs), and only both removed is red. Commit 0154a8931e's message, "their C-locale prefixes are guarded", means the pair, not each. |
| fix 3 (F1) | The records sort runs in the C locale (`LC_ALL=C sort`; a bash `local LC_ALL=C` reaches a child only when `LC_ALL` was already exported, so under a `LANG`-only locale the sort used `LANG`) | The case "the records sort in the C locale: under an en_US locale (skips without such a locale) two names that differ only in punctuation still group by their own copies" fails without the prefix: `pkga` sorts between the two lanes' `pkg-a` records, the group splits, and lane-a's `pkg-a` copy is staged alone instead of `copies-differ`. Measured red, then green with the prefix. |
| fix 5 (F1) | The floor's size is a regular-file pass (`_kit_tree_bytes`), not a reading of the listing | With the floor's size summed from the listing as before, "a regular file whose own name holds \" -> \" counts its bytes: free equal to the floor without it is disk-low (fix round 5, F1)" fails: `pkg-a@src-a@1.0.0 staged`, a 3,000,000-byte file named `blob -> x` having counted 0. Measured red, then green with the pass restored. |
| fix 5 (F1) | A size read that fails is `copy-unreadable` | With `\|\| return 2` made `\|\| need=0`, "a size read that fails is copy-unreadable for that version, with no copy and no stop (fix round 5, F1)" fails: `pkg-a@src-a@1.0.0 staged`. Measured red, then green. |
| fix 5 (F2) | The free-space read anchors its columns (`_set_df`) | With the old unanchored `df … \| awk '{ print $4 }'` read in `_kit_store_room`, "a df line whose device name holds a space is never room: disk-unmeasured, no copy (fix round 5, F2: the columns are anchored)" fails: `staged`, the Used figure having read as free. Measured red, then green. |
| fix 5 (F2) | The free-space read has a 10 s deadline (`_plat_timeout` in `_set_df`) | With `_plat_timeout 10` removed from `_set_df`, "a df that hangs past the 10 s bound is never room: disk-unmeasured, no copy (fix round 5, F2: the read has a deadline)" fails: `staged` (the fixture answers plenty of room after 20 s). The same case is red against the old reader. Measured red twice, then green. After the scoped review (a 19 s elapsed bound could flake on a loaded runner), the fixture sleeps 300 s and the bound is 50 s; with the deadline removed again the case fails (no `disk-unmeasured` line: the run is killed at the rig's 120 s), and it is green restored. |
| fix 5 (F7) | The en_US census case runs with no `LC_*` from the runner | With `LC_ALL=C.UTF-8` exported in the runner and `LC_ALL=C` removed from `_kit_store_list`, the case fails with the clean environment (the census lists `pkgé@src-a`). For the record, the case without the clean environment stays green under the same mutant and runner. Measured both ways, then restored. |
| fix 5 (F8) | The doctor `kit-store` cases put a fixture `df` first on PATH | Not red on a box with room, which is what F8 is about; measured the other way: with the fixture `df` reporting 1000 KiB free, "--fix creates the store (0700) and stages what the lanes prove, and the re-measure passes" fails (nothing staged), so the case does read the PATH's `df` and the fixture one decides it. Measured, then restored to ample space. |
| fix 2 (F8) | An unwritable records file is `records-unwritable`, rc 3, degraded | Both cases fail: a failing `sort` read as `0 staged`, and an unwritable work directory read as `lane-unreadable`. |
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
- "a second run with every file of the lanes' copy unreadable (sizes unchanged) is still kept: no lane copy was read"
  proves that no lane copy's content was read: every file of one lane's copy is set to mode 000 and the version is still
  kept.
- "a second run with every file of the staged copy unreadable and the digest tool counted is kept with no digest call: no
  kept staged copy was read" (added in fix round 2, review 6339 F1) proves the same for the copy in the store: every
  staged file is set to mode 000, a counting stub for the hashing tool is first on PATH for the second run, and the run
  prints `kept`, no stderr and zero digest calls. Measured red with the reviewer's mutant (a digest of the staged version
  at the top of `_kit_store_have`), on the digest-call count, and green with it reverted.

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
  same-size change to a kept copy is not seen" pins the behaviour. The fix is to record the content digest in the
  catalogue: follow-up `kit-store-digest-1`.
- **Lanes' `__pycache__` bytecode differs, so some Python plugin versions are never staged.** Only the three top-level
  runtime markers are left out of the listing and the digest. A plugin whose hooks ran in several lanes carries each
  lane's `__pycache__/*.pyc`, compiled by different interpreter versions, so the copies differ: 4 of the 48 name@version
  review 6339 measured are refused `copies-differ` at first staging or `store-differs` later. That is the real cause
  (the plan's earlier "a dotted version is not immutable upstream" was wrong). No live session is affected. A layer that
  names such a version stays refused `not-staged` at arming, and the seed leaves it out. Every update refuses it again,
  so the operator reads the install's `not staged — <reason>` lines and removes it from the layer (operator step 1 and
  step 3), until follow-up `kit-store-pycache-1` lands.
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
- **The launch still tests a version directory with `-d` only.** Since fix round 2 the census (`_kit_store_list`) answers a
  version directory ccd cannot read and search as `unreadable`, naming it, so arming is refused: the card shows the word
  `kit-store` with that detail, and `store-unreadable` is the internal verdict behind it. The
  live compose (`_kit_live_compose`) was left as it was: it tests `-d`, so a row already Live whose version directory is
  later made unsearchable still launches with it. Staging makes every version directory under a 0700 store, so only a
  hand `chmod` makes one.
- **doctor --fix's kit-store arm is not operator-only.** A session can run `overlord doctor --fix`, and its kit-store arm
  stages what the lanes prove. It stages only bytes every lane already holds and runs, the same set an update stages, so
  this is an accepted limit (review 6339 F4). The design's "written only by the store's own ccd verb, bytes from the
  capture delivery" is superseded by the install-time writer until wave 25 (D-9903).
- **A link inside a package is staged as a link with its target unchanged.** The digest records the target text, so two
  lanes with different targets differ, but a target outside the version directory (absolute, or climbing with `..`) can
  still change after staging, and a launch reads through it. "A version directory is never rewritten" is true of the
  directory, not of what such a link points to. It is the same UNIX user, so no boundary is crossed (review 6339 F5).
- **Staging stops at a full or low disk (fix round 4, review 6352 F1, call 6392).** The first staging copies about 451 MiB
  on the measured fleet box (the figure of section 4 and the plan) while live sessions write, so a full disk must not be
  filled again and again. Two guards:
  - The first `cp` that fails stops that version's copying, removes its stage and reports it `not staged — copy-failed`.
    Any copy failure is read as a full disk (the likely cause; it fails safe), so the run's stop word is `disk-full`.
  - Before each version's copy, the floor reads the apparent bytes of the chosen copy's regular files (links and
    everything else count 0; its own pass over the tree, not the size listing, so a file named like a link counts) in KiB,
    rounded up, plus `KIT_STORE_HEADROOM_KB` = 2097152 (2 GiB), and the free space of the store's filesystem through
    `_set_df` with the store's path (the one reader the floor and the settings read share: a 10 s bound and anchored
    columns; doctor's disk check, `ccd/ccd` and the disk retention library still read `df` themselves), in KiB rounded
    down. `_set_df`'s 12-digit cap applies to the filesystem's size column as well as its free column, so a store on a
    filesystem of 10^12 KiB or more reads `disk-unmeasured` and nothing stages; it fails safe, and no fleet box is near it. The floor must fit. Below it the stop word is `disk-low`, and a `df` that cannot be read, answers a line with
    shifted columns or hangs past its bound is `disk-unmeasured`, never room. 2 GiB is doctor's disk FAIL line ("under 2
    GiB free"). The floor does not read blocks or inodes, and doctor's disk check also FAILs at 92% of bytes or inodes,
    which the floor does not read, so staging can take the filesystem a little under that line: `df` is read again before
    each version, so the overshoot is at most one version (review 6355 measured +16% on-disk over apparent bytes on a real
    lane cache).
  After a stop, every remaining `name@version`, including a version the store already holds, prints `not staged — <stop
  word>`, and nothing else is copied or checked that run; a held version stays in the store and in the census. The stage
  step returns 4, so the install marks `kit-store` degraded and still exits as before. Free space, then update again.
  Doctor's `--fix` arm reads rc 4 as "staging could not run, see its line above", which points at the stop lines. The
  test rig puts a `df` stub reporting ample space first on PATH, so the suite does not depend on the test box's disk (the
  doctor `kit-store` cases too, since fix round 5); one case runs the real `df` through `_set_df` with a path and expects
  digits.
- **A failed append to the records file reads as `lane-unreadable`.** Fix round 2 checks the records file's truncate and
  its sort, which answer `records-unwritable`, return 3 and mark the run degraded. An append that fails inside the lane
  loop (a disk that fills mid-run) still reads as that lane's `lane-unreadable`: it fails closed, nothing is staged
  from that lane.

## 6. Follow-ups

| Slug | What |
|---|---|
| `kit-store-flow-doors-1` | By the coordinator's ruling: the Flows default door and a move do not check the fleet box's store while a Kit row is Live. A flow whose met package is catalogued but not staged is still refused at that run's spawn. |
| `kit-store-digest-1` | The catalogue records a version, not its content digest. A seed could record the staged digest so a pin binds bytes. This also closes the size-listing limit in section 5. |
| `kit-store-collect-1` | Nothing removes a version that no pin and no layer names (wave 25 or later). |
| `kit-store-pycache-1` | Prune `__pycache__` at every depth in the listing, the digest and the copy, with a test that goes red when the prune is removed, so a version whose lanes differ only in bytecode stages (review 6339 F3). |
| `kit-store-kept-commit-1` | A version the store already holds skips the commit-prefix proof, so a kept version never reports `commit-mismatch`; apply rule 4 to it too (review 6346 F4, recorded under D-9903 in the plan). |
| `kit-words-detail-1` | Section 7, review 6346 F8. |
| `kit-store-sidecar-1` | Section 7, review 6346 F9. |
| `kit-store-lock-1` | Section 7, review 6346 F10. |
| `kit-store-doctor-census-1` | Section 7, review 6346 F11. |
| `kit-store-installpath-1` | Section 7, review 6346 F12. |
| `kit-store-silent-lane-1` | Section 7, review 6352 F5. |
| `kit-store-lane-fifo-1` | Section 7, review 6352 F6. |
| `kit-arm-census-order-1` | Section 7, review 6352 F8. |
| `kit-store-cp-cause-1` | Section 7, review 6355 F3. |
| `kit-store-stop-scope-1` | Section 7, review 6355 F4. |
| `kit-store-r5-carries-1` | Review 6367 (round 5, passed with minors only; call 6494): F1 (a staging case pins the summary's bytes for a file named like a link), F2 (a path-answering fixture `df` pins the floor's store path), F3 (the darwin size arm, and a link beside an exact floor), F4 (the library header's one-reader words), F5 (the header's per-package refusal line) and F9 (`_fix_kit-store`'s rc 4 words) ride wave 25's first task. F6 (the PR body's `maxDelta`) was corrected before the merge. F7 is section 5's size-column sentence. F8 (one refusal word for three store conditions at the Shadow lanes door) is section 5's final review M6. |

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
- An all-numeric version of 7 to 40 digits reads as concrete, and duplicate catalogue names are not refused.
- Review 6346 F3: `laneArmBaseRefusal` is a second decider with no kit argument, used only by the two W1a-only doors, and the
  settings writer passes `not-asked`, which refuses a Kit row. No Kit launch row reaches Live past the store check; recorded
  as a deviation under D-9906 in the plan.
- Review 6346 F8, `kit-words-detail-1`: the console's words for a refused layer save (`store-unmeasured`,
  `store-unreadable`) draw only the word's one sentence and drop the server's detail and gaps, so the refusal never names
  the unstaged package.
- Review 6346 F9, `kit-store-sidecar-1`: a sidecar write that fails after a won rename prints `not staged — stage-failed`,
  but the version directory stays and the census lists it as held; every later run compares against the empty sidecar,
  reports `store-differs`, and nothing rewrites it.
- Review 6346 F10, `kit-store-lock-1`: doctor --fix's kit-store arm stages without the update lock, so it can run beside
  an update's install step; the loser of the rename then reports `store-differs` for identical bytes.
- Review 6346 F11, `kit-store-doctor-census-1`: doctor's kit-store check counts version directories and PASSes while the
  census reads the whole store as unreadable because one version directory cannot be read and searched, so arming is
  refused while doctor says healthy.
- Review 6346 F12, `kit-store-installpath-1`: an `installPath` that does not exist or cannot be searched, and an
  unreadable `plugins/cache`, all print `install-path-mismatch`, so a lane copy that cannot be searched is never named
  `copy-unreadable`.
- Review 6352 F5, `kit-store-silent-lane-1`: a lane whose config directory or `plugins` directory cannot be searched reads
  as having no `installed_plugins.json` and is skipped with no line, and a rostered lane whose config directory cannot be
  resolved is dropped from the roster silently; only an empty roster is reported. It fails safe (nothing staged from it),
  but the summary reads as complete.
- Review 6352 F6, `kit-store-lane-fifo-1`: reads of a lane's `installed_plugins.json` and a plugin manifest admit a path
  by `-e || -L`, with no regular-file check and no time bound, so a FIFO (or a link to one) planted by hand blocks `jq`
  while the update holds its lock.
- Review 6352 F8, `kit-arm-census-order-1`: the Shadow lanes door awaits the Kit census before the gate and sign-in arms
  are decided, so a Live press while sign-in is dark or the gate stands still runs a census whose answer is thrown away.
  The verdict is still right; the switch item act awaits only after its gate.
- Review 6355 F3, `kit-store-cp-cause-1`: a `cp` failure from a lane cache changing under a live session reads `disk-full`, a
  spurious stop; it fails safe.
- Review 6355 F4, `kit-store-stop-scope-1`: a `mkdir` or sidecar write failure reads `stage-failed`, sets no stop and does not
  degrade the step; inodes are not read.
- A package whose versions are all outside the grammar is left out of the store listing (it was `versions: []` once).
- The `store-unreadable` console word covers two causes on the seed doors; the door's detail tells them apart.
- `seedLeftOutLines`' doc comment and a dead `?? 'it was left out'` fallback in the PWA words.
- An unknown future left-out reason blanks the seed preview (the PWA ships with its server, so the same build).
- The quiz door and the Overlord start use `laneArmBaseRefusal` rather than `not-asked`; the final review pinned that the
  W1a rows and `KIT_ROLE_LANES` stay disjoint, and that both doors answer `not-w1a` for a Kit lane (`kit-arm.test.ts`).
- On a Kit Live request the census is read before the sign-in refusal, and the comment "before any read" is stale.
- `kitArmReadFor` has no try/catch, so a throw is a 500 (fail closed).
- The settings writer answers `state-unreadable` for a Kit Live line, with the wording `kitStoreNotMeasured`.
- The layer door reads the before layer and the Kit rows' states before it awaits the census; whether the write widens and
  the step-up are decided after the await, from that same `before`. A concurrent layer write during the await can make
  `before` stale, so a widening could then miss its step-up.
- `layerStoreWordOf` has an unreachable `ccrc-package-absent` arm.
- No route test pins that a keep-list write with a Live row reads no census, nor that an absent row reads none.
- The `version-not-concrete` words did not name the package, and told the operator to update, which cannot fix it; the final
  review changed the sentence to say remove the package from the layer, and the console draws the packages beside it.
- The default-door flow test uses a one-version flow, so newest-versus-any version is not pinned.
- Rule slips by one implementer in Task 4: one `sed -i` on a test import line and two `cp` restores after red
  measurements. The content is what the Edit calls produced; one empty append in Task 5 wrote nothing.
