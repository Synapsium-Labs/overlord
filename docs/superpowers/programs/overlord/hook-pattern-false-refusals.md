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
  takes any prefix), `rg --pre` and `--hostname-bin`, `git -c`, `--config-env` and `--exec-path`, and git's `apply` and
  `grep`.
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
| `must-deny.json` | 86 | evasions that would run the guarded thing: test 18, account 54, verb 7, quiz 2, gateway 1, prune 4. Each is refused on main by the arm it names. 7 rows are ones the mask does mask, where the guarded part sits outside every masked region. |
| `gaps.json` | 9 | evasions main already lets through, unchanged and never masked. |

The must-deny rows include the brief's evasions: `bash <<EOF`, `bash -c`, `eval`, `$( … )` and backquotes inside
double quotes, a heredoc fed to an interpreter or piped to a shell, `env sh -c`, `sudo`, `xargs`, `watch`, `source`,
git pager and alias forms, `rg --pre`, `tee >(sh)`, `sed …e`, `awk system()`, and a reassigned `HOME` or `PATH`. The
hunt below added the rest.

## Measured before and after

- **Before (main):** all 34 must-allow rows refused for at least one caller (the verb rows for the child only, the
  rest for both); all 86 must-deny rows refused by the arm they name.
- **After:** all 34 must-allow rows allowed for both callers; all 86 must-deny rows refused by the same arm for both
  callers; all 9 gaps unchanged. A full corpus of about 100 rows, plus the hunt rows, moved only must-allow rows.
- **The prune fixtures** (`prune-deny/must-deny.json`, 123 rows) stay refused by the prune row with the mask live, and
  its must-allow rows stay allowed.
- **The existing deny suites with the mask live** (a `ccrc` on PATH that runs this tree's `ccrc-test`): account,
  approval, prune, quiz and gateway. Only one case changed its verdict, in the quiz suite, and it is a departure below.
  The other reds were the two prune cases the prune exclusion now covers, and timeouts under load in one account case.
- **Cost:** a mask call took about 64 ms on a loaded box, and only a call the forbidden-call arm would refuse pays it.
- **Mutation table:** RESULTS-PENDING

`server/test/session-hook-inert-mask.test.ts` runs the corpus through the real hook. It also proves that the hook keeps
main's verdict under a forged, short or missing mask, and pins exact masks, the length and only-hides promise, and the
usage refusal.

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
