# Settings S5 (`settings-3`): `ccrc settings set` and its guards

Programme effortless-install, wave 22, run 6386. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S5, Tasks 1 to 3. Built on `52c16e75dd` (#5201's merge). This note is what the programme ledger should learn
from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 1. The verb | `ccd/ccrc` (`_settings_settable`, `_settings_answer`, `_settings_usage`, `_settings_file_json` and `_settings_measured` (fix round 1), `_settings_now`, `_settings_set`, and a three-arm dispatch at the top of `cmd_settings`; the usage text), `server/test/ccrc-settings-set.test.ts` (new) | Done, red first (17 of 19; fix round 1's five new cases, 3 of 5 red first and 2 proved by mutants; fix round 2's three new cases and one widened, each red without its fix, by mutants V12 to V14) |
| 2. The guards | `server/src/coord/approvalguard.ts` (one `FORBIDDEN_PATTERNS` row), `ccd/session-hook.sh` (one `fmatch` row, its literal gate, one `xmatch` twin), `shared/api.ts` (`childDenyRules`), `ccd/install-session-hooks.sh` (its bash twin), the guard corpus and four test files | Done |
| 3. SAFETY | `CLAUDE.md` (one bullet after the sizing-apply bullet), `docs/manual/README.md` ("Changing a box's settings", after "Seeing a box's settings": the manual has no verb list, so the paragraph is the verb's entry) | Done |

S5 builds no body for `settings export` or `settings apply`: both are dispatched and refused "not in this build of ccrc
yet" until S6 builds them (D-9962).

## The verb

`ccrc settings set <KEY> <VALUE> [--expect <old>] [--from console]` and `ccrc settings set <KEY> --unset [--expect <old>]
[--from console]`.

- **The closed list is derived.** `_settings_settable` asks `_set_spec` for the key's row of `BOX_SETTINGS_TABLE` and
  accepts class `value` less family `testbox`. There is no second list; the test compares the verb's answer for every
  key of `BOX_SETTING_SPECS` with that rule.
- **One check per key.** A value is judged by `_set_check` (the table's own check) and refused in `_set_says`' words,
  without echoing the value; then by `_set_fits`, the view's envelope (D-9962).
- **The bare form is unchanged.** The sub-words live in their own functions; `cmd_settings`' body gains only the
  dispatch `case`, with no `s_`, `f_` or `r_` assignment. `box-settings-read.test.ts` and `ccrc-settings-verb.test.ts`
  pass unchanged beside the new suite (444 of 444).
- **The write is atomic.** Under `~/.ccrc/update.lock` (`_ver_lock_try`; another holder answers `busy`), a temp file
  `ccrc.env.tmp.<pid>` guarded by `_tmp_guard`, an `awk` rewrite that replaces the key's first line in place (the comment
  above it kept, later duplicates dropped) or appends one, the file's mode kept (0600 for a new file), then `mv -f`. A
  symlinked `ccrc.env` or an unreadable one answers `unmeasured`. `--unset` removes only the key's lines. No path writes
  `testbox.env` (D-9654). Fix round 2: a line the `awk` would replace or drop that ends in a backslash, with a line after
  it, makes it exit 3, and the verb answers `unmeasured` with the file unchanged (F1: systemd reads that next line as part
  of it, so the rewrite would bring it to life); a file with no write bit for its owner answers `unmeasured` when a write
  would replace it (F5); `unchanged` means a byte-equal file (F2, the coordinator's call 6659).
- **The write is measured in `ccrc.env` alone, before and after** (fix round 1, F1 and F4). `_settings_measured <file>
  <KEY>` asks the one reader (`_ccrc_knob`, file mode) and takes a refusal as the file's only when `KNOB_REFUSER` names
  that file, so a line of `sized.env` it cannot decide (an empty value, an open quote) refuses no write. The temp file is
  read back the same way before the rename: the key must read as the value written (`file:<value>`), or, unset, as no
  line. A last line that ends in a backslash or leaves a quote open swallows an appended line, so that write answers
  `unmeasured` and the file is left as it was.
- **`--expect` compares the file layer** (fix round 1, F2, the coordinator's call 6623). `_settings_file_json` reads the
  box's own view (`ccrc settings --json`) with `KNOB_FILE_ONLY=1` in a subshell, so every key reads `ccrc.env`, else
  `sized.env`, else its default, never the process environment. `_settings_now` picks the key's value out of it. A
  different value answers `moved`, a layer that shows the key `refused` or `unmeasured` answers `unmeasured`, and both
  write nothing. A hand edit of `ccrc.env` now answers `moved` for the six `updates`-family keys too, which the bare view
  reads environment first. A refused value stays uncomparable (the coordinator's call 6658 on review 6428's F3: its raw
  text may be a secret pasted into a non-secret key), and the sentence names the plain form on a terminal as its repair.
- **`--unset` says what the view will answer** (fix round 2, F4). When the layer below cannot be measured for the key
  (the read-back's `KNOB_REFUSER` names `sized.env`), `removed` says the view will read the key unmeasured until that is
  fixed, never that the layer below answers again.
- **Operator only, one door for the console.** The plain form calls `_ccrc_operator_only` (a Claude Code session, no
  terminal, a `cc-*` pane). `--from console` is refused without `--expect` (D-9652), keeps both session refusals
  (`_ccrc_session_refuse`) and skips only the terminal test. `--from console` is accepted after `set` only; `settings
  set … --from timer` is refused.
- **The answer** is one stdout line, `<word>: <sentence>`, for S6's op, which reads stdout only (D-9962).

Cases in `ccrc-settings-set.test.ts`, red first: the closed list; not-settable for a key outside the table (`CCRC_AUTH`),
an `is-set` and an `origin` key, and two test box keys (one `value`, one `omit`); bad-value in `_set_says`' words, and a value the envelope refuses; replace in place keeping the
comment (new inode, mode 0600, no temp file left); a duplicate line dropped; append after a last line with no newline;
a new file at 0600; the same value `unchanged` with the inode kept; `--unset` keeping the comment; `--unset` with no line
or no file a no-op; `--expect` `moved`, and `--expect` matching a built-in default; the lock held answers `busy`; the
plain form refused under `CLAUDECODE`, piped and in a `cc-*` pane; `--from console` refused under `CLAUDECODE` and in the
pane and written piped (set and unset); console without `--expect` refused; console's `moved:`, `not-settable:` and
`bad-value:` lines; bare `--json --from timer` still answering with reader `timer`; `--from console` in the bare form
refused; `export` and `apply` refused; the usage refusals. Fix round 1 added five: an appended line after a backslash, an
open quote and a backslash with no final newline, each `unmeasured` with the file and its inode unchanged (red first);
a 0640 file stays 0640; a symlinked `ccrc.env` refused, the link and its target unchanged; an empty and an open-quote
`sized.env` line refusing no write or unset of `ccrc.env`, while an `--expect` over them answers `unmeasured` (red first);
and, for each of the six `updates`-family `value` keys (taken from `BOX_SETTING_SPECS`), an environment value different
from the file's answering `moved` for `--expect <the environment's>` and `written` for `--expect <the file's>` (red first).
Fix round 2 added three and widened one: the reviewer's fixture (`CCRC_BACKUP_KEEP=3\`, a swallowed
`CCRC_VERSIONS_KEEP=7`, a later `CCRC_BACKUP_KEEP=5`) refused `unmeasured` for set and `--unset`, plain and console, with
the file and its inode unchanged (V12); a 0400 `ccrc.env` refused `unmeasured` with the file, inode and mode unchanged,
while the same value still answers `unchanged` (V13); a refused value (`abc`) that `--expect` cannot compare, never echoed,
then repaired by the plain form; and the `sized.env` case widened to an unreadable (0000) file, with `--unset`, plain and
console, saying the view will read the key unmeasured (V14).

## The guards

One row in each copy, extending the sizing rows' command-position reading (`runsAtCommand`, the hook's `atcmd`), never a
parallel mechanism:

| Copy | Row | Names |
|---|---|---|
| Classifier | `{ why: 'ccrc settings set or apply', test: runsAtCommand('settings', SETTINGS_VERB_RUN, SETTINGS_ANY) }` | `NAMES('ccrc')` and `RUN_CCRC`: `ccrc` and `overlord` |
| Hook, deny mode | `fmatch`: `atcmd($ln; $c; "settings"; SETV; SETANY)`, a `verb` row; the `lnorm` gate also tests `qi("settings")` | `RPROG` and `(?:ccrc\|overlord)` |
| Hook, `$VAR` program | `xmatch`'s settings twin | `(?:ccrc\|overlord)` |
| Child deny file | `childDenyRules`: `settings set` and `settings apply` after `sizing apply` | `commandNames('ccrc')` |
| Its bash twin | `_child_deny_json`'s `for v in …` loop | `heads_ccrc` |

Refused, under both names: the verb with or without a path, after `cd x &&` or `;`, inside `bash -c`, after
assignments and wrappers (`env`, `timeout 30`, `sudo`), with quoted words, with flags before the verb, `bash ccd/ccrc
settings set …`, the `--box-only`, `--unset` and `--expect … --from console` forms, a fed shell, and any expansion where
the verb word would stand. The child deny rules are prefix rules, so `apply --box-only` is covered.

Must-allow rows in the guard corpus: `ccrc settings` and `overlord settings`, `--json`, `--write --json --from timer`,
the settings timer's own form `--write --from timer` (`deploy/systemd/ccrc-settings.service`; `--write` records
`~/.ccrc/box-settings.json` and never writes `ccrc.env`), `--from timer`, `settings export` alone and with `--json`
before or after it (S6's read: open once S6 lands, and this build answers that it is not here yet), a commit message, an
`echo` and a `grep` naming the words, a read of `ccd/ccrc`, `settings-check` and `settingsx`.

The hook's `$VAR` twin reads its flag run bounded at 32 (`FLAGSB`), as `SETANY` does; the Task 2 reviewer measured the
unbounded run quadratic. Sizing's twin keeps the unbounded run, as on `main`.

## Residuals, measured on the row

Each was run through the classifier and the hook's deny mode on concrete commands; each is allowed in both copies
unless said. Both comment blocks carry the full list.

- **Wrappers the reading does not know, and remote runs:** `ssh host '…'`, `runuser`, `chroot`, `nsenter`, `setpriv`,
  `unbuffer`, `taskset`, `busybox sh -c`, `parallel`, `builtin`, `flock`, `strace`, `script -c`, `su -c`, `sudo -u x`,
  `env -u X`, and (fix round 2, F6 c) `chrt`, `bwrap`, `unshare` and `at now <<< '…'`. `systemd-run --user …` and
  `tmux send-keys …` are refused by the classifier's session-unit and tmux rows, not this one, and allowed by the hook's
  deny mode. Fix round 2 (F6 d) added `overlord` to the session-unit row's tail, in the classifier and the hook's class
  mode (its two copies), so `systemd-run --user overlord …` is refused for every verb on it, `sizing apply` and
  `overlord-api` included; corpus rows under both names. `overlord test -- systemd-run …` stays open (the tail comes
  before the head there).
- **Expansion bash does before the verb runs** (fix round 2, F6 a and b): brace expansion (`{ccrc,} settings set K V`,
  `ccrc settings {set,} K V`) and a verb word `xargs` supplies (`echo set K V | xargs ccrc settings`); `xargs ccrc settings
  set` is refused. Measured open in the classifier and the hook's class and deny modes.
- **Bounds:** nine assignments, 33 flags before or after `settings`, five wrappers (one fewer of each is refused).
- **Escapes and indirection:** a fed shell given an operand (`| bash /dev/stdin`), an ANSI-C escape in a word, `trap`,
  `alias`, a backtick in the verb's slot, an assembled string, a script file, another interpreter (`perl -e`, a
  `python3` argument list), a redirection between a wrapper and the program or glued to the program, `>|` and `{fd}>`
  before it, a here-string before it or inside the flag run (`ccrc settings <<< x set K V`, sizing's too), a glob in the
  program name, `timeout inf`, `1e3` or `$T`, a quoted assignment
  holding whitespace, five nested `{` groups, and `printf 'ccrc settings apply\n' | bash`.
- **Differences between the copies:** the hook's `xmatch` refuses `X=ccrc; $X settings set K V` and the same inside
  `bash -c`, and the hook refuses a doubled backslash before the program (M5); the classifier allows these.
- **Over-refusals, the safe direction:** a mention whose own line or piece begins with the verb (a multi-line commit
  message, a Markdown code span in a PR body); `ccrc settings --from $R` and `ccrc settings $X` (D-9962); `ccrc settings
  --json set K V`, which runs nothing because `cmd_settings` reads `set` as its first word only; `ccrc settings set.x`.
- **Allowed and no bypass:** `ccrc settings --from console set K V`. The reading does not take `--from`'s operand as a
  flag, and the verb refuses that form as a usage error.
- **The verb's own refusals are speed bumps, not walls:** `env -u CLAUDECODE` with a terminal outside a `cc-*` pane
  passes `_ccrc_operator_only`; a remote side over `ssh` carries neither `CLAUDECODE` nor the pane. `runuser -u x`
  without `--login` resets only `HOME`, `SHELL`, `USER` and `LOGNAME`, so `CLAUDECODE` still reaches the verb and it
  refuses there by itself (fix round 1, F7: both residual lists had said it could not).
- **Reach (fix round 1, F3):** the classifier's row, the hook's verb row and the child deny file name both verbs, but only
  a dispatched child is refused by them (its deny file, and the hook's deny mode, a child's). A top-level session runs with
  permissions bypassed, so the classifier never fires for it and the hook's account mode reads no `verb` row: it is held
  by the verb's own checks and by convention, as for `sizing apply`. The manual, the verb's header comment and the plan's
  D-9652 line now say so, as CLAUDE.md's bullet already did.

## Mutation table

Each mutant was applied with the file-edit tools, the named suite run, and the change reverted (`git diff` empty
afterwards). V1 to V14 ran `ccrc-settings-set.test.ts`; (a), (b) and (j) ran `approvalguard.test.ts`; (c) to (f) and
(k) ran `session-hook-approval-deny.test.ts`; (g) to (i) ran `ccd-spawn-child-settings.test.ts`, `install-session-hooks.test.ts`
and `rebrand-command-names.test.ts`. V12 to V14, (j) and (k) are fix round 2's (V12 to V14 applied together, each
reaching a separate case: 3 of 27 red, each for its own reason); V7 to V11 are fix round 1's; (a), (b) and (d) were measured again in fix round 1,
with its three new `overlord` corpus rows; (c) and (e) were measured at `0b9e8cc768`, before them (their two cases stay
red; the mismatch counts in brackets are that commit's).

| Mutant | What it changed | Killed by | Red |
|---|---|---|---|
| V1 | the console form's `_ccrc_session_refuse` removed | "--from console refuses inside a session and in a cc-* pane" | 1 |
| V2 | the console form's `--expect` requirement removed | "--from console without --expect is refused" | 1 |
| V3 | the `testbox` exclusion removed | the closed-list case and the not-settable case | 2 |
| V4 | the `moved` compare removed | the `--expect` moved case and the console words case | 2 |
| V5 | the plain form's `_ccrc_operator_only` replaced by `_ccrc_session_refuse` | the plain-form guards case | 1 |
| V6 | the lock skipped | the busy case | 1 |
| V7 | the mode kept for an existing file deleted (`mode` stays 600) | "keeps the mode of a file that is not 0600" | 1 |
| V8 | the symlink refusal deleted | "a ccrc.env that is a symlink is refused unmeasured" | 1 |
| V9 | the read-back before the rename skipped (`if false`) | "a line the line above would swallow … does not read back" | 1 |
| V10 | `_settings_measured` without its `KNOB_REFUSER` arm (every refusal is the file's) | "a sized.env line the reader cannot decide refuses no write" | 1 |
| V11 | `_settings_file_json` without `KNOB_FILE_ONLY=1` (the view environment first) | "--expect compares the file layer, never the process environment" | 1 |
| V12 | the `awk`'s `c { j = 1 }` deleted (no exit 3 for a backslash line) | "a line it would replace or drop that ends in a backslash … no other key comes to life" (answered `written`) | 1 |
| V13 | the read-only refusal deleted | "a ccrc.env with no write bit for its owner is refused unmeasured" (answered `written`) | 1 |
| V14 | the line that keeps the layer below's refusal deleted | "a sized.env line the reader cannot decide …" (the old "answers again" sentence) | 1 |
| (a) | the classifier row deleted | 25 corpus rows, the settings forbidden case, the one-row case and the linearity case | 28 |
| (b) | the classifier row `ccrc` only | 11 `overlord` corpus rows, the forbidden case and the one-row case | 13 |
| (c) | the hook's `fmatch` row deleted | "the hook copy answers forbidden exactly when the classifier does" and the deny-mode corpus case (22 mismatches each) | 2 |
| (d) | the hook row `ccrc` only (`SETV`, `SETANY`) | the same two cases (11 mismatches in the corpus case) | 2 |
| (e) | the hook's `qi("settings")` gate removed | the same two cases (22 mismatches each) | 2 |
| (f) | the hook's `xmatch` twin deleted | "the $VAR-program settings twin: deny mode answers a verb line…" | 1 |
| (g) | `'settings set'` removed from `childDenyRules` | the `CHILD_DENY_RULES` pin and the route-composed-settings case, the four deny-file iteration cases, the both-names twin case | 7 |
| (h) | `'settings apply'` removed from `childDenyRules` | the same seven cases | 7 |
| (i) | the bash twin missing `'settings apply'` | the four deny-file iteration cases and the route-composed-settings case | 5 |
| (j) | the session-unit row's tail without `overlord`, in both copies (fix round 2's state before the fix) | `approvalguard.test.ts`: the four `overlord` systemd-run corpus rows and the both-names forbidden case; the `ccrc` twins stay green | 5 |
| (k) | the same, in the hook's copy only | "the hook copy answers forbidden exactly when the classifier does" (four mismatches, the `overlord` rows) | 1 |

## Deviations

- **D-9961:** five files outside the claim list, `ccd/install-session-hooks.sh` (the deny file's bash twin),
  `server/test/rebrand-command-names.test.ts` (the both-names pin), `server/test/session-hook-atcmd-linear.test.ts`
  (its cost payloads now name `settings`, so the hook's row is run there), `server/test/ccrc-settings-census.test.ts`
  (the verb's measure, `_settings_measured`'s `_ccrc_knob "$2"`, is a fifth reasoned variable-name call) and
  `server/test/raw-spawn-census.test.ts` (`flock`, which runs the verb in the busy case, is a runner).
- **D-9962:** the verb's contract (`--expect` compared with the file layer, never the process environment, as fix round
  1 ruled, and a `refused` value uncomparable, as fix round 2's call 6658 ruled; the measure of `ccrc.env` alone before
  the write and on the read-back; the backslash-line and read-only refusals; `unchanged` for a byte-equal file only, call
  6659; the `--unset` sentence over a layer below that cannot be measured; the stdout answer line; the envelope; export
  and apply refused until S6) and the guards' refusal of `ccrc settings --from $R`.
- **D-9963:** the growth waiver, `ccd/ccrc` +127 (`server/test/growth-waivers/D-9963-ccd-ccrc.json`): +117 at the
  wave's hand-off, +6 in fix round 1 (`_settings_file_json`, `_settings_measured` and the read-back's five lines, less one
  line merged), +4 in fix round 2 (the backslash rule, the layer-below line and its sentence's arm, the read-only
  refusal). Measured armed, `GROWTH_CHECK=1`, at the fix round's commit. The waiver's reason was corrected in fix round 2
  (F8): it said +117 in its opening and still called `_settings_now` the value the box's own view resolves.

## The `ccd/ccrc` claim

Kit wave 24's claim on `ccd/ccrc` was released when #5230 merged (`f60bc82e56`); this wave's claim then took the file,
and the coordinator confirmed it. Kit's places in the file are untouched. Kit wave 25 adds its own rows in
`approvalguard.ts`, the hook and `childDenyRules`, each on a line of its own; whichever pull request reaches the queue
second merges `main`.

## For S6

- The op runs `ccrc settings set <KEY> <VALUE> --expect <from> --from console` (or `--unset`) and reads the one stdout
  line; its word is the outcome.
- **Check reads the file layer, the one `--expect` compares** (the coordinator's call 6623). Inside ccrc, call
  `_settings_file_json`: the bare view's JSON with `KNOB_FILE_ONLY=1`, so `ccrc.env`, else `sized.env`, else the default,
  never the process environment. `_settings_box_apply` (S6 Task 4, and S9's install step) reads "this box's own `ccrc
  settings --json`" through it, and picks a key's value as `_settings_now` does. The op's `show` sub runs `ccrc settings
  --json` with `{HOME, PATH, LANG}` only, so no setting reaches it from the environment and it reads the same layer; a
  `show` that ever runs with a wider environment must go through `_settings_file_json`, or a hand edit of `ccrc.env`
  would read as unmoved for the six `updates`-family keys. Fix round 2 (F7) wrote this into the plan's S6 Task 3 (the
  writer's `check`) and Task 4 (`_settings_box_apply` reads `_settings_file_json`).
- **A refused box value needs a hand repair** (the coordinator's call 6658): `--expect` cannot compare it, so Check
  reports such a key as needing the plain form on the box's terminal and writes nothing for it (one line in the plan's S6
  Task 4).
- `settings export` and `settings apply` are already dispatched in `cmd_settings` and already guarded; S6 replaces the
  refusal with their bodies. `settings apply --box-only` calls `_ccrc_operator_only`.
- On `main`, the whole hook program in deny mode is slow on a long line of `ccrc ` and flag words holding `$` (the Task 2
  reviewer measured 6.4 s at 12 KB and 26 s at 24 KB at the merge-base, the same with or without the settings row).
  `EXPV`'s and the sizing twin's unbounded flag runs are candidates; it needs its own follow-up.

## A pre-existing cost: the deny program on quote-dense text

`session-hook-atcmd-linear.test.ts`' case "deny: 64 KB of quotes behind the four literals stays within the bound of the
same line naming none" is `main`'s, not this wave's (the coordinator's ruling; follow-up `deny-quote-cost-1`, carried in
the ledger). The suite's payloads now name `settings` as well, so the new row runs in its cases; no bound was widened.

- On the merge-base hook, the deny program's reference line (one naming no literal) costs 60 to 74 s of CPU on 64 KB of
  quotes, and a line naming the literals costs 70 to 80 s. The S5 hook costs the same order, 60 to 84 s, with run-to-run
  noise in both directions; in account mode on 16 KB of pipes the two hooks agree within noise (8.5 to 10.0 s). The
  case's own comment expects a floor of about 300 ms.
- The test's `childCpu` stops a jq run at 120 s of wall time. Under load, `main`'s own file, run unmodified against
  `main`'s hook, fails that case the same way (`ETIMEDOUT`, 258 s, load 13); a whole-file run of it earlier passed. The
  S5 tree fails it the same way (`ETIMEDOUT`, 120 s, load 5 to 12).

## The first fast run

The pull request's first fast run (on `1409c77d05`) was red on three guards this wave had not run locally, each a real
miss of this wave's, fixed in the next commits:

- `spawn-group-pin.test.ts`: `ccrc-settings-set.test.ts`' piped runner was a timed `spawnSync` of bash. It now goes
  through `spawnSyncGroup`, so a timeout takes the verb's whole process group with it.
- `testbox-pins.test.ts`: the same test named two test box keys as literals to show the verb refusing them, which made it
  a reader in that census. It now takes both from `BOX_SETTING_SPECS` (the omit row and the value row of family `testbox`),
  so the census is unchanged.
- `ccrc-cli.test.ts`: Task 3's usage edit took one space from the `logs` line after the `settings` paragraph. The space is
  back.

## Fix round 1 (review 6418, mail 67769)

Review run 6418 read the branch at `0b9e8cc768` and found nine points; the coordinator ruled F1 to F8 this wave's, F9
the coordinator's own (`deny-quote-cost-1` is carried in the programme ledger, not the plan).

- **F1 (important):** an appended line after a last line ending in a backslash or an open quote was swallowed, yet the
  verb answered `written`. The temp file is now read back by `_settings_measured` before the rename; a key that does not
  read as the value written answers `unmeasured` and the file is unchanged. Three shapes are tested, each red first.
- **F2 (important, call 6623):** `--expect` compared the bare view, which reads the six `updates`-family keys from the
  process environment first. It now compares the file layer, `_settings_file_json` (`KNOB_FILE_ONLY=1`). D-9962 says so,
  and "For S6" names the function Check calls. The test keeps each of those six keys in the environment with a value
  different from the file's; red first.
- **F3 (important, prose):** the settings row stays a `verb` row, as Task 2 built it on sizing's shape. The manual, the
  verb's header comment and the plan's D-9652 line now say what CLAUDE.md's bullet says: a child is refused by its deny
  file and the hook, and a top-level session is held by the verb's own checks and by convention.
- **F4:** the measure before the write reads `ccrc.env` alone (`_settings_measured` takes a refusal as the file's only
  when `KNOB_REFUSER` names it), so an empty or undecidable `sized.env` line refuses no write; with `--expect`, a layer
  that reads unmeasured answers `unmeasured`. Tested, red first.
- **F5:** the mode and symlink cases (V7, V8), and the guard corpus rows and approvalguard case for the `--box-only`,
  `--unset` and `--expect … --from console` forms under `overlord`.
- **F6:** `_inst_env`'s comment names `settings set` and `ccrc auth on|off` as the writers of their own lines, and the
  header it writes into a NEW `ccrc.env` says only those two rewrite lines of it. `_inst_env` is seed-once, so an
  installed box's file, header included, is never rewritten.
- **F7, F8:** the `runuser` reason in both residual lists; `--write` records `~/.ccrc/box-settings.json`; `settings
  export` is open once S6 lands and this build answers not yet (CLAUDE.md, the guards' comments, this note); the
  manual's "keeps every other line" now says later lines naming the key are dropped.
- **Growth:** `ccd/ccrc` +123 against the merge-base, so D-9963's waiver rises from 117 to 123 (the plan's line and the
  waiver's reason say why).

## Fix round 2 (review 6428, mail 67856)

Review run 6428 read the branch at `91e575efca` and found eight points; the coordinator ruled F1 to F8 this wave's
(F2 and F3 by its calls 6659 and 6658), F9 the coordinator's ledger PR's.

- **F1 (important):** a write or `--unset` could bring another key's line to life: with `CCRC_BACKUP_KEEP=3\`, a
  swallowed `CCRC_VERSIONS_KEEP=7` and a later `CCRC_BACKUP_KEEP=5`, the rewrite dropped the backslash line's carry and
  `CCRC_VERSIONS_KEEP=7` became live, answering `written` or `removed`. The `awk` now exits 3 when a line it replaces or
  drops ends in a backslash and a line follows it, and the verb answers `unmeasured` with the file unchanged. Measured
  first: the reader refuses a key any of whose values an open quote carries across lines, and a key line a backslash line
  above swallows, so the backslash at the end of the key's own line is the one shape that reached the write; the rule
  counts no backslash parity, because the reader does not either (`3\\` swallows the next key in its view too). The
  reviewer's fixture is tested for set and `--unset`, plain and console (V12). The header and the manual name the refusal.
- **F2 (call 6659):** `unchanged` means a byte-equal file. The `cmp` test stays; D-9962, the header and the manual say
  "a byte-equal file", and that a rewrite which only normalises answers `written`.
- **F3 (call 6658, a big call the operator may overturn):** a value the view calls `refused` stays uncomparable by
  `--expect`. D-9962, the header and the manual's `--expect` sentence name `refused` and the terminal's plain form as the
  repair, and the verb's sentence says so too. The plan's S6 Task 4 gains a line: Check reports such a key as needing a
  hand repair. Tested: `--expect abc` and `--expect 7` over `CCRC_BACKUP_KEEP=abc` answer `unmeasured`, never echo
  `abc`, and the plain form then writes.
- **F4:** `--unset` over a `sized.env` that cannot be measured for the key (an empty value, an open quote, a 0000 file)
  says the view will read the key unmeasured until that is fixed. Tested, plain and console (V14).
- **F5:** a `ccrc.env` with no write bit for its owner answers `unmeasured` when a write would replace it, file, inode
  and mode unchanged; a byte-equal set still answers `unchanged`. Tested (V13); the header and the manual say so.
- **F6:** the session-unit row's tail names `overlord` in its two copies (the classifier and the hook's class mode;
  the hook's deny mode and the child deny file never carried it), with seven corpus rows under both names (`settings
  set`, `settings apply`, `sizing apply`, and `overlord-api`'s twin of the `ccrc-api` row) and three forms in the
  classifier's both-names case. Red first, (j) and (k). Both residual lists now name brace expansion, a verb word `xargs`
  supplies, and `chrt`, `bwrap`, `unshare` and `at`, each measured open in the classifier and the hook's class and deny
  modes before it was written down.
- **F7:** the plan's S6 Task 4 names `_settings_file_json` for `_settings_box_apply`, and Task 3 says the writer's `check`
  (`show`, run with `{HOME, PATH, LANG}` only) reads the same file layer.
- **F8:** the D-9963 waiver's reason now opens with +127 and calls `_settings_now` the file layer's value.
- **Growth:** `ccd/ccrc` +127 against the merge-base, so D-9963's waiver rises from 123 to 127 (the plan's line and the
  waiver's reason say why).
