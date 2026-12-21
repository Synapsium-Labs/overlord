# Task note: the settings-file implementation plan (wave 15, ticket `settings-plan`)

Run 5924. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`. Spec:
`docs/superpowers/specs/2026-12-08-settings-file-design.md`. Measured against `main` at `30405740d7`, and re-measured at
`531b51092d` in fix round 2. This note is for the coordinator's ledger pull request. This wave writes no code and edits
neither the spec, the ledger nor the plan index. Revised in fix round 1, after review 5926 (1 critical, 17 important, 13
advisory, every one ruled), and in fix round 2, after review 5931 (9 important, 9 advisory, every one ruled).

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
- In fix round 2, on `main` at `531b51092d`: every door's body and owner again (the account-set door's `accountPools`,
  the reclaim pause marker, `parseIntentBody`, the decision row bodies, the renewal backstop's `{hour, zone}` and its
  seeded row, the pools and accounts `set` doors, linking's one inline refusal, the consent words); the installer's
  sizing step (`INST_FRESH`, `_inst_sizing`, `_sizing_write`); the Overlord's door tools (`DOOR_TOOLS`), server words,
  read ceilings and the act writer's caller rule (`overlord-act-writers.test.ts`); and every hand-kept list a claimed
  file is pinned by (sweep 1, below).

## What I decided

- **Nine settings waves, not five.** Measured reasons for the splits:
  - **The spec's second wave becomes S2, S3 and S4.** Some doors already have a pure decider (stall watch, collect lane,
    Shadow lanes, caps, the Overlord's rung, model and account set, the decision rows, the auto start, the default flow,
    the update intent's `parseIntentBody`, linking's `parseLinkingWrite`), and the writer reuses it. Thirteen decide
    inline in the route and are lifted: roll idle, plain auto memory, coordinator advisor, dispatch abandon, run close,
    scope sweep, delegation adopt, pane scope stop, renewal mode, the renewal backstop, the account pool door, the project
    pool door and the account `set` body check (plus linking's one inline refusal). Most doors' acts are inline too and
    are extracted behind characterization tests; `lane-arm`'s act, `writeLaneArm`, is already shared. So S2 is the
    planner and Apply, with one writer that proves the path. S3 takes the Automation rows and S4 accounts and projects.
  - **A lifted decider is its own L1 file, its act an L4 file, in its owner's context** (the owner `shared/switches.ts`
    names): C3 for plain auto memory, the coordinator advisor and the renewal settings, C4 for roll idle, the collect
    lane and the scope sweep, C2 for the pane scope stop, C5 for the rest. A `coord/` file outside C5 gets a file row.
  - **The spec's third wave becomes S5 and S6.** A new operator-only verb needs the classifier, hook, deny-file and SAFETY
    sweep. The last one (sizing, `setup`) needed two follow-up PRs. S5 is bash and guards only, and runs beside S1 from
    the start.
  - **The spec's fourth wave becomes S7 and S8.** Only S8, the act kinds and the Overlord's settings doors, needs the
    `overlord` coordinator's agreement, and it also waits for act journal B's adoption and the act-writer caller table
    on `main` (below). S7, the
    authority writers, waits for neither. S8 comes after S6, because both add `ccrc-api` rows to one counted table.
- **The catalogue says whether a key is writable at all, and the writer table says whether it is written today.** Later
  waves never edit the catalogue, so S3, S4, S6 and S7 run side by side. A writable key with no writer plans "Do it
  there".
- **"Yours alone" is a flag beside the class, pinned by census arms.** Every box, account, sign-in, sizing and update
  entry is yours alone, and so is every entry of a kind the Overlord design's C81 counts critical (the dispatch and
  workers caps, spend, secrets and access, accounts, anything irreversible), until `OVERLORD_CRITICAL` ships.
- **Two guards against a moved key, one per body.** A pasted document carries a required revision: Apply refuses it
  whole, `revision-missing` with none, `stale` on a mismatch and `has-refused` while any line is refused. A changes file
  (the Overlord's item, the installer's console-side lines) guards each line by its own `from`: a moved line is reported
  `moved`, a refused line `refused`, and the other lines apply.
- **`null` means the default, in a paste and in an export** (spec Table 3). A pure L1 resolver, `resolveChange`, turns
  it into the entry's default before any check or step-up; box defaults come from the readings, and an `auto` entry's
  default clears the override (`ccrc settings set <KEY> --unset`). A value Export cannot read is `{"unreadable":true}`,
  also listed under `measured.unreadable`, and is refused in a paste.
- **Direction carries the class that widening costs.** The order, designation and authority kinds carry `widening`, so
  a raised workers cap reads `spend` and the census arm for yours-alone entries reads it.
- **The installer writes box keys on a first install only, on the sizing precedent.** A new step, `_inst_settings`,
  reads `INST_FRESH` and calls the same box write function `ccrc settings apply --box-only` calls after its
  operator-only guard. A re-run writes nothing and prints a line naming `settings apply`; no `--from` word is added.
- **Export reads the box fresh** from S6 on, as Check and Apply do, so an export taken after a box write pastes back
  with no line and no refusal; the five-minute file serves only the console's other reads.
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
  architecture spec's context table, and S2, S3 and S4 add file rows for their new top-level and `coord/` files.

## How the plan was checked

- **One Opus design lens on the split.** It found nine points: S2 too large, with six doors unplaced; the lift unable to
  feed Check; the catalogue's apply flag a second fact; `server.ts` missing from the shared-file table; proposals
  refused at `chat` against spec Table 8; the yours-alone narrowing; and three smaller ones. All nine are taken into the
  plan.
- **One Sonnet fact check** on the measured claims. It found five: the switchboard has 51 rows, not 52; the D2 function
  names; the remote-control and fast-tier readers; a type name. All five are corrected.
- **Review 5926 and fix round 1.** Every finding is applied as ruled: F1 to F18 and A1 to A13. The four items left to
  the `overlord` coordinator (F5 (a), F15, F16, F17) were answered by its call 5428 during the round, each on the
  narrow reading, and S8 is written to those answers with no conditional branch: no proposal at `chat` (G20); no
  Automation row within `change-setting`'s reach, with a reach test, and item 1167 asking the operator whether that
  stays; a write door per act kind, gated by the new server word `overlord-settings-v1`; the interim critical list
  (G19), whose census arm names `OVERLORD_CRITICAL` as its later target.
- **Review 5931 and fix round 2** (the last round). Every finding is applied as ruled: N1 to N9 and M1 to M8 (M9 needed
  nothing). Then four sweeps over the whole plan:
  1. **Claims against hand-kept lists.** A Sonnet scout listed every hand-kept list, count and census a claimed file is
     pinned by on `main`; each wave now claims the files that hold them (the route and lane censuses, `ROUTES` and its
     length, `FLAG_AWARE`, `EXEMPT_BUT_AUTHENTICATED`, the ring data, the settings sections and the command registry,
     the agent's ready-frame op list, `ccrc-api`'s row count, the install spine, the child deny list, and S8's
     Overlord lists: server words, door tools, read ceilings, the gate and rung censuses, the act-writer rule, the item
     class and the skill).
  2. **Interfaces carry what the rules read.** `widening` on the three direction kinds, `widestClassOf`,
     `resolveChange` with the defaults it reads, the required paste revision, `UNREADABLE`, and the planner's
     `unresolved` input.
  3. **Every spec departure numbered.** Re-read against the spec: ten departures, D-9650 to D-9659, each defined once;
     the other gaps fill silences. No `D-TBD`. Settings S1's first fix round added an eleventh, D-9676 (review 5959's
     F6).
  4. **Facts against `main`.** Every door body, owner, default, function name and test file the plan names was
     re-measured at `531b51092d`.
- The three plan guards (`deviation-refs`, `anchors`, `citations`) pass on the committed tree.
- The one Mermaid figure was checked by hand for syntax only. It is unchecked on the rendered page.

## Where the spec no longer matches `main`

The plan's Table 2 lists twenty-five gaps, G1 to G25 (settings S1's first fix round added G25, which fills a silence),
each with the reading chosen. Twelve of its rows depart from the spec, under ten deviations (D-9657 covers G4, G6 and
G7); with D-9676, from the spec's Table 8, the plan departs from the spec eleven times, and each deviation is defined in
the plan:

- **D-9650:** the release mirror is a per-box key;
- **D-9651:** the box op carries a compare-and-set, not a minted token;
- **D-9652:** the console's entry to `ccrc settings set` is `--from console`;
- **D-9653:** decision gates take `main`'s `decisionRowDirection` (arming a gate from shadow narrows, and asks the
  step-up through its door's own rule; off to armed widens), not Table 8's examples;
- **D-9654** (amended in fix round 2): the test box's keys have no reader in version 1 (against Table 4 and Table 8's
  Ordinary row): Export leaves them out and points to the Test box card, and a paste naming one plans "Do it there";
- **D-9655:** approvals on a single box is "Do it there";
- **D-9656:** Check answers while sign-in is dark;
- **D-9657:** history capture, publish to the vendor's app and an account's fast tier are named exclusions from
  version 1;
- **D-9658:** two key paths follow `main`'s names (`fleet.update.channel`, `stops.reclaimPaused`), and five keys `main`
  already owns are added (`fleet.update.auto`, `.notify`, `.pinnedTag`, `decisionModel.ceilings.<row>`,
  `overlord.autoStart`); every other key keeps the spec's name, `overlord.accountPools` and the agent op
  `settings-write` included;
- **D-9659:** a stale answer's list of what moved is unknown once that export's snapshot is gone; Apply still refuses;
- **D-9676** (settings S1's first fix round): marking a project public confirms, as making it private does, until S7 adds
  a reversed direction.

The spec's own corrections (Table 8's gate examples, its "retiring timing number" example, the census arms it lacks) go
on the coordinator's ledger PR; this wave does not edit the spec.

## Deviation numbers

Issued to this wave: D-9650 to D-9652 (the first round), D-9653 to D-9657 (fix round 1) and D-9658 to D-9659 (fix
round 2). All ten are defined once, in the plan's "Deviations found" section. None is unused. No `D-TBD` was needed.

## Open questions for the coordinator

1. Four tickets are new to the `settings` epic. Add them, or tell me to fold them back:
   - `settings-2b`: the Automation rows, the workers cap, the update intent's fleet fields and the renewal backstop;
   - `settings-2c`: accounts and projects;
   - `settings-3b`: the box op and the command line;
   - `settings-4a`: the authority writers.
2. Close `defaults-1` on #4522's evidence, or name what it still owes.
3. Before S8 is dispatched, send the `overlord` coordinator the final S8 block for agreement on what call 5428 did not
   rule: the act rows' remaining fields, the compensator `operator-setting`, the ceiling group `setting`
   (`perProgramme: null`, `all: 6`), the three door rows, their `ccrc-api` rows and door tools (`settings`,
   `propose_setting`, `change_setting`), the reader's ceiling rows, the skill's door list and the Overlord design's
   table rows, and the item action `settings`.
4. Item 1167 waits on the operator, without blocking: whether the Automation rows stay out of `change-setting`. The plan
   builds the exclusion; a later wave would widen it only on the operator's answer.
5. The Overlord's critical list (G19). Until `OVERLORD_CRITICAL` ships, the kinds C81 counts critical are yours alone in
   the catalogue, and a later wave re-points S1's census arm at the list.
6. S8 waits for act journal B's adoption and the act-writer caller table, both on `main`. On `main`,
   `overlord-act-writers.test.ts` admits one production caller of the act writer, under a server word no server ships
   yet. S8's doors write acts. The `overlord` programme answered (call 5436): after the adoption it replaces that rule
   with a table of (door file, server word), ticket `act-writer-caller-table`, and S8 adds one row under
   `overlord-settings-v1`, which that programme reviews. Dispatch S8 only once both are on `main`.
7. The auto start's `null`. The ruling said `null` returns it to "on, unconfirmed". No door writes the unconfirmed
   state (the consent door stores on or off), so the plan reads `null` and `"unconfirmed"` over a stored `on` or `off`
   as "Do it there" on the Overlord card, never a guessed `on`. That is a narrower reading than the ruling; say if the
   door should gain an unconfirm instead.
