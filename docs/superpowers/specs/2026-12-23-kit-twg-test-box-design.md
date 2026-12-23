# The Atlassian CLI on the test box: checked, packaged and staged before anyone relies on it

**Spec** · 2026-12-23 · Status: Draft · Owner: the kit programme · [Issue #5715](https://github.com/Synapsium-Labs/overlord/issues/5715) under [#5573](https://github.com/Synapsium-Labs/overlord/issues/5573) · [Delivery plan](../plans/2026-12-23-kit-twg-test-box.md) · Builds on: [the twg arm's plan](../plans/2026-12-19-kit-w23-twg-arm.md), [the Kit design](2026-11-27-kit-design.md) §5.1, [what wave 22 measured](../programs/kit/w5a-twg-measure.md)

## In short

Kit wave 23's first pull request put `twg`, Atlassian's own command line tool, behind the credential gateway on the server. It runs nothing yet: no binary is placed, no contract is recorded, no update policy is read, and staging has never run. This spec covers the test box half that supplies those facts.

- **The test box checks the pinned release** over two channels, records what its commands accept, and packs Atlassian's skills as the package `ccrc-twg`. The package reaches the fleet only through the install screen's Confirm.
- **The test box runs staging:** one supervised sign-in with a test-only account on a scratch site, which measures what `twg` does once signed in. The server judges the report. A pass opens the real sign-in, and it counts only for the exact manifest and run rules it measured.
- **Every call is checked again when it runs,** so a row that is Live stops running calls if its conditions stop holding.
- **Nothing here arms anything.** The `kit-gateway-cli` row stays in Shadow. Live stays one act of the operator's.

The work is six slices, numbered 1, 2, 3, 3b, 4 and 5. All but the last can land before staging has passed; slice 5 needs its measurements. The reader should check section 6 (what the operator must do), section 5.2 (what the test box may reach) and the decisions in section 9.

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

**One writer.** The server module `twgRecords.ts` writes the contract, the staging record, the last policy reading and the last network check (section 5.5), in one new table of `coord.db`. The box reports, and the server decides what to store. The contract is stored when the check arrives, because it describes the release and not the package, so it does not wait for Confirm.

**Held to the pin.** The contract counts only when its version, its SHA-256 and its manifest id equal the server's own pins. Today the version is only checked to be text.

### 3.4 The binary on the server

`POST /api/kit/twg/binary` asks the account gate with a step-up. It downloads the pinned address and places the file only when the bytes match the pin. It takes no address, follows no redirect to another origin, and answers the binary's state.

The door does not ask where sessions run. The binary is public and holds no secret, so it may be placed on any server; only sign-in and Live refuse `twg-sessions-here`. The first plan's Points 4 and 7 say this, and they govern over the row of its older-versions table that lists the binary too.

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

It is wave 25's path with nothing beside it: start on the Kit page, check on the test box, the confirm screen, the operator's Confirm, the release marker, `kit-pull` to the fleet box's store. Confirm asks for a step-up only when the install widens something: the operator ticks trust for the source, or a layer or a programme's flow already names the package. A first install with none of these asks for the ordinary sign-in only. Decline and expiry drop it. No vendor installer runs anywhere, and no home is written.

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

**The terminal module.** The sign-in runs in a terminal made by `node-pty`, a compiled module. The box installs its release without running install scripts, so today that module is not built there and the sign-in code cannot even load. Slice 3 builds it: the box's existing install unit, which already builds it for test runs as an unprivileged user, installs the release's own `server` package from its lockfile. Root then places the one compiled file beside the release, owned by root, and never runs it. The sign-in stays the server's one module, with no copy. If the file is missing, or was built for another release, staging refuses `twg-pty-missing` before the unit starts.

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

The site's host is accepted only as `<name>.atlassian.net`. A root helper checks it again, looks up every host in the table afresh, opens the site's host before the run and closes it after. The telemetry host `as.atlassian.com` is deliberately not opened. A connection to any host outside the table is blocked, counted and named, as section 5.3 describes.

### 5.3 What it measures

The run does this in order, with nothing for the operator to do after approving the code:

| Step | What it settles (wave 22 §4) |
|---|---|
| `auth refresh` before any sign-in | The answer of a slot nobody signed in to (Check's word) |
| `twg login` with the seven variables | Completion, with no `TERM`; whether a process outlives the sign-in; consent; scopes and the number of sites (1, 6) |
| List the slot | File names, modes and JSON key names, never values (2) |
| Each of the manifest's eleven reads, then its three writes, on the test content. Paged reads ask for one result, then follow the page token | Output size and shape; real page tokens against the cursor's grammar (4) |
| A missing object and a forbidden one | Codes and statuses (4) |
| On a copy of the slot, made due: one read. Made due again: `auth refresh` | Whether a command renews the token by itself, whether `auth refresh` does, and so whether the server needs a timer (3) |
| `auth refresh` on the first slot | Whether a slot still works after its copy was renewed (3) |
| `skills refresh` in a scratch copy | What it adds (7) |
| `logout` on the copy, then a read and `auth refresh` on both slots | Whether sign-out revokes, and the answer of an ended sign-in (3) |

**The whole run is traced** (5). The unit's first process is a small launcher. It starts the staging program under `strace`, which the box already has, and reads the trace once the program has ended. So sign-in, writes, refreshes and sign-out are covered, not one read.
- **What is recorded:** files opened for writing, created, renamed or removed; connections; questions to the system's name resolver and their answers; and processes started. File contents are never recorded. The unit refuses `io_uring`, whose work a trace cannot see.
- **How a host gets its name:** each connection's address is matched to the resolver's answers in the same run. An address that no answer gave counts as an unnamed host.
- **A second witness:** the firewall counts every packet it drops from this unit. A slice 4 task adds that counting rule at the end of the outgoing chain. The root helper reads the count before and after the run, and the service adds the difference to the report.
- **Afterwards:** the trace stays in the unit's runtime directory and is deleted with it. Only host names and counts enter the report.

**How a refresh is measured.** `auth refresh` renews a token only when it is due, so a plain success proves nothing minutes after a sign-in. The program makes it due: on the copy, it sets the stored expiry to the past. It then compares a hash of the token before and after, inside the unit, and reports `changed`, `unchanged` or `unmeasured`. If the slot's files hold no expiry the program recognises, or the token does not change, the refresh is `unmeasured`, and the report's list of key names shows what to adjust.

A second run, `limited`, repeats the sign-in, one read and one write after the operator has limited the scratch organisation to read. It records how a refused write answers (8). It does not decide the verdict.

### 5.4 The doors, and how the report arrives

All of them ask the account gate, refuse while sign-in is off, and take no box token. The box holds no credential for the server, so it never calls these doors. The server asks the box through the fleet agent, with one new agent operation and its frames, until the run ends.

| Door | Does |
|---|---|
| `POST /api/kit/twg/staging` | Step-up. Takes the site, a Jira project key, a Confluence space id, the key of the work item the account may not see, and which run. Starts the job and answers the device address and code, once |
| `GET /api/kit/twg/staging` | The step the run is in, and the last report. Never the address or the code |
| `POST /api/kit/twg/staging/cancel` | Stops the job, which removes the scratch sign-in |

The code passes through the fleet agent on its way to the console. It is a one-use code for the test-only account, it is held in memory only, and no log line, feed row or notice carries it. No sign-in or Atlassian call happens on the fleet box.

**Only the server can start, read or cancel a run.** The box's token is not enough, because any fleet session can read it: the fleet agent and the sessions run as one system user, so nothing can belong to the agent alone. So the server signs each of the three frames, and the agent only relays them.
- **What is signed:** the whole frame, a one-time value the box gives on that connection, and the moment that value expires, 30 seconds later by the box's own clock. The agent fetches the value first, then sends the signed frame on the same connection.
- **What the box refuses:** an unsigned, altered, replayed or expired frame, as `twg-frame-refused`, before it does anything.
- **The private key** is the server's existing approval signing key, in the server's state directory with mode 0600. The server is its one writer (`server/src/coord/approvalsign.ts`) and it never leaves the server box. A staging frame gets a tag of its own, as an act journal head has, so its signature can never pass for an approval.
- **The public key** is placed on the box by the test box admin lane, in a file only root can write. The server adds it to Connect and to each release apply; a request that names one is refused. An act without the key leaves the placed one as it is. An older fleet box is never sent the new field, so it still applies releases.
- **If the server's key changes,** the box answers `twg-box-key-mismatch` to all three frames until Connect or a release apply places the new public key. A box that never got one answers `twg-box-key-missing`. The Kit page names the cure for both.
- **One box for everything:** where sessions run on the server's own host, they could read the private key too. There the start door refuses `twg-sessions-here`.

**Accepted residual.** The test box access key, which gives root on the box, is also a file of the fleet's system user. The connect design accepts that because the box holds no secrets, and staging changes this for a short time. A session that used that key on purpose could read the scratch sign-in. The bounds: a test-only account, an empty site, up to 30 minutes, and the grant removed afterwards.

**The report holds shapes only:** words from a fixed list, counts, exit statuses, file modes, and key and host names inside a fixed grammar. The site is written `<site>` and a profile name `<profile>`. The job refuses to send, and the server refuses to store, a report that contains any of the four values it was given.

### 5.5 How a pass binds

The server decides the verdict from the measured facts. The box never sends one. A report is accepted only when it answers the job this server started, and its manifest id and binary SHA-256 equal the server's current pins.

The record also holds a **run digest**: a hash of the full command the live code builds for one fixed example of every operation and server act. It covers the system's `env` program with its `-i` and `-C`, each of the seven variables with its value, and every argument. The slot, the call directory and the binary are given as fixed placeholder paths, so the box and the server get the same digest from the same code. A pass stops counting when the manifest changes, or when the code changes how `twg` is run, such as turning telemetry back on or dropping `-i`. Staging must then run again.

**A pass requires all of these.** Anything else is `failed`, with each reason named:
- The sign-in completed with the seven variables, for exactly one site.
- Every read and write answered in the shape the server's projection accepts.
- At least one real page token was seen from Jira and one from Confluence, and every token seen fits the cursor's grammar. A paged read that gave none is listed as unmeasured.
- Every file was written inside the slot, and none is readable by another user.
- No host outside section 5.2 was contacted or tried, and the firewall dropped nothing from the unit.
- The token changed at the refresh with no terminal, and an ordinary command renews it by itself. If only `auth refresh` renews it, the reason is `refresh-timer`, and `twg-refresh-timer-1` comes first.
- The run ended with the sign-in removed.

**What was not measured never passes.** The reason is `trace-unmeasured` when the trace did not start, ended before the program did or cannot be read; `drops-unmeasured` when the firewall's count is missing; `refresh-unmeasured` when no refresh was shown; and `cursor-unmeasured` when Jira or Confluence gave no page token.

**The server's own network is checked once more.** When a pass is stored, and again at each Check, the server opens a TLS connection to each fixed host the report names and sends nothing. `twgRecords.ts` stores the result as a record of its own kind, `network`: each host, whether it answered, and when. The latest record stands across a restart. It gives Live two more causes: `twg-network-unreachable`, naming the host, and `twg-network-unmeasured` when there is no record for the current pass. Both refuse arming Live, and neither refuses a call.

## 6. What the operator must do

Nothing below happens on the fleet box, and none of it touches a real organisation or site.

1. **Create a scratch Atlassian Cloud site** on a free plan with no real data, holding one Jira project with at least two work items, and one Confluence space with at least one page that has a child page and a comment. With fewer, a list has no second page, and the run cannot see a real page token.
2. **Create a test-only Atlassian account,** used for nothing else, a member of that site only, and never invited to a real site.
3. **Give that account ordinary access** to that project and space: read, create a work item, comment and move a work item. Not administration.
4. **Create one Jira work item that account may not see,** for example in a second project it is not a member of. The run reads it once to measure a refusal.
5. **Approve the test box's new network openings** in section 5.2, before slice 3 merges for the release origin and before slice 4 merges for the rest. They arrive with an ordinary release.
6. **For each staging run,** on the Kit page: press Start with a step-up, enter the site, project key, space id and the hidden item's key, and approve the code in a browser signed in as the test-only account. There are two runs, `full` and `limited`.
7. **As the scratch organisation's administrator, between the two runs:** limit its `twg` permissions to read.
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

A page token that begins with `https:`, `http:` or `file:` is refused, in any letter case. The first plan put this after staging. It moves before, because a tighter input is a new manifest id, and changing it afterwards would throw the pass away. Staging checks that real tokens from both Jira and Confluence still fit, and does not pass without one of each.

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
| Test box, no public key or an old one | Staging answers `twg-box-key-missing` or `twg-box-key-mismatch`, and nothing is started |
| Fleet box, admin lane without the key field | The server leaves the field out; releases still apply, and staging answers `twg-box-key-missing` |
| Fleet agent, does not know the `twg-release` source | It refuses the request as malformed. The server reads that as `fleet-not-ready`, not as "could not be reached" |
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
| 4 | The package's version | `1.5.0` and a counter; a content id | A content id (D-10052): `kit-pull` and the server's check of what was placed take nothing else, though the store itself takes any concrete version. A counter would also need an owner | Proposed |
| 5 | The package's name | An exception in the reader; the lane's own form | `ccrc-twg@twg-release` (D-10053): one rule, no exception | Proposed |
| 6 | The forwarding command | In this package now; with PR C | With PR C (D-10057), which builds it | Proposed |
| 7 | When the cursor is tightened | After staging; before | Before (D-10058): afterwards it would void the pass | Proposed |
| 8 | What a pass binds to | The manifest id; the id and a run digest | Both: staging must have measured what the server runs | Proposed |
| 9 | Who decides the verdict | The box; the server | The server, from facts | Proposed |
| 10 | The scratch site's host | Always open; open during the run | During the run only | Proposed |
| 11 | The terminal module on the box | Another way to run the sign-in; build the pinned module there | Build it (section 5.1): staging then runs the server's own sign-in, not a copy | Proposed |
| 12 | How the run's hosts and files are known | A trace of one read; a trace of the whole run and the firewall's count | The whole run and the count: a sign-in or a write may call other hosts than a read | Proposed |
| 13 | Who may drive a run on the box | A second token file for the agent; frames the server signs | Signed frames, with the server's existing key: sessions can read every file the agent can | Ruled by the coordinator (call 7319) |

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
| TBD-run-digest | The live run rules, then the same rules with one variable's value changed, and with `-i` dropped | The run digest is worked out for each | Each change gives another digest, and a pass held under the first no longer counts |
| TBD-contract-version | A contract for another version, SHA-256 or manifest id | The arm is asked | The contract does not count |
| TBD-cursor-scheme | A page token beginning `https:`, `HTTP:` or `file:` | A session calls | It refuses `twg-input-refused`; a measured token form still passes |
| TBD-signout-inflight | A call in flight | The operator signs out | New calls refuse `twg-busy`, the call finishes or is stopped, `logout` runs, then the files are removed |
| TBD-signout-stuck | A process that will not end | The operator signs out | It answers `twg-busy` and removes no file |
| TBD-login-group | A sign-in whose leader exited and left a child | The operator signs out | The child is stopped before `logout` runs |
| TBD-capture-check | Release files where one of the five checks fails, each in turn | The box checks the release | It refuses `twg-release-mismatch`, names the check, and runs and packs nothing |
| TBD-capture-record | A release that passes | The check reaches the server | The contract is stored under the manifest id, with or without a Confirm |
| TBD-capture-package | A release that passes | The package is built | It holds the three skills and `CCRC.md`, and no binary, no `twg-setup`, no link and no installer text |
| TBD-capture-confirm | A checked package | The operator confirms, declines or lets it expire | Only a Confirm places it, by `kit-pull`; capturing the same content again gives the same version |
| TBD-capture-isolated | The capture unit as installed | Its rules are read | It runs as its own user with no network, and cannot read the service's token |
| TBD-capture-name | A repository whose source name is `twg-release` | An install of it is started | It is refused |
| TBD-capture-older | A test box without the source, then a fleet agent without it | A capture is started | It answers `box-unsupported`, then `fleet-not-ready`, and nothing is stored |
| TBD-pty-build | A release placed on the box | The box prepares it for staging | The terminal module is built from that release's lockfile by the unprivileged install user, and placed as root's |
| TBD-staging-pty | A box whose terminal module is missing or built for another release | Staging is started | It is refused `twg-pty-missing`, and no unit starts |
| TBD-boxkey-place | A box with no public key, then one holding an old key | Connect or a release apply carries the server's key | The key is placed in a file only root can write, and replaces the old one |
| TBD-boxkey-keep | A box holding a key | An act without the key field runs, or a request names a key itself | The placed key is unchanged, and the request is refused |
| TBD-boxkey-older | A fleet box whose admin lane does not know the field | A release is applied | It applies, and the field was not sent |
| TBD-staging-frames | For each of start, ask and cancel: a frame that is unsigned, altered, replayed or expired | It reaches the box with a valid box token | It is refused `twg-frame-refused`, and nothing is started, told or stopped |
| TBD-staging-rotation | A box holding another public key than the server's, then none | Staging is started | It answers `twg-box-key-mismatch`, then `twg-box-key-missing`, and works once the key is placed |
| TBD-staging-start | No step-up, sign-in off, sessions on the server's own host, a bad site name, or no contract record | Staging is started | It is refused and the box is not asked |
| TBD-staging-code | A started run | The console reads the start answer, then the state | The address and code are in the first only, and in no log, feed row or notice |
| TBD-staging-held | A run waiting on the box | Staging runs | Nothing is admitted until it ends, and a drain waits for it |
| TBD-staging-removed | A run that ends by success, refusal, timeout, cancel, a killed job or a service restart | The unit has stopped | No slot is left, and the site's host is closed again |
| TBD-staging-report | A report holding any of the four values the operator entered, or an unlisted word | It reaches the server | It is refused and nothing is stored |
| TBD-staging-bound | A report for another job, manifest id, binary or run digest | It reaches the server | It is refused, and the standing record is unchanged |
| TBD-staging-verdict | A full report with one requirement of section 5.5 unmet, each in turn | The server judges it | It is `failed` with that reason; with all met it is `passed`, and the sign-in door opens |
| TBD-staging-egress | A connection to an unlisted host at sign-in, in a write and at sign-out, each in turn | The run ends | It was blocked, the host is named, and the verdict is `failed` |
| TBD-staging-trace | A trace that never started, that ends early or that cannot be read, or a missing drop count, each in turn | The server judges the report | It is `failed` with `trace-unmeasured` or `drops-unmeasured`, never `passed` |
| TBD-staging-refresh | An `auth refresh` that succeeds and leaves the token unchanged, or a slot with no known expiry | The server judges the report | It is `failed` with `refresh-unmeasured`, never `passed` |
| TBD-staging-cursor | A run in which Jira gave no page token | The server judges the report | It is `failed` with `cursor-unmeasured`, and the reads that gave none are listed |
| TBD-staging-server | A pass whose hosts the server cannot reach, then a pass with no network record | Live is asked for | It is refused `twg-network-unreachable`, naming the host, then `twg-network-unmeasured` |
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
- The operator's acts in section 6. Acts 1 to 3 and 6 to 8 were raised as one item on 2026-12-19. **New since then:** act 4, act 5, the write access in act 3 and the content in act 1, which now asks for two work items. **Dropped:** reading a setting of the real organisation.

### Known open points

- **Rolling the server back after a capture.** An older build cannot read an install row of the new source, so its whole install list reads `store-unreadable` until twenty newer installs push that row out. If slice 3 also adds a source kind to the store, the older build cannot read the store view either.
- **Wave 22 questions this staging does not settle:** whether a write refused by the organisation stops before or at Atlassian; how an account with more than one site behaves; and whether a skill added by `skills refresh` calls anything but `twg`.
- **The report does not record the test box's platform,** which the first plan asked for.

### Later

- PR C: the forwarding command, the launch path on the fleet box, and the read-deny rule for the server's slot.
- The operator's real sign-in and the switch item, after slice 5.
- `twg-refresh-timer-1`, only if staging finds that a refresh needs a timer.
- Signed frames for wave 25's other kit requests to the test box, which still rest on the box token alone.
