# Settings S6 (`settings-3b`): the box op, the box keys and the command line

Programme effortless-install, wave 23, run 6456. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S6, Tasks 1 to 4, and its "Open for this wave" point (review 5989's F8, D-9690). Built on `0fed9d76a8` (#5314's
merge). This note is what the programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 1. The op | `shared/settings-write.ts` (new, D-9991), `agent/src/settingsOp.ts` (new), `server/test/settings-write-shared.test.ts` and `agent/test/settings-write-op.test.ts` (new) | The op's words, builder, readers and the agent's spawn port: done, red first. Its place in `shared/agent-protocol.ts`, the agent's dispatch, the ready frame and the server's two io arms: STEP 2 |
| 2. The fresh read | `server/src/update/boxSettingsFresh.ts` (new), `server/src/settings/readings.ts` (one row reader shared), `server/src/settings/routes.ts` and `applyRoutes.ts` (each door reads every box fresh) | Done against the port, red first. `server.ts`'s wiring: STEP 2 |
| 3. The box writer | `server/src/update/boxSettingWriter.ts` (new), `server/src/settings/planner.ts` (D-9990) | Done against the port, red first. Its registration in `server.ts`: STEP 2 |
| 4. The command line | `ccd/ccrc-api` (`settings show`, rows 131 to 132), `ccd/ccrc` (`settings export`, `settings apply --box-only`, `_settings_box_apply`, `_settings_set_core`), `deploy/settings-op.mjs` (new), `docs/manual/README.md`, `CLAUDE.md` | See below |

## The op (Task 1)

- **Its words live in their own file** (D-9991), `shared/settings-write.ts`, the `shared/account-argv.ts` shape: the
  request (`show`, or `set` with a value or `unset`, always with `expect`), `buildSettingsWriteArgv`, the bounds, the
  one reader of the op's answer and the one reader of the verb's `set` line (`readSettingsSetLine`: an answer, `silent`
  for empty stdout, or `unreadable`), and `handRepairSentence(KEY)` (the coordinator's call 6658).
- **No free argv.** `show` is `ccrc settings --json`; `set` is `ccrc settings set <KEY> <VALUE>|--unset --expect <old>
  --from console`. A key is `CCRC_` and 1 to 64 of `[A-Z0-9_]`; a value 1 to 480 printable bytes not starting `-`; an
  expect 0 to 480 printable bytes, always present. A test holds the answer words to `ccd/ccrc`'s `_settings_answer`.
- **The agent's spawn port** (`agent/src/settingsOp.ts`) is `modelsop.ts`'s: the absolute launcher, env `{HOME, PATH,
  LANG}` only, stderr dropped, stdout bounded.

## The fresh read (Task 2) and the check (D-9993)

- `FreshBoxSettings.read()` asks every listed node `show` at once, each through `boxSettingsGate` first, and keeps every
  distinction: a document, or a failure with the closed `BoxSettingsFailure` word and `asked` (`timeout`, `lost`,
  `exited-<code>`, `malformed`, `not-asked`). It never rejects.
- Export, Check and Apply each take one fresh read. Apply takes it BEFORE the coordination serialiser, re-plans inside it,
  writes outside it and reads every box again for its answer. No box round trip runs inside the hold.
- The box writer's `check` reads `latest()`, the newest read: that Apply's own read or a newer one (D-9993). The plan's
  Task 3 says "asks `show` fresh", which would put a round trip inside the hold.
- The five-minute `box-settings.json` stays for the Box settings card alone.

## The box writer (Task 3)

- One writer per writable catalogue entry with a box key (`boxes.<node>.sessionSliceMemoryMax` and every writable
  `retiring.<node>.<KEY>`), derived from `SETTINGS_CATALOGUE`. A test holds that the test box's keys are not among them.
- `check`: a box whose agent predates the op answers `place`, the box's own terminal; a key the box's view calls
  `refused` answers the hand-repair refusal (call 6658). Both reach the planner through D-9990.
- `write`: `expect` is the row's value when the line's `from` is `auto`, else the `from`; a resolved clear is `unset`. The
  verb's words map to the port's: `written` and `removed` are `applied` (after a fresh read), `unchanged` is `unchanged`,
  `moved` is `moved`, `not-settable`, `bad-value` and `busy` are `refused`; `unmeasured`, a silent exit 0, an unreadable
  line, a code that disagrees with the word, `timeout`, `too-large` and `lost` are `unmeasured`.

## The command line (Task 4)

- **`ccrc settings export`** takes no argument and runs no guard. It reads `GET /api/settings` through the new `ccrc-api`
  row (`settings show`) and prints the document through `deploy/settings-op.mjs document`. A refusal names the answer's
  error word, never its body. A box with no `ccrc-api` (a server-role box) says so and exits 1.
- **`ccrc settings apply <file> --box-only [--box <key>]`** reads its arguments, refuses without `--box-only` (exit 2:
  a whole file is applied in the console), runs `_ccrc_operator_only`, then `_settings_box_apply`.
- **`_settings_box_apply <file> [<box>]`** is the one box-settings write function, which S9's install step calls with no
  terminal, so it holds no guard. `_settings_set` is split, with no change of behaviour, into its guards and
  `_settings_set_core <KEY> <VALUE> <unset 0|1> <EXPECT> <have_expect 0|1>`. `unset` is a word of its own, so a value
  that spells `--unset` stays a value. The function:
  - reads this box's file-layer view (`_settings_file_json`), its node id and its recorded role;
  - runs `settings-op.mjs box-plan`, which prints a tab-separated line protocol: `refuse`, `set`, `unset`, `repair`,
    `skip`, then `console <n>`;
  - runs the core once per `set` or `unset` line in a subshell, each over its own `--expect`, and prints the answer;
  - returns 1 after every line has run when any answer was a refusal. A failed line never undoes an earlier one.
- **The helper decides** on the placed tree's built shared modules (`server/dist/shared/`), so there is no second
  checker. A tree without them exits 3.
  - It runs `checkDocumentText` with no `live`. A changes body is refused; the box-only form takes an export.
    `revision-missing` is refused with a sentence that points to an export, or to Check in the console.
  - F8 (call 6733): a `secret-shape` or `secret-value` problem outside this box's own keys refuses the whole file, with
    a sentence that points to the console's Check. Any other problem is refused, naming each path and word, never a
    value.
  - G18 picks the entry: the node id, else the single entry of this box's role; `--box` overrides. Zero or several
    matches refuse, naming the entries.
  - Each of this box's keys reads its view row. `refused` is a `repair` line (call 6658). Not `ok` is a `skip` line. A
    value equal to the file layer's is no change.
  - The rest (writable keys off their default, outside this box's keys) is written to `~/.ccrc/settings-console.json`
    (0600, temp file then rename) as a changes body with `from: null`.
- **Two choices the plan left open.**
  - The console file leaves out `write: 'never'` entries (a box's role, address and ports): every export would
    otherwise list them as changes off their `auto` default.
  - A concrete value over a derived one with the same text is written, which pins it. The console planner reads
    `auto` to `6G` as a change too.
- **Left as is.** A `settings-console.json` from an earlier apply stays in place when a later apply leaves nothing for
  the console. Its lines plan `moved` or nothing in the console, so it misleads no write.

## Tests

| File | Cases | Red first |
|---|---|---|
| `server/test/settings-write-shared.test.ts` | 85 | yes |
| `agent/test/settings-write-op.test.ts` | 14 (one spawns a stub launcher for real) | yes |
| `server/test/settings-planner-box.test.ts` | 14 | 8 of 14 |
| `server/test/settings-box-fresh.test.ts` | 25 | yes |
| `server/test/settings-box-writer.test.ts` | 45 | yes |
| `server/test/ccrc-settings-export.test.ts` | 7 | yes |
| `server/test/ccrc-settings-box-apply.test.ts` | 18 (`settingsBoxApplyRig.ts`, a shimmed `server/dist` and a fixture `HOME`) | yes |
| `server/test/ccrc-api.test.ts` | 486 (rows 131 to 132) | the count |

Every guard was mutated by hand and each mutant was killed. Task 4's ten were: `revision-missing`, F8, the node-id pick,
the single-role pick, the same-role refusal, the repair line, the skip line, the guard on `apply`, the per-key
`--expect`, and `--box-only`. `mutation-run.py` mutates Python only.

## Deviations

D-9990 (the planner reads a box key's writer first), D-9991 (the op's words in their own file, and the claims beyond the
list), D-9992 (`ccd/ccrc` +65, the waiver), D-9993 (the check reads the newest fresh read). Each is defined in the plan's
"Deviations found".
