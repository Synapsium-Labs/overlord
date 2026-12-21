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
- **The token never travels in plain text.** It is generated on the server box into a 0600 file. It reaches the fleet box only as the content of a file moved over that SSH connection: a temp name at mode 0600, then a rename. It is never typed, printed, logged, passed as an argument, put in a child process's environment, sent on standard input, mailed or put in a settings export.
- **Written once, atomically.** Each side is written through a temp file and a rename, and an existing valid pairing is never rewritten. A step interrupted at any point leaves each box either unchanged or complete. A retry measures again and finishes only what is missing.
- **A mismatch is reported.** When the two boxes hold different tokens or addresses, the step reports `mismatch`, names the keys that disagree (never their values) and writes nothing. Rotating the token is a separate act, not part of this step.
- **A real terminal stays required where one is needed.** That means a new host key to confirm, or a key to unlock. In that case the step stops, prints the exact command for the operator to run on their own terminal, and checks the status again when it is run once more.
- **A settings file carries only the address.** An exported settings document may name the other box's address, which answers setup's pairing question. It never carries a token.

## 3. Status words and exit codes

The status check is read-only: it writes nothing on either box. It answers exactly one word, and never folds two into one. Both the words and the exit codes are documented in the manual, and the check prints a JSON form a program can read.

| Status | Meaning | Status exit | Pairing step exit |
|---|---|---|---|
| `paired` | Both boxes hold the same token, and the server's address for the agent reaches it | 0 | 0, nothing written |
| `not-paired` | Neither box holds a pairing | 10 | 0 after writing both sides, then `paired` |
| `mismatch` | The boxes hold different tokens or addresses | 11 | 11, nothing written |
| `unreachable` | The server box cannot reach the fleet box over SSH | 12 | 12, nothing written |
| `unmeasured` | A side could not be read, or the answer could not be measured | 13 | 13, nothing written |

The step also exits 2 for bad arguments and 14 when it handed the operator a terminal step. The numbers are Proposed here and fixed once PR 1 merges.

## 4. Decisions

| # | Decision | Chosen, and why | Status |
|---|---|---|---|
| D1 | Where the step runs | On the server box, naming the fleet box: the server presents the token, so its own route is the one to prove | Agreed |
| D2 | How the token reaches the fleet box | As a 0600 file over the server box's SSH connection, renamed into place; nothing else carries it | Proposed |
| D3 | A box that holds one side only | Reported as `mismatch`, never completed, because half a pairing may belong to another server | Proposed |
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
| TBD-pair-first | Two installed boxes that are not paired | Run the pairing step | Each side is written once at 0600 and the status reads paired |
| TBD-pair-keep | A valid pairing, or a mismatch | Run the pairing step again | A valid pairing is unchanged; a mismatch is reported, names the keys and writes nothing |
| TBD-pair-secret | Any run of the step or the check | Inspect output, logs, arguments, child environments, standard input and a settings export | The token appears in none of them |
| TBD-pair-retry | A step interrupted at each write | Run it again | Each box is unchanged or complete, and the retry finishes only what is missing |
| TBD-pair-handoff | A new host key or a locked key | Run the pairing step | It stops, prints the operator's command, exits 14, and a re-run re-checks the status |

## Where things stand

### Agreed

The contract in #5568: one installer-owned step on the server box, one read-only status with five words, the read-only SSH preflight, no plain-text token handover, a valid pairing kept and a mismatch reported, files written once at 0600, rotation separate, the terminal hand-off, documented machine-readable words and codes, and no second settings writer.

### Waiting on you

The exit code numbers in section 3, and decisions D2 and D3.

### Later

Rotating the token, and pairing several fleet boxes with one server.
