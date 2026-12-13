# Task note: the settings-file implementation plan (wave 15, ticket `settings-plan`)

Run 5924. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`. Spec:
`docs/superpowers/specs/2026-12-08-settings-file-design.md`. Measured against `main` at `30405740d7`. This note is for
the coordinator's ledger pull request. This wave writes no code and edits neither the spec, the ledger nor the plan index.

## What I read

- The settings-file spec, whole.
- The settings audit (`2026-11-22-settings-audit.md`), whole: its kept, derived and removed tables and its twelve
  shipping steps.
- The box settings view, through `ccrc settings` and its table on `main`: `CCRC_SETTINGS`, `BOX_SETTINGS_TABLE`,
  `BOX_SETTING_VALUE_WORDS`, `_ccrc_knob`, `cmd_settings`, and `BOX_SETTING_TABLE` in `shared/api.ts`.
- The Overlord design's §7.1 and §7.3, and the act catalogue on `main`: `shared/overlord.ts`, the catalogue test's
  `TABLE_4`, the compensators, the ceiling groups, and the door table in `server/src/coord/overlordDoors.ts`.
- The effortless-install spec, the plan index and the programme ledger, including:
  - wave 6's task note (`bundles-2.md`), with its `defaults-1` section and "Carried to defaults-2";
  - the defaults census (`settings-defaults-census.test.ts`).
- On `main`:
  - the switchboard (`shared/switches.ts`);
  - every Settings door's route body: Automation, the Overlord's settings, the decision model, accounts, pools,
    projects, linking and the update intent;
  - the switch item (`switchItem.ts`) and `ItemAction`;
  - the agent's `account` and `models` ops;
  - ccd's direct-entry guard, `_ccrc_operator_only` and the shared masker;
  - `install.sh`, with #4861's diff.

## What I decided

- **Nine settings waves, not five.** Measured reasons for the splits:
  - **The spec's second wave becomes S2, S3 and S4.** Every Settings door decides inside its route handler, so Apply
    cannot "call the door's own decision" until each door is lifted. Each lift becomes a pure validator and an act,
    behind characterization tests. There are fifteen coordination doors alone. So S2 is the planner and Apply, with one
    writer that proves the path. S3 lifts the Automation rows and S4 the accounts, projects and test box.
  - **The spec's third wave becomes S5 and S6.** A new operator-only verb needs the classifier, hook, deny-file and SAFETY
    sweep. The last one (sizing, `setup`) needed two follow-up PRs. S5 is bash and guards only, and runs beside S1 from
    the start.
  - **The spec's fourth wave becomes S7 and S8.** Only S8, the act kinds and the propose door, needs the `overlord`
    coordinator's agreement. S7, the authority writers, does not wait for it.
- **The catalogue says whether a key is writable at all, and the writer table says whether it is written today.** Later
  waves never edit the catalogue, so S3, S4, S6 and S7 run side by side. A writable key with no writer plans "Do it
  there".
- **"Yours alone" is a flag beside the class.** The editor confirms only a widening of it. The Overlord never changes it,
  even to narrow, as spec Table 8 says.
- **`defaults-1` is met by #4522** (wave 6), which shipped its ruling's census and templates. Its owed rows became
  `defaults-2` by call 4036. The catalogue census adds only the arm this programme owns: every catalogue entry has a
  defined default.
- **`defaults-2` is its own wave, D2, after programme wave 14.** It changes `ccd/ccd`, the history library (gate code)
  and two server readers. No settings wave needs it, and folding it in would make S1 wait for wave 14 and the history
  coordinator.
- **S9 is planned against `main` after #4861.** It depends on #4861's `_bs_profile` and step 10 by position only.
- **The editor is a `<textarea>`**, not CodeMirror. The spec named CodeMirror as a likely choice for the plan to measure.
  The page's job is copy out and paste in, and the catalogue's checker gives every check the spec asks for. I did not
  measure CodeMirror's size.
- **Server `settings/**` is context K** (the plan's G11), with the reason written into S1. S1 adds the row to the
  architecture spec's context table.

## How the plan was checked

- **One Opus design lens on the split.** It found nine points: S2 too large, with six doors unplaced; the lift unable to
  feed Check; the catalogue's apply flag a second fact; `server.ts` missing from the shared-file table; proposals
  refused at `chat` against spec Table 8; the yours-alone narrowing; and three smaller ones. All nine are taken into the
  plan.
- **One Sonnet fact check** on the measured claims. It found five: the switchboard has 51 rows, not 52; the D2 function
  names; the remote-control and fast-tier readers; a type name. All five are corrected.
- The three plan guards (`deviation-refs`, `anchors`, `citations`) pass on the committed tree.
- The one Mermaid figure was checked by hand for syntax only. It is unchecked on the rendered page.

## Where the spec no longer matches `main`

The plan's Table 2 lists fifteen gaps, G1 to G15, each with the reading chosen. Three readings depart from the spec, and
each is a deviation in the plan:

- **D-9650:** the release mirror is a per-box key;
- **D-9651:** the box op carries a compare-and-set, not a minted token;
- **D-9652:** the console's entry to `ccrc settings set` is `--from console`.

## Deviation numbers

Issued to this wave: D-9650, D-9651, D-9652. All three are defined in the plan's "Deviations found" section. None is
unused.

## Open questions for the coordinator

1. Four tickets are new to the `settings` epic. Add them, or tell me to fold them back:
   - `settings-2b`: the Automation rows;
   - `settings-2c`: accounts, projects and the test box;
   - `settings-3b`: the box op and the command line;
   - `settings-4a`: the authority writers.
2. Close `defaults-1` on #4522's evidence, or name what it still owes.
3. Agree S8's interface with the `overlord` coordinator before dispatch:
   - the act rows `propose-setting` and `change-setting`;
   - the compensator `operator-setting`;
   - the ceiling group `setting` (`perProgramme: null`, `all: 6`);
   - the item action `settings`.

   One question is open there. Spec Table 8 wants a proposal "at every rung", but every `propose-*` row on `main`
   refuses at `chat`. The plan asks for `rungs: ALL` on `propose-setting`. If that coordinator keeps `ADVISE_UP`, the
   departure from Table 8 needs a deviation.
4. G4, G6 and G7 leave history capture, publish to the vendor's app and an account's fast tier out of version 1, as named
   exclusions, because none has a door. If any of them must be in version 1, it needs a door first, which is a scope
   change.
