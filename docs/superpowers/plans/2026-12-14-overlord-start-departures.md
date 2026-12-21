# Overlord wave 373: the Overlord's start departures

Wave 373 (run 5909) lets the Overlord start in the linked worktree `ws-add` makes, and has the console say why a start is
refused, in #4874. Its task note, `docs/superpowers/programs/overlord/overlord-start-own-repo.md`, gives each departure in
full by slug.

The coordinator issued two numbers once the pull request merged, one for each departure that changes a ruled or planned
rule. They are defined here, in a plan directly under `docs/superpowers/plans/`, because `deviation-refs.test.ts` counts
the definitions in this directory's plans only. The two other slugs in the note, `body-detail-skips-warnings` and
`tree-edit-by-script`, change no ruled text and take no number.

## Deviations found

- **D-9660 (2026-12-14)** — `profiled-linked-worktree-gitignore` (wave 373): F5's rule
  `overlord-workdir-is-its-own-repository` (`2026-11-14-overlord-w1/w1-sandbox/notes-a2.md`) refused a linked worktree, and
  `ws-add` makes one, so every start of the Overlord was refused. A linked worktree is now accepted. ccd writes the
  workspace links' names into the workspace's own top-level `.gitignore`, which also ignores itself, and never into the
  parent repository's exclude file, which every sibling worktree shares (F5's reason, kept). A workspace that tracks a
  top-level `.gitignore` is refused, naming why. The own-repository arm still writes `<workdir>/.git/info/exclude`.
- **D-9661 (2026-12-14)** — `fleet-detail-mask-on-the-server` (wave 373): the brief put the redaction of a refused start's
  detail in the console's words module. Credential shapes have one reader, and `single-definition/late-census.test.ts`
  refuses a second, so the mask runs on the server, in `detailOf`, through the existing redactor. The console's words keep
  the sentence, the single line, the path cut and the length bound.
