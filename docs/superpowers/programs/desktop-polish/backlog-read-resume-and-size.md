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
| `nl <= 0` in place of `nl < 0` (the plan's "a truthiness test in place of `nl >= 0`": both reject a newline at index 0, the empty completion of a seam one byte short, so they are equivalent on the named case) | one byte short | `expected [] to deeply equal [ 'a1' ]` |
| The head and the completion decoded apart and joined as strings | inside a character | `expected [ '���本語 done' ] to deeply equal [ '日本語 done' ]` |

## 3. Carry 3: the decoded backlog checks its read against its size (D-9860)

| Piece | Where | Basis |
|---|---|---|
| After a successful decoded read there are two checks. A pure check: data bytes fewer than `res.size - start` means `'shrank'` (a decode never makes text shorter in bytes, and both adapters decode with `Buffer#toString('utf8')`). Then a second stat: not ok, or a size below `res.size`, means `'shrank'`. A size at or above it is growth, and is answered as before | `server/src/transcript/tail.ts#decodedBacklog` | Measured |
| `'shrank'` is read once more from a fresh stat, sharing the split arm's attempt count. On the second attempt it gives the split arm's answer, moved unchanged into one helper both arms call | `server/src/transcript/tail.ts#readBacklog` | Measured: the two split cases below, green before and after the move |
| `recordsEndOf`'s comment now says a read cut during the read is refused, not over-counted, when the cut is above the decode's inflation margin (narrowed in fix round 1, F2) | `server/src/transcript/tail.ts#recordsEndOf` | Measured: the diff |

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
  is not affected. Left for that follow-up. On the same arm the answer's `scanEnd` is the window's start, which is past
  the file's end, as on main. The review of run 6195 found that this leaves no wrong offset of the kind this wave fixes,
  and the follow-up stays parked (call 6029).
- **A cut the decode hides, then a regrowth past the first size** (review 6195 F2, accepted as a limit, call 6029).
  **Inferred from the code**, and reproduced by the review's three lenses. The cut must be no larger than the decode's
  inflation (a few bytes, when the window starts inside a multi-byte character, so `recordsEndOf` counts from the end).
  The file must then regrow past its first size during the same read. Then both checks pass: check 1, because the decoded
  replacement characters hide the cut; check 2, because the file regrew. The answered offset falls a few bytes inside the
  line the later append completes. Main gives the same answer, so this wave does not make it worse. Closing it would need
  the file's identity, which a stat and a length do not carry. So the claims are narrowed instead. Check 1's comment,
  `recordsEndOf`'s comment and the plan's Review Focus 4 now say these checks hold "above the decode's inflation margin".
  An append-only transcript is not cut by a few bytes and regrown inside one read.
- **The scan's byte bound.** The header now names the forward read beside `HELPER_SCAN_BYTES`. `cost.bytes` counts only
  the completion's `nl + 1`, so a forward read that finds no newline moves up to 256 KiB and counts none. Only tests read
  `cost`.
- **Time of check between the backward head and the forward completion.** These are two reads, so a file rewritten
  between them would join bytes that are not adjacent. This is the same class `walkBack` already accepts: transcripts are
  append-only, and a spliced line almost surely fails to parse.
- **The split-then-shrink case pins 8 byte reads** (`readWindow`'s chunking). That count is what proves the shared attempt
  count; a later chunking change would edit one number.
- **`coord/mirror.ts`** also pairs a decoded read's `size` with its data for cursor arithmetic. Not this wave's.
- **`begin`'s reset of the completion's bytes on a restart** is now pinned by a case (fix round 1, F3, section 7). The
  code is unchanged.
- **The no-double delivery** is now proven by a case that can fail (fix round 1, F4, section 7). It replaces the
  characterization "the resumed tailer … delivers no helper fact once the record lands", which passed on main and under
  every mutant.
- **The "nothing goes unhandled" half of the forward-read-throws case** (review 6195 F5). It cannot fail on its own: the
  case awaits the pump, so with the catch removed it turns red earlier, on the awaited rejection
  (`Error: the link dropped the forward read`). The awaited rejection is what catches that mutant. The
  `unhandledRejection` assertion is a second witness, not an independent test.

## 7. Fix round 1 (review run 6195, call 6029)

| Finding | Ruling | What changed | Basis |
|---|---|---|---|
| F1: the carried-whole guard in `completeCut` was unpinned | fix | `helper-scan.test.ts`, "(fix round 1, F1) a resumed seam inside a line longer than two reads". A 700 KiB launch line, the seam 450 KiB in, no `cut`. Exactly one forward read at the seam, the exact `cost.reads` and `cost.bytes` (the newline counted once), fact `a1` | Measured: the guard removed gives `expected [ ...(2) ] to deeply equal [ { offset: 591870, max: 262144 } ]`; no other case goes red |
| F2: a cut the decode hides, then a regrowth | accepted as a limit | Comments narrowed in `tail.ts` (check 1 and `recordsEndOf`) and in the plan (Review Focus 4, Task 3's check 1). The plan's "up to 4 bytes" now matches the code comment. A line added in section 6 | The diff |
| F3: `begin`'s reset untested | fix, by a case (no code change) | `helper-scan.test.ts`, "(fix round 1, F3) a restart forgets the first seam's completion bytes". Seam A completes, a backward read fails (`unreadable`), and seam B restarts the scan with a forward read that fails. Line A's completion would close B's head into a valid record, so stale bytes would surface id `b1` | Measured: the reset removed gives `expected [ 'b1' ] to deeply equal []`; no other case goes red |
| F4: the no-double case only characterized | fix | `transcript-backlog-resume-size.test.ts`, "the scan from the decoded offset and a tailer from the same offset deliver the helper fact exactly once". Its title no longer calls it a characterization. The tailer sees none, and the scan's and the tailer's ids together are exactly `['a1']` | Measured: the `completeCut` call removed gives `expected [] to deeply equal [ 'a1' ]` (with 9 other cases) |
| F5: the unhandled half cannot fail alone | say so | A line in section 6 | Measured by the review |
| F6: shrink then split untested | fix | `transcript-backlog-resume-size.test.ts`, "(fix round 1, F6) a shrink then a split ends unmeasured". One decoded read, 4 + 4 byte reads, unmeasured | Measured: the split arm's bound loosened (`w.kind === 'split' && attempt < 3`) gives `expected 12 to be 8`. The review's mutant (`attempt < 3` on the shrink arm) does not reach this case, because its second attempt takes the split arm. That mutant stays caught by "a file that shrinks under every decoded read" and "a split then a shrink" (`expected 3 to be 2`) |
| F7 (a) | fix | The runs below | Measured |
| F7 (b) | fix | The plan's Task 3 check 2 now says "up to 6 bytes when the read begins inside a character, 2 more when it ends inside one" | The diff |
| F7 (c) | say so | Section 2's mutant row says the two wordings are equivalent on the named case | |
| F7 (d) | fix | The plan's Red-first line names the clause the call-6008 amendment removed | The diff |
| F7 (e) | say so | See below | |
| F8 | accepted, no change | | |

**Red first and the commits (F7 e).** No history is rewritten. e6a36978f9 carries item 1's tests and its fix together, and
8c50db560d carries item 3's tests and its fix together. Red first was measured against main's readers: the tip's test
files were run with `helperScan.ts` and `tail.ts` checked out at ca8db85ffc. The review of run 6195 reproduced that
measurement (14 failed, 37 passed: 7 and 7). Fix round 1's cases (commit 699c4b1625) pin guards already in the tip's code,
so each is proven by its mutant, not by a run on main.

**The verification runs (F7 a).** All runs go through `ccrc test --` from `server/`, vitest with `--maxWorkers=2`, in the
foreground.
- At 686e734410 (the first wave-done): 16 files, 463 tests pass. They are the changed suites, some of the suites that
  import either reader, and the guards `dtbd`, `deviation-refs`, `ci-ledger-guard`, `topology-clean`, `citations` and
  `anchors`. That run's exact file list was not kept; the fix round's run below names every file. `tsc -p tsconfig.json` and `tsc -p test/tsconfig.tests.json` both exit 0, and
  `.github/ci/ledger-guard.mjs` answers ok. The PR's fast CI run 49888670622 on that head: success.
- At 542760ac7f (fix round 1's code; the commit after it changes only this note, the plan and one test title): 18 files,
  620 tests pass, 8 skipped. The files: `helper-scan`, `transcript-backlog-resume-size`, `sessionws-helpers`,
  `sessionws-watcher-facts`, `ccrc-update-phases`, `transcript-backlog-leftovers`, `transcript-backlog-seam`,
  `transcript-backlog-tail`, `transcript-continuation`, `transcript-older-page`, `transcript-tail-helper-facts`,
  `transcript-tail`, and the guards `dtbd`, `deviation-refs` (against origin/main fetched that hour), `ci-ledger-guard`,
  `topology-clean`, `citations` and `anchors`. Both typechecks exit 0, and the ledger guard answers ok with its layout
  ok. The round had a scoped review on Opus. It found one false plan sentence (Review Focus 4 had dropped the
  second-read answer) and three wording points, all fixed in that last commit.
