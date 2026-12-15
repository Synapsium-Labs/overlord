# Desktop polish wave 246: the attach-hardening departures

Wave 246 (run 5999), completion plan Task 6m, hardens stored attachments. Its task note,
`docs/superpowers/programs/desktop-polish/attach-hardening.md`, gives each departure in full.

The coordinator issued two numbers for the wave's departures. They are defined here, in a plan directly under
`docs/superpowers/plans/`, because `deviation-refs.test.ts` counts the definitions in this directory's plans only.

## Deviations found

- **D-9737 (2026-12-15)** — `inline-for-table-rows` (wave 246): the ticket asks for a download disposition on the clip
  reply. The reply sends `attachment` only for a type the serve table does not know, which the design already serves as an
  opaque download. A row of the table (a picture, a PDF, a text file) is sent `inline` with the stored name, because the
  console opens those in a tab and `attachment` would turn each into a download. The rule is stated once, in
  `server/src/clip.ts#clipServeHeaders`. `server/test/clip-hardening.test.ts` goes red if a table row is flipped to
  `attachment` or an unknown type to `inline`.
- **D-9738 (2026-12-15)** — `a5-corrections-in-new-note` (wave 246): review 4157 A5 asks for corrections to the long-paste
  note's mutant rows. A worker does not edit an existing programme note, so the corrections are in the attach-hardening
  note, and the coordinator folds them into the ledger.
