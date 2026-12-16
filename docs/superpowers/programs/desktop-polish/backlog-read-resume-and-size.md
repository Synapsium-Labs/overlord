# Wave 260: the task note (`backlog-read-resume-and-size-carries`)

The note for desktop polish wave 260, the first of wave 248's two review follow-ups, written by its worker for the
coordinator to fold into the ledger row `backlog-read-resume-and-size-carries`. Plan:
`docs/superpowers/plans/2026-12-16-backlog-read-resume-and-size.md`. Each claim says whether it was **measured** (in a test
run by this wave, or on the tree) or **inferred**. Nothing on the wire changes: no new frame field, no agent op, no change
to what the agent sends, and `FLEET_PROTO` stays.

## 1. The three carries, measured on main (ca8db85ffc)

Measured with a throwaway probe test on made-up fixtures, kept out of the tree.

| Carry | Class | Before (main) | Outcome |
|---|---|---|---|
| 1. A resumed stream's helper scan when the decoded backlog's offset fell 1 or 2 bytes short (D-9799) | Defect, rare | Backlog offset 1048675 against a true end of 1048677. A scan with its seam at that offset found no helper fact, and at the true end it found `a1`. The resumed tailer found none | Built (§2) |
| 2. The remote decoded read given an answer with no `size` | Proof gap, unreachable | A stub client that leaves `size` out: the size is taken as the text's byte length, so the offset is 238 bytes short at a 1 MiB + 242 byte file. Clean head: the offset is 1048576 against a true end of 1049115 | Closed with evidence, no code (§4) |
| 3. A file cut short between the size read and the data read | Defect, rare | Local adapter: size 443 with 433 data bytes. Backlog with a straddling start: a 200-byte cut answers 1048811 against a true end of 1048611 and a size of 1048618, past the size (the tailer answers `rotated`). A 10-byte cut answers 1048768 against 1048758, inside the unterminated line, whose record was then lost from the chat | Built (§3) |

## 2. Carry 1: the scan completes the line its seam cuts (D-9861)

| Piece | Where | Basis |
|---|---|---|
| A seam with no `cut` that falls inside a line has that line completed by one forward byte read, `readFileFromBytesMeasured(file, seam.end, READ_FROM_MAX_BYTES)`, up to its first newline. The head's raw bytes and the completion are joined, then decoded once | `server/src/workflows/helperScan.ts` (`completeCut`, `linesOf`) | Measured |
| A forward read that fails, throws or holds no newline leaves today's behaviour: the head is dropped, the seam is kept, no end is invented, and no stop is recorded. A throw is caught, so no rejection goes unhandled from the pump nobody awaits | the same | Measured |
| Accounting: the read takes no quota unit and sets the in-flight mark. It adds 1 to `cost.reads` and `nl + 1` to `cost.bytes`. One reading can make five reads, once per seam, so the scan's byte bound is `HELPER_SCAN_BYTES` plus at most one `READ_FROM_MAX_BYTES` | the same | Measured (the mid-line tiling case); the bound is inferred from the code |

Scope, **inferred from the code**:
- The forward read uses the backward walk's byte reader. On an agent whose byte reader answers `unreadable` (an older
  agent), the scan stops at its first backward read and the completion never runs. The fix helps where the resume's byte
  reader works and the backlog went decoded on a short read.
- A backlog that answered unreadable or split hands over `scanEnd` at the file's size with no `cut`. When that file ends
  in an unterminated line, the completion runs on the backlog's own scan too, and reads what was appended past the size.
  With no newline there, behaviour is as before. With a newline there, the scan parses the completed line. The tailer
  starts at the same size and reads the rest of the line as a fragment that parses to nothing. So the fact is found
  once, where before it was lost.

Red first, run on main (`transcript-backlog-resume-size.test.ts` and `helper-scan.test.ts`: 7 failed, 36 passed).
**Measured.**

| Case | Red on main |
|---|---|
| The resumed scan at a both-edges decoded offset finds the last record's helper fact | `expected [] to deeply equal [ 'a1' ]` |
| A seam one byte short completes with an empty cut | `expected [] to deeply equal [ 'a1' ]` |
| A seam inside a character decodes that character once | `expected [] to deeply equal [ '日本語 done' ]` |
| A mid-line resumed seam: the reads below it tile the file once, and one forward read at the seam completes the cut line | `expected [] to deeply equal [ { offset: 1855455, max: 262144 } ]` |
| A forward read that fails / that throws (the forward-read count) | `expected [] to have a length of 1 but got +0` |
| A forward read with no newline in its bound (the forward-read count) | `expected [] to deeply equal [ { offset: 197, max: 262144 } ]` |

The following pass on main and still pass: a seam on a line boundary makes no forward read, the resumed tailer delivers
no helper fact once the record lands (the fact is not doubled), and the amended tiling case.

Mutants: each was applied alone, its named case went red, and it was restored. **Measured.**

| Mutant | Case | Red text |
|---|---|---|
| The call to `completeCut` removed | both-edges | `expected [] to deeply equal [ 'a1' ]` |
| The last-byte test removed (always reads forward) | line boundary | `expected 1 to be +0` |
| A failed read sets `cost.stop = 'unreadable'` | forward read fails | `expected 'unreadable' to be 'start'` |
| The catch in `completeCut` removed | forward read throws | `Error: the link dropped the forward read` |
| `nl <= 0` (a truthiness test on the completion) in place of `nl < 0` | one byte short | `expected [] to deeply equal [ 'a1' ]` |
| The head and the completion decoded apart and joined as strings | inside a character | `expected [ '���本語 done' ] to deeply equal [ '日本語 done' ]` |

## 3. Carry 3: the decoded backlog checks its read against its size (D-9860)

| Piece | Where | Basis |
|---|---|---|
| After a successful decoded read there are two checks. A pure check: data bytes fewer than `res.size - start` means `'shrank'` (a decode never makes text shorter in bytes, and both adapters decode with `Buffer#toString('utf8')`). Then a second stat: not ok, or a size below `res.size`, means `'shrank'`. A size at or above it is growth, and is answered as before | `server/src/transcript/tail.ts#decodedBacklog` | Measured |
| `'shrank'` is read once more from a fresh stat, sharing the split arm's attempt count. On the second attempt it gives the split arm's answer, moved unchanged into one helper both arms call | `server/src/transcript/tail.ts#readBacklog` | Measured: the two split cases below, green before and after the move |
| `recordsEndOf`'s comment now says a read cut during the read is refused, not over-counted | `server/src/transcript/tail.ts#recordsEndOf` | Measured: the diff |

These existing cases pin the split arm's answer, green before and after the move. **Measured.**
- `transcript-backlog-leftovers.test.ts`: "one read tokened and one tokenless on every attempt: unmeasured after the window
  was read twice".
- `transcript-older-page.test.ts`: "the tailer offset of a twice-split window comes from a stat after the split, never from
  the first file's stat".

Red first, run on main: 7 of the 8 new cases failed. **Measured.**

| Case | Red on main |
|---|---|
| A cut within the unterminated tail (10 bytes) | `expected 1048768 to be 1048758` |
| A cut past the unterminated tail (200 bytes) | `expected 1048811 to be 1048611` |
| A cut the decode hides (3 bytes under a start inside a character) | `expected 1048761 to be 1048758` |
| A cut then a regrowth past the first size | `expected 1048811 to be 1049063` |
| A file that shrinks under every decoded read ends unmeasured after two | answered measured after one read |
| A split then a shrink ends unmeasured (the shared count) | `expected true to be false` |
| A file unlinked before the re-measure is missing and measured | answered measured, not missing |
| A file that grew during the read answers the read's backlog, measured | passes (a characterization) |

The 60-byte unterminated tail is ASCII, so a re-read's text does not end in U+FFFD and its count is exact, never D-9799's
2 bytes short.

Mutants: each was applied alone, its named case went red, and it was restored. **Measured.**

| Mutant | Case | Red text |
|---|---|---|
| The pure check removed | regrowth | `expected 1048811 to be 1049063` |
| The second stat removed | the hidden cut; unlinked | `expected 1048761 to be 1048758` |
| A second stat that is not ok treated as success | unlinked | answered measured, not missing |
| The `'shrank'` retry removed (unmeasured at once) | within the tail | `expected 1048808 to be 1048758` |
| An unbounded retry (`attempt < 3`) | every read; split then shrink | `expected 3 to be 2`; `expected 12 to be 8` |
| The size comparison loosened to `!==` | growth | `expected 1048967 to be 1048758` |

## 4. Carry 2: closed with evidence, no code (call 6006)

**Measured on the tree:**
- `agent/src/fileops.ts#readFromMeasured` answers `size` on every ok arm: the EOF arm, the unbounded read and the bounded
  read. `agent/src/server.ts` relays that answer. Every agent since the agent's first commit sends `{ data, size }`.
- The decoded read has six caller files: `transcript/tail.ts`, `transcript/ask.ts`, `transcript/title.ts`,
  `transcript/resolve.ts`, `watch.ts` and `coord/mirror.ts`.
- A stub client that leaves `size` out shows the fallback's cost: the figures in §1.

D-9860's checks do not cover it. A size counted from the text agrees with the text, so it passes both checks. That is
acceptable only because no agent answers without a size.

## 5. Departures

- **D-9860** (size-checked-by-the-reader). Carry 3 was recorded as "both adapters measure the size before they read". The
  adapters are left as they are. The decoded backlog checks instead, because it is the caller whose offset depends on
  size and data being paired. Changing the agent's answer would change what it sends, and older agents would still need
  the reader's check.
- **D-9861** (scan-reads-past-its-seam). A seam with no `cut` inside a line now reads forward to that line's newline, at
  most one read per seam. The tailer reads those bytes again, as a fragment that yields nothing. Amended for it:
  `helper-scan.test.ts`'s case "every read is at most READ_FROM_MAX_BYTES, ends at or before the seam, and the reads tile
  the file below it exactly once" moves its seam to a line boundary. A new mid-line case beside it pins the one forward
  read and its cost.

## 6. Left as it is (observations for the ledger)

- **A file cut below the window's start before the decoded read opens it.** **Inferred from the code**, and confirmed by
  the task review. The read answers no data with `res.size < start`. Both checks pass, and the backlog answers empty and
  measured at offset `res.size`, which never passes the file's size. This is main's behaviour. A guard on
  `res.size < size` would also send every short-read decoded fallback, D-9799's reachable path, into a retry. That is a
  behaviour change this wave's plan did not cover. The whole-branch review recommends a narrower follow-up: when
  `res.size < start`, answer `'shrank'`, pinned by one stubbed case. D-9799's path always has `res.size >= start`, so it
  is not affected. Left for that follow-up.
- **The scan's byte bound.** The header now names the forward read beside `HELPER_SCAN_BYTES`. `cost.bytes` counts only
  the completion's `nl + 1`, so a forward read that finds no newline moves up to 256 KiB and counts none. Only tests read
  `cost`.
- **Time of check between the backward head and the forward completion.** These are two reads, so a file rewritten
  between them would join bytes that are not adjacent. This is the same class `walkBack` already accepts: transcripts are
  append-only, and a spliced line almost surely fails to parse.
- **The split-then-shrink case pins 8 byte reads** (`readWindow`'s chunking). That count is what proves the shared attempt
  count; a later chunking change would edit one number.
- **`coord/mirror.ts`** also pairs a decoded read's `size` with its data for cursor arithmetic. Not this wave's.
- **No test for `begin`'s reset of the completion's bytes on a restart.** The reset is in the code and the task review
  checked it. A restart needs an `unreadable` stop, then a new seam with no `cut`, then a failed completion. A sturdier
  follow-up is to clear those bytes in `linesOf` once they are used.
- **The test "the resumed tailer … delivers no helper fact once the record lands" is a characterization.** It passes on
  main and under every mutant, because a tailer that starts mid-record cannot parse the launch line. It shows the fact is
  not doubled; it does not prove it.
