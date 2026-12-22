# Host pairing: refuse a locked-key hand-off the SSH client cannot open

[Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568) · Vision revision 21 · [Delivery plan](../plans/2026-12-22-host-pairing-control-path.md) · Builds on: [host pairing](2026-12-21-host-pairing-design.md)

## In short

When the operator's SSH key is locked, the pairing step stops and prints one command that opens a pairing master: an SSH connection the step's re-run then rides. The SSH client can open that master only when its control socket's path is short enough. On Linux the longest path that works is 90 bytes, measured with the real client and server. Today the step refuses only paths over 107 bytes, so a path of 91 to 107 bytes gets a printed command that the client then refuses, and every re-run prints the same command again.

This spec makes the step measure the full socket path the client will use, before it prints or writes anything. Over the limit, or when the path cannot be measured, it refuses and says what to change. The check covers only the locked-key hand-off: every route that opens no pairing master is unchanged. The one test that sits over the limit moves to a shorter fixture home.

macOS is not offered the locked-key hand-off until its real limit has been measured on Apple Silicon in disposable CI.

The reader should check the measurement in section 2.1, the refusal in section 2.3, the platform limits in section 2.2 and the scenarios in section 5.

## 1. Today

*Sourced: the hand-off described in the [host pairing spec](2026-12-21-host-pairing-design.md), and the pair-step slice's test for it.*

- A locked key makes the step print one shell-quoted `ssh` command and exit 14 (`handoff`). That command opens a pairing master whose control socket is `~/.ssh/ccrc-pair-<40 hex>`, in the checked `~/.ssh`. The re-run rides the master and closes it on every outcome.
- The client does not listen on the control path itself. It first listens on that path plus a 17-byte temporary suffix (a dot and 16 random characters), then renames the socket. On Linux a socket path holds at most 107 bytes, so the control path may be at most 90 bytes. Measured with the real client and server in a disposable container with networking off, as our own user, with fixture keys: a master opens at 90 bytes, and from 91 to 108 bytes the client fails with `unix_listener: path ... too long` (exit 255) and creates no socket.
- With the standard layout, the control path is the home, then `/.ssh/`, then the 50-byte socket name. So the `.ssh` directory may be at most 39 bytes, and the home at most 34.
- The client takes `~` from the password database, not from `HOME`, and expands the `%C` hash itself. `ssh -G` prints the control path it will use, fully expanded.
- The step reads that path from `ssh -G`, but it counts the path in characters, and refuses only above 107. From 91 to 107 bytes the operator gets a command that cannot work, nothing is written, and every re-run hands the same command back.
- The pair-step slice's hand-off test builds its fixture home in the system temporary directory, and on a `/tmp` base its control path measures 94 bytes. A 90-byte refusal would turn that test red, so the pair-step implementation refuses only above 107 bytes for now and leaves 91 to 107 to this spec. The pairing step is not offered to operators until this spec's implementation has merged.

## 2. Design

### 2.1 What is measured, and when

The check is part of the locked-key arm only. It runs once the step knows the key needs a terminal, and before the step prints any command or writes any file:

1. Ask the client for its configuration: `ssh -G` for this destination, with the pairing's control path option `~/.ssh/ccrc-pair-%C`.
2. Take the one `controlpath` line it prints. That value is the full expanded socket path: the directory the client resolves plus the socket's file name, with `~` and `%C` already expanded by the client.
3. Count that whole path's length in bytes, with `LC_ALL=C`, so a multibyte home is never counted in characters.
4. Look up the platform's row in the limit table (section 2.2).
5. If the length is at or under the row's limit, hand off exactly as today (14). If it is over, refuse (13) as section 2.3 says. If the platform has no row, refuse (13) the same way, naming no limit it has not measured.

**It fails closed.** The step refuses (13) and measures nothing when the expansion is missing or ambiguous:

- `ssh -G` exits non-zero, or prints no `controlpath` line;
- it prints more than one `controlpath` line;
- the value is not one absolute path ending in `ccrc-pair-` and 40 hexadecimal characters, or it holds whitespace, a control character, `~` or `%`;
- its directory is not the checked `$HOME/.ssh`, the one directory the pairing master may use.

**Routes this does not change.** The limit applies only to the pairing master, so the check never runs on a route that opens none:

- A key that opens with no terminal: the step pairs over its own SSH connection, as today, at any length.
- An unknown host key: its hand-off opens no master, and it hands off (14) at any length, unchanged.
- A single-box install runs no pairing step.
- A loopback agent endpoint kept by an SSH local forward made by hand: the status check's transport rules are unchanged.

### 2.2 The limit table

The step reads the limit from one table with one row per platform. Every row cites the measurement it came from, and a platform with no row is not offered the locked-key hand-off.

| Platform | Control path limit | Evidence |
| --- | --- | --- |
| Linux (`uname -s` answers `Linux`) | 90 bytes | The real OpenSSH client and server, in a disposable container with networking off: a master opens at 90 bytes and fails at 91 to 108. The socket path size is the kernel's fixed 108 bytes on every Linux architecture |
| macOS on Apple Silicon (`Darwin`, `arm64`) | No row yet | macOS declares a shorter socket path (104 bytes) in its headers. No limit is assumed from that. The real client is measured on disposable CI first (section 6), and the row lands with that measurement |
| Any other platform, Intel macOS included | No row | Refused, as unmeasured |

A row is added only with its measurement, in the PR that adds it. The tests that pin the platform to Linux (section 6) are evidence for the Linux row only: that they also pass on the macOS legs is not evidence for macOS.

### 2.3 The refusal

The step prints one line to standard error, no command, and exits 13 (`unmeasured`). It writes nothing, and a re-run answers the same.

**Over the limit,** the line:

- states the measured length of the full socket path in bytes, and the limit this platform's client supports;
- advises pairing from a shorter private home path, and names the longest one that fits: 34 bytes on Linux with the standard `~/.ssh` layout;
- never advises removing a passphrase, loading the key differently, or changing any credential.

**On a platform with no row,** the line states the measured length and says the limit there is not yet measured.

**When the expansion is missing or ambiguous,** the line says the socket path could not be measured and why, in the words of section 2.1's list, and states no length.

### 2.4 The test fixture

The hand-off test keeps its scenario, assertions and outcomes. Only where its homes sit changes: they move to a short root in the test helpers, a directory under the system temporary directory's real path (`/private/tmp` on macOS) with a short fixed prefix. That root is torn down with every other test directory, and the sweep after a killed run learns its prefix. It never sits under a work tree. The test first checks that its own control path is at or under the limit, and fails, never skips, naming the base, when it is not.

## 3. Decisions

The reviewer ruled on these on 2026-12-22.

| # | Decision | Options considered | Chosen, and why | Status |
| --- | --- | --- | --- | --- |
| D1 | When the locked-key hand-off is refused | Refuse above 107 bytes only; refuse above the measured limit | Above the measured limit: a command the client cannot run must never reach an operator | Agreed |
| D2 | What the refusal says | A bare `unmeasured`; the length, the limit and a remedy | The measured length, the supported limit, and a shorter private home path (34 bytes on Linux). Never a passphrase or credential change | Agreed |
| D3 | The limit on macOS | Assume 90 everywhere; derive it from the headers; measure it | Measure the real client on Apple Silicon in disposable CI first, through a table whose every row cites its measurement. An unmeasured platform is not offered the locked-key hand-off | Agreed |
| D4 | The unknown-host hand-off | Apply the check to both arms; keep it independent | Independent: it opens no master, so the limit does not apply. So are the other routes that open no master | Agreed |
| D5 | What is counted, and how | Characters of the path; bytes of the home; bytes of the full path | The full expanded socket path's bytes under `LC_ALL=C`: the directory `ssh -G` names plus the file name. A missing or ambiguous expansion refuses | Agreed |
| D6 | How it is delivered | Several slices; one slice | One slice: this spec and plan, then the tests, then the implementation and its Promise sync. The fixture move becomes a correction slice of its own only if the preflight requires it | Agreed |
| D7 | The pair-step implementation | Fold the check into it; keep it apart | Apart: the pair-step implementation keeps its interim refusal above 107 bytes and edits no pinned test | Agreed |

## 4. Promise delta

This spec's one slice modifies the host-pairing step's requirement, so that its hand-off names the refusal over the limit and when the path cannot be measured, and adds the scenarios of section 5. The slice's Promise-change file lands with its tests PR, once the pair-step requirement it modifies is live.

```promise-delta
item: none
cause: delivery
per-slice
capabilities: host-pairing
```

## 5. Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-pair-ctlpath-limit | A locked key whose full socket path is exactly the platform's limit (90 bytes on Linux), and one whose path is one byte over it | Run the pairing step for each, then again | At the limit it hands off (14) and prints the command. One byte over, it exits 13, prints one standard-error line and no command, writes nothing, and the re-run answers the same. The line states the length and the limit and advises a shorter private home path, and names no passphrase, key or credential change |
| TBD-pair-ctlpath-multibyte | Homes with 2-, 3- and 4-byte UTF-8 characters, one with a 90-byte socket path and one with 91, each under 90 characters | Run the pairing step under a UTF-8 locale and under `C` | The 90-byte path hands off and the 91-byte path refuses, in both locales |
| TBD-pair-ctlpath-expansion | A locked key, and a client whose `ssh -G` answer exits non-zero, prints no `controlpath` line, prints two, or prints a path holding whitespace, `%` or `~`, or in another directory than `$HOME/.ssh` | Run the pairing step for each | Each exits 13 with one line saying the socket path could not be measured and why, states no length, prints no command and writes nothing |
| TBD-pair-ctlpath-routes | Homes over the limit: an unknown host key, a key that opens with no terminal, and a locked key | Run the pairing step for each | The unknown host key hands off (14), unchanged. The key with no terminal pairs over the step's own connection and no pairing master or socket is made. The locked key refuses (13) |
| TBD-pair-ctlpath-unmeasured | A platform with no row in the limit table | Run the pairing step with a locked key at a short path, and with an unknown host key | The locked key refuses (13) with one line that states the length and says this platform's limit is not yet measured. The unknown host key hands off (14) |

## 6. Testing and proof

- **CI tests.** The tests above use fixture homes under the short root. The client's configuration comes from the fixture's recorded `ssh -G` answer, and the platform from a stubbed `uname` answering Linux, except where a scenario names another platform. Each length is reached by padding one directory name and measured in the test as bytes, never assumed. They run on Linux and on the macOS legs. On both they prove the Linux row and the refusals, never a macOS limit.
- **A disposable Linux host.** The real client and server at 90 and 91 bytes, and with a multibyte home on each side of the limit, as our own user with networking off and no system socket or home mounted. Only counts and limitations are reported.
- **macOS on Apple Silicon, before its row.** A manually started job on a disposable GitHub-hosted Apple Silicon runner, never on the merge path. As the runner's own user, it starts an unprivileged SSH server on loopback with host and user keys made for the run. It then opens a pairing master with the system's own `ssh`, from homes padded to every full socket path length from 80 to 104 bytes. It reports only counts and versions: the longest path that opened, the shortest that failed and the client's error there, plus the macOS version, the architecture and the OpenSSH version. The row lands in its own PR, citing that run. Until then, macOS is refused as unmeasured.

## Where things stand

### Agreed

All of section 3's decisions, D1 to D7, on 2026-12-22.

### Waiting on you

Nothing in this spec. The macOS row waits on its measurement.

### Later

The macOS measurement job, and a macOS row in the limit table once measured.
