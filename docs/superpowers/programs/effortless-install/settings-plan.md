# Task note: the settings-file implementation plan (wave 15, ticket `settings-plan`)

Run 5924. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`. Spec:
`docs/superpowers/specs/2026-12-08-settings-file-design.md`. Measured against `main` at `30405740d7`. This note is for
the coordinator's ledger pull request. This wave writes no code and edits neither the spec, the ledger nor the plan index.

## What I read

- The settings-file spec, whole.
- The settings audit (`2026-11-22-settings-audit.md`), whole: its kept, derived and removed tables and its twelve
  shipping steps.
- The box settings view spec and its two plans, through `ccrc settings` and its table on `main`: `CCRC_SETTINGS`,
  `BOX_SETTINGS_TABLE`, `BOX_SETTING_VALUE_WORDS`, `_ccrc_knob`, `cmd_settings`, `BOX_SETTING_TABLE` in `shared/api.ts`.
- The Overlord design's §7.1 and §7.3, and the act catalogue on `main` (`shared/overlord.ts`, the catalogue test's
  `TABLE_4`, the compensators, the ceiling groups, the door table in `server/src/coord/overlordDoors.ts`).
- The effortless-install spec, the plan index and the programme ledger, including wave 6's task note (`bundles-2.md`, its
  `defaults-1` section and "Carried to defaults-2") and the defaults census (`settings-defaults-census.test.ts`).
- On `main`: the switchboard (`shared/switches.ts`), every Settings door's route body (Automation, the Overlord's settings,
  the decision model, accounts, pools, projects, linking, the update intent), the switch item (`switchItem.ts`) and
  `ItemAction`, the agent's `account` and `models` ops, ccd's direct-entry guard, `_ccrc_operator_only`, the shared masker,
  and `install.sh` with #4861's diff.

## What I decided

- **Seven settings waves, not five.** The spec's second and third waves each split in two, for two measured reasons.
  First, every coordination setting decides inside its route handler, so Apply cannot "call the door's own decision"
  until each body is lifted out, behind characterization tests. Second, a new operator-only verb needs the classifier,
  hook, deny-file and SAFETY sweep. The last one (sizing, `setup`) needed two follow-up PRs (`guards-fix-1`, `guards-fix-2`).
- **The writer table grows one context per wave.** A key with no writer plans "Do it there", so every wave ships working
  software and none is half a feature.
- **S1 and S4 run side by side from the start.** S4 is bash and guards only, and shares no file with S1 to S3 but
  CLAUDE.md, in other paragraphs.
- **`defaults-1` is met by #4522** (wave 6), which shipped its ruling's census and templates. Its owed rows became
  `defaults-2` by call 4036. The catalogue census adds only the arm this programme owns: every catalogue entry has a
  defined default.
- **`defaults-2` is its own wave, D2, after programme wave 14.** It changes `ccd/ccd`, the history library (gate code)
  and two server readers. No settings wave needs it, and folding it in would make S1 wait for wave 14 and the history
  coordinator.
- **S6 needs the `overlord` coordinator's agreement**, on the interface block in the plan's S6.
- **S7 is planned against `main` after #4861.** It depends on #4861's `_bs_profile` and step 10 by position only.
- **The editor is a `<textarea>`**, not CodeMirror. The spec named CodeMirror as a likely choice for the plan to measure.
  The page's job is copy out and paste in, and the catalogue's checker gives every check the spec asks for. I did not
  measure CodeMirror's size.
- **Server `settings/**` is context K** (the plan's G11), with the reason written into S1. S1 adds the row to the
  architecture spec's context table.

## Where the spec no longer matches `main`

The plan's Table 2 lists fourteen gaps, G1 to G14, each with the reading chosen. Three readings depart from the spec, and
each is a deviation in the plan:

- **D-9650:** the release mirror is a per-box key;
- **D-9651:** the box op carries a compare-and-set, not a minted token;
- **D-9652:** the console's entry to `ccrc settings set` is `--from console`.

## Deviation numbers

Issued to this wave: D-9650, D-9651, D-9652. All three are defined in the plan's "Deviations found" section. None is
unused.

## Open questions for the coordinator

1. Add tickets `settings-2b` (accounts, projects, test box) and `settings-3b` (the box op, box keys, the command line) to
   the `settings` epic, or tell me to fold them back.
2. Close `defaults-1` on #4522's evidence, or name what it still owes.
3. Agree S6's interface with the `overlord` coordinator before dispatch. The values to agree are the ceiling group
   `setting` (`perProgramme: null`, `all: 6`), the compensator `operator-setting`, and the item action `settings`.
4. G4, G6 and G7 leave history capture, publish to the vendor's app and an account's fast tier out of version 1, as named
   exclusions, because none has a door or a server reader. If any of them must be in version 1, it needs a door first,
   which is a scope change.
