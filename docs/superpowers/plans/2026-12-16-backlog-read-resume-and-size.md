# The backlog read: the resume's helper scan and the decoded read's size (backlog-read-resume-and-size-carries)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Programme desktop-polish, run 6189, wave 260, ticket `backlog-read-resume-and-size-carries`: a closing wave, the first of
wave 248's two review follow-ups. Task note: `docs/superpowers/programs/desktop-polish/backlog-read-resume-and-size.md`.

**Goal:** a resumed stream keeps the helper fact of the last record when the decoded backlog's offset fell 1 or 2 bytes
short (D-9799), and the decoded backlog never answers an offset counted from a size its read did not reach. The third
carry, the remote decoded read's size fallback, is closed with its measured evidence and no code (call 6006): no agent
answers without a size.

**Architecture:** two small fixes in the readers that own each fact. The start scan (`workflows/helperScan.ts`, L3)
completes the line its seam cuts with one bounded forward read when it was handed no `cut` (D-9861). The decoded backlog
(`transcript/tail.ts#decodedBacklog`, L3) checks its read against the size it was answered beside, by the data's own
length and by a second stat, and a file that shrank during the read is read once more, as the split arm already is, then
answered unmeasured (D-9860). The remote adapter (`remote/io.ts`) is not changed. No wire change, no new agent op, no
server field, nothing the agent sends changes; `FLEET_PROTO` stays.

**Scope of the scan's fix (D-9861).** The forward read uses the same byte reader as the backward walk. On an agent whose
byte reader answers `unreadable` (an older agent), the scan stops at its first backward read, before the completion runs,
as it does today. So the fix helps where the resume's byte reader works and the backlog went decoded on a short read (the
file shrank under the window's byte reads), which is D-9799's reachable path.

**Tech Stack:** TypeScript (server package), vitest, the `FleetIO` port with `localIO` and stubbed adapters.

**Spec:** the wave brief (run 6189), the measurement mailed as `measured` (mail 65065), the coordinator's scope answer
(call 6006) and its plan review (call 6008); the history is the task note
`docs/superpowers/programs/desktop-polish/chat-history-backlog-follow-ups.md` (§5 D-9799, §6 "Left as it is").

## Global Constraints

- Wave 248's record rule stays: a record is a line ending in a newline the read returned, and the offset never passes the
  file's size.
- Frames stay additive and `FLEET_PROTO` does not move; an adapter never narrows a distinction it received.
- No edit to `shared/api.ts` or `server/src/fleet.ts` (another programme's claim), nor to `server/src/remote/io.ts`.
- Red first: each defect has a case red on `main` and green at the tip, and a named mutant of its guard that turns it red.
  A cut-short file is made deterministic by a stubbed read, never by timing. (The amendment for call 6008 removed this
  line's second clause, "a proof gap closed has a mutant the new case kills", because its only subject was item 2's proof
  gap, which closes with evidence and no case.)
- Fixtures: made-up values, neutral names (`lane-a`, `project-a`, agent ids `a1`, `a2`).
- Tests and typechecks only through `ccrc test -- <command>` from inside `server/`, vitest with `--maxWorkers=2`, in the
  foreground.

## Review Focus

1. A resumed seam that sits on a line boundary (every resume today but D-9799's): the scan makes no extra read and finds
   exactly what it found before. Pinned in Task 1 by a read count.
2. A forward read that fails, throws, or finds no newline within its bound: the scan goes on as today (the head is
   dropped, the seam kept, no end invented), and that read never stops the scan as `unreadable` and never leaves a
   rejection unhandled. Pinned in Task 1.
3. The fact the scan completes is never delivered twice: the resumed tailer reads only the tail of that line, which
   parses to nothing (and `foldHelperFacts` is per id, so a repeat would fold to the same fact). Pinned in Task 1.
4. A file that keeps shrinking under every decoded read, or shrinks and regrows past its first size: the backlog ends
   unmeasured when the second read is cut too, is answered from the second read when that one holds, never loops and
   never answers an offset past the size. A cut that regrows is caught
   only above the decode's inflation margin: a cut the decode hides (a few bytes, when the read starts inside a character)
   that then regrows past the first size passes both checks, as on main (fix round 1, F2; accepted as a limit, call 6029).
   Pinned in Task 3.
5. A file unlinked between the decoded read and the size re-measure: answered missing and measured, as the window's
   absent arm is. Pinned in Task 3.

## Measured on main (ca8db85ffc)

| Item | Class | Evidence |
|---|---|---|
| 1. Resume scan after a both-edges decoded backlog | Defect, rare: built (Task 1) | Backlog offset 1048675 against a true end of 1048677; the start scan with its seam at that offset finds no fact, at the true end it finds `a1`; the resumed tailer finds none |
| 2. Remote decoded read with no `size` | Proof gap, unreachable: closed with evidence, no code | Every agent since its first commit sends `size` beside `data` on every ok answer. A stub client that omits it: size answered as the data's byte length, so the backlog's offset is 238 bytes short at a 1 MiB + 242 byte file (the window's start is dropped). Task 3 does not cover it: a size counted from the text agrees with the text, so it passes both of Task 3's checks. That is acceptable only because no agent answers without a size |
| 3. A file cut short between the size read and the data read | Defect, rare: built (Task 3) | Local adapter: size 443 with 433 data bytes. Backlog with a straddling start: a 200-byte cut answers an offset past the size (the tailer answers `rotated`); a 10-byte cut answers an offset 10 bytes inside the unterminated line, whose record is then lost from the chat |

---

### Task 1: The start scan completes the line its seam cuts (item 1)

**Files:**
- Modify: `server/src/workflows/helperScan.ts` (`HelperStartScan.pump`, `HelperStartScan.linesOf`, `begin`, a new private
  `completeCut`, and the header's sentence "A resumed stream whose offset falls inside a line … loses that one line")
- Modify: `server/test/helper-scan.test.ts` (the tiling case, amended under D-9861, and one new mid-line case beside it)
- Test: `server/test/transcript-backlog-resume-size.test.ts` (new)

**Interfaces:**
- Consumes: `FleetIO.readFileFromBytesMeasured(path, offset, maxBytes)`, `READ_FROM_MAX_BYTES`, `readBacklog` (cases only).
- Produces: no new export. `HelperScanSeam` is unchanged.

Rule. In `pump`, after a successful backward read and before `linesOf` frames it, the scan completes the cut line when all
hold: `this.newest`, no backlog `cut` (`this.cut === undefined`), `seam.end > 0`, the segment will be framed (not the
carried-whole case `linesOf` returns `[]` for), the segment is not empty, and its last byte is not `10`. It reads forward
once, `readFileFromBytesMeasured(file, seam.end, READ_FROM_MAX_BYTES)`. When the answer is ok and holds a newline at index
`nl` (`nl >= 0`, so a first byte that is the newline gives an empty completion, the 1-short seam), the bytes `[0, nl)` are
kept as raw bytes in a private `cutBytes`, and `linesOf` decodes the head's raw bytes and `cutBytes` joined, once, so a
seam inside a character decodes to that character (S5). A read that is not ok, that throws (caught in `completeCut`, M2),
or that holds no newline leaves `cutBytes` unset: the head is dropped as today, the seam is kept, no end is invented, and
`cost.stop` is never set by it. One read per seam needs no flag: `this.newest` is cleared by `linesOf` right after the
framed segment, and `begin` resets it and `cutBytes` (S2).

Accounting (S3). The completion is part of the read that framed the segment: it takes no quota unit, and it sets
`inflight` while it runs, so a step during it grants one read fewer. One reading can therefore make five reads, once per
seam. It adds 1 to `cost.reads`, and `nl + 1` to `cost.bytes` when it found a newline (0 otherwise).

The backlog's own scan (S4). A backlog that answered unreadable or split hands over `scanEnd` at the file's size and no
`cut` (`unreadBacklog`). When that file ends in an unterminated line, its newest segment ends inside a line and the
completion runs: it reads what was appended past the size. No newline there: today's behaviour. A newline there: the scan
parses the completed line, and the tailer, which starts at that same size, reads the rest of the line as a fragment that
parses to nothing, so the fact is found once, where today it is lost. Harmless.

- [ ] **Step 1: Write the failing tests.** In the new file, with its own fixtures copied from
  `transcript-backlog-seam.test.ts` (`userLine`, `launchLine`, `straddlingFile`, the `decodedIO` stub), a notice line, a
  `scanIds(io, file, end)` helper that drives `HelperStartScan` to its stop and returns the facts, and a recording `FleetIO`
  over `localIO` that logs `readFileFromBytesMeasured` calls at offset `>= end` and can be told to answer them `unreadable`
  or to throw. Whole = `userLine('u1','one') + launchLine('a1')`, then a `日本語` record cut one byte into `日`:
  - `the resumed scan at a both-edges decoded offset finds the last record's helper fact`:
    `b = await readBacklog(decodedIO, file, 50)`; `expect(b.offset).toBe(wholeEnd - 2)`;
    `expect(ids at b.offset).toEqual(['a1'])`.
  - `a seam one byte short completes with an empty cut`: seam `wholeEnd - 1` (the newline is the forward read's first
    byte); `expect(ids).toEqual(['a1'])`, one forward read.
  - `the resumed tailer from that offset delivers no helper fact once the record lands` (the fact is not doubled): a
    `TranscriptTailer` from `b.offset`, the rest of the cut record appended, first `events` frame awaited;
    `expect(helpersSeen).toEqual([])`.
  - `a seam on a line boundary makes no forward read`: seam `wholeEnd`; `expect(forwardReads).toBe(0)`,
    `expect(ids).toEqual(['a1'])`.
  - `a forward read that fails leaves the head dropped and the scan going`: forward read `unreadable`, seam
    `wholeEnd - 2`; `expect(ids).toEqual([])`, `expect(scan.cost.stop).toBe('start')`.
  - `a forward read that throws is a failed read, and nothing goes unhandled`: modelled on helper-scan's "(HF1, review
    3067 F2) a range read that REJECTS …" (an `unhandledRejection` listener, `setImmediate` after the drain); forward read
    throws; `expect(ids).toEqual([])`, `expect(scan.cost.stop).toBe('start')`, `expect(unhandled).toEqual([])`.
  - `a forward read with no newline in its bound leaves the head dropped`: a launch record padded past
    `READ_FROM_MAX_BYTES` after the seam, seam inside it; `expect(ids).toEqual([])`.
  - `a seam inside a character decodes that character once`: a notice line for `a1` whose summary is `日本語 done`, seam
    one byte into `日`; `expect(fact.summary).toBe('日本語 done')`.

  In `helper-scan.test.ts` (M1): the case "every read is at most READ_FROM_MAX_BYTES, ends at or before the seam, and the
  reads tile the file below it exactly once" puts its seam mid-line in the filler block, so the completion would add a read
  past the seam and turn three of its assertions red (the largest read end, the bytes cost, the reads count). Its seam
  moves to a line boundary, `end = the offset just past the last newline before size() - 300 KiB`, and its assertions
  stand. Beside it, a new case `a mid-line resumed seam: the reads below it tile the file once, and one forward read at the
  seam completes the cut line` keeps the old seam: the reads with offset `< end` tile `[0, end)` exactly once;
  `expect(reads with offset >= end).toEqual([{ offset: end, max: READ_FROM_MAX_BYTES }])`;
  `expect(scan.cost.reads).toBe(Math.ceil(end / READ_FROM_MAX_BYTES) + 1)`;
  `expect(scan.cost.bytes).toBe(end + cutBytes + 1)`, where `cutBytes` is the distance from `end` to the next newline.

- [ ] **Step 2: Run them on main**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/transcript-backlog-resume-size.test.ts test/helper-scan.test.ts`
Expected FAIL on main: the both-edges case (`expected [] to deeply equal [ 'a1' ]`), the 1-short case, the
seam-inside-a-character case (no fact), and the new mid-line tiling case (no forward read). The rest pass
(characterizations, and the amended tiling case). Record the red texts in the task note.

- [ ] **Step 3: Implement `private async completeCut(seg: BackSegment): Promise<void>`** and its call in `pump`, as the
  rule above; `linesOf` joins the head's bytes and `cutBytes` before decoding; `begin` resets `cutBytes`. Update the
  header sentence: a resumed seam inside a line has that line completed by one forward read with the same byte reader (so
  not on an agent whose byte reader is unreadable), its facts are found, and the chat side is unchanged.

- [ ] **Step 4: Run the file and the scan's suites**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/transcript-backlog-resume-size.test.ts test/helper-scan.test.ts test/sessionws-helpers.test.ts test/sessionws-watcher-facts.test.ts`
Expected: all PASS, the amended tiling case included.

- [ ] **Step 5: Mutants** (each applied alone with the file tools, the case named goes red, then restored; record each red
  text in the task note):
  - the call to `completeCut` removed: the both-edges case;
  - the last-byte test removed, so it always reads forward: the line-boundary case;
  - a failed read setting `cost.stop = 'unreadable'`: the failed-read case;
  - the catch in `completeCut` removed: the throwing case;
  - a truthiness test on the completion (`if (text)`) in place of `nl >= 0`: the 1-short case;
  - the head and the completion decoded apart and joined as strings: the seam-inside-a-character case.

- [ ] **Step 6: Commit**

```bash
git add server/src/workflows/helperScan.ts server/test/transcript-backlog-resume-size.test.ts server/test/helper-scan.test.ts
git commit -m "fix(helpers): a resumed scan completes the line its seam cuts, so the last record's helper fact survives a short decoded offset (desktop polish wave 260)"
```

### Task 2: dropped (item 2 closed with evidence, call 6006)

No code. The task note records the stub figures, the six caller files of the decoded read (`transcript/tail.ts`,
`transcript/ask.ts`, `transcript/title.ts`, `transcript/resolve.ts`, `watch.ts`, `coord/mirror.ts`), and why no agent omits
the size (`agent/src/fileops.ts#readFromMeasured` answers `size` on every ok arm, since the agent's first commit).

### Task 3: The decoded backlog checks its read against its size (item 3)

**Files:**
- Modify: `server/src/transcript/tail.ts` (`readBacklog`, `decodedBacklog`, and `recordsEndOf`'s comment, whose sentence
  "if the file is cut during the read … as main's answer of the size did" becomes what the checks now do)
- Test: `server/test/transcript-backlog-resume-size.test.ts`

**Interfaces:**
- Consumes: `FleetIO.statMeasured`, `FleetIO.readFileFromMeasured`.
- Produces: `decodedBacklog(...)` returns `Promise<BacklogRead | 'shrank'>`; `readBacklog` treats `'shrank'` as it treats a
  `split`: once more from a fresh stat, and on the second attempt the split arm's answer (a fresh stat: `missing` and
  measured by its reason if not ok, else `unreadBacklog(false, now.size)`). That answer moves into one small helper both arms
  call. The attempt count is shared: a split then a shrink, or a shrink then a split, answers unmeasured after two.

Rule. After a successful decoded read, in this order:
1. The pure check (S6): `Buffer.byteLength(res.data) < res.size - start` is `'shrank'`. Decoding never makes text
   shorter in bytes (a whole character keeps its length, a broken one becomes U+FFFD, 3 bytes for 1 to 3), and both
   adapters decode with `Buffer#toString('utf8')`, which strips no BOM, so fewer bytes than the range means the read came
   back short. This catches a file that shrank and then regrew past its first size, which the second stat cannot see, when
   the cut is above the decode's inflation margin.
2. The second stat: `statMeasured(file)` not ok, or a size below `res.size`, is `'shrank'`. A size at or above it is a
   file that held or grew, and the answer is built as today: growth never trips the unmeasured arm. This catches a cut the
   decode hides (up to 6 bytes when the read begins inside a character, 2 more when it ends inside one) and a cut just
   after the read.

- [ ] **Step 1: Characterize before the move.** The split arm's final answer is pinned today by
  `transcript-backlog-leftovers.test.ts` "one read tokened and one tokenless on every attempt: unmeasured after the window
  was read twice" and `transcript-older-page.test.ts` "the tailer offset of a twice-split window comes from a stat after
  the split, never from the first file's stat". Run both on main and record them green.

- [ ] **Step 2: Write the failing tests**, with a `cutOnce(shrink, then?)` stub: `decodedIO` whose `readFileFromMeasured`,
  on its first call only, measures the size, truncates the file by `shrink` bytes, reads the short data, runs `then` (an
  append or an unlink), and answers that data beside the earlier size; later calls read `localIO`. The straddling fixture
  has a 60-byte unterminated tail of ASCII, so a re-read's text does not end in U+FFFD and its count is exact, never
  D-9799's 2 short (S8).
  - `a cut within the unterminated tail: the offset is the end of the last whole line of the file as it now stands`:
    `shrink = 10`; `expect(b.offset).toBe(trueEnd)` (one past the last newline of the cut file);
    `expect(b.measured).toBe(true)`; two decoded reads.
  - `a cut past the unterminated tail: the offset never passes the size`: `shrink = 200`;
    `expect(b.offset).toBe(trueEnd)` and `expect(b.offset).toBeLessThanOrEqual(statSync(file).size)`.
  - `a cut the decode hides is caught by the second stat`: a file built so `start = size - BACKLOG_TAIL_BYTES` lands one byte
    into a 3-byte character (two lone continuation bytes decode to 6 bytes), `shrink = 3` within the ASCII tail;
    `expect(b.offset).toBe(trueEnd)`, two decoded reads.
  - `a cut then a regrowth past the first size is caught by the data's length`: `shrink = 200`, `then` appends whole
    records past the first size; `expect(b.offset).toBe(statSync(file).size)`, two decoded reads.
  - `a file that shrinks under every decoded read ends unmeasured after two`: a stub that cuts on every call;
    `expect(b).toMatchObject({ measured: false, missing: false, events: [] })`, `b.offset` equal to the file's size after
    the last cut, and exactly two decoded reads.
  - `a split then a shrink ends unmeasured` (the shared count): the first window's byte reads carry two different tokens,
    the second's answer `unreadable` (decoded) and its decoded read cuts; `expect(b.measured).toBe(false)`.
  - `a file unlinked before the re-measure is missing and measured`: `then` unlinks the file, `shrink = 0`;
    `expect(b).toMatchObject({ missing: true, measured: true })`.
  - `a file that grew during the read answers the read's backlog, measured` (a characterization): `shrink = 0`, `then`
    appends a whole record; `expect(b.offset).toBe(wholeEnd)`, `expect(b.measured).toBe(true)`, one decoded read.

- [ ] **Step 3: Run on main.** Expected FAIL: the two cut cases (`expected 1048768 to be 1048758`, `expected 1048811 to be
  1048611`), the hidden cut (3 bytes past), the regrowth, every-read (one read, measured), split-then-shrink (measured),
  unlinked (measured, not missing). The growth case passes. Record the texts.

- [ ] **Step 4: Implement** as the rule above, the split arm's answer in its helper.

- [ ] **Step 5: Run** the new file, `transcript-backlog-seam`, `transcript-backlog-leftovers`, `transcript-backlog-tail`,
  `transcript-tail`, `transcript-older-page`, `sessionws`. Expected: PASS, the two Step 1 cases included.

- [ ] **Step 6: Mutants** (each alone, then restored; record each):
  - the pure check removed: the regrowth case;
  - the second stat removed: the hidden-cut case;
  - a second stat that is not ok treated as success: the unlinked case;
  - the `'shrank'` retry removed, so the first shrink answers unmeasured at once: the within-tail case;
  - an unbounded retry (`attempt < 3`): the every-read case (three reads);
  - the size comparison loosened to `!==`: the growth case.

- [ ] **Step 7: Commit** `fix(transcript): the decoded backlog checks its read against its size, so a file cut during it is read again (desktop polish wave 260)`.

### Task 4: The task note, the guards and the push

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/backlog-read-resume-and-size.md`

- [ ] **Step 1:** Write the task note: what was built, the measured before figures (the table above), item 2's closing
  evidence (Task 2), the red texts, the mutation table, the verification run, the scope of D-9861 (the byte reader, the
  backlog's own scan) and both departures, each claim marked measured or inferred. Observation for the ledger, not fixed
  here: `coord/mirror.ts` also pairs a decoded read's `size` with its data for cursor arithmetic.
- [ ] **Step 2:** Run the guards: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/dtbd.test.ts test/deviation-refs.test.ts test/ci-ledger-guard.test.ts test/topology-clean.test.ts test/citations.test.ts test/anchors.test.ts`
  and both typechecks (`npx tsc --noEmit -p tsconfig.json`, `npx tsc --noEmit -p test/tsconfig.tests.json`), through
  `ccrc test --`. Expected: PASS, clean.
- [ ] **Step 3:** Commit the note; push once; open one draft PR naming the ticket key in words; measure and send the
  wave-done.

## Deviations found

- **D-9860** (size-checked-by-the-reader): item 3 was recorded as "both adapters measure the size before they read". The
  adapters are left as they are and the decoded backlog, the caller whose offset depends on the pairing, checks the read
  against the size (the data's length, then a second stat) instead. Changing the agent's answer would change what the
  agent sends, and older agents would still need the reader's check; a local-only adapter change would be a second
  mechanism for the same job. It does not cover item 2: a size counted from the text agrees with the text, which is
  acceptable only because no agent answers without a size.
- **D-9861** (scan-reads-past-its-seam): the start scan's rule is that it ends at its seam and no byte is read twice. A
  seam with no `cut` inside a line now reads forward to that line's newline (one read, at most `READ_FROM_MAX_BYTES`, with
  the backward walk's byte reader, so not on an agent whose byte reader is unreadable): those bytes are read again by the
  tailer, which parses them as a fragment that yields nothing, so each line is still parsed for facts once. The backlog's
  own scan reaches it too when an unread or split backlog's file ends in an unterminated line (harmless, Task 1). Amended
  for it: `helper-scan.test.ts`'s case "every read is at most READ_FROM_MAX_BYTES, ends at or before the seam, and the reads
  tile the file below it exactly once" moves its seam to a line boundary, and a new mid-line case pins the one forward
  read and its cost. Legitimately different from a second reader: it is the backlog's `cut` hand-over, obtained by a read
  because a resume has no backlog.
