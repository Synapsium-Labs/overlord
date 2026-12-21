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

### 2.1 The first fleet install asks for no token

Today a `--role fleet` install stops at a terminal prompt for the agent token. With this spec, that install asks for no token and writes none: it installs the agent unpaired, and the agent and doctor read a box with no token as `not-paired`, never as a crash. The pairing step, run afterwards on the server box, writes the fleet box's `agent.env` with the token and the server's address. That address comes from the server box's own configured origin, or from an exported settings document, which carries the address and never a token. So in a split install no token is ever typed or pasted, on either box. A fleet box that already holds an `agent.env` keeps it. Its pairing is measured like any other: `paired` if it agrees with the server box, `mismatch` if it does not.

### 2.2 An interrupted step, and a side nobody can account for

A step can stop between its two commits, so one box holds a side and the other does not. Those are two different cases, told apart by proof:

- **A demonstrably interrupted transaction is resumed.** Before it writes anything, the step records a pending pairing on the server box: a private 0600 file holding a pairing id, the fleet box's destination, its verified SSH host key fingerprint and a digest of the token (never the token). It writes the same pairing id beside each side it commits. A re-run proves the interruption when all of these hold:
  - the pending record is present and readable;
  - it names the same destination and the same host key the preflight verifies now;
  - the one committed side carries that pairing id;
  - the digest of that side's token matches the record;
  - the server box's private token file is present and its digest matches too.

  The re-run then commits only the missing side, with the same token. It does not overwrite, rotate or regenerate anything, and it removes the pending record once the status reads `paired`.
- **Anything short of that proof is a mismatch.** That covers a single side with no pending record, a different pairing id, host key or destination, a digest that does not match, or a record or side that cannot be read. The step answers `mismatch` (11) and writes nothing on either box. Half a pairing it cannot account for may belong to another server.

### 2.3 SSH works, but the agent does not answer

The status check reads both sides over SSH, then asks the fleet box's agent at the server box's agent address, presenting the token.

- **The agent cannot be reached** (no answer, connection refused, or a timeout), while SSH works and both sides agree: the answer is `unreachable` (12). The pairing cannot carry the link, and the remedy is the network or the agent's service, not a new pairing. The JSON form names the route that failed, `agent` or `ssh`, as a detail of that one word.
- **The agent answers and refuses the token:** the answer is `mismatch` (11).
- **The agent's answer cannot be classified:** the answer is `unmeasured` (13).

`unreachable` therefore means that a route the pairing needs, SSH or the agent link, could not be reached from the server box. The five words stay five.
- **A real terminal stays required where one is needed.** That means a new host key to confirm, or a key to unlock. In that case the step stops, prints the exact command for the operator to run on their own terminal, and checks the status again when it is run once more.
- **A settings file carries only the address.** An exported settings document may name the other box's address, which answers setup's pairing question. It never carries a token.

## 3. Status words and exit codes

The status check is read-only: it writes nothing on either box. It answers exactly one word, and never folds two into one. Both the words and the exit codes are documented in the manual, and the check prints a JSON form a program can read.

| Status | Meaning | Status exit | Pairing step exit |
|---|---|---|---|
| `paired` | Both boxes hold the same token, and the agent accepts it at the server's agent address | 0 | 0, nothing written |
| `not-paired` | Neither box holds a pairing, and no pending record stands | 10 | 0 after writing both sides, then `paired` |
| `mismatch` | The boxes disagree, one side cannot be accounted for (section 2.2), or the agent refuses the token | 11 | 11, nothing written |
| `unreachable` | SSH or the agent link cannot be reached from the server box (section 2.3) | 12 | 12, nothing written |
| `unmeasured` | A side could not be read, or an answer could not be classified | 13 | 13, nothing written |

The step also exits 2 for bad arguments and 14 when it handed the operator a terminal step. A proven interrupted transaction (section 2.2) reads as `not-paired` to the step, which resumes it and exits 0.

## 4. Decisions

| # | Decision | Chosen, and why | Status |
|---|---|---|---|
| D1 | Where the step runs | On the server box, naming the fleet box: the server presents the token, so its own route is the one to prove | Agreed |
| D2 | How the token reaches the fleet box | As a private 0600 file over the server box's existing trusted SSH, committed atomically with no clobber; nothing else carries it | Agreed |
| D3 | A box that holds one side only | Resumed only when an interrupted transaction for this exact pair is proven (section 2.2); otherwise `mismatch`, nothing written | Agreed |
| D6 | SSH works but the agent does not answer | `unreachable` (12), naming the agent route; a refused token is `mismatch` | Proposed |
| D7 | The first fleet install | Asks for no token; the pairing step writes it | Proposed |
| D4 | Rotation | A separate act, outside this spec | Agreed |
| D5 | Who may run the step | The operator only, refused inside a session, as for the other credential verbs | Agreed |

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
| TBD-pair-status | Boxes that are paired, not paired, mismatched, unreachable or unreadable | Run the status check | It answers exactly one of the five words with its exit code, and writes nothing |
| TBD-pair-agent-down | SSH works and both sides agree, but the agent does not answer, refuses the token, or answers unclassifiably | Run the status check | It answers `unreachable` (12) naming the agent route, `mismatch` (11), or `unmeasured` (13), and writes nothing |
| TBD-pair-first | Two installed boxes that are not paired | Run the pairing step | Each side is written once at 0600 and the status reads paired |
| TBD-pair-keep | A valid pairing, or a mismatch | Run the pairing step again | A valid pairing is unchanged; a mismatch is reported, names the keys and writes nothing |
| TBD-pair-secret | Any run of the step or the check | Inspect output, logs, arguments, child environments, standard input and a settings export | The token appears in none of them |
| TBD-pair-resume | A step interrupted after each of its writes, for the same verified pair of hosts | Run it again | The proof in section 2.2 holds, only the missing side is committed with the same token, nothing is overwritten or rotated, and the status reads paired |
| TBD-pair-unknown-side | One side present with no pending record, or with a pairing id, host key, destination or digest that does not match | Run the pairing step | It answers `mismatch` (11) and writes nothing on either box |
| TBD-pair-fleet-install | A first `--role fleet` install with no terminal | Install, then run the pairing step on the server box | No token is asked for, typed or pasted; the fleet box reads `not-paired` until the step writes it, then `paired` |
| TBD-pair-handoff | A new host key or a locked key | Run the pairing step | It stops, prints the operator's command, exits 14, and a re-run re-checks the status |

## Where things stand

### Agreed

The contract in #5568: one installer-owned step on the server box, one read-only status with five words, the read-only SSH preflight, no plain-text token handover, a valid pairing kept and a mismatch reported, files written once at 0600, rotation separate, the terminal hand-off, documented machine-readable words and codes, and no second settings writer.

### Waiting on you

Decisions D6 (the agent route reads as `unreachable`) and D7 (the first fleet install asks for no token).

### Later

Rotating the token, and pairing several fleet boxes with one server.
