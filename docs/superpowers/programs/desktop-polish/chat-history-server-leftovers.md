# Task 6l: the task note (desktop polish wave 245, run 5998, `chat-history-server-leftovers`)

The note for the completion plan's Task 6l, written by its worker for the coordinator to fold into the ledger row
`chat-history-server-leftovers`. Each claim says whether it was **measured** (in a test run by this task, or on the
tree) or **inferred**. It describes the tip this wave hands off.

## 1. What was built

| Piece | Where | Basis |
|---|---|---|
| A bounded read may ask for bytes only: `ReadFromReq` gains `bytesOnly?: true`, documented beside `maxBytes`, with one line in the response-shape comment. Additive: no new op, no ready-frame word, no `FLEET_PROTO` bump, nothing in `shared/api.ts` | `shared/agent-protocol.ts` | Measured: the diff; `shared/api.ts` is untouched |
| The agent accepts `bytesOnly` only as the literal `true` beside a valid `maxBytes`; any other shape is a malformed frame (`bad-request`), the stance the `maxBytes` field already takes | `agent/src/server.ts#validateReq` | Measured: the agent cases for `false`, `1`, `'yes'`, no `maxBytes` and an invalid `maxBytes` |
| With `bytesOnly`, the agent answers `dataB64`, `size` and `ident` and no `data`, and skips the UTF-8 decode; without it every answer is what it was, key for key | `agent/src/fileops.ts#readFromMeasured`, `agent/src/server.ts#readFromPayload` | Measured: characterization cases for the old bounded and unbounded answers |
| The server's byte reader sends `bytesOnly: true`; its reading of the answer is unchanged (it trusts `dataB64` alone), so an older agent that answers both fields is read the same, through the one reader | `server/src/remote/io.ts#readFileFromBytesMeasured` | Measured: fake-client cases for an older agent's answer, a bytes-only answer, a `data`-only answer (still `unreadable`) and absence |
| A window read that came back with fewer bytes than its range falls back to main's decoded read, as an unreadable read does. The fix is in the consumer; the adapter keeps the short answer it received | `server/src/transcript/tail.ts#readWindow` | Measured: the real-wire case below |
| A window where some reads carry an identity token and some carry none is a split: re-read once from a fresh stat, then unmeasured. A window where no read carries one (an older agent) still joins, as before | `server/src/transcript/tail.ts#readWindow` | Measured |
| The tailer's numbers are named for what they count: `receivedEnd` (the file position just past the last byte received, held bytes included) and `wholeLinesEnd` (the end of the last whole line, the number the events frame reports). No number on the wire moves | `server/src/transcript/tail.ts#TranscriptTailer` | Measured: the only listener (`sessionws.ts`) reads the value by position |

## 2. The bytes a session open's backlog read moves over the agent link

**Measured.** A real in-process agent and a real client over loopback; a synthetic transcript of about 3 MiB (assistant
records with quotes, backslashes, code and non-ASCII text, and user records). While `readBacklog(fleet.io, file, 50)`
runs, the byte length of every `res` message the client receives is summed (a spy on the `ws` socket's `message`
event, frames filtered on `t: 'res'`). The window is four reads of 256 KiB, 1,048,576 bytes.

| Tree | Bytes moved | Ratio to the window |
|---|---|---|
| `main` at `12c11c4709` | 2,644,114 | 2.522 |
| this branch | 1,398,407 | 1.334 |

The branch sits on base64's floor of 4/3. The case is committed (`transcript-backlog-leftovers.test.ts`, "the bytes a
session open moves over the agent link") and fails above 1.4 times the window, printing the three figures. It measures
the backlog read of a session open, not the whole open: the open's helper scan over the bytes before the window reads
through the same bounded reader and gains the same saving (**inferred** from the code path; not measured).

## 3. Red first

Each case was written and run before its fix, and failed for the reason named. **Measured.**

| Limit | Case | Red on the old code |
|---|---|---|
| Both fields on every bounded read | agent: a bytes-only read answers no `data` key (3 cases); server: the request frame carries `bytesOnly: true`; the link-bytes case | `to not have property "data"`; the frame lacks the field; ratio 2.522 |
| Malformed `bytesOnly` shapes | agent: `false`, `1`, `'yes'`, no `maxBytes` | `res.ok` true (the old agent ignored the field) |
| A short read through the remote adapter | real wire: a stat that reads 100 bytes past the file (a file that shrank after the server's stat), a 600 KiB file so only the last of three reads is short | `measured` false, no events |
| A tokenless read beside a tokened one | a wrapped local adapter: one read tokened and one not, on every attempt; and on the first attempt only | joined with 50 events; read once where twice was owed |
| The tailer's offset across multibyte text | a whole line of emoji and CJK text, then a held line cut one byte into a three-byte character | green on main, a characterization; its power is its mutants (§4) |

Existing pins changed where the plan changes what they pinned, and each commit says so:
`transcript-backlog-seam.test.ts`'s short-read case (it pinned the unreadable answer the short-read fix removes; it now
expects main's read), `transcript-older-page.test.ts`'s "no binding when one read carried no token" (it pinned the
joined mixed window the split rule removes; it now covers an all-tokenless window, still joined, and a new case pins the
mixed window as split, re-read and bound), and the request-frame pins in `remote-io.test.ts` and
`delegation-wave3.integration.test.ts` (the frame now carries `bytesOnly`).

## 4. Mutation table

Each change was reverted alone, the named case went red, and the change was restored. **Measured.**

| Change removed | Case that goes red |
|---|---|
| The agent still answers `data` under `bytesOnly` | agent: three no-`data` cases; server: the link-bytes case (2,644,114 bytes, ratio 2.522) |
| The server does not send `bytesOnly` | `remote-io-readfrom-bytes-only`: the request frame case; the `remote-io` and `delegation-wave3` frame pins; the link-bytes case |
| `validateReq` accepts `bytesOnly` without `maxBytes` | agent: the no-`maxBytes` case |
| `validateReq` accepts a value other than `true` | agent: the `false`, `1` and `'yes'` cases |
| A short read answers unreadable again | seam: the short-read case; leftovers: the real-wire case |
| The tokenless-beside-tokened condition | leftovers: both mixed-window cases; older-page: the mixed window is split |
| The emitted offset counts the whole lines in characters | tail: the multibyte pin |
| The held bytes counted in characters | tail: the multibyte pin (it survived the pin's first form; the pin was cut one byte into a character until it went red) |
| The tailer reports the received end, not the whole-lines end | tail: four cases (the frame inside a held line, the multibyte pin, both resume cases) |

## 5. Departures

None from the plan's text. One process slip, reported: in the first half of the work, a subagent added a temporary
print line to a test with a shell edit rather than the file tools, and removed it before the commit; nothing of it is in
the tree.

## 6. Left as it is

- The link-bytes bound has about 0.07 of headroom over base64's floor. A change that grows the window or the frame
  envelope could trip it; the failure prints the figures. **Inferred.**
- The agent's `ReadFromResult` success arm carries `data?` for every caller rather than a separate bytes-only arm. Its one
  consumer handles both. **Measured.**
- A short or mixed window now costs one more read than before: the decoded fallback, or the one re-read. The fallback
  answers no older-page binding, as main's read carries none. **Measured** on the tree; no timing taken.
- The tailer's one listener (`server/src/sessionws.ts`) still calls the reported number `newOffset`. It reads it by
  position, so nothing is wrong; the rename was left out because that file is on the growth list and was not this
  wave's to claim. A one-word follow-up. **Measured.**
- Review: the two task reviews and the whole-branch review (Opus) approved with no Critical or Important finding. Their
  minor wording findings are fixed on this tip; the four the whole-branch review triaged as parked (the `data?` arm, the
  bound's headroom, the shell-edit slip, the two window fixes in one commit) need nothing before merge.
