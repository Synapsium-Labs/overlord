# The Atlassian CLI on the test box: checked, packaged and staged before anyone relies on it

**Spec** · 2026-12-23 · Status: Draft · Owner: the kit programme · [Issue #5715](https://github.com/Synapsium-Labs/overlord/issues/5715) under [#5573](https://github.com/Synapsium-Labs/overlord/issues/5573) · [Delivery plan](../plans/2026-12-23-kit-twg-test-box.md) · Builds on: [the twg arm's plan](../plans/2026-12-19-kit-w23-twg-arm.md), [the Kit design](2026-11-27-kit-design.md) §5.1, [what wave 22 measured](../programs/kit/w5a-twg-measure.md)

## In short

Kit wave 23's first pull request put `twg`, Atlassian's own command line tool, behind the credential gateway on the server. It runs nothing yet: no binary is placed, no contract is recorded, no update policy is read, and staging has never run. This spec covers the test box half that supplies those facts.

- **The test box checks the pinned release** over two channels, records what its commands accept, and packs Atlassian's skills as the package `ccrc-twg`. The package reaches the fleet only through the install screen's Confirm.
- **The test box runs staging:** one supervised sign-in with a test-only account on a scratch site, which measures what `twg` does once signed in. The server judges the report. A pass opens the real sign-in, and it counts only for the exact manifest and run rules it measured.
- **Every call is checked again when it runs,** so a row that is Live stops running calls if its conditions stop holding.
- **Nothing here arms anything.** The `kit-gateway-cli` row stays in Shadow. Live stays one act of the operator's.

The work is five slices. Four can land before staging has passed; the fifth needs its measurements. The reader should check section 6 (what the operator must do), section 5.2 (what the test box may reach) and the decisions in section 9.

## 1. What exists today

*Sourced from the code on `main` at `982efed2e7`.*

| Fact the arm needs | Today | Who supplies it here |
|---|---|---|
| The binary on the server | `placeTwgBinary` exists; nothing calls it, because its address is not pinned | Slice 1 |
| The update policy | `twgPolicyOf` decides; nothing fetches the policy, so it reads unmeasured | Slice 1 |
| The recorded contract | `twgContractHolds` decides; nothing records one, and its version is not compared | Slices 1 and 3 |
| The `ccrc-twg` package | The gateway row names it; no package exists | Slice 3 |
| The staging record | `twgStagingPassed` decides; nothing writes one, so sign-in is always refused | Slice 4 |

Three facts about the test box shape the design:
- **A test run has no network, and the rest of the box reaches only named hosts.** The firewall holds one address set per named row, each open to one unit. No row names Atlassian.
- **The service user holds the box's own token.** A vendor binary run as that user could read it.
- **A drain is requested by a file that only root writes** (`agent/src/testbox/drain.ts`). The service can read a request and cannot make one.

This follows Vision rule PD-EXPERIENCE-KIT: service credentials stay on the server. The real sign-in lives in the server's slot only. The scratch sign-in lives on the test box for the length of one staging run. No credential, real or scratch, reaches the fleet box, a session or a package.

## 2. The whole path

```mermaid
flowchart TD
  P["The pin in the repository:<br/>release, addresses, keys, manifest id"] --> B["Server: place the binary"]
  P --> C["Test box: check the release"]
  C --> R["Contract record on the server"]
  C --> K["Package ccrc-twg, waiting"]
  K --> F["Operator presses Confirm:<br/>kit-pull copies it to the fleet store"]
  R --> S["Test box: staging run,<br/>test-only account, scratch site"]
  S --> V{"Server judges the report"}
  V -- "passed" --> O["The real sign-in opens"]
  V -- "failed" --> X["Sign-in stays refused"]
  O --> L["Later: the operator arms Live"]
```
*Figure 1. From the pin to the point where the operator may sign in for real. This spec ends before the last box.*

## 3. The release and its record

### 3.1 What is pinned, and where

One file holds every pin: `shared/twgManifest.ts`. A new release is a pull request that moves the pins and the manifest together.

| Pin | Value | Status |
|---|---|---|
| Release and platform | `1.5.0`, `linux-x64` | Kept: pinned today |
| The binary's SHA-256 | the value in `TWG_RELEASE` | Kept: pinned today |
| Release address | the versioned file's full address, and its origin | To do: slice 1 |
| Checksums, distribution and policy files | their full addresses on the same origin | To do: slice 1 |
| Registry copy | the npm package name and version | To do: slice 1 |
| Registry signing keys | the npm registry's public key ids and keys | To do: slice 1 |
| Manifest id | `twg-manifest-2`, because section 7.3 tightens an input | Changed: slice 1 |

**How the addresses are measured without calling Atlassian.** Wave 22's note shortens them to `…/cli/…`, and nobody guesses the rest. Slice 1 downloads the npm registry's copy of the pinned release to scratch, requires its binary to have the pinned SHA-256, and reads the addresses out of the binary's own text. Nothing is run. The test box then uses them for real in slice 3, and a wrong address refuses there.

### 3.2 The check, on the test box

The install lane gains one source kind, `twg-release`. It carries only the manifest id. No address, version or hash comes from the console. The box uses the pins in its own release and refuses when the ids differ.

The service fetches the files and checks them in this order. Any difference refuses `twg-release-mismatch`, names the step, and packs nothing:
1. The binary's SHA-256 equals the pin.
2. The checksums file lists that same SHA-256 for that file.
3. The registry tarball's SHA-512 equals the one in Atlassian's distribution file and the one the registry states.
4. Both registry signatures over the name, version and integrity verify against the pinned keys.
5. The `bin/twg` inside the tarball, taken out without npm, is byte for byte the binary from step 1.

This catches a changed copy on either channel. It does not catch a compromised publisher, since both channels are Atlassian's.

### 3.3 The contract record

After the check, the box runs the binary in the capture unit (section 5.1), which has no network and no credential. It records:
- **The contract:** for each path in the manifest, the options and the number of positionals that `help describe --detail full` reports.
- **The upgrade refusal's shape:** the exit status, error code and message form `twg` gives when its update policy refuses it. The unit produces it by seeding the policy file `twg` keeps in its own configuration directory, with no extra environment variable. If that does not produce the refusal, the record says `unmeasured` and staging's list carries the question.

The record names the manifest id, the release version and the binary's SHA-256. It travels inside the install's check, as one added field that is present for this source only.

**One writer.** The server module `twgRecords.ts` writes the contract, the staging record and the last policy reading, in one new table of `coord.db`. The box reports, and the server decides what to store. The contract is stored when the check arrives, because it describes the release and not the package, so it does not wait for Confirm.

**Held to the pin.** The contract counts only when its version, its SHA-256 and its manifest id equal the server's own pins. Today the version is only checked to be text.

### 3.4 The binary on the server

`POST /api/kit/twg/binary` asks the account gate with a step-up. It downloads the pinned address and places the file only when the bytes match the pin. It takes no address, follows no redirect to another origin, and answers the binary's state.

The runner remembers that the binary was checked. A placement makes it forget. A check that began before the placement is never kept, whichever finishes first. The binary never travels from the test box and is in no package.

### 3.5 The update policy

Atlassian can stop a pinned release remotely, so the server reads the policy itself.

- **When:** at most once a day, and one hour after a failed read, from the fleet watcher's existing tick. Only while the binary is placed: an installation that never uses `twg` makes no request.
- **A minimum above the pin, as a warning:** the Services row names the minimum, and the operator gets one notice for each new minimum.
- **A minimum above the pin, enforced:** every live call refuses `twg-upgrade-required`, and the row says so.
- **Unread or unreadable:** shown as unmeasured. It refuses no call, and it refuses arming Live, as today.

## 4. The package

### 4.1 What goes in

The capture unit runs `twg skills install --yes` in a scratch home that is removed afterwards. The service then builds the package from the result:

| Part | Rule |
|---|---|
| `skills/twg`, `skills/twg-jira`, `skills/twg-confluence` | Kept: regular files only, links and install records left out |
| `twg-setup` | Removed: it tells an agent to run the vendor's installer |
| `skills/twg/references/CCRC.md` | Added: the allowed operations from the manifest, what is refused, and that `jq` and `node` are expected |
| Each kept `SKILL.md` | Changed: one line after the front matter points to `CCRC.md` |
| The binary | Never in the package |
| `bin/twg`, the forwarding command | Later: PR C builds it and captures again |

The capture is refused if any kept file still names the vendor's installer. The packed tree then goes through wave 25's own check, unchanged, with the same limits as any package.

Until PR C adds the forwarding command, the package holds instructions for a command no session has. It may be installed in the store, and should not be put in a layer.

### 4.2 Its name and version

- **Name: `ccrc-twg@twg-release`.** The install lane names every package `<plugin>@<source>`, and one reader enforces it. The gateway row takes this name instead of an exception being cut into the reader. The source name `twg-release` is reserved, so no repository can install a package under it.
- **Version: a content id,** twelve hex characters, as for every installed package. It is derived from the manifest id, the binary's SHA-256 and the package archive's SHA-256, and the server works it out again before it trusts it. The archive is written with fixed times and order, so capturing the same content twice gives the same version. The Kit page shows `1.5.0` beside it.

### 4.3 How it travels

It is wave 25's path with nothing beside it: start on the Kit page, check on the test box, the confirm screen, the operator's Confirm with a step-up, the release marker, `kit-pull` to the fleet box's store. Decline and expiry drop it. No vendor installer runs anywhere, and no home is written.

## 5. Staging

### 5.1 Where it runs

On the test box, never on the fleet box and never in a production slot. The vendor binary runs as a user of its own, in two fixed units:

| | Capture unit | Staging unit |
|---|---|---|
| Used for | Section 3.3 and 4.1 | The signed-in run |
| User | `ccrc-tb-twg`, which owns nothing else | the same |
| Network | None | Only the hosts in section 5.2 |
| Credential | None | The scratch sign-in, in memory-backed `/run` |
| Longest run | 5 minutes | 30 minutes |

Neither unit can read the service's token, another run's files or another user's processes. The staging program is the server's own compiled code from the box's release. It uses the live runner's `twgEnvOf`, `twgArgvOf` and sign-in, so what staging measures is what the server runs.

**Which binary runs.** A capture that passes section 3.2 leaves its checked binary in a directory of its own on the box, outside the install that expires, until a capture for a newer manifest id replaces it. Both units check its SHA-256 against the pin before every run. Staging is refused until that binary is there and the server holds a contract that counts.

**The box is held.** Staging starts only when nothing else runs on the box. While it runs, the service admits no waiting run, and it counts as busy, so an update's drain waits for it. This uses the service's own admission check, because the drain lease can only be requested by root. The 30 minute limit is inside the drain's one hour.

**The scratch sign-in is removed on every way out.** It lives in the unit's runtime directory, which the system manager deletes when the unit stops: after success, a refusal, a timeout, a cancel or a crash. The unit is bound to the service, so it stops when the service does. A service that starts and finds the unit running stops it before admitting anything. A reboot clears `/run`.

### 5.2 What it may reach

The firewall gains these openings, and no others:

| Host | Open to | For |
|---|---|---|
| The release origin, `teamwork-graph.atlassian.com` as wave 22 saw it | The service; the staging unit | The release files; the policy read `twg` makes |
| `auth.atlassian.com` | The staging unit | The device sign-in |
| `api.atlassian.com` | The staging unit | Jira and Confluence calls (judgement: to be confirmed by the run) |
| The scratch site's own host | The staging unit, only while it runs | Calls that go to the site directly |

The site's host is accepted only as `<name>.atlassian.net`. A root helper checks it again, opens it before the run and closes it after. The telemetry host `as.atlassian.com` is deliberately not opened. A connection to any host outside the table is blocked and reported by name.

### 5.3 What it measures

The run does this in order, with nothing for the operator to do after approving the code:

| Step | What it settles (wave 22 §4) |
|---|---|
| `auth refresh` before any sign-in | The answer of a slot nobody signed in to (Check's word) |
| `twg login` with the seven variables | Completion, with no `TERM`; whether a process outlives the sign-in; consent; scopes and the number of sites (1, 6) |
| List the slot | File names, modes and JSON key names, never values (2) |
| Each of the manifest's eleven reads, then its three writes, on the test content | Output size and shape; real page tokens against the cursor's grammar (4) |
| A missing object and a forbidden one | Codes and statuses (4) |
| One read under a system call trace | Every host contacted, telemetry, files written outside the slot (5) |
| `auth refresh` signed in, on a copied slot, and again | Whether the token rotates, and whether the server needs a timer (3) |
| `skills refresh` in a scratch copy | What it adds (7) |
| `logout`, then a read and `auth refresh` on both slots | Whether sign-out revokes, and the answer of an ended sign-in (3) |

A second run, `limited`, repeats the sign-in, one read and one write after the operator has limited the scratch organisation to read. It records how a refused write answers (8). It does not decide the verdict.

### 5.4 The doors, and how the report arrives

All of them ask the account gate, refuse while sign-in is off, and take no box token. The box holds no credential for the server, so it never calls these doors. The server asks the box through the fleet agent, with one new agent operation and its frames, until the run ends.

| Door | Does |
|---|---|
| `POST /api/kit/twg/staging` | Step-up. Takes the site, a Jira project key, a Confluence space id, the key of the work item the account may not see, and which run. Starts the job and answers the device address and code, once |
| `GET /api/kit/twg/staging` | The step the run is in, and the last report. Never the address or the code |
| `POST /api/kit/twg/staging/cancel` | Stops the job, which removes the scratch sign-in |

The code passes through the fleet agent on its way to the console. It is a one-use code for the test-only account, it is held in memory only, and no log line, feed row or notice carries it. No sign-in or Atlassian call happens on the fleet box.

**The report holds shapes only:** words from a fixed list, counts, exit statuses, file modes, and key and host names inside a fixed grammar. The site is written `<site>` and a profile name `<profile>`. The job refuses to send, and the server refuses to store, a report that contains any of the four values it was given.

### 5.5 How a pass binds

The server decides the verdict from the measured facts. The box never sends one. A report is accepted only when it answers the job this server started, and its manifest id and binary SHA-256 equal the server's current pins.

The record also holds a **run digest**: a hash of the environment names and argument lists that the live code builds for every operation. The box works it out from its own code and the server from its own. So a pass stops counting when the manifest changes, or when the code changes how `twg` is run, and staging must run again.

**A pass requires all of these.** Anything else is `failed`, with each reason named:
- The sign-in completed with the seven variables, for exactly one site.
- Every read and write answered in the shape the server's projection accepts.
- Every file was written inside the slot, and none is readable by another user.
- No host outside section 5.2 was contacted or tried.
- The refresh works with no terminal and needs no server timer. If it needs one, the reason is `refresh-timer`, and `twg-refresh-timer-1` comes first.
- The run ended with the sign-in removed.

**The server's own network is checked once more.** When a pass is stored, and again at each Check, the server opens a TLS connection to each fixed host the report names and sends nothing. A failure is one more cause that refuses Live, naming the host.

## 6. What the operator must do

Nothing below happens on the fleet box, and none of it uses the operator's own Atlassian account except act 7.

1. **Create a scratch Atlassian Cloud site** on a free plan with no real data, holding one Jira project with at least one work item, and one Confluence space with at least one page that has a child page and a comment.
2. **Create a test-only Atlassian account,** used for nothing else, a member of that site only, and never invited to a real site.
3. **Give that account ordinary access** to that project and space: read, create a work item, comment and move a work item. Not administration.
4. **Create one Jira work item that account may not see,** for example in a second project it is not a member of. The run reads it once to measure a refusal.
5. **Approve the test box's new network openings** in section 5.2, before slice 3 merges for the release origin and before slice 4 merges for the rest. They arrive with an ordinary release.
6. **For each staging run,** on the Kit page: press Start with a step-up, enter the site, project key, space id and the hidden item's key, and approve the code in a browser signed in as the test-only account. There are two runs, `full` and `limited`.
7. **As the scratch organisation's administrator, between the two runs:** limit its `twg` permissions to read. Separately, as the real organisation's administrator, read whether the setting that allows session transcript uploads is on. The command stays refused either way.
8. **After the last run:** check in the test account's connected apps that the grant is gone, then keep or delete the site.

Two ordinary taps are also the operator's, whenever they suit: **Place binary** on the Services row, and **Confirm** for the `ccrc-twg` package. Signing in with the real account and arming Live come later, and are not part of this spec.

## 7. What the first pull request left open

Every item of its Task 12b, and the slice that closes it.

| Item | Slice | Section |
|---|---|---|
| The daily policy read, the notice, the minimum on the row and the per-call refusal | 1 | 3.5 |
| Each live call refuses `twg-sessions-here` and `twg-staging-unpassed` | 1 | 7.1 |
| The runner forgets its binary check after a placement, with the case that goes red | 1 | 3.4 |
| The contract's version held to the pin (m4) | 1 | 3.3 |
| The cursor refuses a leading scheme | 1 | 7.3 |
| Sign-out and runs in flight | 2 | 7.2 |
| A sign-in that ends by itself has its group probed, and the `GONE_MS` comment | 2 | 7.2 |
| The sign-in's `twg-usage`, which it can never answer (m2) | 2 | 7.2 |
| Check's unmeasured word | 4 measures, 5 closes | 7.4 |
| `Upgrade required` matched by its own shape (m1) | 3 measures, 5 closes | 7.4 |

### 7.1 Each call is checked when it runs

Today Live is judged once, when the row is set. From slice 1 the gateway's decider also reads three facts at every call, after the launch, kit and role checks:

| Fact now | Answer |
|---|---|
| Sessions run on the server's own host | `twg-sessions-here` |
| No passed staging record for the current manifest id and run digest | `twg-staging-unpassed` |
| The policy refuses the pin | `twg-upgrade-required` |
| The host or the policy is unmeasured | No refusal |

In Shadow the same words are recorded as what Live would have answered. The checks are in the decider and the wiring only supplies facts, so there is one refusal set.

### 7.2 Signing out

1. New calls are refused `twg-busy` and any sign-in under way is stopped.
2. Calls in flight get up to 25 seconds, the longest a call may take. Then they are stopped, whole process group included.
3. `logout` runs. A busy runner no longer causes it to be skipped.
4. The slot's files are removed.

If a process still will not end, sign-out answers `twg-busy` and removes nothing, so it can be pressed again.

A sign-in counts as gone only when its whole process group is gone. One that ended by itself is probed, and stopped if anything is left. The comment on `GONE_MS` then says what the code does. `twg-usage` leaves the sign-in's answers, because a terminal has one stream and the word is read from the other: such a failure answers `twg-unreadable`.

### 7.3 The cursor

A page token that begins with `https:`, `http:` or `file:` is refused, in any letter case. The first plan put this after staging. It moves before, because a tighter input is a new manifest id, and changing it afterwards would throw the pass away. Staging checks that real tokens still fit.

### 7.4 After staging

- **Check** says "expired" and "signed out" apart if the two answers differ in staging. If they do not, it keeps today's sentence, and the measurement is written down.
- **The upgrade refusal** is recognised by the measured code and form, never by its words appearing somewhere in an answer. If neither the capture nor staging could produce it, the matcher accepts only the error object's own message field.

Neither changes the manifest or the run digest, so neither throws the pass away.

## 8. Shadow, Live and older versions

**What works once merged,** whatever the row says: placing the binary, reading the policy, installing the package, staging. None of these runs a session's call.

**What stays Shadow:** every call a session makes. `kit-gateway-cli` is not set by any slice. After slice 5 lands and staging has passed, the coordinator raises one switch item. Its text lists the operator's real sign-in first.

`FLEET_PROTO` does not change. Every new field is optional and has one reader.

| Part that is older | What happens |
|---|---|
| Test box, no `twg-release` source | It closes the frame; the install answers `box-unsupported` |
| Test box, no staging frames | Staging answers `box-unsupported`, and nothing is started |
| Test box, other manifest id | `twg-release-mismatch`, before anything is fetched or run |
| Test box, other run rules | The report is refused: its run digest differs |
| Fleet agent, no staging operation | Staging answers `fleet-not-ready` |
| Server older than the box | It never sends the new source or frames |
| Console older than the server | It draws the row without the new parts |
| Server rolled back after a pass | The older build does not read the table, and refuses sign-in as today |

## 9. Decisions

Status "Proposed" means approved with this pull request.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| 1 | Who the vendor binary runs as on the box | The service's user; its own user | Its own (D-10054): the service's user can read the box's token | Proposed |
| 2 | How the box is held | The drain lease; the service's own admission | Its own admission (D-10055): only root can request a lease | Proposed |
| 3 | Running vendor code for a package | Never, as wave 25 ruled; only for this source | Only for `twg-release`, after the check, with no network (D-10056) | Proposed |
| 4 | The package's version | `1.5.0` and a counter; a content id | A content id (D-10052): the store and the pull take nothing else, and a counter needs an owner | Proposed |
| 5 | The package's name | An exception in the reader; the lane's own form | `ccrc-twg@twg-release` (D-10053): one rule, no exception | Proposed |
| 6 | The forwarding command | In this package now; with PR C | With PR C (D-10057), which builds it | Proposed |
| 7 | When the cursor is tightened | After staging; before | Before (D-10058): afterwards it would void the pass | Proposed |
| 8 | What a pass binds to | The manifest id; the id and a run digest | Both: staging must have measured what the server runs | Proposed |
| 9 | Who decides the verdict | The box; the server | The server, from facts | Proposed |
| 10 | The scratch site's host | Always open; open during the run | During the run only | Proposed |

## 10. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: kit-twg

capability: kit-twg
title: Atlassian through its own CLI
id prefix: KTWG
workspaces: agent, server, shared, pwa, deploy
purpose: Let sessions use Jira and Confluence through a pinned Atlassian CLI that only the server signs in to, after the test box has checked the release and a staging run has passed.
out of scope:
 - Arming the gateway row, the forwarding command on the fleet box, and files in or out of a call.
manual: none - The Kit page carries the steps in its own words, and the manual's Kit section is updated by the slice that ships each one.
```

## 11. Acceptance examples

Each slice's tests pull request turns its rows into tests that fail first, then its implementation makes them pass.

| Scenario | Given | When | Then |
|---|---|---|---|
| TBD-binary-place | The pinned address serves other bytes, redirects to another origin, or serves the pinned bytes | The operator places the binary with a step-up | Only the pinned bytes are placed; otherwise nothing is, and the reason is named |
| TBD-binary-forget | A binary check is under way | A placement finishes before that check does | The next run checks the file again, and the older answer is never used |
| TBD-policy-daily | A placed binary, then none | A day of watcher ticks passes | One read is made, one notice is raised per new minimum, and with no binary nothing is read |
| TBD-policy-refuses | A Live row | The policy enforces a minimum above the pin, then becomes unreadable | Each call refuses `twg-upgrade-required`, then no call is refused for it |
| TBD-call-host | A Live row | Sessions come to run on the server's host, then the host is unmeasured | The call refuses `twg-sessions-here`, then no call is refused for it |
| TBD-call-staging | A Live row and a pass for another manifest id or run digest | A session calls | It refuses `twg-staging-unpassed` and nothing runs |
| TBD-contract-version | A contract for another version, SHA-256 or manifest id | The arm is asked | The contract does not count |
| TBD-cursor-scheme | A page token beginning `https:`, `HTTP:` or `file:` | A session calls | It refuses `twg-input-refused`; a measured token form still passes |
| TBD-signout-inflight | A call in flight | The operator signs out | New calls refuse `twg-busy`, the call finishes or is stopped, `logout` runs, then the files are removed |
| TBD-signout-stuck | A process that will not end | The operator signs out | It answers `twg-busy` and removes no file |
| TBD-login-group | A sign-in whose leader exited and left a child | The operator signs out | The child is stopped before `logout` runs |
| TBD-login-word | A sign-in that fails with a usage error | The console reads its state | It reads `twg-unreadable`, never `twg-usage` |
| TBD-capture-check | Release files where one of the five checks fails, each in turn | The box checks the release | It refuses `twg-release-mismatch`, names the check, and runs and packs nothing |
| TBD-capture-record | A release that passes | The check reaches the server | The contract is stored under the manifest id, with or without a Confirm |
| TBD-capture-package | A release that passes | The package is built | It holds the three skills and `CCRC.md`, and no binary, no `twg-setup`, no link and no installer text |
| TBD-capture-confirm | A checked package | The operator confirms, declines or lets it expire | Only a Confirm places it, by `kit-pull`; capturing the same content again gives the same version |
| TBD-capture-isolated | The capture unit as installed | Its rules are read | It runs as its own user with no network, and cannot read the service's token |
| TBD-capture-name | A repository whose source name is `twg-release` | An install of it is started | It is refused |
| TBD-capture-older | A test box without the source | A capture is started | It answers `box-unsupported`, and nothing is stored |
| TBD-staging-start | No step-up, sign-in off, a bad site name, or no contract record | Staging is started | It is refused and the box is not asked |
| TBD-staging-code | A started run | The console reads the start answer, then the state | The address and code are in the first only, and in no log, feed row or notice |
| TBD-staging-held | A run waiting on the box | Staging runs | Nothing is admitted until it ends, and a drain waits for it |
| TBD-staging-removed | A run that ends by success, refusal, timeout, cancel, a killed job or a service restart | The unit has stopped | No slot is left, and the site's host is closed again |
| TBD-staging-report | A report holding any of the four values the operator entered, or an unlisted word | It reaches the server | It is refused and nothing is stored |
| TBD-staging-bound | A report for another job, manifest id, binary or run digest | It reaches the server | It is refused, and the standing record is unchanged |
| TBD-staging-verdict | A full report with one requirement of section 5.5 unmet, each in turn | The server judges it | It is `failed` with that reason; with all met it is `passed`, and the sign-in door opens |
| TBD-staging-egress | A connection to an unlisted host | The run ends | It was blocked, the host is named, and the verdict is `failed` |
| TBD-staging-server | A pass whose hosts the server cannot reach | Live is asked for | It is refused, naming the host |
| TBD-staging-older | A test box or fleet agent without staging | Staging is started | It answers `box-unsupported` or `fleet-not-ready`, and nothing is started |
| TBD-check-word | The two answers staging recorded | The operator presses Check | Expired and signed out are told apart when the answers differ, and the unmeasured sentence stays when they do not |
| TBD-upgrade-shape | An answer that repeats a caller's words "Upgrade required", and the measured refusal | Each comes back from a run | Only the measured refusal reads as `twg-upgrade-required` |

## 12. Testing and proof

- Every guard ships with a test that goes red when the guard is removed, measured before and after.
- Tests use fixture homes, a stand-in `twg`, recorded release files, and the installer's stand-in system commands for the units, the firewall and the users. No test contacts Atlassian, and none runs the real binary.
- The real binary runs only on the test box, in the two units. The real evidence is the stored contract record and the two staging reports.
- **What no test proves:** that the hosts in section 5.2 are enough. The first run shows it. A blocked host ends that run as `failed`, names the host, and needs a small change and one more approval by the operator.

## Where things stand

### Agreed

- Staging runs on the test box, never the fleet box, with four conditions (calls 3337 and ruling A4).
- No real sign-in before staging passes for the current manifest (ruling A2). Each call checks it again (call 7263).
- The device sign-in only, never an API token (call 3335).

### Waiting on you

- The decisions in section 9.
- The operator's acts in section 6. Acts 1 to 3 and 6 to 8 were raised as one item on 2026-12-19. **New since then:** act 4, act 5, the write access in act 3 and the content in act 1.

### Later

- PR C: the forwarding command, the launch path on the fleet box, and the read-deny rule for the server's slot.
- The operator's real sign-in and the switch item, after slice 5.
- `twg-refresh-timer-1`, only if staging finds that a refresh needs a timer.
