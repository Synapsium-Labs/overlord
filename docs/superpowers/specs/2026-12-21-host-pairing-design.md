# Pair a separate fleet box: one installer step and one status check

[Issue #5568](https://github.com/Synapsium-Labs/overlord/issues/5568) · Vision revision 21 · [Delivery plan](../plans/2026-12-21-host-pairing.md) · Related: [#5571](https://github.com/Synapsium-Labs/overlord/issues/5571), [guided setup](2026-12-21-guided-setup-design.md)

## In short

When the server and the fleet run on separate boxes, they share one bearer token: the server presents it to the fleet box's agent. Today the operator generates that token, types it at the fleet box's install prompt, and copies it and the agent's address into the server box's `ccrc.env` by hand. This spec replaces the hand copy with one installer-owned pairing step that runs on the server box and names the fleet box. It adds a read-only status check with five answers, and a read-only preflight that proves the server box itself reaches the fleet box over SSH. The token is never handed over in plain text. A valid pairing is kept, and a mismatch is reported, never overwritten. The reader should check the exit codes and status words in section 3 and the scenarios in section 6.

## 1. Today

*Sourced: the agent env install step (`_inst_agent_env`) and the fleet role's install message, both in `ccd/ccrc`.*

- A `--role fleet` install asks for the server's address and the agent token at a real terminal. It writes both, once, to `~/.ccrc/agent.env` (mode 0600, through a temp file and a rename), and never rewrites that file.
- The server box needs `CCRC_FLEET=remote`, `CCRC_AGENT_URL` and the same token as `CCRC_AGENT_TOKEN` in its `ccrc.env`, set by hand.
- Nothing checks that the two sides agree until the link fails.

## 2. Design

```mermaid
flowchart LR
  A["Preflight: the server box reaches the fleet box over SSH"] --> B{"Status"}
  B -- "paired" --> K["Keep it: change nothing"]
  B -- "not-paired" --> P["Pair: write each side once, atomically"]
  B -- "mismatch" --> M["Report it: overwrite nothing"]
  B -- "unreachable or unmeasured" --> S["Stop: change nothing"]
  P --> R["Re-check the status"]
```
*Figure 1. The pairing step. It changes something only when the status is not-paired, and it checks the status again afterwards.*

- **One step, owned by the installer.** It runs on the server box and names the fleet box as an SSH destination. It is an installer verb, refused inside a Claude Code session, like the other operator-only verbs. It is the only writer of the pairing keys on both boxes: `CCRC_AGENT_URL` and `CCRC_AGENT_TOKEN` in the server box's `ccrc.env`, and `CCRC_SERVER_URL` and `CCRC_AGENT_TOKEN` in the fleet box's `agent.env`. No settings path writes them.
- **The route is the server box's own.** The preflight runs before either box is installed, on the server box, and proves that it reaches the fleet box over SSH with its own identity. Desktop's SSH access never stands in for that route. No agent forwarding, and no key is copied to either box.
- **The token never travels in plain text.** It is generated on the server box into a private 0600 file. It reaches the fleet box only as the content of a private 0600 file moved over the server box's existing, trusted SSH connection. It is never typed, printed, logged, passed as an argument, put in a child process's environment, sent on standard input, mailed or put in a settings export.
- **Written once, atomically, with no clobber.** Each side is written to a temp name at 0600 and committed by a no-clobber rename: the commit fails, and nothing is replaced, when the destination already holds a pairing. An existing valid pairing is never rewritten.
- **A mismatch is reported.** When the two boxes hold different tokens or addresses, the step reports `mismatch`, names the keys that disagree (never their values) and writes nothing. Rotating the token is a separate act, not part of this step.
- **A real terminal stays required where one is needed.** That means a new host key to confirm, or a key to unlock. In that case the step stops, prints the exact command for the operator to run on their own terminal, and checks the status again when it is run once more.
- **A settings file carries only the address.** An exported settings document may name the other box's address, which answers setup's pairing question. It never carries a token.

### 2.1 The first fleet install asks for no token

Today a `--role fleet` install stops at a terminal prompt for the agent token. With this spec, that install asks for no token and writes none: it installs the agent unpaired, and the agent and doctor read a box with no token as `not-paired`, never as a crash. **An unpaired agent refuses work:** until a pairing is committed it answers no fleet frame, and it refuses every connection that presents no token or a token it does not hold. The pairing step, run afterwards on the server box, writes the fleet box's `agent.env` with the token and the server's address. That address comes from the server box's own configured origin, or from an exported settings document, which carries the address and never a token. So in a split install no token is ever typed or pasted, on either box. A fleet box that already holds an `agent.env` keeps it. Its pairing is measured like any other: `paired` if it agrees with the server box, `mismatch` if it does not.

### 2.2 An interrupted step, and a side nobody can account for

The step runs in this order, and never records the digest of a token it has not yet generated:

1. The preflight verifies the destination and the fleet box's SSH host key.
2. The token is generated privately on the server box, into a 0600 file.
3. The pending record is written on the server box: a private 0600 file holding a pairing id, the destination, the verified host key fingerprint and the digest of that token (never the token). It is written before either box's commit.
4. The fleet side is committed, carrying the pairing id.
5. The server side is committed, carrying the pairing id.
6. The status is checked again. Once it reads `paired`, the pending record is removed.

A step can stop at any point in that order. A re-run tells the cases apart by proof.

**What proves an interrupted transaction.** All of these must hold:
- the pending record is present and readable;
- it names the same destination and host key the preflight verifies now;
- the server box's private token file is present, and its digest matches the record;
- every side already committed carries the record's pairing id, and its token's digest matches the record.

**What a re-run does at each point:**

| Interrupted | What the re-run finds | What it does |
|---|---|---|
| After step 2, before step 3 | A private token file and no pending record; neither side committed | Nothing was handed anywhere: it discards that file and starts again from step 2 |
| After step 3, before either commit | A proven record and token file; neither side committed | Commits both sides with the recorded token: no regeneration, no rotation |
| After one commit | A proven record; one side committed | Commits only the missing side with the same token, overwriting nothing |
| After both commits, before cleanup | A proven record; both sides committed | Verifies both sides against the record and only removes the record; neither side's file is rewritten |

**Anything short of that proof writes nothing.** Two different answers come out of it:
- **A side that is readable but unknown is a mismatch.** That is a side with no pending record, or with a different pairing id, digest, host key or destination. The answer is `mismatch` (11), and nothing is written on either box: half a pairing the step cannot account for may belong to another server.
- **A side or record that cannot be read is unmeasured.** The status check answers `unmeasured` (13), and the pairing step exits 13 and writes nothing.

### 2.3 SSH works, but the agent does not answer

The status check reads both sides over SSH, then asks the fleet box's agent at the server box's agent address, presenting the token.

- **The agent cannot be reached** (no answer, connection refused, or a timeout), while SSH works and both sides agree: the answer is `unreachable` (12). The pairing cannot carry the link, and the remedy is the network or the agent's service, not a new pairing. The JSON form names the route that failed, `agent` or `ssh`, as a detail of that one word.
- **The agent answers and refuses the token:** the answer is `mismatch` (11). Its JSON form carries `by: "agent"`, never `keys`: the two boxes' files may agree, and the remedy is the agent, not the files (section 3.1).
- **The agent's answer cannot be classified:** the answer is `unmeasured` (13).

`unreachable` therefore means that a route the pairing needs, SSH or the agent link, could not be reached from the server box. The five words stay five.

## 3. Status words and exit codes

The status check is read-only: it writes nothing on either box. It answers exactly one word, and never folds two into one. Both the words and the exit codes are documented in the manual, and the check prints a JSON form a program can read.

| Status | Meaning | Status exit | Pairing step exit |
|---|---|---|---|
| `paired` | Both boxes hold the same committed token, and the agent accepts it at the server's agent address. A pending record left after both commits does not change this | 0 | 0; it writes nothing, except removing a proven leftover record |
| `not-paired` | Neither box holds a committed pairing, or only a proven interrupted transaction stands (section 2.2) | 10 | 0 after committing what is missing, then `paired` |
| `mismatch` | The boxes disagree, a readable side cannot be accounted for (section 2.2), or the agent refuses the token | 11 | 11, nothing written |
| `unreachable` | SSH or the agent link cannot be reached from the server box (section 2.3) | 12 | 12, nothing written |
| `unmeasured` | A side or the pending record could not be read, or an answer could not be classified | 13 | 13, nothing written |

The step also exits 2 for bad arguments and 14 when it handed the operator a terminal step. The status check reads the pairing from the committed sides alone. When a proven interrupted transaction stands, its JSON form says so as a detail of `not-paired` (section 3.1). The exit codes above, 2 and 14 are the whole set; this section adds none.

### 3.1 What the check and the preflight print

Every classified outcome prints one thing on stdout and nothing on stderr. That covers the preflight's two words (`reachable`, `unreachable`) and the status check's five.

- **The plain form** prints exactly the word and a newline. It prints no sentence around the word.
- **`--json`** prints exactly one JSON object, with exactly the fields below and no others.
- **Bad arguments** stay exit 2.

| Answer | Its JSON object | When the detail appears |
|---|---|---|
| `reachable` | `{"preflight":"reachable"}` | No detail |
| `unreachable` (preflight) | `{"preflight":"unreachable"}` | No detail |
| `paired` | `{"status":"paired"}` | Never a detail, even while a proven leftover record stands after both commits: only the pairing step removes it |
| `not-paired` | `{"status":"not-paired"}`, or `{"status":"not-paired","interrupted":"record-only"}` or `{"status":"not-paired","interrupted":"one-side"}` | `interrupted` appears only when a proven interrupted transaction stands (section 2.2): `record-only` when the record is proven and neither side is committed, `one-side` when one side is committed |
| `mismatch` | `{"status":"mismatch","keys":[…]}` or `{"status":"mismatch","by":"agent"}` | `keys` only when the two boxes' committed files disagree, naming only the affected keys and never a value. A key that is present on one side with nothing to account for it counts as disagreeing. `by: "agent"` only when the agent refuses the token. A `mismatch` carries exactly one of the two |
| `unreachable` (status) | `{"status":"unreachable","route":"ssh"}` or `{"status":"unreachable","route":"agent"}` | `route` always, naming the route that failed (section 2.3) |
| `unmeasured` | `{"status":"unmeasured"}` | No detail |

### 3.2 How addresses are compared

Only like endpoints are compared. The check never compares the two boxes' opposite endpoint URLs with each other. It never infers an endpoint from an SSH destination or alias.

- **The fleet box's `CCRC_SERVER_URL`** is compared with the server box's authoritative server origin.
- **The server box's `CCRC_AGENT_URL`** is compared with the expected fleet agent endpoint, which must be known independently.

Each comparison reads the two addresses as origins (scheme, host and port, with the scheme's default port filled in). A difference is `mismatch`, naming that key under `keys`. A valid pairing is preserved: comparing rewrites nothing.

**Proposed, for review: where each expected value comes from, and what missing evidence answers.**

| Expected value | Its source |
|---|---|
| The server box's authoritative server origin | The server box's configured origin, `CCRC_ORIGIN`, read from its exposure file or `ccrc.env`. This is the origin section 2.1 has the step write into the fleet box's `agent.env` |
| The expected fleet agent endpoint | The endpoint the pairing step committed. The step records it on the server box in its committed pairing record, beside the pairing id, the destination, the verified host key and the token's digest. The operator gives it to the step explicitly, or it comes from an exported settings document's address. It is never read from the fleet box's own bind address (`CCRC_AGENT_HOST` and `CCRC_AGENT_PORT`, loopback by default) and never derived from the SSH destination |

When an expected value is missing or cannot be read, that comparison answers `unmeasured` (13), never `mismatch` and never `paired`, and the check writes nothing.

One consequence for review: a pairing made by hand before this step existed has no committed record, so its agent endpoint would answer `unmeasured` until the operator records it. How such a pairing is adopted is left open.

## 4. Decisions

| # | Decision | Chosen, and why | Status |
|---|---|---|---|
| D1 | Where the step runs | On the server box, naming the fleet box: the server presents the token, so its own route is the one to prove | Agreed |
| D2 | How the token reaches the fleet box | As a private 0600 file over the server box's existing trusted SSH, committed atomically with no clobber; nothing else carries it | Agreed |
| D3 | A box that holds one side only | Resumed only when an interrupted transaction for this exact pair is proven (section 2.2); a readable unknown side is `mismatch` and an unreadable one `unmeasured`, nothing written | Agreed |
| D6 | SSH works but the agent does not answer | `unreachable` (12), naming the agent route; a refused token is `mismatch` | Agreed |
| D7 | The first fleet install | Asks for no token; the pairing step writes it, and the unpaired agent refuses work until then | Agreed |
| D4 | Rotation | A separate act, outside this spec | Agreed |
| D5 | Who may run the step | The operator only, refused inside a session, as for the other credential verbs | Agreed |
| D8 | What the check and the preflight print | The bare word and a newline, or exactly one JSON object, on stdout, with stderr empty, for every classified outcome; bad arguments stay exit 2 (section 3.1) | Agreed |
| D9 | The details a status answer carries | `keys` only when the files disagree, `by: "agent"` only when the agent refuses the token, `route` only on `unreachable`, and `interrupted` (`record-only` or `one-side`) only on a proven `not-paired`; `paired` and `unmeasured` carry none (section 3.1) | Agreed |
| D10 | How addresses are compared | Like endpoints only, never the two boxes' opposite URLs with each other and never an endpoint inferred from an SSH alias (section 3.2) | Agreed |
| D11 | Where the expected addresses come from, and missing evidence | The server box's configured origin, and the agent endpoint the step committed; missing or unreadable evidence answers `unmeasured` (13) and writes nothing (section 3.2) | Proposed |

## 5. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: host-pairing

capability: host-pairing
title: Pair a separate fleet box with its server box
id prefix: HPAIR
workspaces: ccd
purpose: Pair a server box with a separate fleet box in one installer step, and report the pairing's state read-only.
out of scope:
 - Rotating the token, pairing more than one fleet box with one server and network provisioning.
manual: none - The operator manual documents the pairing verbs, their status words and exit codes.
```

## 6. Acceptance examples

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-pair-preflight | A server box with and without its own SSH route to the fleet box | Run the preflight before install | It answers reachable or unreachable and writes nothing, and Desktop's access does not count |
| TBD-pair-status | Boxes that are paired, not paired, mismatched, unreachable or unreadable | Run the status check, plain and with `--json` | It answers exactly one of the five words with its exit code, printing exactly the word or exactly the JSON object of section 3.1 with stderr empty, and writes nothing |
| TBD-pair-agent-down | SSH works and both sides agree, but the agent does not answer, refuses the token, or answers unclassifiably | Run the status check | It answers `unreachable` (12) with `route: "agent"`, `mismatch` (11) with `by: "agent"` and no `keys`, or `unmeasured` (13), and writes nothing |
| TBD-pair-status-half | One side committed and the other absent, with no proof of an interrupted transaction, the server side only or the fleet side only | Run the status check | It answers `mismatch` (11) with `keys` naming only the affected keys, never a value, and writes nothing |
| TBD-pair-status-unreadable | The server side, the fleet side or the pending record cannot be read | Run the status check | It answers exactly `{"status":"unmeasured"}` (13) and writes nothing |
| TBD-pair-first | Two installed boxes that are not paired | Run the pairing step | Each side is written once at 0600 and the status reads paired |
| TBD-pair-keep | A valid pairing, or a mismatch | Run the pairing step again | A valid pairing is unchanged; a mismatch is reported, names the keys and writes nothing |
| TBD-pair-secret | Any run of the step or the check | Inspect output, logs, arguments, child environments, standard input and a settings export | The token appears in none of them |
| TBD-pair-resume | A step interrupted after one commit, for the same verified pair of hosts | Run the status check, then the step again | The status reads exactly `{"status":"not-paired","interrupted":"one-side"}`. The proof in section 2.2 holds, only the missing side is committed with the same token, nothing is overwritten or rotated, and the status reads paired |
| TBD-pair-resume-none | A step interrupted after the pending record, before either commit | Run the status check, then the step again | The status reads exactly `{"status":"not-paired","interrupted":"record-only"}`. The proof holds, and both sides are committed with the recorded token: no regeneration and no rotation |
| TBD-pair-cleanup | A step interrupted after both commits, before the record is removed | Run the status check, then the step | The status reads exactly `{"status":"paired"}` from the committed sides, and the step verifies both against the record and only removes it, rewriting neither side |
| TBD-pair-unknown-side | One readable side with no pending record, or with a pairing id, host key, destination or digest that does not match | Run the pairing step | It answers `mismatch` (11) and writes nothing on either box |
| TBD-pair-unreadable-side | A side or the pending record that cannot be read | Run the status check, then the step | The status answers `unmeasured` (13), and the step exits 13 and writes nothing |
| TBD-pair-fleet-install | A first `--role fleet` install with no terminal | Install, then run the pairing step on the server box | No token is asked for, typed or pasted; the fleet box reads `not-paired` until the step writes it, then `paired` |
| TBD-pair-unpaired-agent | A fleet box installed with no pairing committed | The server, or any caller, connects to its agent with or without a token | The agent answers no fleet frame and refuses the connection until a pairing is committed |
| TBD-pair-handoff | A new host key or a locked key | Run the pairing step | It stops, prints the operator's command, exits 14, and a re-run re-checks the status |

## Where things stand

### Agreed

The contract in #5568: one installer-owned step on the server box, one read-only status with five words, the read-only SSH preflight, no plain-text token handover, a valid pairing kept and a mismatch reported, files written once at 0600, rotation separate, the terminal hand-off, documented machine-readable words and codes, and no second settings writer. The reviewer's decisions on resuming only a proven interrupted transaction (D3), the agent route (D6) and the first fleet install with an agent that refuses work until paired (D7).

The reviewer's clarification of the status contract: the bare word or one JSON object with stderr empty (D8), the details each answer carries (D9), and like-for-like address comparison (D10).

### Waiting on you

The reviewer: where the expected addresses come from and what missing evidence answers (D11, section 3.2), including how a pairing made by hand before the step is adopted.

### Later

Rotating the token, and pairing several fleet boxes with one server.
