# Desktop polish wave 248: the backlog read follow-ups departure

Wave 248 (run 6072), completion plan Task 6o, follows up the backlog read. Its task note,
`docs/superpowers/programs/desktop-polish/chat-history-backlog-follow-ups.md`, gives the departure in full.

The coordinator issued one number for the wave's departure. It is defined here, in a plan directly under
`docs/superpowers/plans/`, because `deviation-refs.test.ts` counts the definitions in this directory's plans only.

## Deviations found

- **D-9782 (2026-12-15)** — `decoded-unterminated-line` (wave 248): the plan asks only that the decoded backlog fallback
  hold its offset at the end of the last whole line. Holding it while still parsing the unterminated last line would
  deliver that line twice, once in the backlog and once from the tailer when its newline lands, so the decoded fallback
  also stops parsing it, for events and for helper facts. That is the record rule the byte path already keeps. What a
  reader sees changes only for a last line that is complete JSON lacking just its newline: it is shown when its newline
  lands rather than at the open. Nothing on the wire changes. `server/test/transcript-backlog-seam.test.ts` goes red if
  the fallback parses that line again.
