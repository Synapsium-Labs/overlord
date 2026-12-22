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
3. The pending record is written on the server box: a private 0600 file holding a pairing id, the destination, the verified host key fingerprint, the intended agent endpoint and server origin (section 3.2), and the digest of that token (never the token). It is written before either box's commit, and it is the only record the step keeps: it is removed at step 6.
4. The fleet side is committed, carrying the pairing id.
5. The server side is committed, carrying the pairing id.
6. The status is checked again. Once it reads `paired`, the pending record is removed.

A step can stop at any point in that order. A re-run tells the cases apart by proof.

**What proves an interrupted transaction.** All of these must hold:
- the pending record is present and readable;
- it names the same destination and host key the preflight verifies now;
- it names the same agent endpoint and server origin this run is given and resolves (section 3.2), so a resume can only continue toward the endpoints the step started with. The pairing step always tests this, since it requires `--agent-url`. The status check tests it only for the endpoints it is given, and sends nothing on a record's word alone;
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
- **A resume toward different endpoints is a mismatch.** A readable record that names another agent endpoint or server origin than this run's is not proof. The pairing step answers `mismatch` (11) and writes nothing on either box. The status check reads the committed sides alone, as for any unproven record: no detail with neither side committed, and `mismatch` (11) with one side committed.

### 2.3 SSH works, but the agent does not answer

The status check reads both sides over SSH. It then asks the fleet box's agent at the server box's agent address, presenting the token, and it does so only after that address has matched the trusted expected endpoint (section 3.2) and its channel is proven protected (section 3.5). The token is never sent to an endpoint that has not been verified, and never over a channel that is not proven authenticated and encrypted.

- **The agent cannot be reached** (no answer, connection refused, or a timeout), while SSH works and both sides agree: the answer is `unreachable` (12). The pairing cannot carry the link, and the remedy is the network or the agent's service, not a new pairing. The JSON form names the route that failed, `agent` or `ssh`, as a detail of that one word.
- **The agent answers and refuses the token:** the answer is `mismatch` (11). Its JSON form carries `by: "agent"`, never `keys`: the two boxes' files may agree, and the remedy is the agent, not the files (section 3.1).
- **The agent's answer cannot be classified:** the answer is `unmeasured` (13).

`unreachable` therefore means that a route the pairing needs, SSH or the agent link, could not be reached from the server box. The five words stay five.

## 3. Status words and exit codes

The status check is read-only: it writes nothing on either box. It answers exactly one word, and never folds two into one. Both the words and the exit codes are documented in the manual, and the check prints a JSON form a program can read.

| Status | Meaning | Status exit | Pairing step exit |
|---|---|---|---|
| `paired` | Both boxes hold the same committed token, and the agent accepts it at the server's agent address over a protected channel (section 3.5). A pending record left after both commits does not change this | 0 | 0; it writes nothing, except removing a proven leftover record |
| `not-paired` | Neither box holds a committed pairing, or only a proven interrupted transaction stands (section 2.2) | 10 | 0 after committing what is missing, then `paired` |
| `mismatch` | The boxes disagree, a readable side cannot be accounted for (section 2.2), or the agent refuses the token | 11 | 11, nothing written |
| `unreachable` | SSH or the agent link cannot be reached from the server box (section 2.3) | 12 | 12, nothing written |
| `unmeasured` | A side or the pending record could not be read, the expected addresses of a complete pair are missing or unreadable (section 3.4), the agent link's channel is not proven protected (section 3.5), or an answer could not be classified | 13 | 13, nothing written |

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

Each comparison normalises both sides first: the scheme and host in lower case, and the scheme's default port filled in. The server origin is then compared as an origin (scheme, host and port). The agent endpoint is compared as a whole URL (scheme, host, port and path), because its path, `/agent` in the manual's form, is part of it. A difference is `mismatch`, naming that key under `keys`. A valid pairing is preserved: comparing rewrites nothing.

**Proposed, for review: where each expected value comes from.** Each is the value the pairing step writes, so the step and the check agree on what they compare. Neither is ever inferred from the SSH destination or alias.

| Expected value | Its source |
|---|---|
| The server box's server origin | **Configured:** the effective `CCRC_ORIGIN` as `ccrc.service` receives it, read through the one existing resolver of that precedence, `ccd/ccrc#_box_unit_env`. That resolver reads the exposure file, the unit's second `EnvironmentFile`, over the server box's own `ccrc.env`. Its unmeasured answers (rc 2, an exposure file there and unreadable; rc 3, a shape it cannot decide) are `unmeasured` (13). No second resolver is written.<br>**When the box configures no origin:** the explicit intended origin passed as `--server-url` (section 3.3), as section 2.1 already has the step carry it.<br>**When both exist:** `--server-url` must equal the configured origin, or the run exits 2 before anything is read |
| The expected fleet agent endpoint | An independently supplied, trusted endpoint, given by setup or by the operator as `--agent-url` (section 3.3). It is never read from the fleet box's own bind (`CCRC_AGENT_HOST` and `CCRC_AGENT_PORT`, loopback by default) and never derived from the SSH destination. The step writes it into the server box's `ccrc.env` as `CCRC_AGENT_URL`, and records it in the pending record only while the step runs (section 2.2) |

The step keeps no other record. Nothing adopts or rewrites a pairing made before this step existed, and nothing rotates its token. A pairing made by hand is verified read-only: run the status check with an explicit `--agent-url`, and with `--server-url` when the box configures no origin. The pairing step on such a pairing writes nothing when it reads `paired`, and reports anything else under the same exits.

### 3.3 The command forms

**Proposed, for review.** Three sub-words of one installer verb, refused inside a Claude Code session as the other operator-only verbs are:

| Form | Exits |
|---|---|
| `ccrc pair preflight <ssh-destination> [--json]` | 0 `reachable`, 12 `unreachable`, 2 bad arguments |
| `ccrc pair status <ssh-destination> [--agent-url <url>] [--server-url <url>] [--json]` | 0, 10, 11, 12, 13 as section 3, 2 bad arguments |
| `ccrc pair connect <ssh-destination> --agent-url <url> [--server-url <url>]` | 0, 11, 12, 13 as section 3, 2 bad arguments, 14 a terminal hand-off |

What each argument accepts, and what it refuses. A refusal exits 2 before anything is read or sent, and its message never echoes the value:
- **`<ssh-destination>`:** exactly one, at most 255 bytes. It must not start with `-` and must hold no whitespace or control character. It names the SSH route, and nothing else is ever derived from it.
- **`--agent-url <url>`:** a check of form only. Whether its channel protects the token is decided later, at step 6 of section 3.4, and answers 13 rather than 2, so a pairing made by hand over a plaintext link can still be read and reported:
  - the scheme is `ws` or `wss`;
  - it has a host: a DNS name, an IPv4 address or a bracketed IPv6 address;
  - the port is optional, and the path is optional;
  - it has no user information, query or fragment, and is at most 255 bytes.
- **`--server-url <url>`:**
  - the scheme is `http` or `https`;
  - it has a host, as above, and an optional port;
  - it has no path other than `/`, and no user information, query or fragment;
  - it is at most 255 bytes.
- **Anything else:** a flag given twice, an unknown flag, a missing value, or `--agent-url` missing from `connect`.

**How Desktop passes the endpoint:** with `--agent-url`, and with `--server-url` only for a server box that configures no origin, on `status` and `connect`. The pairing verbs take no `--settings`. `install.sh --settings` stays address-only for pairing, as the reviewer required: it carries an exported document's addresses, never a token or an endpoint flag, and this spec does not widen it.

**The reason for separate flags:** a settings document holds a box's address and its agent port as two separate shown entries. Building an endpoint from them, or from the SSH destination, would be inference. A flag is the one explicit, independently supplied value the check can trust, and the value the step writes as given.

### 3.4 The order the check decides in

The status check, and the pairing step before it writes, decide in this order and stop at the first answer:

1. **Arguments:** a refusal exits 2.
2. **The SSH route:** cannot be reached, so `unreachable` (12) with `route: "ssh"`.
3. **Reading the sides:** the server side, the fleet side or the pending record cannot be read, so `unmeasured` (13).
4. **Classifying the files.** This step needs no address evidence: an absent expected URL never hides an empty install or a one-sided pair.
   - Neither side is committed: `not-paired` (10), with `interrupted: "record-only"` when a proven record stands.
   - One side is committed: `not-paired` (10) with `interrupted: "one-side"` when proven, otherwise `mismatch` (11) with `keys`.
   - Both sides are committed and their files disagree: `mismatch` (11) with `keys`.
5. **The address evidence, only once both sides are complete and agree.** An expected value that is missing or cannot be read gives `unmeasured` (13), never `mismatch` and never `paired`. This answer comes before the token is sent anywhere. A committed address that differs from its expected value gives `mismatch` (11) with `keys`.
6. **The transport, before any connection that would carry the token** (section 3.5): `wss` verified on that connection's own TLS handshake, or `unmeasured` (13) with nothing sent. Any `ws` endpoint, loopback included, opens no connection at all.
7. **The agent, at the verified endpoint over the proven channel only, presenting the token** (section 2.3):
   - it accepts the token: `paired` (0);
   - it refuses the token: `mismatch` (11) with `by: "agent"`;
   - it does not answer: `unreachable` (12) with `route: "agent"`;
   - its answer cannot be classified, a redirect included: `unmeasured` (13).

The pairing step decides steps 1 to 4 the same way. Where it would then write, it proves step 6's transport for the `--agent-url` it was given before it generates a token (step 2 of section 2.2), so an unprotected endpoint answers 13 with no token made, written or sent.

### 3.5 The agent link must protect the token

The pairing token is a bearer credential: whoever holds it is the server, to the agent. Equal URLs do not protect it, so the status check and the pairing step present it only over a channel proven authenticated and encrypted. The token rides the link's first frame after the connection opens, the `hello` frame `server/src/remote/client.ts#FleetClient` sends, never the upgrade request. So nothing reaches the far end before the channel is proven and the connection opens.

**In this slice one channel counts: `wss`, verified on the connection that carries the token.**
- The TLS handshake of that very connection verifies the certificate chain against the server box's system trust store, and the certificate's name against the URL's host.
- Nothing turns verification off, and nothing falls back to `ws`.
- An untrusted, expired or self-signed certificate, or a name that does not match, fails the handshake before the upgrade request. The answer is 13, and nothing is sent.

**Every `ws` endpoint answers 13, loopback included.** A plaintext `ws` endpoint is never proven, whatever it reaches:
- On another host it crosses a network in the clear. A private network or VPN the check cannot verify does not count.
- On a loopback address, nothing in the connection itself says where its bytes go next.

The check opens no connection to a `ws` endpoint. Nothing else is read as proof: no configuration, no socket table, no process and no command line, since none of them authenticates the connection the token would travel on.

**The connection follows nothing:**
- It follows no redirect. A redirect answer to the upgrade request is an answer the check cannot classify, 13, and no second request is made to the place it names. The token is never sent by then, since it rides the first frame after the connection opens.
- It reads no proxy setting from the environment and connects directly.

**Fail closed.** Every case above answers `unmeasured` (13) before anything is sent, in the status check and in the pairing step alike (section 3.4, step 6).

**What keeps working, and what reads 13.** The check rewrites nothing on either box, whatever it answers:
- **`wss` keeps working.** A server box whose `CCRC_AGENT_URL` is `wss` to the fleet box's agent behind a TLS-terminating proxy, with a certificate the server box's system store trusts, reads `paired` with no rewrite.
- **A loopback `ws` reads 13.** This is a server box whose `CCRC_AGENT_URL` is `ws` on a loopback address, such as one kept by an SSH local forward made by hand. Every file on both boxes is left untouched.
- **A plaintext `ws` to another host reads 13,** with every file left untouched too.

**The remedy for 13 on either `ws` shape** is to move the agent link to `wss` behind TLS, as the exposure's Caddy serves the console, and point `CCRC_AGENT_URL` at that address. Once the SSH stream below exists, the other remedy is a pairing over it. The remedy is written here and in the manual text the pair-status slice ships, beside the word `unmeasured`. The status output prints no guidance: the agreed output rule of section 3.1 stands.

The manual's split-pairing example today is a plaintext link, `ws://<fleet address>:7789/agent`. The pair-status slice replaces it with the `wss` shape only.

**Later, not in this slice: an SSH stream the check opens itself.** The agent link could be carried over SSH. That would be proven only by a stream bound to the connection the token travels on, with each part proved as follows:
- **The session:** the check opens the SSH connection itself, to the verified destination. Host key checking is strict, against a known-hosts list holding only the fingerprint the preflight verified, so the live session's own key exchange proves the host key.
- **The configuration:** the user's SSH configuration is not read, so nothing in it can redirect the destination or add a forward. Agent forwarding, X11 and every other forward are off.
- **The remote end:** the token travels only on a direct stream that same session opens to the fleet box's agent endpoint, the one the trusted `--agent-url` names. It is never a listener on the server box.
- **The lifetime:** the stream closes when the check or the step ends.

It needs its own decision, scenarios and review before any slice builds it.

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
| D11 | Where the expected addresses come from, and missing evidence | The server origin is the effective `CCRC_ORIGIN` through `ccd/ccrc#_box_unit_env`, or `--server-url` when the box configures none. The agent endpoint is an independently supplied `--agent-url`, never inferred. The only record is the existing pending record, which binds both for a resume. A pairing made by hand is verified read-only, never adopted or rotated. Missing evidence for a complete pair answers `unmeasured` (13) before any token is sent (sections 3.2 and 3.4) | Agreed |
| D12 | The command forms | `ccrc pair preflight`, `ccrc pair status` and `ccrc pair connect`, with `--agent-url` and `--server-url` as separate flags and no `--settings`; bad forms exit 2 (section 3.3) | Agreed |
| D13 | The agent link must protect the token | In this slice the token is presented only over `wss`, verified on that connection's own TLS handshake, with no proxy and no redirect followed. Any `ws` endpoint, loopback included, and any unproven channel answers `unmeasured` (13) before anything is sent, every file untouched. No configuration, socket table or process is read as proof. A `wss` pairing reads `paired` with no rewrite. An SSH stream the check opens itself is a later option, with its proof requirements stated (section 3.5) | Agreed |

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
| TBD-pair-status-evidence | Both sides complete and agreeing, with no `--agent-url`, or with a box that configures no origin and no `--server-url` | Run the status check | It answers `unmeasured` (13), sends the token nowhere, and writes nothing |
| TBD-pair-status-address | Both sides complete, the fleet box's `CCRC_SERVER_URL` differing from the server origin, or the server box's `CCRC_AGENT_URL` differing from `--agent-url` | Run the status check | It answers `mismatch` (11) with `keys` naming that key, sends the token nowhere, and writes nothing |
| TBD-pair-first | Two installed boxes that are not paired | Run the pairing step | Each side is written once at 0600 and the status reads paired |
| TBD-pair-keep | A valid pairing, or a mismatch | Run the pairing step again | A valid pairing is unchanged; a mismatch is reported, names the keys and writes nothing |
| TBD-pair-secret | Any run of the step or the check | Inspect output, logs, arguments, child environments, standard input and a settings export | The token appears in none of them |
| TBD-pair-resume | A step interrupted after one commit, for the same verified pair of hosts | Run the status check, then the step again | The status reads exactly `{"status":"not-paired","interrupted":"one-side"}`. The proof in section 2.2 holds, only the missing side is committed with the same token, nothing is overwritten or rotated, and the status reads paired |
| TBD-pair-resume-none | A step interrupted after the pending record, before either commit | Run the status check, then the step again | The status reads exactly `{"status":"not-paired","interrupted":"record-only"}`. The proof holds, and both sides are committed with the recorded token: no regeneration and no rotation |
| TBD-pair-transport-plain | A complete, agreeing pair whose agent endpoint is plaintext `ws` on another host, not a loopback address, given as `--agent-url` | Run the status check, then the pairing step | Each answers `unmeasured` (13). The endpoint sees no connection, no token is sent, the step generates no token, and nothing is written |
| TBD-pair-transport-redirect | A complete, agreeing pair whose agent endpoint answers the upgrade request with a redirect, with a proxy set in the environment | Run the status check | It answers `unmeasured` (13). The redirect's target and the proxy see no connection, and no token is sent |
| TBD-pair-transport-unproven | A complete, agreeing pair over `wss` whose certificate the store does not trust, or whose certificate names another host | Run the status check | It answers `unmeasured` (13), no token is sent, and nothing is written |
| TBD-pair-transport-loopback | A complete, agreeing pair whose agent endpoint is `ws` on `127.0.0.1`, standing for an SSH local forward made by hand | Run the status check | It answers `unmeasured` (13). The endpoint sees no `hello` frame, and both boxes' files are byte-identical |
| TBD-pair-transport-kept | A pairing over `wss` with a certificate the trust store holds | Run the status check | It answers exactly `{"status":"paired"}` (0), and both boxes' files are byte-identical |
| TBD-pair-resume-elsewhere | A proven interrupted transaction, re-run with a different `--agent-url` or server origin than its pending record names | Run the step again | It answers `mismatch` (11) and writes nothing on either box |
| TBD-pair-cleanup | A step interrupted after both commits, before the record is removed | Run the status check, then the step | The status reads exactly `{"status":"paired"}` from the committed sides, and the step verifies both against the record and only removes it, rewriting neither side |
| TBD-pair-unknown-side | One readable side with no pending record, or with a pairing id, host key, destination or digest that does not match | Run the pairing step | It answers `mismatch` (11) and writes nothing on either box |
| TBD-pair-unreadable-side | A side or the pending record that cannot be read | Run the status check, then the step | The status answers `unmeasured` (13), and the step exits 13 and writes nothing |
| TBD-pair-fleet-install | A first `--role fleet` install with no terminal | Install, then run the pairing step on the server box | No token is asked for, typed or pasted; the fleet box reads `not-paired` until the step writes it, then `paired` |
| TBD-pair-unpaired-agent | A fleet box installed with no pairing committed | The server, or any caller, connects to its agent with or without a token | The agent answers no fleet frame and refuses the connection until a pairing is committed |
| TBD-pair-handoff | A new host key or a locked key | Run the pairing step | It stops, prints the operator's command, exits 14, and a re-run re-checks the status |

## Where things stand

### Agreed

The contract in #5568: one installer-owned step on the server box, one read-only status with five words, the read-only SSH preflight, no plain-text token handover, a valid pairing kept and a mismatch reported, files written once at 0600, rotation separate, the terminal hand-off, documented machine-readable words and codes, and no second settings writer. The reviewer's decisions on resuming only a proven interrupted transaction (D3), the agent route (D6) and the first fleet install with an agent that refuses work until paired (D7).

The reviewer's clarification of the status contract:
- the bare word or one JSON object, with stderr empty (D8);
- the details each answer carries, and a key present on one side with nothing to account for it counting as disagreeing (D9);
- like-for-like address comparison (D10);
- where the expected addresses come from, and missing evidence answering `unmeasured` before any token is sent (D11);
- the command forms and their flags (D12);
- the agent link carrying the token over verified `wss` only in this slice, with every `ws` endpoint answering `unmeasured` untouched, and the SSH stream left for later (D13).

### Waiting on you

Nothing in this clarification. The SSH stream of section 3.5 needs its own decision before any slice builds it.

### Later

Rotating the token, and pairing several fleet boxes with one server.
