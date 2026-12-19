# Settings S5 (`settings-3`): `ccrc settings set` and its guards

Programme effortless-install, wave 22, run 6386. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S5, Tasks 1 to 3. Built on `52c16e75dd` (#5201's merge). This note is what the programme ledger should learn
from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 1. The verb | `ccd/ccrc` (`_settings_settable`, `_settings_answer`, `_settings_usage`, `_settings_now`, `_settings_set`, and a three-arm dispatch at the top of `cmd_settings`; the usage text), `server/test/ccrc-settings-set.test.ts` (new) | Done, red first (17 of 19) |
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
  symlinked `ccrc.env` or an unreadable one answers `unmeasured`. `--unset` removes only the key's lines. An
  `--expect` that differs from the value the box's view resolves answers `moved` and writes nothing. No path writes
  `testbox.env` (D-9654).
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
refused; `export` and `apply` refused; the usage refusals.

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
the settings timer's own form `--write --from timer` (`deploy/systemd/ccrc-settings.service`), `--from timer`, `settings
export` alone and with `--json` before or after it, a commit message, an `echo` and a `grep` naming the words, a read
of `ccd/ccrc`, `settings-check` and `settingsx`.

The hook's `$VAR` twin reads its flag run bounded at 32 (`FLAGSB`), as `SETANY` does; the Task 2 reviewer measured the
unbounded run quadratic. Sizing's twin keeps the unbounded run, as on `main`.

## Residuals, measured on the row

Each was run through the classifier and the hook's deny mode on concrete commands; each is allowed in both copies
unless said. Both comment blocks carry the full list.

- **Wrappers the reading does not know, and remote runs:** `ssh host '…'`, `runuser`, `chroot`, `nsenter`, `setpriv`,
  `unbuffer`, `taskset`, `busybox sh -c`, `parallel`, `builtin`, `flock`, `strace`, `script -c`, `su -c`, `sudo -u x`,
  `env -u X`. `systemd-run --user …` and `tmux send-keys …` are refused by the classifier's session-unit and tmux rows,
  not this one, and allowed by the hook's deny mode.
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
  passes `_ccrc_operator_only`; a remote side over `ssh` carries neither `CLAUDECODE` nor the pane.

## Mutation table

Each mutant was applied with the file-edit tools, the named suite run, and the change reverted (`git diff` empty
afterwards). V1 to V6 ran `ccrc-settings-set.test.ts`; (a) and (b) ran `approvalguard.test.ts`; (c) to (f) ran
`session-hook-approval-deny.test.ts`; (g) to (i) ran `ccd-spawn-child-settings.test.ts`, `install-session-hooks.test.ts`
and `rebrand-command-names.test.ts`.

| Mutant | What it changed | Killed by | Red |
|---|---|---|---|
| V1 | the console form's `_ccrc_session_refuse` removed | "--from console refuses inside a session and in a cc-* pane" | 1 |
| V2 | the console form's `--expect` requirement removed | "--from console without --expect is refused" | 1 |
| V3 | the `testbox` exclusion removed | the closed-list case and the not-settable case | 2 |
| V4 | the `moved` compare removed | the `--expect` moved case and the console words case | 2 |
| V5 | the plain form's `_ccrc_operator_only` replaced by `_ccrc_session_refuse` | the plain-form guards case | 1 |
| V6 | the lock skipped | the busy case | 1 |
| (a) | the classifier row deleted | 22 corpus rows, the settings forbidden case, the one-row case and the linearity case | 25 |
| (b) | the classifier row `ccrc` only | 8 `overlord` corpus rows, the forbidden case and the one-row case | 10 |
| (c) | the hook's `fmatch` row deleted | "the hook copy answers forbidden exactly when the classifier does" and the deny-mode corpus case (22 mismatches each) | 2 |
| (d) | the hook row `ccrc` only (`SETV`, `SETANY`) | the same two cases (8 mismatches each) | 2 |
| (e) | the hook's `qi("settings")` gate removed | the same two cases (22 mismatches each) | 2 |
| (f) | the hook's `xmatch` twin deleted | "the $VAR-program settings twin: deny mode answers a verb line…" | 1 |
| (g) | `'settings set'` removed from `childDenyRules` | the `CHILD_DENY_RULES` pin and the route-composed-settings case, the four deny-file iteration cases, the both-names twin case | 7 |
| (h) | `'settings apply'` removed from `childDenyRules` | the same seven cases | 7 |
| (i) | the bash twin missing `'settings apply'` | the four deny-file iteration cases and the route-composed-settings case | 5 |

## Deviations

- **D-9961:** five files outside the claim list, `ccd/install-session-hooks.sh` (the deny file's bash twin),
  `server/test/rebrand-command-names.test.ts` (the both-names pin), `server/test/session-hook-atcmd-linear.test.ts`
  (its cost payloads now name `settings`, so the hook's row is run there), `server/test/ccrc-settings-census.test.ts`
  (the verb's `_ccrc_knob "$key"` is a fifth reasoned variable-name call) and `server/test/raw-spawn-census.test.ts`
  (`flock`, which runs the verb in the busy case, is a runner).
- **D-9962:** the verb's contract (the view's resolved value for `--expect`, the stdout answer line, the envelope, export
  and apply refused until S6) and the guards' refusal of `ccrc settings --from $R`.
- **D-9963:** the growth waiver, `ccd/ccrc` +117 (`server/test/growth-waivers/D-9963-ccd-ccrc.json`).

## The `ccd/ccrc` claim

Kit wave 24's claim on `ccd/ccrc` was released when #5230 merged (`f60bc82e56`); this wave's claim then took the file,
and the coordinator confirmed it. Kit's places in the file are untouched. Kit wave 25 adds its own rows in
`approvalguard.ts`, the hook and `childDenyRules`, each on a line of its own; whichever pull request reaches the queue
second merges `main`.

## For S6

- The op runs `ccrc settings set <KEY> <VALUE> --expect <from> --from console` (or `--unset`) and reads the one stdout
  line; its word is the outcome.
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
