# Deliver the Atlassian CLI's test box half

**Plan** · 2026-12-23 · Spec: [the Atlassian CLI on the test box](../specs/2026-12-23-kit-twg-test-box-design.md) · [Issue #5715](https://github.com/Synapsium-Labs/overlord/issues/5715) under [#5573](https://github.com/Synapsium-Labs/overlord/issues/5573) · Kit wave 23, PR B (ticket `kit-twg-arm-b`)

**Goal:** Give the gateway's `twg` arm the facts it waits for: a checked release, a recorded contract, the `ccrc-twg` package, a read update policy and a staging pass, with every call checked again when it runs. Nothing is armed.

## Slices

Each slice is a tests PR, then an implementation PR, from `main`. Each PR has a run of its own.

```horkos-slices
slice: twg-binary-policy
  scenarios: TBD-binary-place, TBD-binary-forget, TBD-policy-daily, TBD-policy-refuses, TBD-call-host, TBD-call-staging, TBD-run-digest, TBD-contract-version, TBD-cursor-scheme
slice: twg-sign-out
  scenarios: TBD-signout-inflight, TBD-signout-stuck, TBD-login-group
slice: twg-capture
  scenarios: TBD-capture-check, TBD-capture-record, TBD-capture-package, TBD-capture-confirm, TBD-capture-isolated, TBD-capture-name, TBD-capture-older, TBD-capture-applied, TBD-egress-waiting, TBD-egress-fault, TBD-pty-build, TBD-pty-load, TBD-pty-links
slice: twg-box-key
  scenarios: TBD-boxkey-place, TBD-boxkey-unchanged, TBD-boxkey-keep, TBD-boxkey-unpair, TBD-boxkey-failed, TBD-boxkey-older
slice: twg-staging
  scenarios: TBD-staging-frames, TBD-staging-rotation, TBD-staging-switch, TBD-staging-start, TBD-staging-pty, TBD-staging-code, TBD-staging-held, TBD-staging-restart, TBD-staging-removed, TBD-staging-signout, TBD-staging-limited, TBD-staging-report, TBD-staging-bound, TBD-staging-verdict, TBD-staging-egress, TBD-staging-trace, TBD-staging-refresh, TBD-staging-due, TBD-staging-cursor, TBD-staging-server, TBD-staging-older
slice: twg-after-staging
  scenarios: TBD-check-word, TBD-upgrade-shape
```

| Slice | Ships | Can land before staging has passed |
|---|---|---|
| 1 `twg-binary-policy` | The pins, the binary door, the daily policy read, the three checks at each call | Yes |
| 2 `twg-sign-out` | A sign-out that waits for calls and leaves no process behind | Yes |
| 3 `twg-capture` | The release check, the contract record, the package, and the terminal module staging needs | Yes |
| 3b `twg-box-key` | The server's public key on the test box, placed over ssh by the admin lane | Yes |
| 4 `twg-staging` | The staging unit, its doors, the signed frames, the report and the verdict | Yes |
| 5 `twg-after-staging` | Check's word and the upgrade refusal, from what was measured | No: it needs the capture's record and the `full` staging report |

Slices 1, 2 and 3b are independent of each other. Slice 3 needs slice 1's pins and record table. Slice 4 needs slice 3b's key on the box, slice 3's units, contract and terminal module (without the module the sign-in cannot load on the box), and slice 2's group probe, because staging runs the live sign-in code.

## Rules for every slice

- Decide in L1, act in L4. Each refusal word is declared once, in `shared/refusal.ts`.
- Red first. Every guard has a test that goes red without it, measured and written in the slice's note.
- Fixture homes, a stand-in `twg` and recorded files only. No test or worker contacts Atlassian, runs the vendor's installer, reads a secret slot, or runs the real binary on the fleet box.
- No `ccd` verb is added. No Shadow lanes row is set.
- New wire fields are optional, with one reader each. `FLEET_PROTO` is unchanged.
- A change under `deploy/testbox/` that adds a unit, a user, a polkit name or a firewall row reaches the box when the installer next runs, not by tool sync (spec section 1.1). That is the operator's **Apply release**, or a box settings edit or Connect that comes first. The slice that ships it says so in its PR, and the coordinator raises the tap.
- Between the tool sync and that run, the new tree's programs work beside the old units, rules and names. A slice that changes a program an installed unit starts has a test of the new program over the old install.
- Every new door joins `KIT_TWG_DOORS` in `box-token-census.test.ts`, and the paragraph in `CLAUDE.md` that lists those doors, in the same PR.
- A migration takes the next free number when its PR is built, and is measured again before the merge.
- Preflight every head before pushing. Push once per round.

## Tasks

### Slice 1: `twg-binary-policy` (server, shared, pwa)

1. **Measure the addresses.** Download the npm registry's copy of `@atlassian/twg-cli-linux-x64` 1.5.0 to scratch. Require its binary's SHA-256 to equal `TWG_RELEASE.sha256`. Read the release, checksums, distribution and policy addresses out of the binary's text. Nothing runs, and nothing is asked of Atlassian. Record the registry's public signing keys from the registry's own key list. If the addresses are not in the text, stop and mail the coordinator.
2. **Pin them** in `shared/twgManifest.ts`, tighten the cursor, and move the manifest id to `twg-manifest-2`.
3. **The record table and its one writer,** `server/src/kit/twgRecords.ts`: kinds `contract`, `policy`, `staging-job`, `staging`, `staging-limited` and `network` (slice 3 writes the first, slice 4 the last four). A row that no longer parses reads as unreadable, never as absent. `kit-store.test.ts`'s census names the writer.
4. **The contract reader** compares version, SHA-256 and manifest id with the pins (`twgContractHolds`).
5. **The runner forgets.** `invalidate` returns with a generation number: a check that began under an older generation is answered to its caller and never kept. Red case: a slow check, a placement, then a run.
6. **The door** `POST /api/kit/twg/binary`: account gate, step-up, no body fields, `placeTwgBinary` with the pinned address, then `invalidate`. It has no `twg-sessions-here` refusal: the first plan's Points 4 and 7 govern over the row of its table that lists the binary.
7. **The policy read:** a pure due decision, a fetch with a size cap and a deadline and no redirect off the origin, ticked from the fleet watcher. The notice uses the existing notice funnel with a key per minimum.
8. **The three checks at each call,** as facts of `gatewayVerdict`'s cli order, after the role grant. The run digest is defined here, so slice 4 has it to compare. `twgRunDigestOf` hashes what `twgExecOf` returns, whole (`env`, `-i`, `-C`, each `NAME=value` and the argv), for one fixed example of each operation and server act, with fixed placeholder paths for the slot, the call directory and the binary. Two red cases: a changed value of `DO_NOT_TRACK`, and a dropped `-i`.
9. **The console:** Place binary, and the minimum on the row.

### Slice 2: `twg-sign-out` (server)

1. The runner gains a hold: admission closes, runs in flight are awaited up to the run bound, then their groups are stopped.
2. Sign-out takes the sign-in's hold, then the runner's, then runs `logout`, then removes the files. A hold that cannot be reached answers `twg-busy` with nothing removed.
3. A sign-in that ended by itself has its group probed. If anything is left it is signalled, then killed, and the flow counts as gone only when the probe finds nothing. Correct the `GONE_MS` comment, which still says the hold waits for the killed groups to be gone.
4. Take `twg-usage` out of the sign-in's words. This is a clean-up of the type: the sign-in already answers `twg-unreadable`, so it has no scenario, and a test that passes today pins it.

### Slice 3: `twg-capture` (shared, agent, deploy, server, pwa)

1. **The source** `twg-release` in `readKitInstallSource`, carrying the manifest id only. The check gains one optional field, `twg`, required for this source and refused for any other. An older fleet agent refuses the source as `bad-request`; `testboxKit` in `server/src/remote/io.ts` reads it as `transport` today and will read it as `no-op`, the word the install lane already turns into `fleet-not-ready`. `testboxAdmin` treats the same answer alike, with its own word `unsupported`.
2. **The fetch and the five checks,** in the box's service, beside `kitFetch.ts`. A failed check names its step.
3. **The unit** `ccrc-testbox-twg-capture.service` with the user `ccrc-tb-twg`: no network, strict file system, a runtime directory, a five minute bound. Its name joins the polkit rule and `UNIT_NAME` together, and the test that holds them equal. The service asks the system manager whether the unit exists before it fetches anything, and answers `twg-box-not-applied` when it does not. That is a new read in `systemd.ts` (`LoadState`, which needs no root), because today's `active` answers the same for a missing unit and a stopped one. It cannot see that an installed unit is out of date, so a later change to a unit or a firewall row names its Apply release in its own PR.
4. **The firewall row** for the release origin, open to the service. It joins `ROWS` in `egress`, the rule file and `tbs_egress_names` in one PR.
   - **The refresh learns to wait,** in the same implementation PR as this first row, so no box ever runs the row without it. After it has read the names file and before its batch, `egress` lists the loaded table once, through its `_sys` seam, and keeps the rows whose `_v4` and `_v6` sets are both declared. The others are left out of the batch, which stays one transaction.
   - **How it ends:** 0 when every name resolved and every row left out is also absent from the names file; 1 when a name did not resolve, as today, or a row in the names file has no sets, after the others are refreshed; 2, with nothing changed, when the table cannot be listed, or, as today, when the names file is refused or `nft` refuses the batch. A failed list is never read as "no sets".
   - **Red cases:** the new script over the six-row names file and the six rows' sets refreshes all six and exits 0; a named row with no sets; a list that fails. The test's stand-in for `nft` learns to list the sets of the file it loaded, and to refuse a batch that names a set it does not hold, as the real one does. Today's cases that refresh load no firewall first, so they gain that step; the case of an unknown row still expects no system call.
   - The installer keeps placing no copy of this script.
5. **The capture program,** compiled server code run by the unit: the contract in batches of ten leaves, the upgrade refusal's shape, and the skills. The service reads its output as untrusted: regular files only, with the existing size and count limits.
6. **The package** is built by a pure function over that file list, then judged by `shared/kitCheck.ts` unchanged. Archive times, owners and order are fixed.
7. **The server** works out the content id again, stores the contract, reserves the source name, and records the package under `ccrc-twg@twg-release`. The gateway row's `package` changes with it.
8. **The console:** "Capture the Atlassian CLI package" in the Install part, and the release on the confirm screen.
9. **The terminal module,** for slice 4.
   - **The build.** The existing install unit runs `npm ci` for the release's own `server` package, as its unprivileged user, with scripts on and the box's own Node headers. Its inputs come from the installed release tree, not from a mirror: `server`'s `package.json`, its lockfile and the script its `postinstall` runs, and `agent/package.json`, since the lockfile links that folder. The service queues it as it queues a pristine install, with the same retry delays, once the box holds a checked binary and whenever the running release tree has no module or its note names another release or Node version.
   - **The compiler.** `tools-sync` adds `make` and `g++` to the packages it installs beside `strace` and `jq`. The sync that brings slice 3's release still runs the script before it, so they arrive with the next sync that changes the release or a tool version. Until then, on a box whose system image has no compiler, the build fails and is tried again.
   - **The placement,** in `install-post`, for a spec that names a release instead of an install key. The service writes that spec and is not root, so `install-post` accepts only a release tag in its strict form, and works out the tree's path from its own place, never from the spec. It writes to the tree of that tag, not to whatever `installed` names by then. It walks from the build's folder to `node_modules/node-pty/build/Release/pty.node` and refuses a link or a wrong kind of entry at any step. It reads the file as the install user, through the same kind of privilege drop as `ccd/testbox-user-write`'s, with a size limit. Root writes the bytes to `server/node_modules/node-pty/build/Release/pty.node` in the release tree by a temporary file and a rename, owned by root and writable by nobody else, so Repair's check of the tree still passes. The note beside it holds the release's tag, the node version and the SHA-256.
   - **The proof that it loads.** A test imports the compiled sign-in module from a release-shaped tree installed with `--ignore-scripts`: red without the placement, green with it, and a terminal opens. Two red cases for links, at the file and at a folder above it.
   - The release's own dependencies keep `--ignore-scripts`. A failed build leaves no file and is shown on the test box's card.

### Slice 3b: `twg-box-key` (shared, server, deploy, ccd)

The key travels the way the acts run today: the fleet box's admin lane, over ssh, to a file on the box. `deploy/testbox/bin/box-update` is not used, since nothing calls it.

1. **The field.** `connect`, `apply-release` and `repair` in `shared/testbox-admin.ts` gain one optional field, the public key as one word of base64. Its twin rows go in `ccd/testbox-admin-fields`, where the lane's field table lives. The server fills it from its signer in `server/src/testboxAdmin.ts`. That route hands a request's fields straight to the argument builder, so it refuses a body that names this one.
2. **Older fleet boxes.** `ccd caps` announces the field with one new word, and the server sends the field only then, because an older admin lane refuses a flag it does not know.
3. **The placement,** in a new file `ccd/testbox-box-key`, sourced by the admin lane as `testbox-kit-pull` is. It sends the key on ssh's standard input to a small program that runs as root: check the shape, write a temporary file beside the box's settings file, mode 0644, and rename it. Two callers:
   - `_tba_cx_pair`, before it restarts the service. A failure is `pair-failed`.
   - `_tba_cx_reapply`, before it runs `install.sh`. Apply release and Repair both go through it, so the key lands whatever the installer finds to do. Repair refuses `other-release` before that point when a tool sync has moved the box, and there Apply release is the act, which the card offers once the service runs the new release. A failure is `install-failed`. A box settings edit goes through it too, has no key, and changes nothing.
4. **The removal.** `install.sh --unpair` removes the file where it removes the service's token. Red cases: the file gone after an unpair, and each failure code of task 3 with the earlier key unchanged.
5. **Growth.** `ccd/ccrc-testbox-admin` is capped at 1885 code lines and holds 1878. This slice adds about five there: the source line, one grammar case, reading the word, and the two calls. If it needs more than seven, the `tools-home` part first moves to a file of its own, in a commit that only moves code, as `testbox-build-copy` and `testbox-kit-pull` already are. `ccd/ccd` gains the one capability line. `ccd/ccrc` gains nothing.

**Who holds these files:** measured on 2026-12-23 at 19:20 UTC, over 30 open pull requests and the live claims. No claim names them. Three pull requests change `ccd/ccd` (#2907, #5353 and #5682); none changes the others. Measure it again before the slice claims them.

### Slice 4: `twg-staging` (shared, agent, deploy, server, pwa, ccd)

1. **The unit** `ccrc-testbox-twg-staging.service`: the same user, its own firewall group, a runtime directory for the slot, a 30 minute bound, 60 seconds to stop, bound to the service. It stays at the cgroup depth the firewall rules match, so it takes no slice of its own. Its name joins the polkit rule, `UNIT_NAME` and the unit list in `deploy/testbox/bin/firewall`, which puts a unit back in its set after a firewall reload. A start on a box without it answers `twg-box-not-applied`.
2. **The firewall rows,** which wait for the installer as slice 3's does (slice 3, task 4), and the root helper that checks, opens and closes the scratch site's host. It is the unit's step before the start and after the stop, so every way out closes the host. A tool sync may switch the release during a run, so the step after the stop can be the newer release's: it closes the host whatever release opened it. The site's address set stays out of `egress`'s `ROWS`, which a timer rewrites every 15 minutes. The unit joins a cgroup set of its own. The last rule of the outgoing chain counts what is dropped from that set, and the helper reads the count before and after the run.
3. **The launcher and the trace.** The unit's first process runs the staging program under `strace`, following every child, and reads the trace when it ends: hosts by the run's own name answers, files written, and whether the trace covers every process to its end. A pure reader turns trace text into those facts. The unit refuses `io_uring`.
4. **The staging program,** compiled server code from the box's release, using the live runner and sign-in. The desk checks the terminal module's note and SHA-256 before the unit starts, and answers `twg-pty-missing`; the program loads the sign-in only after that, so a missing module is never a crash. The program writes its step and the device prompt to a file only the service can read, and the report to its output.
   - **Refreshes.** Each signed-in `auth refresh` runs on a slot just made due, the first slot included, and token hashes are compared in memory.
   - **Sign-out.** The last step runs `logout` on every slot still signed in, in both runs. The stop signal leads to the same step, inside the unit's 60 seconds. Each slot's answer is in the report.
5. **The desk** in the box's service: one job at a time, and it stops a unit it finds at start.
   - **It starts** only when `quiet()` holds, admission is open, and no probe or tool sync is running. `quiet()` alone is not enough: it stays true during a drain, and it does not count probes.
   - **While it runs** admission is closed, and the kit desk refuses with its own `box-busy`. The probe desk has no such word, so a probe waits in its queue until the run ends. Neither desk reads admission today.
   - **When it ends** the report goes to a file of the service's own, kept until another run starts, and a restarted service answers from it. No frame tells the box that the server has read it, so the box never deletes it for that.

   Three readers must count it, each with its own test:
   - `quiet()`, which a drain reads.
   - `idle()`, which tool sync's restart waits on. It does not wait for the kit desk today, so joining `quiet()` alone would let a restart cut the run.
   - The status answer's `inProgress`, which a box settings edit reads. A single box has no such answer and lists the active units instead (`_tba_runs_busy`), so the staging unit's name joins that list, on the line that is there.
6. **The frames** and the fleet agent's operation, in `ready.ops`: start, ask, cancel. The agent first fetches the box's one-time value, returns it to the server, and sends the signed frame on the same connection. The server's approval signer gains one method for a staging frame, with a tag of its own, that builds the signed bytes itself, as `signActHead` does. The box checks the signature, the value and its expiry before the desk sees the frame. Red cases for each of the three frames: unsigned, altered, replayed, expired. The signer does not check the kill switch itself, so the caller reads `serverApprovalsDisabled` before each signature; while the switch stands nothing is signed and the doors answer `twg-signing-off`. Red case: the switch set, each of the three frames asked for, none sent.
7. **The report's reader and the verdict,** pure, in `server/src/kit/`. One test case for each unmet requirement of the spec's section 5.5, and one for each `-unmeasured` reason. The job record says which run it was: a `limited` report is stored as `staging-limited` and never judged. Red case: an accepted `limited` report after a pass. A job the box no longer knows ends `failed` with `box-restarted` and writes no verdict.
8. **The three doors,** and the server's own network check. `twgRecords.ts` stores it as kind `network`, written when a pass is stored and at each Check. `twgArmOf` gains `twg-network-unreachable` and `twg-network-unmeasured`.
9. **The console:** the start form, the code with its countdown, the step, both reports, each slot's sign-out answer, and the cure for each box answer: Apply release for `twg-box-not-applied`, and Repair or Apply release for the two key answers.

### The staging runs (the operator, with the coordinator)

The spec's section 6 is the operator's list. The test box "has taken" a release when its card shows that release running; before that, wait. The order:

1. Slice 3 is released and the test box has taken it by tool sync. **Apply release**, or Repair where the card offers no Apply release, installs the capture unit, its user, the polkit rule, the release origin's firewall row and its host name.
2. Place binary, then the capture and its Confirm.
3. Slices 3b and 4 are released and the test box has taken them. By now it has the compiler, and builds the terminal module for this release by itself. **Apply release** again, or Repair where the card offers no Apply release: it installs the staging unit, the remaining firewall rows and host names, and places the server's public key.
4. The `full` run. A run that fails is read before it is repeated.
5. The operator limits the organisation to read, then the `limited` run.
6. The operator revokes any grant that is left and ticks the item, saying whether there was one.

Nobody presses Apply release or Repair during a run: either one can end it.

### Slice 5: `twg-after-staging` (server, pwa)

1. Record both reports' answers in the slice's note, by shape, and cite the operator's tick that no grant is left.
2. Map `AUTH_INVALID` in Check from the recorded answers. Keep today's sentence if they do not differ, or if either step was `unmeasured`.
3. Match the upgrade refusal by its recorded shape.
4. Show that neither the manifest id nor the run digest moved, so the pass stands.

Then the coordinator raises the switch item. If staging answered `refresh-timer`, `twg-refresh-timer-1` comes before it, and staging runs again if the timer changes the run digest.

## Overlap with wave 26

Wave 26 (run 6522, the kit as one JSON document) is writing its own PR 1. Neither its branch nor its claims were visible when this was written, so this list is read from the code and not agreed with it.

| File | This plan touches it for | Slice |
|---|---|---|
| `server/src/kit/kitStore.ts` and `kit-store.test.ts` | The writer census; the source kind of a `twg-release` install | 1, 3 |
| `server/src/kit/installDecide.ts`, `installLane.ts`, `installRoutes.ts` | The new source, the content id, the reserved name | 3 |
| `shared/kitInstall.ts`, `shared/gateway.ts` | The source and check readers; the package's name | 3 |
| `server/src/coord/schema.ts` | One migration | 1 |
| `server/test/box-token-census.test.ts`, `CLAUDE.md` | The new doors | 1, 4 |
| The Kit page's Install and Services parts | New controls | 1, 3, 4 |

If wave 26's document lists a kit's packages by name, it meets `ccrc-twg@twg-release` in slice 3. Each slice claims its files before editing them, and whoever lands second absorbs.

## Not in this plan

PR C (the forwarding command, the launch path and the read-deny rule for the slot), arming any row, the kit as JSON, and the Overlord's kit acts.

**Later follow-up:** wave 25's `kit.*` frames still rest on the box token alone. They can use the same signed check once slice 4 has shipped it.

## Deviations found

Each departs from the first pull request's plan, [2026-12-19-kit-w23-twg-arm.md](2026-12-19-kit-w23-twg-arm.md), or from wave 25's.

- **D-10052** (the package's version). Point 6 gives it the release's version and a build counter. It takes a content id of twelve hex characters instead. Reason: `kit-pull` and the server's check of what was placed accept only a version cut from a 40 character id, and a counter would need an owner of its own.
- **D-10053** (the package's name). D-9983 names the store package `ccrc-twg`. It is stored as `ccrc-twg@twg-release`, and the gateway row follows. Reason: the install check's one reader requires `<plugin>@<source>`, so that no package can be stored under another source's name.
- **D-10054** (who runs the vendor binary on the test box). Point 8 has staging run as the box service's own user. It runs as `ccrc-tb-twg`, in units of its own, and so does the capture. Reason: the service's user can read the service token and every run's output.
- **D-10055** (how the box is held). Ruling A4 asks for the drain lease, and for the gap to be named if a job cannot hold it. It cannot: the request is a file only root writes. The service's own admission check holds the box, and the job counts as busy. An updater's drain waits 15 minutes for it at most, then defers. Apply release, Repair, Connect, Replace, Disconnect and Revoke key ask for no drain, so they end the run as failed.
- **D-10056** (vendor code runs at capture). Wave 25's decision 13 says nothing from a package runs on the test box. For this source alone the checked binary runs, in a unit with no network and no credential. Reason: the contract and the skills exist only as its output.
- **D-10057** (the forwarding command). Point 6 puts `bin/twg` in the package PR B captures, while Task 13 has PR C build it. It joins with PR C, whose capture has a new content id. Until then the package carries no script.
- **D-10058** (the cursor). Task 12b tightens it after staging. It is tightened in slice 1. Reason: the grammar is part of the manifest, so changing it later is a new manifest id and would void the pass. Staging needs one real page token from Jira and one from Confluence that fit it, and does not pass without them.

The block's last number, 10059, is returned unused.

- **D-10060** (where a door's paragraph lands). "Rules for every slice" asks for the door's row in `KIT_TWG_DOORS` and its paragraph in `CLAUDE.md` in one pull request. For `POST /api/kit/twg/binary` the paragraph lands in a rules-only pull request, right after the door. Reason: the review check refuses a rules file beside code, and the census compares the two exactly, so neither could land first. The census holds one named row for the paragraph that is owed (`KIT_PARAGRAPH_OWED`), and slice 2's implementation removes it. A later slice that adds a door does the same.
- **D-10072** (a lost link while the server's key is placed). Slice 3b's task 3 and KTWG-8 name one failure code for each act: `pair-failed` for Connect, `install-failed` for Apply release and Repair. When ssh does not reach the box at that step, the act answers ssh's own code instead, `unreachable` for a lost link. Reason: every other step of the three acts does this (`_tba_cx_fail`), and the cure differs. A failure on the box itself has the code the plan names. In both cases the act stops before the restart or the installer.
- **D-10073** (a signing key the server cannot read). The plan does not say what happens then. Connect, Apply release and Repair are refused as `internal`, with nothing run, one line in the server's log and one row in the ledger, and only when the fleet box takes the field. Reason: an act that ran without the key would answer ok and leave the box with no key, or with an old one. The other acts do not ask for the key.
- **D-10076** (a sixth comparison). The spec's section 3.2 lists five checks of a release. The box also compares the distribution file's own SHA-256 with a pinned one, before it reads the integrity that file states. Reason: the file's address is not in the binary's text. It was measured once, with its bytes, so both are pinned. A wrong pin refuses the release and never passes it.
- **D-10077** (what the unit's output may hold). Section 4.1 says regular files only, links and install records left out. The box also refuses the capture for a named pipe or any other special file, for a `record.json` that is a link, and for an output over the install's limits. Reason: a vendor's binary wrote that output. A pipe would hold the service at the open, a linked record could name any file the service can read, and a file left out in silence would be packed as if it had never been there.
- **D-10078** (`shared/kitCheck.ts`). Task 6 says the package is judged by it unchanged. It gains one arm that lays out the box's own tree as one plugin under the reserved name, and one refusal of that name to a repository or a marketplace. No existing rule changes. Reason: the decider switches on the source's kind, and the box is the first place that can refuse the name.
- **D-10079** (where the new firewall row is listed). The box package suite compares the firewall with the table in section 2.0 of the test box's own spec, so a new row belongs there. That spec is not edited. The suite reads this row from section 5.2 of this work's spec and compares the firewall with both tables together, so a row in neither still fails. Reason: the review check refuses an edit to a spec that carries no Promise-delta block (`promise-delta-missing`), and a pull request for the row alone would leave `main` red until this one lands. A later change of the test box's spec should add the row.
- **D-10080** (a contract the server could not keep). The plan does not say what happens when the check arrives and its contract cannot be written. The install stays `checked`, and its detail says that the Atlassian CLI stays off and the capture must run again. Reason: the package itself passed, and the gateway already refuses every call without a contract that counts.
- **D-10081** (the release tree is checked too). Task 9 checks the build's folders. `install-post` also checks the release tree: every folder above the module, and what it placed, must be root's and writable by nobody else, or it refuses and removes what it placed. Reason: root writes there, so a folder somebody else could change would let them swap the module that staging loads.
- **D-10082** (who clears the last run's files). The plan does not say. The box's service removes the last run's report and drop counts before it starts the unit, and a removal that fails refuses the start. Reason: the folder is the service's own, so root has no need to delete in it, and a report left standing could be read as the new run's. The second drop count is root's to leave out. A firewall reload begins the count again, and the two counts show that only when the second is the smaller. So the step after the stop looks at the site's two address sets before it empties them. With both empty after an open that filled them, a reload of the whole ruleset came between: no second count is written, and the run reads as not measured. One limit stays. A load of the box's own firewall file alone begins the count again and keeps every set, so it is not noticed whenever the new count has reached the old one: 3 before and 3 after reads as none dropped, 3 and 8 as five. A box settings edit is refused, or waits, while a run is on. Apply release and Repair do not ask: they load the file and then restart the service, which ends the run as failed, so its count is not judged. What is left is a load by hand during a run, or a run that ends in the moment between that load and the restart.
- **D-10083** (how the unit writes its report). The box's other units open their output with `truncate:`. The staging unit uses `file:`. Reason: the system manager opens the output again for each of the unit's commands, so `truncate:` on the step after the stop would wipe the report. D-10082 is what keeps an older report from standing. How `file:` behaves under a real unit is not measured.
- **D-10084** (two rows for the release origin). The spec's table has one row, open to the service and to the staging unit. The firewall has two: `twgfiles`, for the service alone, and `twg`, for the staging unit alone. `auth.atlassian.com` and `api.atlassian.com` share a third, and the scratch site's row has no name in the names file. Reason: slice 3's pinned case holds the service to one row of its own, and this slice's pinned refresh case takes one name in the row `twg`. Each opens to the callers the spec's table names, and to no other.
- **D-10085** (the service joins the CLI user's group). The plan has the program write its step and the prompt to a file only the service can read, and does not say how. The installer adds the service's user to the group of `ccrc-tb-twg`, which joins no other group itself. The runtime directory is 0710 and the shown file 0640; slots, tokens and the trace carry no group bit. The service treats the directory as hostile: it follows no link, waits on no pipe, takes only that user's own file and reads a bounded length. Reason: a unit with the service's group would let the vendor's program read the box's settings and other runs' output, and a group set by the root step may be set back when the main process starts. The service holds the group only after its next restart, which Apply release makes.
- **D-10086** (the staging unit and the box's own addresses). The spec lists the hosts the run may reach, and the firewall lets everything through on loopback. The unit is fenced off every loopback address but the name resolver's, `127.0.0.53`, by two lines of its own; no firewall rule changes. The trace's reader counts any other contact with a loopback address, or with the unspecified one (`0.0.0.0`, `::`), on any port but 53 and whether it succeeded or not, as one it cannot name, so such a run does not pass. The box's own network address stays open: a contact with it leaves by `lo` too, the firewall accepts it uncounted, and the reader counts it only when no name answer gave that address. Reason: the box's registry proxy listens on loopback and leads to a host the run may not reach, and a packet the unit's fence drops is not in the firewall's count.
- **D-10087** (the entered values serve one run). The plan does not say when the file with the start's values goes. Root's step after the stop removes it on every stop, once the site is closed, and a removal that fails is said and fails the step after the counts are written. When the box's service starts and the system manager says that no staging unit runs, it removes a file still standing. A manager that fails, is cut off or answers nothing has not said so: the unit then counts as running, the box is held, and the file goes once the manager does say it, before the box is given back. A removal there that fails is logged and holds nothing up. Reason: a unit started again by itself, with no start the server signed, must find no values. It is then refused before the site opens or a sign-in begins.
- **D-10088** (a second listing of each slot's files). The spec's section 5.5 is about every file, and the plan lists them once, right after the sign-in. Every slot is listed again after its last use and before its sign-out: the first one, the copy, and the third before it is removed. The entries join the report's one list, whose shape does not change. A copy that has to sign out twice is listed before each. A listing that is empty or could not be made empties the list, and the judge fails a report with no files as `file-readable`. One exception: an empty listing of a slot that has signed out before is no failure, since a sign-out may leave no file. Reason: a renewal, a command or a skill refresh may write files after the sign-in, and one listing would never see them.
