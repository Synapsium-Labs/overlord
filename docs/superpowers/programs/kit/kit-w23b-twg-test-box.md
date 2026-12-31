# Kit wave 23, PR B: the twg arm's test box half

**Task note** · 2026-12-24 · Runs 6552 (PR 1: the spec and the plan), 6592 (slice 1's tests PR), 6603 (slice 1's
implementation), 6593 (slice 2's tests PR), 6614 (slice 2's implementation), 6594 (slice 3b's tests PR), 6631 (slice 3b's
implementation), 6607 (slice 3's tests PR), 6647 (slice 3's implementation) and 6745 (slice 4's implementation) ·
Spec: `docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md` · Plan: `docs/superpowers/plans/2026-12-23-kit-twg-test-box.md` ·
Earlier notes: `docs/superpowers/programs/kit/kit-w23-twg-arm.md`, `docs/superpowers/programs/kit/w5a-twg-measure.md`

## In short

PR 1 is documents only. It settles how the test box checks the pinned `twg` release, records its contract, captures the
package and runs staging, and it places every item PR A left open in one of six slices (1, 2, 3, 3b, 4 and 5). Slice 1's tests
PR measured the release's addresses and pins nine scenarios as strict expected failures. Slice 1's implementation makes all
nine pass: the binary can be placed, the update policy is read once a day, and three facts are checked at every call. Slice 2
makes a sign-out wait for the calls in flight and leave no process behind. Slice 3b puts the server's public key on the test box,
so the box can check who sent a staging run. Slice 3 lets the test box check the pinned release, run it once with no network, and
make the `ccrc-twg` package from its skills. Slice 4 runs the pinned CLI for real on the test box, on the operator's step-up, and
opens sign-in only by what that run measured. Nothing is armed, and no real run has been made.

## For the ledger

- Deviations defined, each in the plan: D-10052 (the version is a content id), D-10053 (the name is `ccrc-twg@twg-release`), D-10054
  (the vendor binary has a user and units of its own), D-10055 (the service's own admission holds the box, not the drain
  lease), D-10056 (the checked binary runs at capture, with no network), D-10057 (`bin/twg` joins with PR C) and D-10058 (the
  cursor is tightened before staging). The block's last number, 10059, is returned unused.
- Slice 1's implementation defines D-10060 (a door's paragraph in the project rules lands right after the door, not with it).
  The other three numbers of its block, 10061 to 10063, are returned unused.
- Ruling A4's open question is answered: a job of the box's own cannot hold the drain lease, because the request is a file
  only root writes (`agent/src/testbox/drain.ts`).
- The manifest id moves to `twg-manifest-2` in slice 1. Nothing was staged under the first, so nothing is lost.
- PR A's three review reports are gone with their workspaces (mail 70704). Task 12b and PR A's note carry every item, and the
  plan's slice 2 fixes review 6549's one minor, the `GONE_MS` comment.
- The plan takes the spec's file stem (`2026-12-23-kit-twg-test-box`), because Horkos's preflight refuses any other.
- Slice 1's tests PR defines no deviation number. The block issued to it passes to the implementation run.
- Slice 2's implementation defines no deviation. Its two numbers, 10064 and 10065, are returned unused.
- Slice 3b's implementation defines D-10072 (a lost link at the key's step answers ssh's own code, `unreachable`) and D-10073 (a
  signing key the server cannot read refuses the three acts, with nothing run). Its block has no number left.
- Slice 3's implementation defines D-10076 to D-10081: a sixth comparison, what the unit's output may hold, the shared check's one
  new arm, where the firewall's new row is listed, a contract the server could not keep, and the check of the release tree. Its
  block has no number left.
- Recorded, and not fixed here (review 6602's minor): in `TBD-policy-daily` a step of two hours where the test takes one would
  tell more wrong code apart.

## Slice 1: the release, measured

Measured 2026-12-24 from the public npm registry. The binary was hashed and read as text. It was never run, and Atlassian was
not contacted.

| File | Address | SHA-256 |
|---|---|---|
| Version document | `https://registry.npmjs.org/@atlassian%2ftwg-cli-linux-x64/1.5.0` | `c49f60a1112945ba8e9d9cbcff0eaca385dbe7e8f9011d1ac37ae075243b70a7` |
| Registry signing keys | `https://registry.npmjs.org/-/npm/v1/keys` | `faf23d8753d5bb79df250f10391ac89b63ecf7743e48487a544a99c847f9c8df` |
| Tarball | `https://registry.npmjs.org/@atlassian/twg-cli-linux-x64/-/twg-cli-linux-x64-1.5.0.tgz` | `4ae2eb9a97e5a4d2350ed7e1376950ac42e08693b35968cd5d5f2c4ed041c76d` |
| `package/bin/twg`, 126007472 bytes | inside the tarball | `e3e2c8df73cc8f94c6a30f640acc668e7e0a201e5ad75ce4b9150985fe1173be`, equal to `TWG_RELEASE.sha256` |

- The tarball's SHA-512 equals the registry's integrity value,
  `sha512-d4m1Qg4YNYsDmMXn02WB55+JLiEGSNqwbMRP7HVBTrKJFgeOyF9BpO+oqGR5qaQEe1Tby/na5Wjz4BHgDAktVQ==`.
- The registry's current public key (no expiry) is `SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U`, ecdsa-sha2-nistp256:
  `MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEY6Ya7W++7aUPzvMTrezH6Ycx3c+HOKYCcNGybJZSCJq/fd7Qa8uuAKtdIkUQtQiEKERhAmE5lMMJhP8OkDOa2g==`.
  Both of this release's signatures name it. The signatures themselves were not verified.
- The other key, `SHA256:jl3bwswu80PjjokCgh0o2w5c2U4LhQAE57gj9cz1kzA`, expired 2025-01-29:
  `MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE1Olb3zMAFFxXKHiIkQO5cJ3Yhl5i6UPp+IhuteBJbuHcA5UogKo0EWtlWwW6KSaKoTNEYL7JlCQiVnkhBktUgg==`.

| Address in the binary's text | How it stands there |
|---|---|
| `https://teamwork-graph.atlassian.com/cli/twg-linux-x64-v1.5.0` | A template: platform and version filled in |
| `https://teamwork-graph.atlassian.com/cli/SHA256SUMS-v1.5.0` | A template: version filled in |
| `https://teamwork-graph.atlassian.com/cli/manifest.json` | A literal: the update policy |
| The distribution file | Not in the binary at all |

**The distribution file's address** was the one still open here. It and the file's SHA-256 are now pinned in `shared/twgManifest.ts`
(D-10076). Slice 3's tests PR (#5768) records where they come from: both were read from the vendor's `manifest.json` on 2026-12-04, the
day of wave 22's measurement (run 4913, `w5a-twg-measure.md`), and were not fetched again. Neither slice 3 run asked Atlassian for
them. It is not recorded whether the SHA-256 is the one the vendor's manifest states or was worked out from the file. A wrong pin
refuses the release and never passes it.

**The policy's minimum:** the binary reads a policy with no minimum, and a manifest with no policy, as "none". `twgPolicyOf`
reads both as unmeasured. If Atlassian drops the minimum, no call is refused, but arming Live would be refused with
`twg-policy-unmeasured`. The spec does not cover it, and an existing test pins today's reading.

## Slice 1: the tests

Nine scenarios, OVD-S176 to OVD-S184, in `server/test/twg-binary-policy.test.ts`. With the markers off, all nine fail on main
at `2d1d07c64c`, each for its own missing behaviour. They all pass against a throwaway implementation kept in scratch only.

The tests fix these names, so the implementation uses them:

| Where | Names |
|---|---|
| Given to `twgWiringOf` | `release`, `fetch`, `readBinary`, `records` (`read(kind)`, `write(kind, value)`), `notice`, `exec` |
| Answered by `twgWiringOf` | `place()`, `policyTick()`, `callFacts()`, `runDigest`; `view()` gains `minimum` |
| Given to the doors | `place` and `runDigest` in `registerKitTwgRoutes`; `cli.facts` in `registerGatewayRoutes` |

The three checks at a call answer in the order of the spec's table: the host, the staging pass, the policy.


`TBD-binary-forget` stops at its first step on main, because the composition takes no pin of its own. What it holds the
implementation to is shown by the mutants, not by that red.

Existing tests that the implementation updates, seen red against the stand-in: "names exactly the five doors" and "no other
door asks the step-up" in `twg-routes.test.ts`. `twg-vocab.test.ts` also names `twg-manifest-1`.

### The mutants

67 defects were put into the scratch implementation one at a time: 41 in the first round and 26 for review 6597. The tests
caught all 67, and each defect was caught by at least its own scenario.

| Scenario | Defects caught |
|---|---|
| `TBD-binary-place` | No step-up; bytes not compared; a redirect followed off the origin; the redirect setting removed; another address pinned; the address taken from the request; the reason dropped |
| `TBD-binary-forget` | A placement that does not make the runner forget; one that makes it forget only before the download; no generation number; a check never remembered |
| `TBD-policy-daily` | A read at each tick; a failure that waits a day, 70 minutes or 58 minutes; a success that waits an hour; a read with no binary; one notice key for every minimum; a notice at every read; the notified minimum kept in memory only, or lost by a failed read; a notice for a minimum the pin meets, or with mode `none`; a redirect followed; the redirect setting removed; an old reading kept after a failure |
| `TBD-policy-refuses` | The policy not asked at a call; an unmeasured policy that refuses; a warning that refuses; any of the three checks asked before the launch, the kit or the role (nine); staging before the host; the policy before staging; the three checks skipped in Shadow |
| `TBD-call-host` | The host not asked at a call; an unmeasured host that refuses; the host asked before the role grant |
| `TBD-call-staging` | Staging not asked at a call; the run digest not compared by a call, by the sign-in door or by Live; a pass with no digest counted; the manifest id not compared; the verdict not compared |
| `TBD-run-digest` | The arguments hashed alone; `-i`, `-C` or the starting program not covered; variable names without values; server acts left out; one operation only; a real path of the server hashed |
| `TBD-contract-version` | Version, SHA-256 or manifest id not compared (three); the record never read |
| `TBD-cursor-scheme` | Lower case only; `file:` not refused; any word that begins with "https" refused; the manifest id not moved |

One more change is a control: the gateway row's package renamed to `ccrc-twg@twg-release`, as slice 3 will. All nine still pass.

### What these tests do not hold (review 6597)

All nine pass with `server.ts` and `watch.ts` untouched. The implementation PR owes a wiring test that shows:

- the server passes `facts` to the gateway, and `place` and `runDigest` to the console doors;
- it passes the records store and the notice sink to the composition;
- the fleet watcher ticks the policy read.

Without `facts`, a Live row would run unchecked. `server/test/gateway-journal.test.ts` has `buildServer wires it` cases to copy.

Two rigs of `TBD-binary-place` carry the real release address and rely on the injected `fetch`. A composition that ignored it
would reach the vendor from a test.

## Slice 1: the implementation

### What was built

- **The pins** (`shared/twgManifest.ts`): the three measured addresses, the registry's copy with its current signing key, the
  tighter cursor and `twg-manifest-2`. A test works the key's id out from the key's own bytes. The expired key is left out.
- **The binary door**, `POST /api/kit/twg/binary`: the account gate with a step-up, no box token, nothing read from the body. One
  placement runs at a time, and a second asker gets the first one's answer. After each, the runner checks the file again. A
  check that was already under way is answered to its own run and not kept.
- **The records** (`server/src/kit/twgRecords.ts`): one table, `kit_twg_records`, at migration 194, with one writer.
- **The policy read** (`twgWiring.ts#policyTick`, run by the fleet watcher's `twgPolicy` lane): once a day, an hour after a
  failure, only while the pinned file stands. The daily rule is the `>=` form that the other daily throttles use. The lane looks
  once a minute, so a read starts within a minute of being due.
- **The notice**: the operator is told once for each minimum version while the feed keeps the notice's row, which is its newest
  2000. After that a minimum can be told of again in two rare cases: Atlassian moves from it to another and back, or the kept
  policy record is lost.
- **The three checks at a call**, last in the verdict's cli order and before the lane. A server that hands over no facts has no
  measured pass, so its calls are refused.
- **The run digest**, over the one command builder that the runner and the sign-in both use.
- **The console**: Place binary while the pinned file does not stand, and the version the policy asks for.
- **The manual**: its Kit section says what Place binary, the update policy's notice and the minimum version do.

These bounds are chosen, not measured:

| Bound | Value |
|---|---|
| The policy file's size | 1 MiB |
| The whole policy read | 30 seconds |
| Each of the policy's two words, the mode and the minimum version | 64 characters |
| How often the lane looks | One minute |
| Redirects followed inside the release's own origin, carried over from PR A | 3 |

### The order each surface answers in

| Surface | Order |
|---|---|
| A session's call | The call's own checks (its words, the launch, the kit, the role), then the host, the staging pass, the policy |
| The sign-in door | The host, the staging pass, the platform |
| Arming Live | Every cause at once: the host, the platform, the binary, the contract, the policy, the staging pass |

A call's order is the spec's table, and the nine scenarios pin it. Live's order is PR A's, and its own test pins it. Live names
every cause that stands, so its order hides nothing.

### The wiring test, and its red

`server/test/twg-server-wiring.test.ts` builds the real server over a real store, with the real fleet watcher, a fixture release
and a stand-in `fetch`. Its first four cases failed, all four, against main's `server.ts` and `watch.ts`, and passed once the
wiring was in. The fifth, the server's own masker, moved here from `gateway-journal.test.ts`: that rig runs its sessions on its
own host, so its calls are now refused before a value reaches the runner.

### The watcher waits for the policy read

The watcher starts the policy read and moves on, and the read logs when it fails. `FleetWatcher.settled()`, which a test awaits
before it ends, did not wait for it, so the log could come after its test file had ended.

The read is now a row of `LANE_SCHEDULE`, `twgPolicy`. The lane runner keeps it to one at a time and catches a failure, and
`settled()` asks the runner for the read in flight. A guard field of the watcher's own came first and is gone: the runner is the
one owner of both (review 6604, F1). The composition's second guard is gone too, because the lane is the only caller of
`policyTick`. A sixth case in the wiring test holds a read open through a later look.

### The mutants against the real code

39 defects, one at a time, in the shipped files. The tests caught all 39.

| Part | Defects caught |
|---|---|
| The arm, the verdict, the doors (9) | The run digest not compared; a caller with no digest passed; the host or the policy not asked at a call; no facts passed as clear; the refusal ignored by the verdict; the facts dropped by the gateway; the placement with no step-up; the sign-in door comparing the record's digest with itself |
| The server and the watcher (7) | The facts, the records, the notice, the digest, the placement or the tick not handed over; the watcher never ticking |
| The fetch, the policy, the contract (11) | A redirect followed off the origin; redirects left to `fetch`; no size bound; the bytes not compared; a day missed by one tick; a clock set back; a failure that waits a day; a notice at every read; a failed read that forgets who was told; a contract of another binary; a cursor scheme in capitals |
| The composition, the runner, the records (12) | A new file not checked again; two ticks at once; a wrong file hashed at every tick; the policy read with no pinned file; a read that could not be kept, repeated; two placements at once; the digest of another builder; the minimum not shown; a notice sent again after a restart; an old check kept; a torn record read as absent; server acts left out of the digest |

Review 6604's round put in 16 more, and the tests caught all 16. They replace "two ticks at once" above, whose guard is gone.

| Part | Defects caught |
|---|---|
| The policy's lane (6) | Runs that overlap; `settled()` not told of the lane; the lane never run; the read run past the lane; another cadence; no catch |
| The composition (5) | A wrong file's hold kept after a placement; the runner on another builder; a wrong file hashed at every look; the policy read with no pinned file; a read that could not be kept, repeated |
| The digest and the network words (5) | The environment's values blanked; one name not covered; an error's cause not read; the cause read first; long codes cut off |

**No test reaches the vendor.** With the default `fetch` of both files changed to one that throws, the five suites of the
placement, the file reads, the composition, the doors and the nine scenarios still pass. So nothing in them falls through to the
real one. The server's wiring test replaces the global `fetch` itself.

### The paragraph that is owed (D-10060)

The review check refuses a rules file beside code, and `box-token-census.test.ts` compares the project rules with the registered
doors in both directions. Neither could land first: on main with the paragraph alone the census failed one case. The ruled order:

1. Slice 1's implementation lands, with one named row in the census, `KIT_PARAGRAPH_OWED`, holding the binary door alone.
2. The rules PR lands with the door's paragraph.
3. Slice 2's implementation PR removes the row.

Measured with the row in place: the census passes before and after the paragraph lands. It fails with a second door in the row,
with another door unnamed, and with the row empty while the door is unnamed.

### Existing tests that changed

- The doors are six, and two ask the step-up (`twg-routes`, `box-token-census`, `auth-gate`).
- The manifest id and the pins (`twg-vocab`), and a contract that names its build (`twg-outcome`).
- Every rig that expects a call to pass now says what stands at the call (`twg-gateway`, `gateway-verdict`, `gateway-journal`).
  A gateway with no cli wiring records `twg-staging-unpassed` where it recorded `pass`.
- Migration 194's debts, which the first CI run found: four suites that rewind a database drop the new table
  (`limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`, `run-close-switch`), and `coord-db` counts 194.
- The Kit card's fourth button gives it the row shape of a remote service's card, so `markup-census` registers the block.
- In `twg-binary-policy.test.ts` only the nine markers went. Its header still calls the cases expected failures: the file is
  pinned, so the words were left.

## Slice 2: the implementation

### What was built

- **One owner of a process group** (`server/src/kit/twgGroup.ts`), used by the sign-in and the runner. It is looked at from its
  leader's end, every 50 ms, until no process of it is left. Only "no such process" counts as gone.
- **The group owner signals nothing after a group is empty.** Its number may be another program's by then, so the SIGKILL it still
  owes is called off at that moment. The sign-in sends all its signals this way; before this slice its SIGKILL was sent whatever
  had happened. A runner's call is different: see the residual below.
- **The runner's hold** (`twgRunner.ts#withNone`). New calls answer `twg-busy`. So does a call that was admitted but had not started
  its process yet. Calls in flight finish, or are stopped at their own bound. Then whatever they left is killed.
- **Sign-out** (`twgRoutes.ts`) takes the sign-in's hold, then the runner's, runs `logout`, then removes `config` and `cache`. It
  answers `twg-busy` and removes nothing while a process stands, the `logout`'s own included, and can be pressed again.
- **A sign-in that ended by itself** has its group looked at. What it left is sent SIGTERM at once and SIGKILL two seconds later,
  without waiting for a sign-out.
- **The comment on `GONE_MS`** (review 6549) moved with its constant: it is now `GROUPS_GONE_MS` in `twgGroup.ts`, and the wait is
  for groups measured gone, as it says.
- **`twg-usage`** has left the sign-in's words. The sign-in never answered it, so nothing a console shows changes.

A process that an answered call left behind is not signalled while the server runs normally, only watched. Sign-out kills it.

**Residual: a late SIGKILL to a freed group number** (review 6618, F1). A runner's call, the `logout` included, that is stopped at
its bound or for too much output is stopped by the shared spawner (`shared/spawn.mjs#boundedStdinSpawn`). That one sends SIGTERM,
then SIGKILL two seconds later, and never calls the SIGKILL off (D-5621). When the whole group ends on the SIGTERM, the SIGKILL goes
to a number nobody holds. The review measured the group empty at 311 ms and the SIGKILL sent at 2311 ms. If the system gave the
number to a new process group within those two seconds, that group would be killed. The spawner did this before the slice, and other
callers share it, so it is not changed here.

### How long a sign-out can take

| Step | At most |
|---|---|
| The sign-in's groups gone after SIGKILL | 3 s |
| A call that began just before the hold | 25 s, then 2 s to SIGKILL, 1 s to drain, 3 s of slack |
| The calls' groups gone after SIGKILL | 3 s |
| `logout`, and its group | The same bounds as a call's |

The slack and the 50 ms are chosen, not measured.

### The tests

- The five pinned cases of OVD-S185 to OVD-S187 pass. Only the markers went.
- `twg-sign-out-stuck.test.ts` is the case owed for a call whose process group will not end (review 6608, F4), in three forms: a call
  that has answered, a call in flight past its bound, and the `logout` itself. The second replaces `process.kill` for signals to a
  group, since the spawner signals through the process itself.
- `twg-wiring.test.ts` holds the sign-in to the injected command builder (review 6604, F5).
- `twg-runner`, `twg-sign-in` and `twg-routes` hold the rest: a call being prepared, two holds at once, a group this server may not
  ask about, and an empty group that the sign-in never signals.
- Review 6618 added four checks. A call that has started no process and will not answer keeps sign-out busy (F2). A sign-in that prints
  plain error text and exits 1 answers `twg-unreadable`, which is the pin the plan's task 4 promises (F3). The files are gone before
  the runner's hold is released (F4). A fresh sign-in starts after a busy answer (F5).

### The mutants against the real code

33 defects, one at a time, in the shipped files. The tests catch all 33. Five of them survived at first. For one, every failed probe
read as gone, the case of a group this server may not ask about was written. The other four are review 6618's, and each is caught by
its new check above and by no other test in the files run for it.

| Part | Defects caught |
|---|---|
| The tests PR's fifteen, its owed one included | A call's leader waited for and not its group; the hold lifted before `logout`; a stuck group forgotten once `twg-busy` was answered; new calls admitted; no wait for calls; calls killed at once; the hold left behind; an ended sign-in not probed; an ended sign-in neither probed nor stopped; the sign-in's busy answer ignored; files removed before `logout`; files removed before the hold; `logout` skipped; `cache` kept; the runner's busy answer ignored |
| The hold (6) | Acting though a process stands; acting though a call that started no process has not answered (F2); a prepared call started under the hold; two holds at once; the `logout`'s own group not looked for; its busy answer ignored |
| The group (5) | No probe; a freed number still signalled; no SIGKILL after the grace; one look only; every failed probe read as gone |
| The sign-in (6) | A child not stopped at its end; an empty group signalled; the composition's builder not handed over; the builder it is given ignored; a plain failure told as another word (F3); its hold left taken after a busy answer (F5) |
| The route (1) | The files removed after the runner's hold is released (F4) |

### The owed paragraph is settled

`KIT_PARAGRAPH_OWED` and its self-test case are gone, so the census compares the project rules with every Kit door exactly, both ways.
Measured after the removal: with the binary door's name taken out of the rules, two census cases fail. With a seventh `twg` door
registered and listed, and not in the rules, two census cases fail too, and `twg-routes` fails a third, which counts the doors.

## Slice 3b: the implementation

### What was built

The server signs each frame of a staging run, and the box checks the signature with the server's public key. This slice puts that
key on the box, as `server-key.pub` beside the box's settings file: one line, root's, mode 0644.

| Part | What it does |
|---|---|
| `ccd/testbox-box-key` (new) | The key's grammar, the box's program and the lane's one step, `_tba_server_key_put` |
| `ccd/ccrc-testbox-admin` | Reads `--server-key`. Connect places the key before the service restarts; Apply release and Repair before the installer runs |
| `ccd/testbox-admin-fields`, `shared/testbox-admin.ts` | The optional field, on those three acts only |
| `ccd/ccd` | `ccd caps` prints `testbox-server-key-v1` |
| `server/src/testboxAdmin.ts` | Fills the field from the server's own signing key, only for a fleet box that prints that word. A request that names the field is a 400 with nothing run |
| `server/src/server.ts` | Hands the route the fleet's state and the signer |
| `deploy/testbox/install.sh` | `--unpair` removes the key with the service's token |

The box's program takes the key on standard input and checks its length and shape again, so a key cut short places nothing. It
writes a temporary file in the same folder, asks for `root:root` and mode 0644 by name, and renames. A step that fails removes the
temporary file and leaves the earlier key as it was. It never makes the folder, so the settings writer's `install -d` is not copied.

### The tests

The ten strict expected failures of the tests PR pass, with only their markers removed. `testbox-box-key.test.ts` is new and holds
what review 6629 left owed:

- **R2-F1, the owner.** The check refuses an empty owner, such as an unchecked lookup of a user that does not exist.
- **R2-F2, the group.** `chgrp` is written down as `chown` is, and any group but root's is refused.

Ten wrong programs run through that check in the suite itself, and each is red. Root's other spellings pass. The file also holds a
folder standing at the key's name, a failed owner or mode, the lost link (D-10072) and the unreadable signing key (D-10073). The
two argument checks agree on twelve good and bad keys in `testbox-admin-verb.test.ts`, and the macOS scan pins the box's program.

### The mutants against the real code

54 defects, one at a time, in scratch copies of the shipped files. The tests catch all 54. The tests worker counted 38 against a
throwaway implementation, but no list of them was kept. The first row holds the 24 that the two reviews and the fix round name.

| Whose | Defects caught |
|---|---|
| The tests worker's, as named in reviews 6617 and 6629 (24) | Written in place; mode 0664; the temporary file left, or made in the temp folder; a cut key taken; the service as owner, by `chown` or `install`; `+` and `/` refused; any 60 characters taken; any word taken; the key sent as a word; the box asked with no key; no `sudo` for another login; Connect placing after the restart, ignoring the failure, or failing with the wrong code; placed after the installer; only Repair placing; an old key kept; the capability word ignored or not announced; a request that names the key accepted, always or without the word; unpair leaving the key |
| Mine, the box's program and the lane's step (12) | Mode 0600; root not asked for; an empty owner; the service's group; no length check; no shape check; a loose last sign; a rename into a folder; a failure that reads as done; another file name; a failure the step does not report; a lost link with the act's own code |
| Mine, the acts, the fields and unpair (9) | Connect not placing; Apply release and Repair not placing, ignoring the failure, or failing with the wrong code; placing only when the installer acted; a settings edit that takes a key; Connect that takes none; a repeated key; unpair removing the settings file too |
| Mine, the contract and the server (9) | A settings edit that carries a key; any base64; Repair without the field; no key sent; the PEM's marks sent; an unreadable key passed over, or not recorded; every act asking for the key; another key than the server's own |

### Growth

`ccd/ccrc-testbox-admin` goes from 1878 code lines to 1882, under its cap of 1885. The `tools-home` part stays where it is.

### What the first CI run found

Two whole-tree guards were red on the first push, and neither was in the local runs before it:

- `ccd-child-tmpdir.test.ts` (D-3510): the box's program wrote `chown` and `chmod` with a `--` after the owner and the mode, which
  only GNU takes. The `--` is gone. The path is always one `mktemp` made in an absolute folder, so it never starts with a dash.
- `testbox-pins.test.ts` (D-7402): the new test file names a box setting, so it joins the list of files that do.
  Slice 3's implementation missed the same guard once more, for `agent/test/twg-desk-registry.test.ts` in fix round 1. A new test
  file that names a `CCRC_TESTBOX_` setting owes this list a row, so run this guard before the push.

### What only a real box shows

The tests cannot run as root. They show that the program asks for root's owner and group and for mode 0644, not what the disk holds.

## Slice 3: the implementation

### What was built

One button on the Kit page, **Capture the Atlassian CLI package**, starts it. The rest is wave 25's install path: the check on the test
box, the confirm screen, the operator's Confirm.

| Part | What it does |
|---|---|
| `shared/kitInstall.ts`, `shared/kitCheck.ts` | The source `twg-release`, which carries the manifest's id and nothing else; the contract inside the check; the reserved name |
| `agent/src/testbox/twgRelease.ts` | The five checks of the spec and the sixth comparison (D-10076). Each refusal names its step |
| `agent/src/testbox/twgCapture.ts`, `twgPackage.ts` | Asks whether the unit exists, before it fetches anything. Keeps the checked binary, runs the unit, reads its output as untrusted, and builds the package |
| `server/src/kit/twgCaptureProgram.ts`, `twgContract.ts` | The program the unit runs: the skills, the contract in batches of ten, the upgrade refusal's shape. It checks the binary's SHA-256 before every run |
| `ccrc-testbox-twg-capture.service`, `ccrc-tb-twg` | The unit and its user: no network, no other group, five minutes |
| `deploy/testbox/bin/egress` and the firewall file | The release origin, open to the service. The 15 minute refresh now leaves out a row the installer has not brought |
| `server/src/kit/installDecide.ts`, `installLane.ts` | The server works out the content id for itself, holds the check to its own pins, and stores the contract as the check arrives |
| `agent/src/testbox/terminalModule.ts`, `deploy/testbox/bin/install-post` | The terminal module, built from the box's own release and placed by root as bytes it writes |

`shared/originFetch.ts` holds the fetch that follows no redirect off its origin, moved out of the server's file so that the box uses the
same one. `agent/src/testbox/boxFs.ts`, the box's reader of small files, now also answers bytes, and the capture's reader is built on it.

### What reaches a box, and when

The unit, its user, its name in the polkit rule and the firewall's row come with the installer, so a box has them only after the
operator's **Apply release**. Until then:

| What is older | What it answers |
|---|---|
| Test box on the new release, not yet applied | `twg-box-not-applied`, and no file is fetched. The address refresh goes on for the rows it has |
| Test box on an older release | It closes the connection on the unknown source: `box-unsupported` |
| Fleet agent | It refuses the request as malformed, which the server now reads as `fleet-not-ready` |
| Server | It never sends the new source. After a rollback, one install row of this source makes an older server read its whole installs list as unreadable, not that row alone |

`make` and `g++` arrive one tool sync later than this release, as the plan says. Until then, on a box whose system image has no
compiler, the terminal module's build fails, is shown on the test box card as a failed install, and is tried again.

### Where the choices were mine

- The release's source row has kind `other` and the release origin as its location, so no migration was needed and a later manifest is
  not another source.
- The registry is read from the box's own configured upstream, the one its firewall opens. The signatures are checked against the
  pinned key whichever answered.
- The capture unit runs in the install units' slice, under their limits.
- The content id's formula stands twice, once on the box and once on the server. The server must not take the box's word for it, and a
  test holds the two equal.
- One run of the binary may take 45 seconds. A text file of the release may hold 1 MiB, the binary or the tarball 256 MiB, and the
  terminal module 32 MiB. These are chosen, not measured.

### The tests

The fourteen strict expected failures of the tests PR pass at umask 022, and the two pinned files lose their markers and nothing else.
At umask 002, five agent cases and one server case failed before review round 1 (review 6651): three in
`testbox-terminal-module.test.ts`, two in the pinned agent file and one in the pinned server file. Their fixtures made the release tree
writable by its group, which `install-post` refuses, as it should. The first file now sets its own modes and passes at both. The three
pinned cases still fail at 002, until a later tests change. The scenario that loads the module (OVD-S212) has no Linux-only guard, so
what it answers on a Mac is not measured.

| New file | What it holds |
|---|---|
| `agent/test/twg-release.test.ts` | The arms of the check, the capture and the package that the scenarios leave open |
| `agent/test/twg-desk-registry.test.ts` | The service's own wiring asks the box's configured registry, and never npm's own address |
| `agent/test/testbox-terminal-module.test.ts` | What `install-post` refuses, when a build is due, and what the card says of one that failed |
| `server/test/twg-capture-program.test.ts` | The program against a stand-in for the binary, compiled and started through a link as the unit starts it |
| `pwa/test/kit-install-capture.test.ts` | The button, the release's name on the confirm screen, and the sentence of a box not yet applied |
| `server/test/twg-install-source.test.ts` | The source, the contract's grammar, the binding to the pins, the reserved name, and the gateway row's package |

The box fixture's stand-in for `nft` now answers for the address sets a loaded firewall declares, and refuses a batch that names another.
It is a small program `server/test/testboxBoxFixture.ts` writes before the existing stand-in, which is unchanged.

`agent/test/testbox-kit-desk.test.ts` starts the real entry point's service, so it fails if either new part is not wired to it.

### The mutants against the real code

153 defects, one at a time, in scratch copies of the shipped files. The tests catch 151. The other two change nothing that can be seen,
because a second check refuses the same case. One dropped a look at the record's kind before it is opened; that line has since been
removed. The other read a record that had gone missing as an empty one.

| Part | Defects caught |
|---|---|
| The release check (18) | Each of the six comparisons dropped; one signature of two; an unnamed key; another platform's checksum line; two entries for one package; no size limit; the box's registry ignored; an address taken from a fetched file; an unread file called another release |
| The capture and the package (28) | The unit not asked, or silence read as missing; the binary kept in the install, or writable; a failed unit read as done; the installer's text, its records or the setup skill packed; a pipe left out in silence; a linked record; no limits; no pointer line; an id without the archive |
| The unit and its user (21) | Network on; the service's user or group; root; no time bound; each way to give the user another first or further group, in any order of the options |
| The firewall refresh (8) | A set never flushed; a missing row as a fault, or in the batch; one set of two looked at; a named row passed in silence; an unread table read as empty |
| The terminal module and the wiring (48) | Built with no binary held, or always; the wrong release or Node version; a failure not waited out; a success with no module; root reading the file; a move, link, archive or owner-keeping copy; a folder of the build renamed in; each folder check; each link; a loose tag; no size limit; the entry point not handing over either part |
| The server and the program (30) | The contract not stored; the content id, manifest, version or binary not compared; the name not reserved on either side; an older agent read as unreachable; the pin not checked before a run; a failed step passed; a pipe copied; the scratch folder left; an unknown shape recorded |

Eleven survived the first run. Two were already caught by `testbox-box-package`, which the run had not been aimed at. Seven got a test of
their own: another binary at the release's address beside a good tarball, an output with too many files or bytes, a record over its limit, a
folder opened after the module was placed, a failed `help describe` that still printed a contract, and a batch of eleven. The last two
are the ones that change nothing.

The 153 are a list of my own, not every guard. Review 6651 found eight single lines that no test held, and review round 1 gave each a
test that goes red without it, measured one at a time: the stop signal at the time bound, and the look at it before the unit starts (also
measured with both gone); the mode of the kept binary's folder; the package's commit compared on its own; the hash check before the last
run; the box's configured registry; the mode of the placed module and its note; and the regular-file check on the tarball's `bin/twg`.

### What only a real box shows

- That `help describe --detail full` answers in a shape the reader knows. Wave 22 recorded what it carries and not its exact field
  names. A shape the reader does not know refuses the capture and names the answer's keys.
- That the policy file holds its policy where the program seeds it. If it does not, the refusal's shape is recorded as `unmeasured`.
- That the unit starts under the real system manager, and that the firewall lets the service reach the release origin.
- That the terminal module's build finds a compiler.

## Slice 4: the implementation

### What was built

The operator starts a staging run on the Kit page. The server signs a start, the fleet agent carries it, and the test box checks it,
runs the pinned CLI in a unit of its own and keeps the report. The server judges the report and opens sign-in only on a pass.

| Part | What it does |
|---|---|
| `shared/twgStaging.ts` | The run's words, shapes and readers, and the form of the four entered values |
| `ccrc-testbox-twg-staging.service`, `deploy/testbox/bin/twg-staging-net` | The unit, and root's two steps: open the site's host before, close it after, and count what the firewall refused |
| `deploy/testbox/nft/ccrc-testbox.nft`, `bin/egress`, `box-steps` | The unit's own cgroup set and counter, the rows of D-10084, the groups of D-10085 |
| `agent/src/testbox/twgStagingFrame.ts`, `twgStagingDesk.ts` | The one-time value and the signature check; one job at a time, the box held, the report kept until the next run |
| `agent/src/testboxTwgOp.ts` | The fleet agent's operation `testbox-twg`: fetch the value, send one signed frame, answer what the box said |
| `server/src/kit/twgStagingLauncher.ts`, `twgTrace.ts`, `twgStagingProgram.ts`, `twgStagingSlot.ts` | The run under `strace`, the trace's reader, the program and its slots |
| `server/src/kit/twgStagingJob.ts`, `twgStagingJudge.ts`, `twgNetwork.ts` | The server's job, the verdict, and the server's own check that it reaches a passing run's hosts |
| `server/src/kit/twgRoutes.ts` | Three doors: start (step-up), state, cancel |
| `pwa/src/kit/KitTwgStagingPart.tsx`, `kitTwgStagingWords.ts` | The form, the code with its countdown, the step, both reports, and the cure for each refusal |

No migration, no `ccd` verb, no Shadow lanes row, no new frame version, and nothing in `ccd/ccrc`.

### What reaches a box, and when

The unit, its user's drop-in, the polkit name, the firewall rows and the group come with the installer, so a box has them only after
the operator's **Apply release**. Until then a start answers `twg-box-not-applied`. An older box answers `box-unsupported` and an older
fleet agent `fleet-not-ready`. The refresh from the new release goes on filling the rows an older install has.

### The binary is never copied into `/run`

Review 6563 warned that `/run` may be mounted noexec. The first version of the program copied the checked binary into its slot for the
sign-in, and the slot is in the runtime directory, under `/run`. One Linux box's `/run` was looked at, and it is mounted
noexec. On a test box mounted alike, every run would have failed at the sign-in. No test saw it, because the fixtures' folders let files run. The sign-in now takes a measure of its binary from its caller
(`TwgSignInDeps.readBinary`), and the staging run gives it the checked one where it stands. The server's own sign-in is unchanged. A
test holds that every run starts from that one place and that no file under the runtime directory may be run.

### Where the choices were mine

- The launcher starts `strace` through the shared spawner (`shared/spawn.mjs#boundedStdinSpawn`), which gains one optional option,
  `stdinUntil`: it keeps the child's input open until a stop. The set of process spawners may only shrink (D-7056), so the launcher
  has none of its own. No other caller changes.
- `twg-box-unreadable` is a new refusal word. The box stops the run when the shown file is a link, a pipe, another user's, too long or
  not readable for one second. One second, because the system manager may be setting the directory's owner at that moment.
- A job's end keeps `failed` for that case, since no report of it can count.
- An entered value given twice in the unit's input is refused.

### The tests

The 30 strict expected failures of the tests PR pass (19 on the server, 11 on the agent), and the two pinned files lose their markers
and nothing else. Three comments in them are known to be wrong and stay, because an implementation may only remove markers.

| New file | What it holds |
|---|---|
| `server/test/twg-trace.test.ts` | The trace's reader over text a real `strace` wrote, made neutral |
| `server/test/twg-staging-slot.test.ts` | Slots, expiry forms, copies, the listing's words, the forms of the entered values |
| `server/test/twg-staging-program.test.ts` | The program over a small stand-in: the pin before every run, one read and one write in a limited run, modes under a loose umask |
| `server/test/twg-staging-judge.test.ts` | One case for each unmet or unmeasured requirement, and the search for entered values |
| `server/test/twg-staging-job.test.ts` | A lost link, a restart, a cancel, a refused report, an older pass's network record |
| `agent/test/twg-staging-desk.test.ts` | The shown file as hostile input, one job, the held box, the refused frame |
| `pwa/test/kit-twg-staging.test.ts` | The form, the code, both reports and each cure |
| `agent/test/testbox-twg-op.test.ts` | The fleet agent's handles: one use, eight at a time, gone with their value; and what the op's file imports (fix round 1) |

`server/test/testbox-box-package.test.ts` gains root's two steps, the new `egress` over an older install, and the groups.

### Existing tests that changed

| File | Why |
|---|---|
| Five agent files and two server files that list the agent's operations | `testbox-twg` joins the list |
| `testbox-service.test.ts`, `testbox-managed-node.test.ts` | The unit's name and the new frames |
| `delegation-wave3.integration.test.ts` | The request union has one member more |
| `testbox-box-package.test.ts`, the installer's golden file, `testbox-admin-acts.test.ts` | The unit, rows, groups, folder and the busy line |
| `twg-arm.test.ts`, `twg-routes.test.ts`, `twg-vocab.test.ts` | Two network causes, three doors, the new words |
| `box-token-census.test.ts` | The three doors, and the paragraph owed for them (D-10060). Slice 5's implementation removes that row |
| `testbox-pins.test.ts` | The desk names the box root's setting |
| `testbox-config-file.test.ts` | The installer re-adds one more unit's firewall row on a re-run |
| `auth-gate.test.ts` | Three more session-gated doors: 453 routes, 450 of them HTTP |
| `spawn-kernel.test.ts` | One case for the spawner's new option |

### What the local guards found before the push

Five whole-tree guards were red on the first local run and are fixed: a runtime import that points outward (the program is L4), two
process spawners of its own, "Overlord needs" read as a command, the quoted key `expiresAt` in a second file, and a second copy of the
agent id's pattern. The console's censuses then found two sentences and one radio row written twice. The sentences are shared now, and the
row is one component (`KitChoices`), used by the install form too. An implementation run should start these guards before its tests are
finished: `test/rings`, `test/single-definition` and `auth-gate` on the server, and the `census` files of the console.

The test box suites that check who owns a release tree fail in a checkout made at umask 002, on `main` too. A copy made at 022 shows what
is really red: here, one list in `testbox-config-file.test.ts`.

### The mutants against the real code

139 defects of my own choosing, one at a time, in scratch copies of the shipped files. The tests catch 138 of that set, which is no measure
of what it left out: the first review found guards with no case (see fix round 1 below). The one not caught searches the job's id for the entered
values too, and changes nothing that can be seen: an id is 32 lowercase hex signs, and no entered value of the allowed forms can stand in
one as a whole word.

| Part | Defects caught |
|---|---|
| The trace's reader (23) | A call held to the end lost; an early end called complete; an unread line passed; a write opened by descriptor missed; a host not named by the run's own answers; a silent resolver; a mapped or IPv6 address |
| Slots and entered values (16) | An expiry with no token beside it; the binary or a link copied wrongly; a profile, id or host said; a value given twice; three forms unchecked |
| The verdict and the network record (19) | Each requirement dropped or loosened; an unmeasured fact passed; an older pass's record counted; a failed answer read as reached |
| The server's job (19) | A lost link ending a run; a second start; a refused start kept; a job the box forgot living on; a limited run judged; a pass stored that could not be kept |
| The program (12) | The pin unchecked, at all, at `logout` or at the sign-in; the sign-in from the slot; a second write; a loose or closed mode; the launcher's umask |
| The launcher's stop and the shared spawner's option (4) | The input ended at once, or never; a stop that is not passed on |
| The desk and its reader (20) | A link followed, a pipe waited on, another user's or an oversize file taken; the unit not stopped; another job's cancel; the box given back early; a counter that went back |
| Root's steps, `egress` and the unit (26) | Two sites, any site, a link, another owner; the host not closed; a row missing read as a fault; the directory's mode; the call filter; the group not joined, or joined the other way |

Four survived the first run, and two more when mutants were added: a link made absolute by the copy, two of the listing's words, the
job's id searched, the clock of a second unreadable moment, and the hash before a limited run's sign-in. Five got a test. The
sixth is the one that changes nothing, and a line of the judge's test that could never fail is gone with it. One defect, a pipe opened
with a wait, hangs the test run instead of failing a case, so it was counted by a time bound of 90 seconds.

### Fix round 1

The first review found nine important and twelve minor points. The three rulings with a number are in the plan: D-10086 (the unit is fenced
off loopback), D-10087 (the entered values serve one run) and D-10088 (a second listing of each slot).

- **A stop during the start.** The start reads the live record again after every wait. When the stop came before
  the frame, no frame leaves. When it came after, the box is told to stop, and the run is followed until the box says it ended. Either
  way the start answers `twg-staging-stopped`, a new refusal word, and never a code.
- **A lost link** no longer promises a stop. The page says that it lost sight of the run and keeps asking.
- **A firewall reload during a run.** The step after the stop looks at the site's two address sets first. Both empty after an open
  that filled them means that the whole ruleset was loaded again in between, so it writes no second count and the run reads as not
  measured. One limit stays: a load of the box's own firewall file alone begins the count again and keeps every set. It is not noticed
  whenever the new count has reached the old one: 3 before and 3 after reads as none dropped, 3 and 8 as five. A box settings edit is
  refused, or waits, while a run is on. Apply release and Repair do not ask: they load the file and then restart the service, which ends the
  run as failed, so its count is not judged. What is left is a load by hand during a run, or a run that ends in the moment between that load
  and the restart.
- **Loopback.** The fence and the trace's reader cover loopback, and the reader the unspecified address too, on any port but 53. The box's
  own network address stays open: a contact with it leaves by `lo`, the firewall accepts it uncounted, and it is caught only when no name
  answer gave it.
- **The listing of files.** The program runs under a umask of 077, so the listing shows the files as the CLI makes them under that umask.
  The server's runner sets no umask. There, it is the slot's own directories, made 0700 and refused when they are looser, that keep others out.
- **A listing that failed** has no word of its own in the report, whose shape does not change. It empties the list, and `file-readable`
  stands for that too; the page's sentence says both.
- **A ninth handle** at the fleet agent is not the one refused. The oldest gives way: its connection is closed and its handle refused.
- **The copy's sign-out.** A copy that got a new token from the refresh after its own sign-out is signed out again at the end. So is one
  whose first sign-out failed. A token that the read before that refresh brought was missed until fix round 2.

62 defects, one at a time in scratch copies: all are caught. One survived at first, a handle left in place at its first use, because the
closed connection refuses the second send as well. Two sends at once tell them apart, and that is now a case. The set did not reach every
guard of the round: the second review found five with no case.

### Fix round 2

The second review found five important and six minor points. No number is new; D-10082, D-10086, D-10087 and D-10088 are corrected in place.

- **A silent system manager.** The adapter read a `systemctl show` that failed, was cut off or answered nothing as "no unit runs". It throws
  now, and both callers take that as running. The staging desk holds the box, at the service's start and after a run, until the
  manager answers; then it removes a former run's values and gives the box back. The run lane holds a slot with a run left in it, and cleans
  it at a later sweep, where it cleaned it at once before.
- **A copy signed in again.** The mark of its token is taken right after its sign-out, before the read, so a token that the read or the
  refresh brought is followed by a second sign-out. So is a read or a refresh that was not refused and left no token this program can read.
  When the second sign-out fails, the report says that the grant may remain.
- **An emptied copy.** The second sign-out lists the copy again, and the first may have left it with no file. That one empty listing is no
  failure; one that cannot be made still is.
- **Cases for five guards that had none:** a listing that brings nothing before one that works, one file at two modes, a site that the
  firewall does not close, a second start stopped before its frame, and an unspecified address given by a name answer.
- **Words.** The page says that a stop is sent until the test box takes it, not that it works; that a run which has signed in signs
  out first; and, for an empty list of files, that none were listed or the listing failed.

45 defects in this round's code and in the guards beside it, one at a time in scratch copies, some of them kinds of round 1 repeated on
the changed lines: all are caught. That says nothing of guards outside the set.

### The last repair

The third review found nothing wrong in what the program does, and two guards with no case. Both have one now: an empty listing is excused
only of a slot that has itself answered a sign-out, and the values go when a unit was found and its stop ended it. The four defects that
showed the gap are caught. The rest was wording: which of the box's acts ask whether a run is on (D-10082), and port 53 (D-10086).

### What only a real box shows

- That the unit, its firewall reload, the polkit rule and `NFTSet=` work, and that the firewall's counter prints as the helper reads it.
- That the service holds its new group after the restart Apply release makes. If it does not, a start is refused within seconds as
  `twg-box-unreadable`, and the page says to press Apply release, or Repair where that is not offered. It does not wait out the 30 minutes.
- That the service may remove the last report (D-10082), what owner and mode `file:` gives the new one, and that it does not empty it (D-10083).
- The real CLI: the page token's shape, its list of profiles, the form of its expiry, and whether it resolves names itself.
- Whether the binary, started from the box's own folder, runs under the unit's sandbox.
- That the box's resolver answers on `127.0.0.53`, the one loopback address the unit may reach. If it does not, the open step fails with
  "the site did not resolve", and no run starts.
- Whether the CLI opens a listener on loopback. The trace sees connections, not `bind`, `listen` or `accept`. If something in the run also
  connects to it, the run fails with a named reason; a listener nobody connects to is not seen.
- How often a real system manager does not answer, and whether the real CLI renews its token on a read after `logout`.
- macOS, and a heavily loaded box.

## Carried to later slices

- **Slice 5** removes the three doors from the census's owed row (`KIT_PARAGRAPH_OWED`), after the rules PR has named them.
- **Slices 2 and 3b** hold their tests PRs until slice 1's implementation has put `kit-twg` in the register. A second slice
  file that repeats the capability's header is refused as `promise-delta-invalid`.

## New for the operator, beside the item of 2026-12-19

- A Jira work item the test account may not see (spec section 6, act 4).
- The test box's new network openings (act 5).
- The test account needs to create, comment on and move a work item, not only read (act 3). The run makes each of the three
  writes once, because Live would run them.
- The scratch space needs a page with a child page and a comment (act 1).

## Judged, not measured

- `api.atlassian.com` as the host Jira and Confluence calls use. The first staging run settles it. The release origin,
  `teamwork-graph.atlassian.com`, is now measured from the binary's text.
- That seeding `twg`'s cached policy file produces the upgrade refusal with no extra variable.
- The 5 and 30 minute bounds, and slice 3's own: 45 seconds a run, 1 MiB, 32 MiB and 256 MiB.
- The names of the fields `help describe` answers with.

## Where things stand

**Done**
- The spec and the plan. Slice 1's measurements, its tests and its implementation, and the rules PR with the door's paragraph.
- Slice 2's tests and its implementation. Slice 3b's tests and its implementation. Slice 3's tests and its implementation.
- Slice 4's tests and its implementation.

**Later**
- The rules PR with the three doors' paragraph. Then Apply release and the staging runs, which are the operator's.
- Slice 5, a tests run and an implementation run of its own, dispatched fresh. The branch is kept after PR 1.
