# Task note: the settings-file implementation plan (wave 15, ticket `settings-plan`)

Run 5924. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`. Spec:
`docs/superpowers/specs/2026-12-08-settings-file-design.md`. Measured against `main` at `30405740d7`. This note is for
the coordinator's ledger pull request. This wave writes no code and edits neither the spec, the ledger nor the plan index.
Revised in fix round 1, after review 5926 (1 critical, 17 important, 13 advisory, every one ruled).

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
- In fix round 1, the rulings' sources on `main`: `decisionRowDirection` and `decisionStepUp`
  (`server/src/coord/decisionLines.ts`), `rollTargetsOf` and the roll row's migration seed, the test box's key lists
  (`shared/testbox-admin.ts`), the switchboard rows for the auto start and the test box's remote switch, the update
  intent's body keys, the default flow's decider, the caps door's fields, the census's door sets and the ring-context
  table.

## What I decided

- **Nine settings waves, not five.** Measured reasons for the splits:
  - **The spec's second wave becomes S2, S3 and S4.** Some doors already have a pure decider (stall watch, collect lane,
    Shadow lanes, caps, the Overlord's rung, model and account set, the decision rows, the auto start, the default flow),
    and the writer reuses it. Nine decide inline in the route (roll idle, plain auto memory, coordinator advisor,
    dispatch abandon, run close, scope sweep, delegation adopt, pane scope stop, renewal mode) and are lifted. Every
    door's act is inline and is extracted behind characterization tests. So S2 is the planner and Apply, with one writer
    that proves the path. S3 takes the Automation rows and S4 accounts and projects.
  - **The spec's third wave becomes S5 and S6.** A new operator-only verb needs the classifier, hook, deny-file and SAFETY
    sweep. The last one (sizing, `setup`) needed two follow-up PRs. S5 is bash and guards only, and runs beside S1 from
    the start.
  - **The spec's fourth wave becomes S7 and S8.** Only S8, the act kinds and the Overlord's settings doors, needs the
    `overlord` coordinator's agreement. S7, the authority writers, does not wait for it.
- **The catalogue says whether a key is writable at all, and the writer table says whether it is written today.** Later
  waves never edit the catalogue, so S3, S4, S6 and S7 run side by side. A writable key with no writer plans "Do it
  there".
- **"Yours alone" is a flag beside the class, pinned by census arms.** Every box, account, sign-in, sizing and update
  entry is yours alone, and so is every entry of a kind the Overlord design's C81 counts critical (the dispatch and
  workers caps, spend, secrets and access, accounts, anything irreversible), until `OVERLORD_CRITICAL` ships.
- **Two guards against a moved key.** A pasted document keeps the whole-document revision; a changes file (the
  Overlord's item, the installer's console-side lines) guards each line by its own `from`.
- **`defaults-1` is met by #4522** (wave 6), which shipped its ruling's census and templates. Its owed rows became
  `defaults-2` by call 4036. The catalogue census adds only the arm this programme owns: every catalogue entry has a
  defined default.
- **`defaults-2` is its own wave, D2, after programme wave 14 and #4861.** It changes `ccd/ccd`, the history library
  (gate code) and two server readers, and #4861 changes its census. Its five hand files stay in the document under
  `retiring.handFiles.*`, read only.
- **S9 is planned against `main` after #4861.** It depends on #4861's `_bs_profile` and step 10 by position only.
- **The editor is a `<textarea>`**, not CodeMirror. The spec named CodeMirror as a likely choice for the plan to measure.
  Measured by what the page must do: copy out, paste in, and show each problem at its line and column. A `<textarea>`
  and the checker's `at` do all three, and S2's editor test pins each.
- **Server `settings/**` is context K** (the plan's G11), with the reason written into S1. S1 adds the row to the
  architecture spec's context table, and S2 and S4 add file rows for their new top-level and `coord/` files.

## How the plan was checked

- **One Opus design lens on the split.** It found nine points: S2 too large, with six doors unplaced; the lift unable to
  feed Check; the catalogue's apply flag a second fact; `server.ts` missing from the shared-file table; proposals
  refused at `chat` against spec Table 8; the yours-alone narrowing; and three smaller ones. All nine are taken into the
  plan.
- **One Sonnet fact check** on the measured claims. It found five: the switchboard has 51 rows, not 52; the D2 function
  names; the remote-control and fast-tier readers; a type name. All five are corrected.
- **Review 5926 and fix round 1.** Every finding is applied as ruled: F1 to F18 and A1 to A13. The four items left to
  the `overlord` coordinator (F5 (a), F15, F16, F17) were answered by its call 5428 during the round, each on the
  narrow reading, and S8 is written to those answers with no conditional branch: `propose-setting` refused at `chat`
  (G20); the Automation rows out of `change-setting`, with a reach test, and item 1167 to the operator as the one
  thing that could widen it later; two write doors with one act each and the new server word `overlord-settings-v1`;
  the interim critical list (G19), whose census arm names `OVERLORD_CRITICAL` as its later target.
- The three plan guards (`deviation-refs`, `anchors`, `citations`) pass on the committed tree.
- The one Mermaid figure was checked by hand for syntax only. It is unchecked on the rendered page.

## Where the spec no longer matches `main`

The plan's Table 2 lists twenty gaps, G1 to G20, each with the reading chosen. Eight readings depart from the spec,
and each is a deviation in the plan:

- **D-9650:** the release mirror is a per-box key;
- **D-9651:** the box op carries a compare-and-set, not a minted token;
- **D-9652:** the console's entry to `ccrc settings set` is `--from console`;
- **D-9653:** decision gates take `main`'s `decisionRowDirection` (arming narrows, and asks the step-up through its
  door's own rule), not Table 8's examples;
- **D-9654:** the test box's connection keys (fleet-host keys, ssh port, login, box-side keys) stay "Do it there" in
  version 1;
- **D-9655:** approvals on a single box is "Do it there";
- **D-9656:** Check answers while sign-in is dark;
- **D-9657:** history capture, publish to the vendor's app and an account's fast tier are named exclusions from
  version 1.

The spec's own corrections (Table 8's gate examples, its "retiring timing number" example, the census arms it lacks) go
on the coordinator's ledger PR; this wave does not edit the spec.

## Deviation numbers

Issued to this wave: D-9650 to D-9652 (the first round) and D-9653 to D-9657 (fix round 1). All eight are defined once,
in the plan's "Deviations found" section. None is unused. No `D-TBD` was needed.

## Open questions for the coordinator

1. Four tickets are new to the `settings` epic. Add them, or tell me to fold them back:
   - `settings-2b`: the Automation rows, the workers cap, the update intent's fleet fields and the renewal backstop;
   - `settings-2c`: accounts and projects;
   - `settings-3b`: the box op and the command line;
   - `settings-4a`: the authority writers.
2. Close `defaults-1` on #4522's evidence, or name what it still owes.
3. Before S8 is dispatched, send the `overlord` coordinator the final S8 block for agreement on what call 5428 did not
   rule: the act rows' remaining fields, the compensator `operator-setting`, the ceiling group `setting`
   (`perProgramme: null`, `all: 6`), the three door rows and their `ccrc-api` rows, and the item action `settings`.
4. Item 1167 waits on the operator, without blocking: whether the Automation rows stay out of `change-setting`. The plan
   builds the exclusion; a later wave would widen it only on the operator's answer.
5. The Overlord's critical list (G19). Until `OVERLORD_CRITICAL` ships, the kinds C81 counts critical are yours alone in
   the catalogue, and a later wave re-points S1's census arm at the list.
