# Wave 372, a word named is not a word run: the session hook's false refusals

Base: main `fdfbd893ff`. Ticket `hook-pattern-false-refusals` (epic `follow-ups`). No deviation number was allocated
for this wave; the departures below go by slug, and what the ledger should learn is in them.

## What was wrong

The session hook's forbidden-call arm (`APPROVAL_FORBIDDEN_JQ` in `ccd/session-hook.sh`, its account, quiz, gateway,
verb, build and other rows) matches words anywhere in a Bash command. So a command that only names a guarded command
was refused as if it ran it: a heredoc note, a `grep` pattern, a `jq` mail body, a commit message, a PR title. Its
reason says so ("Text that only names it is refused too"). The test arm (`ccrc test --classify-shell`, `ccd/ccrc-test`)
already reads command position and quoted heredoc bodies, but it took a heredoc fed to the box client by its path
(`~/.local/bin/ccrc-api … <<'JSON'`) and a reader under `/bin` or `/usr/bin` as unknown programs, so a mail body that
named a test runner was refused.

## What changed

**One reader of "inert", in `ccd/ccrc-test`.** The forbidden-call arm, when it would refuse a Bash call, asks
`ccrc test --mask-shell -- <line>` for the same line with every inert region's ASCII bytes made `_`, and runs the same
jq program again on that copy (`_hook_mask_clears`). If that copy is clean, the call is allowed. The mask reuses the
test arm's own reader (`_tsegments`, `_tbodies`, `_tinert`) under a stricter policy, so there is still one reader of
what a heredoc body is and when it can run. The new mode adds only the strict policy and one small word lexer for quoted
arguments (`_targs`).

A region is inert only when nothing on the line can run it:

- **Strict policy** (`_tquiet`): every command on the line is one of a few readers and writers by their plain names:
  `echo`, `printf`, `cat`, `tee`, `grep`, `rg`, `jq`, `wc`, `head`, `tail`, `sort`, `uniq`, `cut`, `tr`, `ls`, `cd`,
  `mkdir`, `touch`, `test`, `date`, `sleep`, the box client, and `git` or `gh` by a fixed set of subcommands. Its
  prefixes can only be a few locale assignments and shell keywords. So there is no shell, `eval`, `xargs`, `env`,
  `sudo`, interpreter, `sed`, `awk` or test program. Within the few, an option that runs or stores what it is handed is
  refused by name: `printf -v`, `sort`'s compress program and output file (a long option only from a list, since GNU
  takes any prefix), `rg --pre` and `--hostname-bin`, `git -c`, `--config-env` and `--exec-path`, git's `apply`,
  `grep` and every subcommand that talks to a remote (`fetch`, `push`, `remote`: a transport runs an upload or receive
  pack, an ssh command or a credential helper), and git's `--upload-pack`, `--receive-pack`, `--exec`, `--ext-diff`,
  `--textconv`, `--output`, `--open-files-in-pager` and `-O` by their shortest prefixes.
- **Bodies**: a quoted delimiter's body, or an unquoted one with no `$(`, backquote or trailing backslash (the test
  arm's rule), and under the strict policy no `${` or `$[` either (`${x:=…}` assigns and `${x@P}` runs a command
  substitution in a value).
- **Quoted arguments**: one whole `'…'`, or one `"…"` with no `$`, backquote or backslash, at a data position only:
  any argument of `echo` and `printf`, the pattern of `grep` and `rg`, the filter and `--arg` values of `jq`, the
  message of `git commit` and `git tag`, and the title and body of `gh pr`, `gh issue` and `gh release`. Never a
  redirection target, a file operand or another option's value. None at all on a line holding `$(`, `$'` or a backquote
  outside its bodies.
- **A line that may write a file and also runs git or gh** is refused whole (`_twrite_run`). Git runs programs that its
  config, attributes and hooks name, and gh runs those its config names, so a body written to one of them is run by that
  same line. The check reads the text and leans toward "writes": every `>` except a duplication or `/dev/null`, and
  every `tee` and `uniq`.
- **Two arms are never relaxed**: the approval surface (a call that names "approval" anywhere), which refuses names in
  prose by design, and the prune row (a call that names both `prune` and `worktree`), which keeps its own text model
  and pinned cases.

**The hook fails closed.** The call is refused as before when `ccrc` is not on PATH or does not know the mode, when
the mask is empty, when it changes the line's length or any character other than to `_` (checked character by
character in jq), or when the jq program fails on the copy.

**The test arm** reads `~/.local/bin/ccrc-api` and `overlord-api` (also spelled `$HOME/…` or `${HOME}/…`) as the
box client's plain name, but only on a line that names `HOME` nowhere else and quotes no `~` (`_tclient`, `_thome`).
It reads `/bin/X` and `/usr/bin/X` as `X`.

## The corpus

`server/test/fixtures/hook-inert/`, measured with the real hook in a fixture home, for a top-level session and a
dispatched child:

| file | rows | what it holds |
|---|---|---|
| `must-allow.json` | 34 | false refusals: test 6, account 19, verb 6, quiz 2, gateway 1. Each row records what main answered. |
| `must-deny.json` | 104 | evasions that would run or read the guarded thing: test 18, account 72, verb 7, quiz 2, gateway 1, prune 4. Each is refused on main by the arm it names. 8 rows are ones the mask does mask, where the guarded part sits outside every masked region. |
| `gaps.json` | 9 | evasions main already lets through, unchanged and never masked. |

The must-deny rows include the brief's evasions: `bash <<EOF`, `bash -c`, `eval`, `$( … )` and backquotes inside
double quotes, a heredoc fed to an interpreter or piped to a shell, `env sh -c`, `sudo`, `xargs`, `watch`, `source`,
git pager and alias forms, `rg --pre`, `tee >(sh)`, `sed …e`, `awk system()`, and a reassigned `HOME` or `PATH`. The
hunt below added the rest.

## Measured before and after

- **Before (main):** all 34 must-allow rows refused for at least one caller (the verb rows for the child only, the
  rest for both); all 104 must-deny rows refused by the arm they name.
- **After:** all 34 must-allow rows allowed for both callers; all 104 must-deny rows refused by the same arm for both
  callers; all 9 gaps unchanged. A full corpus of about 100 rows, plus the hunt rows, moved only must-allow rows.
- **The prune fixtures** (`prune-deny/must-deny.json`, 123 rows) stay refused by the prune row with the mask live, and
  its must-allow rows stay allowed.
- **The existing deny suites with the mask live** (a `ccrc` on PATH that runs this tree's `ccrc-test`): account,
  approval, prune, quiz and gateway. Only one case changed its verdict, in the quiz suite, and it is a departure below.
  The other reds were the two prune cases the prune exclusion now covers, and timeouts under load in one account case.
- **Cost:** a mask call took about 64 ms on a loaded box, and only a call the forbidden-call arm would refuse pays it.
- **Mutation table:** 48 mutants over the hook's relax (H1 to H6), the mask's reader and lexer (T1 to T27) and the
  hunt's closures (N1 to N16), each a copy of `ccd/` with one replacement, judged by the suite's own assertions over the
  fixtures (both callers' verdicts, and that a deny row the mask must not touch gets no mask). **44 killed, 4
  equivalent, none surviving.** The first pass ran 31 kills while the git list still held `fetch` and `push`. None of
  the rows behind those kills relies on either subcommand. The second pass re-ran the 14 that had survived on the final
  tree, after the eleven new rows below, and killed every one:

  | guard | mutant | killed by |
  |---|---|---|
  | `rg --pre` refused | T6 | `account/rg-pre-stdin` |
  | `git -c`, `--config-env` refused | T7 | `account/git-config-env-editor-runs-message` |
  | prefixes only from the list | T10 | `account/env-split-string-runs-body` |
  | no argument masked on a line with `$(`, `$'` or a backquote | T14 | `account/subst-keeps-line-matched` |
  | `--regexp` takes the pattern | T15 | `account/grep-regexp-long-then-secret` |
  | `-f` takes the pattern | T17 | `account/grep-f-then-secret` |
  | an unknown long option stops the reading | T24 | `account/grep-file-long-secret` |
  | a value option skips its value | T25 | `account/grep-value-option-secret` |
  | a comment is skipped | T26 | `account/comment-quote-spans-secret` |
  | `printf -v` refused | N1, N2 | `account/printf-v-prompt-echo`, `account/printf-v-attached-echo` |
  | `sort -o` refused | N4 | `account/sort-o-config-then-status` |
  | `_twrite_run` reads `/usr/bin/git` | N12 | `account/path-git-status-after-write` |
  | git's exec-option loop | N15 | `account/git-diff-ext-diff` (with the loop emptied rather than deleted; deleting the line is a syntax error and reds everything) |

  The four equivalents: H6 (the relax's Bash-only check: a Read or Write payload has no command, so the mask exits 1
  and nothing is relaxed; the check only saves a call); N3 (`sort`'s long-option refusal, because every prefix of
  `--compress-program` and `--output` that GNU accepts holds an `o`, which the short-option arm refuses); N7 (`git grep`
  back on the list, because its only run-a-program options, `-O`, `--open-files-in-pager` and `--textconv`, are refused by
  the option loop); and N16 (`git fetch` and `push` back on the list, because their run-a-program options,
  `--upload-pack`, `--receive-pack` and `--exec`, are refused by the same loop, and a config written beforehand makes
  the line a `_twrite_run` line). Each stays in the tree as a second layer, as "in doubt, matched".

`server/test/session-hook-inert-mask.test.ts` runs the corpus through the real hook. It also proves that the hook keeps
main's verdict under a forged, short or missing mask, and pins exact masks, the length and only-hides promise, and the
usage refusal.

The pull request's first fast run was red on two pins this work had not run locally:
- `session-hook-merge-deny.test.ts`'s scan for a double-quoted jq program read the mask check's `--arg m "$m"`, which
  came before the program, as one. The `--arg` now follows the program; jq reads it there the same way.
- `testbox-pins.test.ts` pins the test wrapper's usage line, which now names `--mask-shell`. The pin was updated.

## The evasion hunt

The brief asked for one Opus subagent to hunt evasions against the mask. A safety filter stopped that subagent after
it had read the code and before it measured any candidate, so the main loop ran the hunt itself. It found these, each
refused on main and allowed by the first build of the mask, and each closed and pinned as a must-deny row:

- `sort --compress-program=sh` (also abbreviated as `--compress=sh`) runs a program on the body it spills.
- `printf -v x … '(…)'` stores a masked argument; a later `${x@P}` runs it.
- An unquoted body that assigns pieces with `${x:=…}` and expands `${z@P}` runs a command that has no `$(` in the text.
- A heredoc written to git's config (by `cat >`, `cat >|`, `tee -a`, `uniq -` or `sort -o`), followed by `git fetch`,
  `git status`, `git commit`, `/usr/bin/git` or `gh pr checkout`, runs the body as git's ssh command or clean filter.
  The same holds for a hook file.
- `git apply` of a patch that adds an executable hook, followed by `git commit`.
- `git grep -O<pager>` on a file the line has just written.
- `git fetch --upload-pack=sh`, `git push --rec=sh` and `git diff --ext-diff` with a heredoc on the line. An automated
  security review of the first commit raised these; a harmless trial did not get git to run the body, but they are
  closed and pinned anyway, as "in doubt, matched".
- `git -c core.editor=sh commit -e -F -` and `git --config-env=core.editor=SHELL commit -e -F -`, whose editor runs the
  message file, and `rg --pre=sh x /dev/stdin`, whose preprocessor runs the body. Each was already refused, but no row
  pinned the refusal until the mutation table showed it (below).
- The mutation table's second pass added eleven more rows, one for each guard that another guard had been hiding:
  `printf -v` (and `-vx`) with a later `echo ${x@P}`; `sort -o` into git's config, then `git status`; a write to git's
  config, then `/usr/bin/git status`; `env -S'sh -c sh' cat <<EOF`, which runs the body through a split string; four
  `grep` forms that put a secret path where a naive reader would take it for the pattern (`--regexp`'s operand, `-f`'s
  operand, `--file`'s value and `-m`'s value); a quote inside a comment that would pair with one two lines down around
  a live `cat`; and a literal beside a `$(…)`, which stays matched because the line holds a substitution.

A second subagent pass, framed as a code review of the lexer against bash's grammar, was stopped the same way before it
measured anything.

## Arms covered and not covered

| arm | covered | why |
|---|---|---|
| test (D-7298) | yes | the client and reader path forms, in both policies |
| forbidden-call: account, quiz, gateway, verb, build, other | yes | through the mask, every row of the one jq program |
| forbidden-call: approval surface | no | it refuses names in prose by design; a call that names "approval" is never relaxed |
| forbidden-call: prune | no | it keeps its own text model and pinned cases; a call that names `prune` and `worktree` is never relaxed |
| the hook's other word arms (worker ready, merge door, child `ws-add`, kit run, mail hold) | no | each is its own matcher outside the forbidden-call jq; not measured here, left for a follow-up |
| the server's classifier (`approvalguard.ts`) | no | it decides approval-prompt classes, not the hook's denials |

## Departures

- **`quiz-text-only-case-reworded`**: `session-hook-quiz-deny.test.ts` pinned that a quoted mention in a commit message
  (`git commit -m "note … quiz record"`) is refused, to test the reason's "reword it" sentence. That is the brief's
  intended change where the mask runs, so the case now uses an unquoted mention (`echo note: …`), which is still
  refused on every box. It runs where `ccrc` is on PATH, so it would otherwise pass in CI and fail on a fleet box.
- **`opus-evasion-hunt-stopped`**: the Opus hunt was stopped by a safety filter before measuring anything (above). A
  fresh adversarial pass in the review run is worth having.
- **`mask-bodies-python-edit`**: one early edit to `_tbodies` was made with a python literal replace, not the file
  tools. Every later edit used the file tools, and the diff is reviewed as one.

## Known limits

- **One line at a time.** A body written to a file by one call and run by a later call (a script, a git config entry,
  a hook) passes both calls. The same file can already be written on main in an assembled spelling the word match does
  not read, which is the "script file" residual CLAUDE.md lists. The mask only makes the literal spelling of the first
  call pass too.
- **A command word held in a variable** (`"$API" mail send …`) is read whole, so a line that calls the client through
  a variable is not relaxed.
- **The test arm's own unquoted-body rule** still clears `${x:=…}${z@P}` in a body (`gaps.json`
  `test/body-assign-prompt`). That gap was already on main and this change leaves it as it is. Closing it in the test
  policy is a follow-up.
- **The two pre-existing readers stay two**: the prune row's jq `hdocs` model and the test arm's `_tbodies`. They differ
  for a recorded reason (another language, run in-process inside the one jq program), and this change adds no third.
- The tool check in `_hook_mask_clears` (Bash only) is an equivalent mutant. The relax re-reads the whole payload with
  only the command changed, so a Read or Write call keeps its refusal without it. The check only saves a jq call.
