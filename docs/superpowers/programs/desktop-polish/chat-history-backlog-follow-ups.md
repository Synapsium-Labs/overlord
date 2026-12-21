# Task 6o: the task note (`chat-history-backlog-follow-ups`)

The note for the completion plan's Task 6o, the follow-ups of Task 6l's review plus one older fault on `main`, written by
its worker for the coordinator to fold into the ledger row `chat-history-backlog-follow-ups`. Each claim says whether it
was **measured** (in a test run by this task, or on the tree) or **inferred**. It describes the tip this task hands off.
Nothing on the wire, in the paging continuation or on screen changes.

## 1. What was built

| Piece | Where | Basis |
|---|---|---|
| The decoded fallback holds its offset at the end of the last whole line, not at the read's size. A writer mid-append no longer leaves the tailer starting inside a record with an empty carry, which lost the rest of that record | `server/src/transcript/tail.ts#decodedBacklog` | Measured: the red cases below |
| The unterminated last line of a decoded read is neither parsed for events nor for helper facts: a record is a line ending in a newline the read returned, as `frameBacklog` frames it | `server/src/transcript/tail.ts#decodedBacklog` | Measured: the complete-JSON-without-newline case |
| `recordsEndOf`, one small pure helper: the byte offset just past the last newline of a decoded read, counted from whichever end of the read is faithful (the head, clamped at the size, unless the text begins with U+FFFD; else the end unless it ends with U+FFFD; both broken: the smaller). No new read | `server/src/transcript/tail.ts#recordsEndOf` | Measured: the edge cases below |
| A real-wire case for the short read, built from multi-event records, so it separates main's read (exactly `lastN` events) from a joined zero-padded window (the whole oldest record) | `server/test/transcript-backlog-leftovers.test.ts` | Measured |
| The link-bytes case also asserts a lower bound: the window's bytes did cross the link | `server/test/transcript-backlog-leftovers.test.ts` | Measured (an assertion, not a guard) |
| The stale "one optional field" words (a comment and a test title) say two: `maxBytes` and `bytesOnly` | `server/test/delegation-wave3.integration.test.ts` | Measured: the regex beside them pins both |
| The session stream's one `events` listener names its offset `wholeLinesEnd`, as the tailer does. The wire field stays `offset`; no line added | `server/src/sessionws.ts` | Measured: the diff |

## 2. Red first

Each case was written and run on the old code before its fix, and failed for the reason named. **Measured.**

| Case (`transcript-backlog-seam.test.ts`, the decoded fallback) | Red on the old code |
|---|---|
| A writer mid-append: whole lines then an unterminated fragment; offset at the last whole line; a tailer there delivers the record whole | `expected 324 to be 294` (the read's size, not the end of the last whole line) |
| A last line that is complete JSON lacking only its newline: not parsed, delivered once when the newline lands | `expected [ 'one', 'two' ] to deeply equal [ 'one' ]` |
| The fragment ends partway through a 3-byte CJK character: offset still the end of the last whole line | red; the run printed one failure text for this case and the next together: `expected 288 to be 147` |
| The fragment ends partway through a 4-byte emoji: the same | red, `expected 288 to be 147` (shared with the line above) |
| A read that begins mid-character (a transcript over the window) with an ASCII tail: offset exact (the count from the end) | `expected 1048818 to be 1048788` |
| Both edges broken: the smaller of the two counts, 2 bytes before the true end | `expected 1048818 to be 1048675` |
| A file that is one unterminated line, read decoded, answers no event at offset 0 | `expected [ { kind: 'user', uuid: 'u1', …(2) } ] to deeply equal []` |
| No newline at all after a non-zero start: offset stays the size | Green on the old code: a characterization (main's rule, kept) |
| A file that ends in a newline answers its size | Green on the old code: a characterization (main's behaviour where nothing is unterminated) |

Review fix round 1 (run 6081) added these, each written and run before its change or by its mutant (§3):

| Case | Red text |
|---|---|
| A file that ends in a newline with a lone invalid byte inside an earlier line answers its size (the head count, one bad byte decoding to 3 bytes, passed the end of the file). Run on the tip before the clamp | `expected 296 to be 294` |
| A read that begins on a character boundary and ends inside a multi-byte character answers the exact end of the last whole line | Written green; goes red only by its mutant (§3) |
| An unterminated last line that carries a helper fact gives no helper fact | Written green; goes red only by its mutant (§3) |

The new real-wire case (`transcript-backlog-leftovers.test.ts`, "the short last read answers exactly lastN events of
multi-event records") was written green on the tip and proved by its mutant (§3): with the length check in `readWindow`
dropped it fails with `expected 52 to be 50`. It is not red on old code because the length check is already there; its
power is that mutant.

## 3. Mutation table

Each change was reverted alone with the file tools, the named case went red, and the change was restored and the file
re-run green. **Measured.** The review of the landed head (review 6088) rebuilt the mutants and found four rows naming
fewer red cases than the tip measures; those rows are corrected below from its measurements (the coordinator's ledger
correction, not the worker's run). No row claimed a mutant stays green where it goes red.

| Change removed | Case(s) that go red |
|---|---|
| The offset hold: `decodedBacklog` reports `res.size` again | nine seam cases: the mid-append case, the complete-JSON case, both multi-byte cut cases, the mid-character-head case, the both-edges case, the one-unterminated-line case, and the two the fix round added, the clean-head case (`expected 1049256 to be 1049115`) and the helper-fact case (`expected 836 to be 492`) |
| The unterminated-line exclusion: the last unterminated line is parsed again (offset hold kept) | the complete-JSON-without-newline case (`expected [ 'one', 'two' ] to deeply equal [ 'one' ]`), the one-unterminated-line case, and the helper-fact case (`expected [ 'one', 'launched', 'launched' ] to deeply equal [ 'one', 'launched' ]`). The partial-JSON case stays green, as a malformed fragment parses to nothing |
| The edge rule always counts from the head | the mid-character-head case (`expected 1048792 to be 1048788`) and the both-edges case (`expected 1048681 to be 1048675`) |
| The edge rule always counts from the end | both multi-byte-cut cases (`expected 145 to be 147`) and the clean-head case (`expected 1049113 to be 1049115`). The both-edges case stays green, because the smaller of the two counts is the end's there |
| The short-read length check in `readWindow` dropped (`!r.ok` only) | the new real-wire case (`expected 52 to be 50`), the seam suite's short-read case (`expected [ 'two' ] to deeply equal [ 'one', 'two' ]`) and, on a filesystem that gives identity tokens, the older real-wire short-read case (`expected { …(3) } to be undefined`). The new case's event count also goes red on a filesystem with no identity token, where the older case does not |
| The head count's clamp at the size dropped (`start + Buffer.byteLength(…)` alone) | the invalid-byte case (`expected 296 to be 294`) |
| The clean-head test dropped from the edge rule (`if (start === 0) return fromHead;`, so every read after 0 takes the end arm) | the clean-head, broken-tail case (`expected 1049113 to be 1049115`: 2 bytes short) |
| Helper facts built from the unterminated last line too | the helper-fact case (`expected [ 'a1', 'a2' ] to deeply equal [ 'a1' ]`) |
| The `moved >= window` assertion | Not mutated: it is an assertion, not a guard |

## 4. Verification

**Measured.** Green, run through the fleet test slice: `transcript-backlog-seam`, `transcript-backlog-leftovers`,
`transcript-backlog-tail`, `transcript-tail`, `transcript-older-page`, `remote-tail`, `delegation-wave3.integration`,
`sessionws`, `sessionws-helpers`, `sessionws-watcher-facts`, `transcript-tail-helper-facts`: 11 files, 312 tests; and,
after review fix round 1, the guards `dtbd`, `deviation-refs`, `ci-ledger-guard`, `topology-clean`, `citations`,
`anchors`: 6 files, 146 tests. The server typecheck over `server/src` and over the tests' tsconfig are both clean.

## 5. Departures

- **D-9782** (`decoded-unterminated-line`). The plan's step asks only that the decoded fallback hold its offset at the end of
  the last whole line. Holding it while still parsing the unterminated last line would deliver that line twice, once in
  the backlog and once from the tailer once its newline lands, so the decoded fallback also stops parsing it (for events
  and for helper facts, each pinned by its own case), the record rule the byte path already keeps by the coordinator's ruling on run 3609. A partial
  JSON line parses to no event on `main` either, so what a reader sees changes only for a last line that is complete
  JSON lacking just its newline: it is shown when its newline lands rather than at the open. No page and no
  continuation is involved: the decoded fallback answers no older binding.
- **D-9799** (`both-edges-two-bytes-short`), issued in review fix round 1. When the decoded read starts and ends inside
  multi-byte characters, the offset can stop up to 2 bytes short of the end of the last whole line; it is disclosed, safe
  (a tailer there reads a fragment that parses to nothing, then the next record whole) and pinned, with its first-frame
  step, by the both-edges case. It is defined in the dated plan beside D-9782.
- The stale "one optional field" words stood in a test title as well as in the comment the plan names; both say two.

## 6. Left as it is

- A genuine U+FFFD in a file's own text at a window's edge is read by `recordsEndOf` as a broken edge, so it counts from
  the other end instead (equally exact unless that end is broken too). A file with an invalid byte sequence inside a
  line decodes to a different length than it holds, which `recordsEndOf` cannot see: there the count from the head can
  over-report and land inside the unterminated last line, the fault this task closes, so a transcript writer's valid
  UTF-8 is what that count rests on. The count from the head is clamped at the size, so a file that ends in a newline
  with an invalid byte in an earlier line answers its size, as main's read did, and never an offset past its end
  (**measured**: the invalid-byte case and its mutant). A file with an invalid byte that does not end in a newline can
  still over-report into the unterminated last line. The decoded fallback is the rare path (an older agent, or a file
  that shrank under the read); the byte path is exact. **Inferred**, not measured, apart from the clamped shape.
- Under both edges broken, the offset may land up to two bytes before the true end of the last whole line, on `}` and
  the newline (**D-9799**): a tailer started there reads a fragment that parses to nothing, and the next record whole.
  **Measured** for a 3-byte character cut one byte in (two bytes under, pinned, and a tailer started there delivers the
  record whole, in the both-edges case); **inferred** for the other cuts. With both edges broken the smaller count is
  always the count from the end, since a decode never makes text shorter in bytes. The whole-branch review fuzzed the
  helper over 200,000 random reads against the exact byte answer: never past the true line end, at worst two bytes
  short (**inferred** here: the reviewer's scratch run, not committed). One more residue of the same shortfall: a
  resume's helper scan, which holds no `cut` and drops the unterminated last piece before its end, can lose the helper
  fact of a last record when the decoded fallback ran with both edges broken and the client reconnects before the next
  `events` frame (the whole-branch review's F4; rare, and carried by the coordinator). **Inferred.**
- The count from the end is exact only when the read covered the whole range `[start, size)`: a file cut during the read
  comes back short and that count over-counts by the missing bytes, as main's answer of the size did (the size is
  measured before the read, as the follow-up candidate below says).
- The decoded fallback still cuts its events at exactly `lastN`, as main does, where the byte path emits the oldest
  covered record whole; the new real-wire case relies on that difference (50 events against 52). **Measured.**
- Older than this task, outside its files, and no worse than `main` (the whole-branch review's observation; **inferred**
  from the code, not measured): the remote adapter's decoded read (`server/src/remote/io.ts#createIo`, its
  `readFileFromMeasured`), given an answer with no `size`, falls back to the decoded text's byte length without the start
  offset, though every agent sends `size`; and both adapters measure the size before reading, so a file cut short
  between the two answers a size that is too large. A candidate follow-up ticket for the coordinator.
- The decoded fallback still reads `[start, size)` as one decoded read and offers no older page; that was the brief's
  settled line.
