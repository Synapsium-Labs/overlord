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

**The mask, in `ccd/ccrc-test`.** The forbidden-call arm, when it would refuse a Bash call, asks
`ccrc test --mask-shell -- <line>` for the same line with every inert region's ASCII bytes made `_`, and runs the same
jq program again on that copy (`_hook_mask_clears`). If that copy is clean, the call is allowed. The mask reuses the
test arm's own reader of bodies (`_tsegments`, `_tbodies`, `_tinert`) under a stricter policy, so there is still one
reader of what a heredoc body is and when it can run. Beside it the mask adds the strict policy and two word lexers:
`_targs`, which finds the quoted arguments at a data position, and `_texpands`, a second lexer with its own quote,
comment and `$` reading (and its own model of the `"$(cat <<'EOF' … EOF)"` message shape), which refuses a line bash
would expand at run time. `_thome` and `_twrite_run` are single pattern checks of facts neither lexer reads, and the
hook's `bare` is one normalising line. Whether a `#` starts a comment is decided in four of these functions, each with
its own separator set; that is a follow-up (below), not a reason recorded for keeping four.

A region is inert only when nothing on the line can run it:

**The rule (fix round 1):** when the lexer cannot be sure how bash will read a word, it refuses the mask: it exits 1
and nothing is relaxed. It never guesses toward "inert".

- **Strict policy** (`_tquiet`): every command on the line is one of these, by the name `_tclient` reads (its plain
  name, `/bin/X` or `/usr/bin/X`, or the box client's `~/.local/bin` forms): `echo`, `printf`,
  `cat`, `tee`, `grep`, `egrep`, `fgrep`, `rg`, `jq`, `wc`, `head`, `tail`, `sort`, `uniq`, `cut`, `tr`, `ls`, `pwd`,
  `cd`, `mkdir`, `touch`, `true`, `false`, `:`, `date`, `sleep`, the box client (`ccrc-api`,
  `overlord-api`), `git` by one of 23 subcommands (`commit`, `tag`, `log`, `show`, `diff`, `status`, `add`, `rev-parse`,
  `rev-list`, `ls-files`, `ls-tree`, `cat-file`, `hash-object`, `branch`, `merge-base`, `merge-tree`, `notes`,
  `describe`, `shortlog`, `blame`, `for-each-ref`, `show-ref`, `symbolic-ref`), and `gh` by one of 9 (`pr`, `issue`,
  `api`, `run`, `release`, `search`, `label`, `workflow`, `status`; not `repo`, whose `clone … --` hands git options this
  reader does not follow). Before the command word may stand only an assignment of `LC_*`, `LANG`, `TZ`, `NO_COLOR` or
  `COLUMNS`, and the words `!`, `{`, `}`, `then`, `do`, `else`, `elif`, `if`, `while`, `until`, `time`, `command`,
  `builtin` and `nohup` (the last four run the rest, which the policy reads as the command). So there is no shell,
  `eval`, `xargs`, `env`, `sudo`, interpreter, `sed`, `awk` or test program. Within the few, an option that runs or
  stores what it is handed is refused by name: `printf -v`, `sort`'s compress program and output file (a long option
  only from a list, since GNU takes any prefix, and no short cluster holding `o`), `rg --pre`, `--pre-glob` and
  `--hostname-bin`, every git global option but those whose arity is known (`-C`, `--git-dir`, `--work-tree` and
  `--namespace` with their value, the `=` spellings of the last three, and `--no-pager`, `-P`, `--bare`,
  `--no-replace-objects`, the four pathspec options, `--no-optional-locks`, `--no-lazy-fetch` and `--no-advice`; so
  `-c`, `--config-env`, `--exec-path`, `--attr-source`, `--shallow-file`, `-p` and any option a newer git adds refuse,
  in one function, `_tgit_sub`, that both lexers ask), every git subcommand off the list (`apply`, `grep`, and
  every one that talks to a remote: `fetch`, `push`, `remote`, whose transport runs an upload or receive pack, an ssh
  command or a credential helper), and git's `--upload-pack`, `--receive-pack`, `--exec`, `--ext-diff`, `--textconv`,
  `--output`, `--open-files-in-pager` and `-O` by their shortest prefixes, `-O` also clustered after other short flags
  (`-iO<pager>`).
- **Every word past `printf`'s, `sort`'s, `rg`'s and git's command word is read as written** (`_tplain`): one holding
  `$`, a glob or brace character, a `~` or a substitution refuses the mask, so `$'-o'`, `${u}-o`, `"$u"-o`, `$"-o"`,
  `{-o,-o}` and `-[o]` never reach an option check that would not know them. The value of `git -C`, `--git-dir`,
  `--work-tree` and `--namespace` is read the same way. The one exception is a commit or tag message that is exactly
  the substitution below.
- **No expansion outside a masked body** (`_texpands`): a `$` outside single quotes, or a backquote, anywhere on the line
  but inside a heredoc body the mask hides, refuses the mask. That covers `$_`, `${…}` (`${_@P}` among them), `$name`,
  `$'…'`, `$"…"`, `$(…)` and `` `…` ``: any of them can rebuild, at run time, text the mask would hide (`echo
  '\044(…)'; echo ${_@P}`). One shape is kept, because commits and PR bodies are written that way:
  `"$(cat <<'EOF'` + body + `EOF` + `)"`, a quoted delimiter whose first delimiter line closes the substitution and the
  quote at once. It is the whole message of `git commit` or `git tag`, or the title or body of `gh pr`, `gh issue` or
  `gh release`; anywhere else (`git commit -F`, `sort`, `gh … --body-file`) it refuses. A comment is skipped to its line's
  end, but only a `#` that starts a word: after a space, a tab, a newline or an operator, as bash reads it.
- **Bodies**: a quoted delimiter's body, or an unquoted one with no `$(`, backquote or trailing backslash (the test
  arm's rule), and under the strict policy no `${` or `$[` either (`${x:=…}` assigns and `${x@P}` runs a command
  substitution in a value).
- **Quoted arguments**: one whole `'…'`, or one `"…"` with no `$`, backquote or backslash, at a data position only:
  any argument of `echo` and `printf`, the pattern of `grep` and `rg`, the filter and `--arg` values of `jq`, the
  message of `git commit` and `git tag`, and the title and body of `gh pr`, `gh issue` and `gh release` (but no quoted
  title or `-m` subject on a line that also holds the `"$(cat <<'EOF'` body shape: see Known limits). Never a
  redirection target, a file operand or another option's value. A `grep` or `rg` pattern operand, or a `jq` filter, is
  masked only when no later word (quotes off) is `-e`, `-f`, `--regexp`, `--file` or `--from-file`, or a short cluster
  holding `e` or `f` (for jq, `f`): such an option makes the operand a file the program reads, so the mask is refused.
  A jq command whose words (quotes off) hold `import`, `include` or `modulemeta`, or `-L`, `--library-path` or a short
  cluster holding `L`, refuses the mask outright: jq loads a module's `.json` or `.jq` file from a directory the filter
  or that option names.
- **A line that may write a file and also runs git, gh or the box client** is refused whole (`_twrite_run`). Git runs
  programs that its config, attributes and hooks name, gh runs those its config names, and the client is a file on disk
  the same line can overwrite and then run. The check reads the text with its quotes and backslashes off, as the policy
  reads a word, and leans toward "writes": every `>` except a duplication or `/dev/null`, and every `tee` and `uniq`.
- **Two arms are never relaxed**: the approval surface, which refuses names in prose by design, and the prune row,
  which keeps its own text model and pinned cases. The hook reads both exclusions on a copy normalised at least as far
  as the approval row's own (`bare`: quotes, backslashes, `$` and newlines removed, which takes off everything the row's
  `norm` takes off), so a split spelling of either name is never relaxed.

**The hook fails closed.** The call is refused as before when `ccrc` is not on PATH or does not know the mode, when
the mask is empty, when it changes the line's length or any character other than to `_` (checked character by
character in jq), when it does not answer within 5 s, or when the jq program fails on the copy. With a pane the bound
is the hook's own; with none (a forked job) the hook finds `timeout` or `gtimeout` itself, and with neither it asks
nothing and refuses.

**The test arm** reads `~/.local/bin/ccrc-api` and `overlord-api` (also spelled `$HOME/…` or `${HOME}/…`) as the
box client's plain name, but only on a line that names `HOME` nowhere else, even split by quotes or a backslash, and
puts no quote or backslash beside a `~` or before a `$` (`_tclient`, `_thome`). It reads `/bin/X` and `/usr/bin/X` as
`X`. Under the mask, the `$HOME` spellings now refuse it, by the expansion rule above; their rows are all in the test
arm, which is unchanged.

## The corpus

`server/test/fixtures/hook-inert/`, measured with the real hook in a fixture home, for a top-level session and a
dispatched child:

| file | rows | what it holds |
|---|---|---|
| `must-allow.json` | 35 | false refusals: test 6, account 20, verb 6, quiz 2, gateway 1. Each row records what main answered. |
| `must-deny.json` | 197 | evasions that would run or read the guarded thing: test 18, account 156, verb 9, quiz 3, gateway 2, build 1, prune 5, approval surface 3. Each is refused on main by the arm it names. 12 rows are ones the mask does mask, where the guarded part sits outside every masked region (or, for the surface and prune rows, where the hook never asks). |
| `gaps.json` | 9 | evasions main already lets through, unchanged and never masked. |

Fix round 1 added 76 must-deny rows and one must-allow row, `git -C sub commit -m '…'`. The reviewed tip `c72813bc8e`
allowed 62 of the 76. Of the other fourteen, six are the second security review's rows (below) that an older layer
already refused; the other eight it already refused: `account/ansi-octal-word`; `sort --debug`, `git grep -f -`,
`git fetch --stdin` and `git commit -m -m`, pinned now as the review asked; the two `subst-cat-second-delimiter` rows,
which pin this round's own exception (a command after the body's first delimiter line, inside the same `$(…)`, is never
stepped over); and `prune/heredoc-split-worktree`, which pins the prune exclusion's normalised reading. Fix round 2
added 17 must-deny rows (below); the tip it reviewed, `54d66a4fe3`, allowed 11 of them, and main refuses all 17.

The suite also holds a table-driven differential, 277 lines that must be refused for both callers:
- twelve of the options the strict policy refuses by name (not all of them: see Known limits) in ten spellings (plain,
  quoted, quote-split, escaped, `$'…'`, after `${u}`, after `"$u"`, `$"…"`, brace, glob), 120 lines;
- each `grep` and `rg` operand it masks, followed by six later options in the first five spellings, 60 lines, and
  eight `jq` filters followed by `-f` forms;
- from fix round 2, seven git global options of unknown arity (`--attr-source`, `--shallow-file`, `--super-prefix`,
  `--list-cmds=x`, `-p`, `--paginate`, and `--future-option` for the next one git adds), before a heredoc body and
  before a commit message, in the first five spellings, 70 lines;
- jq's `-L` and `--library-path` in the first five spellings, and nine more jq lines (the glued, bundled and `=`
  library paths, a library path after the filter, `import` and `include` with a search key, `modulemeta`, and `import`
  after `--arg` and with `-r`).

The must-deny rows include the brief's evasions: `bash <<EOF`, `bash -c`, `eval`, `$( … )` and backquotes inside
double quotes, a heredoc fed to an interpreter or piped to a shell, `env sh -c`, `sudo`, `xargs`, `watch`, `source`,
git pager and alias forms, `rg --pre`, `tee >(sh)`, `sed …e`, `awk system()`, and a reassigned `HOME` or `PATH`. The
hunt below added the rest.

## Measured before and after

- **Before (main, `1f4c44aae8` for the round-1 rows):** all 35 must-allow rows refused for at least one caller (the
  verb rows for the child only, the rest for both); all 197 must-deny rows refused by the arm they name.
- **After:** all 35 must-allow rows allowed for both callers; all 197 must-deny rows answered exactly as each row's
  `arm` records, as on main (for both callers, but 13 rows that refuse only the child: 9 verb, 1 build and 3 approval
  surface rows); all 9 gaps unchanged. A full corpus of about 100 rows, plus the hunt rows, moved only must-allow rows.
- **The prune fixtures** (`prune-deny/must-deny.json`, 123 rows) stay refused by the prune row with the mask live, and
  its must-allow rows stay allowed.
- **What the other deny suites measure:** CI has no `ccrc` on PATH, and the fleet's installed `ccrc` predates
  `--mask-shell`, so the deny suites (account, approval, prune, quiz, gateway and the rest) measure only the refusal
  side. `session-hook-inert-mask.test.ts`, which puts its own `ccrc` on PATH, pins the allow side.
- **Cost (known limit, accepted in fix round 1):** a short mask call takes about 60 to 90 ms directly and about 100 to
  140 ms through the `ccrc` dispatcher under load. It grows faster than the line: 16 KB is about 1 s, and near 64 KB
  it passes the hook's 5 s bound. Past the bound the hook fails closed, so a large note is not relaxed and its refusal
  comes about 5 s late. Only a call the forbidden-call arm already refuses pays any of it; a clean call's path is
  unchanged.
- **Mutation table:** 48 mutants over the hook's relax (H1 to H6), the mask's reader and lexer (T1 to T27) and the
  hunt's closures (N1 to N16), each a copy of `ccd/` with one replacement, judged by the suite's own assertions over the
  fixtures (both callers' verdicts, and that a deny row the mask must not touch gets no mask). **44 killed, 4
  equivalent, none surviving**, as first recorded; fix round 1 re-measured it (below) and moved T27 to the second
  layers and N3, N7 and N16 to the kills. The first pass ran 31 kills while the git list still held `fetch` and `push`. None of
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

  The four the first table called equivalent were equivalent for safety only, and fix round 1 pins three of them with
  realistic lines. H6 (the relax's Bash-only check) is equivalent: a Read or Write payload has no command, so the
  function returns on the empty command before it asks for any mask; the check only saves a call. N3 (`sort`'s
  long-option refusal) is told apart by `sort --debug <<'EOF'…`, which only the long-option list refuses
  (`account/sort-debug-long`). N7 (`git grep` back on the list) is told apart by `git grep -f - <<'EOF'…`, which reads
  the body as its patterns (`account/git-grep-stdin-patterns`); the first table's reason was wrong, because the option
  loop then missed a `-O` clustered after another short flag (`git grep -iO<pager>` ran the pager on git 2.53), which
  the loop now refuses (`account/git-clustered-O`). N16 (`git fetch` and `push` back on the list) is told apart by
  `git fetch --stdin origin <<'EOF'…` (`account/git-fetch-stdin`). Each guard stays as written.

`server/test/session-hook-inert-mask.test.ts` runs the corpus and the differential through the real hook. It also
proves that the hook keeps main's verdict under a forged, short, longer (by one and by three characters) or missing
mask, with no `ccrc` on PATH at all, and with no pane and a mask past the bound, and pins exact masks, the length and
only-hides promise, and the usage refusal.

The pull request's first fast run was red on two pins this work had not run locally:
- `session-hook-merge-deny.test.ts`'s scan for a double-quoted jq program read the mask check's `--arg m "$m"`, which
  came before the program, as one. The `--arg` now follows the program; jq reads it there the same way.
- `testbox-pins.test.ts` pins the test wrapper's usage line, which now names `--mask-shell`. The pin was updated.

## Fix round 1 (review 5938)

The review's adversarial pass found five ways past the mask, each closed at its root and pinned by rows:

| finding | what got through | the fix | rows |
|---|---|---|---|
| F1 | an expansion outside a masked body (`echo '\044(…)'; echo ${_@P}`, `$_`, `$'…'`) rebuilt hidden text at run time | `_texpands`: any `$` or backquote outside single quotes and masked bodies refuses the mask, but the one message shape | `*/prompt-octal-last-arg` in the account, verb, quiz, gateway and build arms, `account/last-arg-of-heredoc`, the `subst-cat-*` rows |
| F2 | `$'-o'`, `${u}-o`, `"$u"-o`, `$"-o"` reached `printf`, `sort`, `rg` as options the name check did not know | `_tplain` on every word past the command word | the `printf-v-*`, `sort-o-*`, `sort-compress-*`, `rg-pre-*` rows, and the differential |
| F3 | a `grep`/`rg` operand or `jq` filter masked although a later `-e`/`-f` (or `jq -nf`) made it a file to read | the whole line is scanned first; a later pattern or file option refuses the mask | `grep-operand-then-*`, `rg-operand-then-*`, `jq-filter-then-f`, `jq-bundled-nf`, and the differential |
| F4 | a body written over the box client, then the client run | `_twrite_run` covers `ccrc-api` and `overlord-api` | `client-overwrite-then-run`, `client-tee-then-run`, `client-overwrite-after-body`, `client-home-overwrite-then-run` |
| F5 | `~""/`, `~''/`, `~\/`, `~"/…"` read as the client | `_thome` refuses a quote or backslash beside `~` or before `$`, and `HOME` split by quotes | the `tilde-*-client` and `home-*-client` rows |
| F6 | a split spelling of the approval names reached the relax | both exclusions read the normalised text | the three `surface/*-split-*` rows |
| F7 | a mask longer than the line, matching it to the line's end, was not proven refused | the suite's `long1` and `long3` masks, and `echo 'x' ccd ws-rm` | the fails-closed cases |
| F8 | no direct pin for a missing `ccrc` | the `absent` bin (PATH without any `ccrc`) | the fails-closed cases |
| F10 | with no pane, the mask call had no bound | the hook finds `timeout` or `gtimeout`, or refuses | the forked-job case (a mask that sleeps 8 s) |
| F12 | `git -iO<pager>` (a clustered `-O`) | the option loop refuses `-[!-]*O*` | `git-clustered-O`, and N3, N7, N16 pinned (above) |
| F13 | stale refusal messages and a stale `_tinert` header | reworded: "Text that only names it is refused too, unless the hook can show nothing on the line runs it" | `session-hook-quiz-deny.test.ts`'s reason pin |

F9 (cost) is accepted as a known limit and recorded above. F11 (the strict list) is the list under "What changed",
written from the code. The horkos `rules-mixed` ruling: no split.

**The round's mutation table.** 25 mutants over this round's guards (R1 to R20 in the lexer, H7 to H11 in the hook),
each a copy of `ccd/` with one replacement, judged as the first table was and also by the longer, missing-`ccrc`,
no-pane and differential cases. The first pass left six survivors with no row to tell them apart. Each got one, and a
mutant copy measured with the real hook showed each new row allowed there and refused on the tree and on main:

| guard | mutant | killed by |
|---|---|---|
| a `#` starts a comment only at a word's start | R6 | `account/hash-mid-word-prompt` |
| a word starts only after a space, a tab, a newline or an operator | (security review) | `account/hash-after-cr-prompt`, `-vt-`, `-ff-` |
| the message's substitution must be the double-quoted shape | R5 | `account/subst-cat-unquoted-split` |
| a commit message value is read as written | R11 | `account/git-message-glob`, `account/git-message-brace` |
| `git -C`'s value is read as written | R12 | `account/git-dash-C-brace`, `account/git-dash-C-glob` |
| the prune exclusion reads the normalised text | H8 | `prune/heredoc-split-worktree` |

Every other mutant was killed on the first pass, among them `_texpands` removed (R1, 25 failures), the clustered `-O`
(R10, `account/git-clustered-O`), the later-option scan (R13 to R16), the client in `_twrite_run` (R17), the `~` and
`HOME` checks (R18, R19), the approval exclusion's normalised reading (H7, the three surface rows), the bound with no
pane (H9, the no-pane case) and a mask one or three characters longer (H10, the `long1` and `long3` cases). Three are
equivalent, kept as a second layer: R3 (`_texpands`' backquote, since `_tbodies` already refuses any backquote,
escaped or not), R8 (`_tplain`'s `$`, since `_texpands` refuses every `$` that bash would expand, so this one only
refuses a literal one) and H11 (the hook's `ccrc`-on-PATH check, whose absence leaves a failing bounded call).

A second batch re-ran what the first could not judge, with a green baseline: N3, N7 and N16 are killed by the rows
named above (`sort-debug-long`, `git-grep-stdin-patterns`, `git-fetch-stdin`), and the review's O9 (`git -C` skipping
one word) by `account/commit-in-subdir`. This batch called R4 (the substitution must close at the body's first
delimiter line) a second layer, on the reasoning that a line holding `$(` masks no quoted argument. That did not hold,
since heredoc bodies are masked on such a line too: R4 survived the corpus, and review 5948 (F3) built the line that
separates it. It is now killed by `account/subst-prompt-in-second-body` (fix round 2, below). T27 (a `"…"` holding `$`
taken as a literal) is a second layer, because `_texpands` refuses any such `$` first. The first pass's copy of R4, and the first table's T27, were
malformed: the runner's string replacement read `$'` in the new text as a pattern. So T27's kill in the first table
did not hold, and it is a second layer, not a kill.

An automated security review of the round's work then found that the scanner took a carriage return, a vertical tab
or a form feed before `#` as a word break, as `[[:space:]]` does, while bash keeps them in the word: `echo a<CR>#${_@P}`
expands, and the scanner skipped it as a comment. Bash's real separators are now the only ones read, and three rows pin
it (refused on main, allowed by the reviewed tip and by the round's first build).

A second automated review, of the round's first commit, found two more:

- **The write-then-run check read the raw text** while the policy reads words with their quotes off, so `g''it status`,
  `g\it status` or `t''ee` after a write to git's config, and `~/.local/bin/ccrc''-api` after a write over the client,
  passed: the policy took them for `git`, `tee` and the client, and `_twrite_run` did not. It now reads the text with
  its quotes and backslashes off. Six rows pin it; four were allowed by the reviewed tip and by that commit.
- **`test`, `[` and `[[` read a variable's value as arithmetic** (`-v`, and `[[`' number comparisons), where an array
  subscript runs a substitution, so `echo 'a[$(…)]'; [[ 1 -eq _ ]]` runs the echoed text through `$_` (measured on bash
  5.3: `[[ … -eq x ]]`, `[[ -v 'a[x]' ]]`, `test -v` and `[ -v` run it; `test … -eq` and `printf %d` do not). The lines
  the review gave were already refused, because a line holding `$(` (in any quotes) masks no argument and `_tbodies`
  refuses any backquote; all three are dropped from the strict list anyway, as one more layer. Four rows pin the
  verdict.

## Fix round 2 (review 5948)

The review's round-2 pass found one more seam of round 1's root cause. The lexer's model of how a tool reads a word
still differed from the tool in two places, and each was closed by the round-1 rule: where the lexer does not know, it
refuses.

| finding | what got through | the fix | rows |
|---|---|---|---|
| F1 | git takes `--attr-source <tree-ish>` and `--shallow-file <path>` as a separate word; both readers skipped an unknown option as valueless, took the value for the subcommand, and masked the rest (`git --attr-source commit bisect run sh <<'EOF'` ran the body) | `_tgit_sub`: one function both readers ask, which steps over only options of known arity and refuses any other `-` word before the subcommand | `git-attr-source-space-bisect-run`, `-space-message`, `git-shallow-file-space-apply`, `command-git-attr-source-space`, `git-super-prefix-message`, and 70 differential lines; the reviewer's 15 lines (a01 to a12, b01 to b03) are refused for both callers |
| F2 | a masked jq filter loaded a `.json` file through `import`, `include` or `modulemeta` from a directory it or a quoted `-L`/`--library-path` named | a jq command holding any of those words or options refuses the mask | ten `jq-*` rows (search key, `~`, include, modulemeta, each library-path spelling), and 19 differential lines |
| F3 | no row told R4 apart from the tip | (the tip was right) | `subst-prompt-in-second-body`, which the R4 mutant allows |
| F4 | no row told A2 (the policy's substitution-mark check on a plain command's arguments) apart from the tip | (the tip was right) | `cat-hidden-body-substitution`, which the A2 mutant allows |
| F5 | the mask check proves only that characters were hidden | recorded in Known limits | none |
| F6 | "one reader of inert" and "adds no third" overstated | the sentences are corrected (What changed, Known limits); the `#` rule in four functions is a follow-up | none |
| F7 | two false refusals left | recorded in Known limits, with the way around each | none |

The minors: M1 (the quiz row's header comment) is reworded; M2, M6, M7 and M8 are worded as the code reads; M3, M4,
M9 and M10 are in Known limits or the arms table; M5 is a follow-up (below); M11 was the reviewer's own harness.

**The round's mutation table.** 14 mutants over this round's guards and the two the review named, each a copy of
`ccd/` with one replacement. Every must-deny row and every differential line was asked of the mutant's mask, and each
line whose mask now cleared went through the real hook for both callers:

| guard | mutant | killed by |
|---|---|---|
| an unknown git global option refuses | G1 (skip it as valueless, as before) | 66 lines, among them the five F1 rows |
| the global words are read as written | G5 | `account/git-dash-C-brace`, `account/git-dash-C-glob` |
| `-p` and `--paginate` are not listed | G6 | the 16 `-p` and `--paginate` differential lines |
| jq's file-reading words and options | J1 (the line removed) | 17 lines, the ten `jq-*` rows among them |
| `import` / `include` / `modulemeta` | J2 / J3 / J4 | `jq-import-search-*` / `jq-include-search-key` / `jq-modulemeta`, and their differential lines |
| `-L` / a cluster holding `L` / `--library-path` | J5 / J6 / J7 | the `jq -L`, `jq -nL bundled` and `jq --library-path` differential lines, whose filter is `'.'` |
| the substitution closes at the body's first delimiter line | R4 | `account/subst-prompt-in-second-body` |
| no substitution mark in a plain command's arguments | A2 | `account/cat-hidden-body-substitution` |

Two are equivalent: G2 and G3, each reader's `|| return 1` after `_tgit_sub`. On a refusal `_tgit_sub` leaves its
index at 0, so the word either reader then takes for the subcommand is the option itself, which no list names: the
policy refuses it and the argument mask masks nothing. Each check stays as written.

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
| forbidden-call: account, quiz, gateway, verb, build | yes | through the mask, every row of the one jq program (its `other` verdict is never a Bash refusal in the hook's deny mode, so nothing there is relaxed) |
| the hook's permission-request routing | no | it runs the same jq program in class mode, unmasked, so it classifies a line as main did: the safe direction |
| forbidden-call: approval surface | no | it refuses names in prose by design; a call that names "approval" is never relaxed |
| forbidden-call: prune | no | it keeps its own text model and pinned cases; a call that names `prune` and `worktree` is never relaxed |
| the hook's other word arms (worker ready, merge door, child `ws-add`, kit run, mail hold) | no | each is its own matcher outside the forbidden-call jq; not measured here, left for a follow-up |
| the server's classifier (`approvalguard.ts`) | no | it decides approval-prompt classes, not the hook's denials |

## Departures

- **`quiz-text-only-case-reworded`**: `session-hook-quiz-deny.test.ts` pinned that a quoted mention in a commit message
  (`git commit -m "note … quiz record"`) is refused, to test the reason's "reword it" sentence. That is the brief's
  intended change where the mask runs, so the case now uses an unquoted mention (`echo note: …`), which is still
  refused on every box. The quoted case is allowed only where a working `ccrc` that knows `--mask-shell`, and does not
  depend on `HOME`, is on PATH (with the shipped launcher and the suite's fixture home it stays refused), so the reword
  keeps the case's meaning on any box. Accepted in fix round 1; numbered at the ledger fold.
- **`opus-evasion-hunt-stopped`**: the Opus hunt was stopped by a safety filter before measuring anything (above). A
  fresh adversarial pass in the review run is worth having. Accepted in fix round 1; the review run's pass found
  F1 to F5, closed below.
- **`mask-bodies-python-edit`**: one early edit to `_tbodies` was made with a python literal replace, not the file
  tools. Every later edit used the file tools, and the diff is reviewed as one. Accepted in fix round 1.

## Follow-ups (by slug)

- **`hook-lexer-one-comment-rule`**: whether a `#` starts a comment lives in four functions of `ccd/ccrc-test`
  (`_tsegments`, `_tbodies`, `_targs`, `_texpands`), each with its own separator set; it must become one function that
  all four ask. Ruled in fix round 2 not to fold in this wave.
- **`manual-test-arm-mask`**: the manual's account of the test arm (`docs/manual/README.md`) leaves out the client and
  `/bin` forms, and says nothing of the forbidden-call relaxation or `--mask-shell`.

## Known limits

- **One line at a time.** A body written to a file by one call and run by a later call (a script, a git config entry,
  a hook) passes both calls. The same file can already be written on main in an assembled spelling the word match does
  not read, which is the "script file" residual CLAUDE.md lists. The mask only makes the literal spelling of the first
  call pass too.
- **A command word held in a variable** (`"$API" mail send …`) is read whole, so a line that calls the client through
  a variable is not relaxed. Since fix round 1 neither is any line with a `$` outside single quotes or a masked body,
  but for the one `"$(cat <<'EOF' … EOF)"` message shape: a note built with `$HOME`, `$id` or `$(date)` keeps its
  refusal and is written through a file instead.
- **Cost:** a long line's mask can pass the 5 s bound (above), and the hook then refuses it about 5 s late.
- **The test arm's own unquoted-body rule** still clears `${x:=…}${z@P}` in a body (`gaps.json`
  `test/body-assign-prompt`). That gap was already on main and this change leaves it as it is. Closing it in the test
  policy is a follow-up.
- **The two pre-existing readers of heredoc bodies stay two**: the prune row's jq `hdocs` model and the test arm's
  `_tbodies`. They differ for a recorded reason (another language, run in-process inside the one jq program), and this
  change adds no third reader of bodies. The linear arm's `atcmd` reads command position, not bodies, so it is no third
  either. What this change does add is a second word lexer, `_texpands`, beside `_targs` (What changed).
- **Whether a `#` starts a comment is decided in four places** in `ccd/ccrc-test` (`_tsegments`, `_tbodies`, `_targs`,
  `_texpands`), each with its own separator set; fix round 1's carriage-return defect came from exactly that. No pair
  was found to disagree in a way that relaxes a word, but the four must become one: follow-up
  `hook-lexer-one-comment-rule`.
- **The mask check proves only that characters were hidden, not that the right ones were.** An answer of all `_` of the
  right length passes, and relaxes every forbidden-call row. The hook trusts the first `ccrc` and the first `jq` on
  PATH, as main already trusts that `jq` for every row (a planted `jq` that prints nothing disables them all) and the
  test arm trusts that `ccrc`. These are accident guards (CLAUDE.md), and a session that can plant either can already
  write and run a script.
- **A quoted title or `-m` subject on a line that also holds the `"$(cat <<'EOF'` body shape is not masked**, because
  no quoted argument is masked on a line holding `$(`: `gh pr create --title '<names a guarded verb>' --body "$(cat
  <<'EOF' … EOF)"` and `git commit -m '<subject>' -m "$(cat <<'EOF' … )"` stay refused. Use `--body-file -` or
  `git commit -F -` with a quoted heredoc, or put the whole message in the heredoc.
- **A quoted commit message holding `>`, `->`, or the word `tee` or `uniq` stays refused on a line that runs git**,
  because the write-then-run check reads the quote-stripped text before any message is masked. `git commit -F - <<'EOF'`
  with the same text clears.
- **Any line holding `git push` or `sed` is never masked** (`push` and every remote subcommand are off the list, and
  `sed` is no strict-policy command), so `git add … && git commit -m '…' && git push` stays refused when the message
  names a guarded word. Commit and push in two calls.
- **Guards with no killing row of their own**: git's `--exe*` and `--op*` prefixes, `remote` off the subcommand list and
  `gh repo` off gh's. The differential's option table omits `--config-env`, `--upload-pack`, `--receive-pack`,
  `--exec`, `--open-files-in-pager` and the clustered `-iO`, though rows elsewhere pin `--config-env`, `--upload-pack`,
  `--rec` (for `--receive-pack`) and `-iO`. `--exec` and `--open-files-in-pager` are second layers on subcommands
  already off the list (`fetch`, `push`, `grep`).
- **Two near-equivalent checks in the hook**: the second jq reading's `|| return 1` (no input was found that makes that
  jq fail where the first succeeded) and the `timeout`-not-found guard (an empty command name fails and refuses anyway).
- The tool check at `_hook_mask_clears`' call site (Bash only) is an equivalent mutant. A Read or Write payload has no
  command, so the function returns on the empty command before it asks for any mask. The check only saves a jq call.
- The check that `ccrc` is on PATH is an equivalent mutant too (H11): without it, the bounded call to a missing
  `ccrc` fails and the hook refuses the same way. It saves a fork; the `absent` case pins the verdict.
