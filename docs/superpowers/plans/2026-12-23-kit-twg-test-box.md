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
  scenarios: TBD-capture-check, TBD-capture-record, TBD-capture-package, TBD-capture-confirm, TBD-capture-isolated, TBD-capture-name, TBD-capture-older, TBD-pty-build
slice: twg-box-key
  scenarios: TBD-boxkey-place, TBD-boxkey-keep, TBD-boxkey-older
slice: twg-staging
  scenarios: TBD-staging-frames, TBD-staging-rotation, TBD-staging-start, TBD-staging-pty, TBD-staging-code, TBD-staging-held, TBD-staging-removed, TBD-staging-report, TBD-staging-bound, TBD-staging-verdict, TBD-staging-egress, TBD-staging-trace, TBD-staging-refresh, TBD-staging-cursor, TBD-staging-server, TBD-staging-older
slice: twg-after-staging
  scenarios: TBD-check-word, TBD-upgrade-shape
```

| Slice | Ships | Can land before staging has passed |
|---|---|---|
| 1 `twg-binary-policy` | The pins, the binary door, the daily policy read, the three checks at each call | Yes |
| 2 `twg-sign-out` | A sign-out that waits for calls and leaves no process behind | Yes |
| 3 `twg-capture` | The release check, the contract record, the package, and the terminal module staging needs | Yes |
| 3b `twg-box-key` | The server's public key on the test box, placed by the admin lane | Yes |
| 4 `twg-staging` | The staging unit, its doors, the signed frames, the report and the verdict | Yes |
| 5 `twg-after-staging` | Check's word and the upgrade refusal, from what was measured | No: it needs the capture's record and the `full` staging report |

Slices 1, 2 and 3b are independent of each other. Slice 3 needs slice 1's pins and record table. Slice 4 needs slice 3b's key on the box, slice 3's units, contract and terminal module (without the module the sign-in cannot load on the box), and slice 2's group probe, because staging runs the live sign-in code.

## Rules for every slice

- Decide in L1, act in L4. Each refusal word is declared once, in `shared/refusal.ts`.
- Red first. Every guard has a test that goes red without it, measured and written in the slice's note.
- Fixture homes, a stand-in `twg` and recorded files only. No test or worker contacts Atlassian, runs the vendor's installer, reads a secret slot, or runs the real binary on the fleet box.
- No `ccd` verb is added. No Shadow lanes row is set.
- New wire fields are optional, with one reader each. `FLEET_PROTO` is unchanged.
- Every new door joins `KIT_TWG_DOORS` in `box-token-census.test.ts`, and the paragraph in `CLAUDE.md` that lists those doors, in the same PR.
- A migration takes the next free number when its PR is built, and is measured again before the merge.
- Preflight every head before pushing. Push once per round.

## Tasks

### Slice 1: `twg-binary-policy` (server, shared, pwa)

1. **Measure the addresses.** Download the npm registry's copy of `@atlassian/twg-cli-linux-x64` 1.5.0 to scratch. Require its binary's SHA-256 to equal `TWG_RELEASE.sha256`. Read the release, checksums, distribution and policy addresses out of the binary's text. Nothing runs, and nothing is asked of Atlassian. Record the registry's public signing keys from the registry's own key list. If the addresses are not in the text, stop and mail the coordinator.
2. **Pin them** in `shared/twgManifest.ts`, tighten the cursor, and move the manifest id to `twg-manifest-2`.
3. **The record table and its one writer,** `server/src/kit/twgRecords.ts`: kinds `contract`, `staging`, `policy` and `network` (slice 4 writes the last). A row that no longer parses reads as unreadable, never as absent. `kit-store.test.ts`'s census names the writer.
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

1. **The source** `twg-release` in `readKitInstallSource`, carrying the manifest id only. The check gains one optional field, `twg`, required for this source and refused for any other. An older fleet agent refuses the source as `bad-request`; `testboxKit` in `server/src/remote/io.ts` reads that as `no-op`, as `testboxAdmin` does, so the console says `fleet-not-ready`.
2. **The fetch and the five checks,** in the box's service, beside `kitFetch.ts`. A failed check names its step.
3. **The unit** `ccrc-testbox-twg-capture.service` with the user `ccrc-tb-twg`: no network, strict file system, a runtime directory, a five minute bound. Its name joins the polkit rule and `UNIT_NAME` together, and the test that holds them equal.
4. **The firewall row** for the release origin, open to the service. It joins `ROWS` in `egress`, the rule file and `tbs_egress_names` in one PR.
5. **The capture program,** compiled server code run by the unit: the contract in batches of ten leaves, the upgrade refusal's shape, and the skills. The service reads its output as untrusted: regular files only, with the existing size and count limits.
6. **The package** is built by a pure function over that file list, then judged by `shared/kitCheck.ts` unchanged. Archive times, owners and order are fixed.
7. **The server** works out the content id again, stores the contract, reserves the source name, and records the package under `ccrc-twg@twg-release`. The gateway row's `package` changes with it.
8. **The console:** "Capture the Atlassian CLI package" in the Install part, and the release on the confirm screen.
9. **The terminal module,** for slice 4. The existing install unit runs `npm ci` for the release's own `server` package from its lockfile, as its unprivileged user, with scripts on and the box's own Node headers. Its last step, as root, copies only `build/Release/pty.node` beside the release, owned by root, with the release's tag and the file's SHA-256. The release's own dependencies keep `--ignore-scripts`. A failed build leaves no file and is shown on the test box's card.

### Slice 3b: `twg-box-key` (shared, server, deploy, ccd)

1. **The field.** `connect` and `apply-release` in `shared/testbox-admin.ts` gain one optional field, the public key, and `ccd/ccrc-testbox-admin` its twin. The server fills it from its signer. A request body that names it is refused.
2. **Older fleet boxes.** The fleet box announces the field with a capability word, and the server sends it only then, because an older admin lane refuses a flag it does not know.
3. **The placement.** The key goes into the act's stage beside the release, as the service token does. `deploy/testbox/bin/box-update` and `deploy/testbox/box-steps` check its shape and place it, owned by root and readable by the service, by a temporary file and a rename. An act with no key leaves the file alone.
4. **Growth.** `ccd/ccrc` is growth-listed, so nothing is added there.

**Who holds these files:** nobody, when this was written on 2026-12-23. No claim names them, and none of the 31 open pull requests changes them. Measure it again before the slice claims them.

### Slice 4: `twg-staging` (shared, agent, deploy, server, pwa)

1. **The unit** `ccrc-testbox-twg-staging.service`: the same user, its own firewall group, a runtime directory for the slot, a 30 minute bound, bound to the service. It stays at the cgroup depth the firewall rules match, so it takes no slice of its own.
2. **The firewall rows,** and the root helper that checks, opens and closes the scratch site's host. The unit joins a cgroup set of its own. The last rule of the outgoing chain counts what is dropped from that set, and the helper reads the count before and after the run.
3. **The launcher and the trace.** The unit's first process runs the staging program under `strace`, following every child, and reads the trace when it ends: hosts by the run's own name answers, files written, and whether the trace covers every process to its end. A pure reader turns trace text into those facts. The unit refuses `io_uring`.
4. **The staging program,** compiled server code from the box's release, using the live runner and sign-in. The desk checks the terminal module's tag and SHA-256 before the unit starts, and answers `twg-pty-missing`; the program loads the sign-in only after that, so a missing module is never a crash. The refresh steps make a copied slot due and compare token hashes in memory. The program writes its step and the device prompt to a file only the service can read, and the report to its output.
5. **The desk** in the box's service: one job at a time, starts only when the service is quiet, closes admission while it runs, counts in `quiet()`, stops a unit it finds at start.
6. **The frames** and the fleet agent's operation, in `ready.ops`: start, ask, cancel. The agent first fetches the box's one-time value, returns it to the server, and sends the signed frame on the same connection. The server's approval signer gains one method for a staging frame, with a tag of its own, that builds the signed bytes itself, as `signActHead` does. The box checks the signature, the value and its expiry before the desk sees the frame. Red cases for each of the three frames: unsigned, altered, replayed, expired.
7. **The report's reader and the verdict,** pure, in `server/src/kit/`. One test case for each unmet requirement of the spec's section 5.5, and one for each `-unmeasured` reason.
8. **The three doors,** and the server's own network check. `twgRecords.ts` stores it as kind `network`, written when a pass is stored and at each Check. `twgArmOf` gains `twg-network-unreachable` and `twg-network-unmeasured`.
9. **The console:** the start form, the code with its countdown, the step, and the report.

### The staging runs (the operator, with the coordinator)

After slice 4 is released and the test box has updated: Place binary, capture and Confirm, then the `full` run, then the `limited` run. The spec's section 6 is the operator's list. A run that fails is read before it is repeated.

### Slice 5: `twg-after-staging` (server, pwa)

1. Record both reports' answers in the slice's note, by shape.
2. Map `AUTH_INVALID` in Check from the recorded answers, or keep the sentence.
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
- **D-10055** (how the box is held). Ruling A4 asks for the drain lease, and for the gap to be named if a job cannot hold it. It cannot: the request is a file only root writes. The service's own admission check holds the box, and the job counts as busy, so a real drain waits for it.
- **D-10056** (vendor code runs at capture). Wave 25's decision 13 says nothing from a package runs on the test box. For this source alone the checked binary runs, in a unit with no network and no credential. Reason: the contract and the skills exist only as its output.
- **D-10057** (the forwarding command). Point 6 puts `bin/twg` in the package PR B captures, while Task 13 has PR C build it. It joins with PR C, whose capture has a new content id. Until then the package carries no script.
- **D-10058** (the cursor). Task 12b tightens it after staging. It is tightened in slice 1. Reason: the grammar is part of the manifest, so changing it later is a new manifest id and would void the pass. Staging needs one real page token from Jira and one from Confluence that fit it, and does not pass without them.

The block's last number, 10059, is returned unused.
