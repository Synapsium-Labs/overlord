# The backlog read: the resume's helper scan and the decoded read's size (backlog-read-resume-and-size-carries)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Programme desktop-polish, run 6189, wave 260, ticket `backlog-read-resume-and-size-carries`: a closing wave, the first of
wave 248's two review follow-ups. Task note: `docs/superpowers/programs/desktop-polish/backlog-read-resume-and-size.md`.

**Goal:** a resumed stream keeps the helper fact of the last record when the decoded backlog's offset fell up to 2 bytes
short (D-9799), the remote decoded read never invents a size, and the decoded backlog never answers an offset counted
from a size its read did not reach.

**Architecture:** three small fixes in the readers that own each fact. The start scan (`workflows/helperScan.ts`, L3)
completes the line its seam cuts with one bounded forward read when it was handed no `cut`. The remote adapter
(`remote/io.ts`, L3) refuses a decoded answer with no `size` as `unreadable`. The decoded backlog
(`transcript/tail.ts#decodedBacklog`, L3) re-measures the file's size after its read, and a file that shrank during the
read is read once more, as the split arm already is, then answered unmeasured. No wire change, no new agent op, no
server field, nothing the agent sends changes; `FLEET_PROTO` stays.

**Tech Stack:** TypeScript (server package), vitest, the `FleetIO` port with `localIO` and stubbed adapters.

**Spec:** the wave brief (run 6189) and the measurement mailed as `measured` (mail 65065); the history is the task note
`docs/superpowers/programs/desktop-polish/chat-history-backlog-follow-ups.md` (§5 D-9799, §6 "Left as it is").

## Global Constraints

- Wave 248's record rule stays: a record is a line ending in a newline the read returned, and the offset never passes the
  file's size.
- Frames stay additive and `FLEET_PROTO` does not move; an adapter never narrows a distinction it received.
- No edit to `shared/api.ts` or `server/src/fleet.ts` (another programme's claim).
- Red first: each defect has a case red on `main` and green at the tip, and a named mutant of its guard that turns it red;
  a proof gap closed has a mutant the new case kills. A cut-short file is made deterministic by a stubbed read, never by
  timing.
- Fixtures: made-up values, neutral names (`lane-a`, `project-a`, agent ids `a1`, `a2`).
- Tests and typechecks only through `ccrc test -- <command>` from inside `server/`, vitest with `--maxWorkers=2`, in the
  foreground.

## Review Focus

1. A resumed seam that sits on a line boundary (every resume today but D-9799's): the scan must make no extra read and
   find exactly what it found before. Pinned in Task 1 by a read count.
2. A forward read that fails, or finds no newline within its bound: the scan goes on as today (the head is dropped), and
   that read never stops the scan as `unreadable`. Pinned in Task 1.
3. The fact the scan completes is never delivered twice: the resumed tailer reads only the tail of that line, which
   parses to nothing (and `foldHelperFacts` is per id, so a repeat would fold to the same fact). Pinned in Task 1.
4. A file that keeps shrinking under every decoded read: the backlog must end unmeasured after the second read, never loop
   and never answer an offset past the size. Pinned in Task 3.
5. A file unlinked between the decoded read and the size re-measure: answered missing and measured, as the window's
   absent arm is. Pinned in Task 3.

## Measured on main (ca8db85ffc)

| Item | Class | Evidence |
|---|---|---|
| 1. Resume scan after a both-edges decoded backlog | Defect, rare | Backlog offset 1048675 against a true end of 1048677; the start scan with its seam at that offset finds no fact, at the true end it finds `a1`; the resumed tailer finds none |
| 2. Remote decoded read with no `size` | Proof gap, unreachable | Every agent since its first commit sends `size` beside `data`. A stub client that omits it: size answered as the data's byte length, so the backlog's offset is 238 bytes short at a 1 MiB + 242 byte file (the window's start is dropped) |
| 3. A file cut short between the size read and the data read | Defect, rare | Local adapter: size 443 with 433 data bytes. Backlog with a straddling start: a 200-byte cut answers an offset past the size (the tailer answers `rotated`); a 10-byte cut answers an offset 10 bytes inside the unterminated line, whose record is then lost from the chat |

---

### Task 1: The start scan completes the line its seam cuts (item 1)

**Files:**
- Modify: `server/src/workflows/helperScan.ts` (`HelperStartScan.pump`, `HelperStartScan.linesOf`, a new private
  `completeCut`, and the header's sentence "A resumed stream whose offset falls inside a line … loses that one line")
- Test: `server/test/transcript-backlog-resume-size.test.ts` (new)

**Interfaces:**
- Consumes: `FleetIO.readFileFromBytesMeasured(path, offset, maxBytes)`, `READ_FROM_MAX_BYTES`, `readBacklog` (cases only).
- Produces: no new export. `HelperScanSeam` is unchanged.

Rule: when the scan was handed no `cut`, its seam is past 0, and the newest segment it frames ends inside a line (its last
byte is not a newline), it reads forward once, `readFileFromBytesMeasured(file, seam.end, READ_FROM_MAX_BYTES)`, before
framing that segment. The bytes up to the first newline are decoded and become `this.cut`, so `linesOf` joins them to the
head as it joins a backlog's cut. A failed read, or one with no newline, leaves `cut` unset (today's behaviour: the head is
dropped), and never sets `cost.stop`. The read is counted in `cost.reads` and its bytes up to the newline in `cost.bytes`,
and is made at most once per seam. A seam with a `cut`, or on a line boundary, reads nothing more.

- [ ] **Step 1: Write the failing tests** in the new file, with its own fixtures copied from
  `transcript-backlog-seam.test.ts` (`userLine`, `launchLine`, `straddlingFile`, the `decodedIO` stub) and a `scanIds`
  helper that drives `HelperStartScan` to its stop over a given `FleetIO` and returns the fact ids:
  - `the resumed scan at a both-edges decoded offset finds the last record's helper fact`: whole = `userLine('u1','one') +
    launchLine('a1')`, fragment = a `日本語` record cut one byte into `日`; `b = await readBacklog(decodedIO, file, 50)`;
    `expect(b.offset).toBe(wholeEnd - 2)`; `expect(await scanIds(localIO, file, b.offset)).toEqual(['a1'])`.
  - `the resumed tailer from that offset delivers no helper fact once the record lands` (the fact is not doubled): a
    `TranscriptTailer` from `b.offset`, the rest of the cut record appended, first `events` frame awaited;
    `expect(helpersSeen).toEqual([])`.
  - `a seam on a line boundary makes no forward read`: a recording `FleetIO` over `localIO` counting
    `readFileFromBytesMeasured` calls at offset `>= end`; seam `{ file, end: Buffer.byteLength(whole) }`;
    `expect(forwardReads).toBe(0)` and `expect(ids).toEqual(['a1'])`.
  - `a forward read that fails leaves the head dropped and the scan going`: the recording io answers `unreadable` for a
    read at offset `>= end`; seam at `wholeEnd - 2`; `expect(ids).toEqual([])` and `expect(scan.cost.stop).not.toBe('unreadable')`.
  - `a forward read with no newline in its bound leaves the head dropped`: the file's last line is longer than
    `READ_FROM_MAX_BYTES` after the seam (a launch record whose description is padded past it, seam inside it);
    `expect(ids).toEqual([])`.

- [ ] **Step 2: Run them on main**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/transcript-backlog-resume-size.test.ts`
Expected: the first case FAILS (`expected [] to deeply equal [ 'a1' ]`); the rest pass (characterizations). Record the
red text in the task note.

- [ ] **Step 3: Implement `private async completeCut(): Promise<void>`** in `helperScan.ts` and call it from `pump`
  after a successful step, when `this.newest`, `this.cut === undefined`, `this.seam.end > 0`, the segment will be framed
  (not the carried-whole case `linesOf` returns `[]` for) and its last byte is not `10`. A private flag keeps it to one
  read per seam; `begin` resets it. Update the header sentence to say a resumed seam inside a line has that line completed
  by one forward read, so its helper facts are found; the chat side is unchanged.

- [ ] **Step 4: Run the file and the scan's suites**

Run: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/transcript-backlog-resume-size.test.ts test/helper-scan.test.ts test/sessionws-helpers.test.ts test/sessionws-watcher-facts.test.ts`
Expected: all PASS.

- [ ] **Step 5: Mutants** (each reverted alone with the file tools, the case named goes red, then restored): the call to
  `completeCut` removed (the first case); the mid-line test removed so it always reads forward (the line-boundary case);
  the failed read setting `cost.stop = 'unreadable'` (the failed-read case). Record each red text in the task note.

- [ ] **Step 6: Commit**

```bash
git add server/src/workflows/helperScan.ts server/test/transcript-backlog-resume-size.test.ts
git commit -m "fix(helpers): a resumed scan completes the line its seam cuts, so the last record's helper fact survives a short decoded offset (desktop polish wave 260)"
```

### Task 2: The remote decoded read never invents a size (item 2)

**Files:**
- Modify: `server/src/remote/io.ts` (`createIo`'s `readFileFromMeasured`)
- Test: `server/test/remote-io.test.ts` (beside "an old caller of the decoded read sends NO maxBytes …")

**Interfaces:**
- Consumes: nothing new. Produces: `readFileFromMeasured` answers `{ ok: false, reason: 'unreadable' }` for an answer
  whose `data` is a string and whose `size` is not a non-negative safe integer.

- [ ] **Step 1: Write the failing test** `a decoded answer with no size is unreadable, never a size taken from the text`:
  `clientAnswering({ data: 'efghij' })` → `expect(await createIo(c).readFileFromMeasured('/p', 4)).toEqual({ ok: false, reason: 'unreadable' })`;
  the same for `size: -1`, `size: 1.5` and `size: '10'`; and `{ data: 'efghij', size: 10 }` still answers
  `{ ok: true, data: 'efghij', size: 10 }`.
- [ ] **Step 2: Run it**: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/remote-io.test.ts`.
  Expected: FAIL (`{ ok: true, data: 'efghij', size: 6 }`).
- [ ] **Step 3: Implement**: success only when `typeof r.data === 'string'` and `size` is a non-negative safe integer (the
  byte reader's own test); every other shape keeps the existing absent/unreadable arm. Its doc comment says why: no agent
  answers without a size, and a size counted from the text drops the read's start.
- [ ] **Step 4: Run** `test/remote-io.test.ts`, `test/remote-tail.test.ts`, `test/transcript-backlog-leftovers.test.ts`,
  `test/io.test.ts`. Expected: PASS.
- [ ] **Step 5: Mutant**: the old fallback restored (`Buffer.byteLength(r.data, 'utf8')`) turns the new case red; record it.
- [ ] **Step 6: Commit** `fix(remote): the decoded range read refuses an answer with no size (desktop polish wave 260)`.

### Task 3: The decoded backlog re-measures the size after its read (item 3)

**Files:**
- Modify: `server/src/transcript/tail.ts` (`readBacklog`, `decodedBacklog`, and `recordsEndOf`'s comment, whose sentence
  "if the file is cut during the read … as main's answer of the size did" becomes what the check now does)
- Test: `server/test/transcript-backlog-resume-size.test.ts`

**Interfaces:**
- Consumes: `FleetIO.statMeasured`, `FleetIO.readFileFromMeasured`.
- Produces: `decodedBacklog(...)` returns `Promise<BacklogRead | 'shrank'>`; `readBacklog` treats `'shrank'` as it treats
  a `split`: once more from a fresh stat, and on the second attempt the split arm's answer (a fresh stat: `missing` and
  measured by its reason if not ok, else `unreadBacklog(false, now.size)`). The split arm's final answer moves into one
  small helper both arms call.

Rule: after a successful decoded read, `statMeasured(file)` again. Not ok, or a size below the read's `res.size`: the read
is not shown to cover `[start, res.size)`, so `'shrank'`. A size at or above it: the answer is built as today.

- [ ] **Step 1: Write the failing tests**, with a `cutOnce(shrink)` stub: `decodedIO` whose `readFileFromMeasured`, on its
  first call only, measures the size, truncates the file by `shrink` bytes, and answers the short data beside the earlier
  size; later calls read `localIO`. On the straddling fixture with a 60-byte unterminated tail:
  - `a cut within the unterminated tail: the offset is the end of the last whole line of the file as it now stands`:
    `shrink = 10`; `expect(b.offset).toBe(trueEnd)` where `trueEnd` is one past the last newline of the cut file;
    `expect(b.measured).toBe(true)`.
  - `a cut past the unterminated tail: the offset never passes the size`: `shrink = 200`;
    `expect(b.offset).toBe(trueEnd)` and `expect(b.offset).toBeLessThanOrEqual(statSync(file).size)`.
  - `a file that shrinks under every decoded read ends unmeasured after two`: a stub that cuts on every call;
    `expect(b).toMatchObject({ measured: false, missing: false, events: [] })`, `b.offset` equal to the file's size after
    the last cut, and exactly two decoded reads.
  - `a file unlinked before the re-measure is missing and measured`: a stub whose read succeeds and then unlinks the file;
    `expect(b).toMatchObject({ missing: true, measured: true })`.
  - `a file that grew during the read answers the read's backlog, measured` (a characterization): a stub that appends a
    whole record after its read; `expect(b.offset).toBe(wholeEnd)` and `expect(b.measured).toBe(true)`, one decoded read.
- [ ] **Step 2: Run on main.** Expected: the first two FAIL (`expected 1048768 to be 1048758`, `expected 1048811 to be
  1048611`); the third FAILS (one read, measured); the fourth FAILS (answered measured, not missing); the fifth passes.
  Record the texts.
- [ ] **Step 3: Implement** as the rule above.
- [ ] **Step 4: Run** the new file, `transcript-backlog-seam`, `transcript-backlog-leftovers`, `transcript-backlog-tail`,
  `transcript-tail`, `transcript-older-page`, `sessionws`. Expected: PASS.
- [ ] **Step 5: Mutants**: the re-measure removed (the two cut cases); the `'shrank'` retry removed so the first shrink is
  answered unmeasured at once (the within-tail case, which a second read makes exact); the comparison loosened to `!==` (the grew
  case). Record each.
- [ ] **Step 6: Commit** `fix(transcript): the decoded backlog re-measures the size after its read, so a file cut during it is read again (desktop polish wave 260)`.

### Task 4: The task note, the guards and the push

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/backlog-read-resume-and-size.md`

- [ ] **Step 1:** Write the task note: what was built, the measured before figures (the table above), the red texts, the
  mutation table, the verification run, and the departures below (D-TBD lines with reasons), each claim marked measured
  or inferred. Observation for the ledger, not fixed here: `coord/mirror.ts` also pairs a decoded read's `size` with its
  data for cursor arithmetic.
- [ ] **Step 2:** Run the guards: `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/dtbd.test.ts test/deviation-refs.test.ts test/ci-ledger-guard.test.ts test/topology-clean.test.ts test/citations.test.ts test/anchors.test.ts`
  and both typechecks (`npx tsc --noEmit -p tsconfig.json`, `npx tsc --noEmit -p test/tsconfig.tests.json`), through
  `ccrc test --`. Expected: PASS, clean.
- [ ] **Step 3:** Commit the note; push once; open one draft PR naming the ticket key in words; measure and send the
  wave-done.

## Departures (D-TBD until the coordinator issues numbers)

- **D-TBD-size-checked-by-the-reader**: item 3 was recorded as "both adapters measure the size before they read". The
  adapters are left as they are and the decoded backlog, the caller whose offset depends on the pairing, re-measures
  instead. Changing the agent's answer would change what the agent sends, and older agents would still need the reader's
  check; a local-only adapter change would be a second mechanism for the same job.
- **D-TBD-scan-reads-past-its-seam**: the start scan's rule is that it ends at its seam and no byte is read twice. A
  resumed seam inside a line now reads forward to that line's newline (at most one read, at most `READ_FROM_MAX_BYTES`):
  those bytes are read again by the tailer, which parses them as a fragment that yields nothing, so each line is still
  parsed for facts once. Legitimately different from a second reader: it is the backlog's `cut` hand-over, obtained by a
  read because a resume has no backlog.

## Deviations found

None yet.
