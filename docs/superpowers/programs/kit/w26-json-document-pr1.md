# Kit wave 26, PR 1: the spec and the plan for the kit as one JSON document

**Task note** · 2026-12-25 · Run 6522 · Plan: `docs/superpowers/plans/2026-12-25-kit-json-document.md` · Spec:
`docs/superpowers/specs/2026-12-25-kit-json-document-design.md` · Source: `docs/superpowers/specs/2026-12-08-kit-open-install-design.md`
(§3, §4, §7, §9) · Tracks #5211 under #5573

## In short

PR 1 is docs only: the spec, the plan and this note. It is kit's first wave under the repository's Horkos flow, so the spec
carries a per-slice Promise delta (a new capability, `kit-document`, prefix `KDOC`) and the plan names four slices, each one a
tests PR and then an implementation PR on this same workspace and branch. Nothing after PR 1 starts until the plan is approved.

The plan's file name follows the spec's stem (`2026-12-25-kit-json-document.md`), not the brief's `kit-w26-json-document`,
because Horkos pairs a per-slice PR 1's plan with its spec by stem.

## What the ledger should learn

| D | What |
|---|---|
| D-10020 | The terminal stages, the console confirms: `overlord kit apply <file>` previews, asks and stages the document; the operator confirms it once in the console through `PUT /api/kit/document`. The coordinator's call 7128. |
| D-10021 | An install line starts wave 25's install and records the layers it joins; the package joins them on the install's own confirm, with a fourth step-up arm; one install line per apply. The coordinator's call 7129. |
| D-10022 | The document replaces layers and trust but never deletes a stored package or source; omitting one is refused by name; a source enters only through an install. The coordinator's ruling on the third structured ask. |
| D-10023 | A new package's line is a name and an `install` object in wave 25's install source grammar, not open-install Example 1's `from`, `path` and `commit`. |
| D-10024 | `overlord kit show` only reads and is open to every session, as `overlord settings export` is; only `overlord kit apply` is operator-only. |

D-10025 to D-10027 are unused and returned.

## Waves after this one

- Slice 1, `kit-document-read`, and slice 4, `kit-document-terminal`, touch `ccd/ccrc` and `ccd/ccrc-api`. Another run held
  `ccd/ccrc` when this wave was briefed; slice 1 claims both when it starts and splits its terminal half out if the claim
  still stands.
- Wave 27, the Overlord's kit acts, applies through the same writer.
- The amendment open-install §7 owes the Kit design (§10's "who acts" gains the document door and `overlord kit apply`) is
  the coordinator's ledger PR, with D-10020's staging named beside it.
