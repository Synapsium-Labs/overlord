# Desktop polish wave 248: the backlog read follow-ups departure

Wave 248 (run 6072), completion plan Task 6o, follows up the backlog read. Its task note,
`docs/superpowers/programs/desktop-polish/chat-history-backlog-follow-ups.md`, gives the departure in full.

The coordinator issued two numbers for the wave's departures, D-9782 and, in review fix round 1, D-9799. They are defined
here, in a plan directly under `docs/superpowers/plans/`, because `deviation-refs.test.ts` counts the definitions in this
directory's plans only.

## Deviations found

- **D-9782 (2026-12-15)** — `decoded-unterminated-line` (wave 248): the plan asks only that the decoded backlog fallback
  hold its offset at the end of the last whole line. Holding it while still parsing the unterminated last line would
  deliver that line twice, once in the backlog and once from the tailer when its newline lands, so the decoded fallback
  also stops parsing it, for events and for helper facts. That is the record rule the byte path already keeps. What a
  reader sees changes only for a last line that is complete JSON lacking just its newline: it is shown when its newline
  lands rather than at the open. Nothing on the wire changes. `server/test/transcript-backlog-seam.test.ts` goes red if
  the fallback parses that line again, for events (the complete-JSON case) and for helper facts (the helper-fact case).
- **D-9799 (2026-12-15)** — `both-edges-two-bytes-short` (wave 248): when the decoded fallback's read starts inside a
  multi-byte character and also ends inside one (a long transcript with a writer mid-append), the offset it reports can
  stop up to 2 bytes short of the end of the last whole line, on that line's closing `}` and newline, where the plan asks
  for exactly that end. A decode puts one U+FFFD (3 bytes) where one to three bytes stood, so neither count is exact at
  both edges, and the smaller, the count from the end, is the one that cannot pass the true end. It stays as it is,
  disclosed in the code. It is safe: a tailer started there reads a fragment of the record's closing bytes, which parses
  to nothing, and then the next record whole, and no record's events are skipped or delivered twice. A helper fact of
  that last record can be lost on a resume: a resume's helper scan drops the unterminated piece before its end, and a
  tailer started 2 bytes short reads only the closing bytes, so neither reads that fact (inferred; the task note's
  section 6, carried by the coordinator; added at the ledger fold after review 6088). The decoded fallback is itself
  the rare path (an older agent, or a file that shrank under the read). `server/test/transcript-backlog-seam.test.ts`,
  the both-edges case, pins the offset at 2 bytes short and starts a tailer there.
