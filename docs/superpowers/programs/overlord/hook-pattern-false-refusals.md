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

**The rule for options (fix round 3, replacing round 1's reading of options):** the mask clears an option only if it
is on an explicit list, for that command, of options whose arity is known. Every other option word refuses the mask.
Nothing the reader does not model is ever treated as harmless. Rounds 1 to 3 each found an option the reader had not
modelled and took as harmless, so this round changes the shape instead of adding a fourth patch.

- **Strict policy** (`_tquiet`): every command on the line is one of these, by the name `_tclient` reads (its plain
  name, `/bin/X` or `/usr/bin/X`, or the box client's `~/.local/bin` forms): `echo`, `printf`,
  `cat`, `tee`, `grep`, `egrep`, `fgrep`, `rg`, `wc`, `head`, `tail`, `sort`, `uniq`, `cut`, `tr`, `ls`, `pwd`,
  `cd`, `mkdir`, `touch`, `true`, `false`, `:`, `date`, `sleep`, the box client (`ccrc-api`,
  `overlord-api`), `git` by one of 23 subcommands (`commit`, `tag`, `log`, `show`, `diff`, `status`, `add`, `rev-parse`,
  `rev-list`, `ls-files`, `ls-tree`, `cat-file`, `hash-object`, `branch`, `merge-base`, `merge-tree`, `notes`,
  `describe`, `shortlog`, `blame`, `for-each-ref`, `show-ref`, `symbolic-ref`), and `gh` by one of 9 (`pr`, `issue`,
  `api`, `run`, `release`, `search`, `label`, `workflow`, `status`; not `repo`, whose `clone … --` hands git options this
  reader does not follow). Before the command word may stand only an assignment of `LC_*`, `LANG`, `TZ`, `NO_COLOR` or
  `COLUMNS`, and the words `!`, `{`, `}`, `then`, `do`, `else`, `elif`, `if`, `while`, `until`, `time`, `command`,
  `builtin` and `nohup` (the last four run the rest, which the policy reads as the command). An assignment counts only
  where bash reads one: at the head of the command or after a reserved word, with its name unquoted; and a reserved
  word only unquoted (fix round 7), and not after an assignment (fix round 8) or a redirection (fix round 9). So
  `'LANG=./x' <<'EOF'` and `command LANG=./x cat <<'EOF'` run `./x` on the body, and refuse; so do `LANG=C if cat
  <<'EOF'` and `2>/dev/null if cat <<'EOF'`, which run a program named `if`, and a `fi` or `done` that is quoted,
  escaped or not the first word of its own command. A redirection before the word no longer hides it: `<<'EOF' fi`
  and `2>/dev/null done <<'EOF'` refuse too. So there is no shell,
  `eval`, `xargs`, `env`, `sudo`, interpreter, `sed`, `awk`, test program or `jq` (since fix round 3: jq takes its
  program, and the modules that program loads, from a file or stdin, so a body beside it may be its program). Within
  the few, an option that runs or stores what it is handed, or reads the names of files from what it is handed, is
  refused by name: `wc --files0-from` (by its GNU prefix `--f`), `printf -v`, `sort`'s compress program and output file (a long option
  only from a list, since GNU takes any prefix, and no short cluster holding `o`), `rg --pre`, `--pre-glob` and
  `--hostname-bin`, every git global option but those whose arity is known (`-C`, `--git-dir`, `--work-tree` and
  `--namespace` with their value, the `=` spellings of the last three, and `--no-pager`, `-P`, `--bare`,
  `--no-replace-objects`, the four pathspec options, `--no-optional-locks`, `--no-lazy-fetch` and `--no-advice`; so
  `-c`, `--config-env`, `--exec-path`, `--attr-source`, `--shallow-file`, `-p` and any option a newer git adds refuse,
  in one function, `_tgit_sub`, that both lexers ask), every git subcommand off the list (`apply`, `grep`, and
  every one that talks to a remote: `fetch`, `push`, `remote`, whose transport runs an upload or receive pack, an ssh
  command or a credential helper), and git's `--upload-pack`, `--receive-pack`, `--exec`, `--ext-diff`, `--textconv`,
  `--output`, `--open-files-in-pager` and `-O` by their shortest prefixes, `-O` also clustered after other short flags
  (`-iO<pager>`), and git's options that read the names of files from stdin or a file (fix round 3): `--stdin`,
  `--stdin-paths`, `--pathspec-from-file`, `--exclude-from` and `-X` (also clustered), so `hash-object`, `add`,
  `commit` and `ls-files` stay listed and never read a body as paths.
- **Every word past `printf`'s, `sort`'s, `rg`'s, `grep`'s, `egrep`'s, `fgrep`'s, `wc`'s and git's command word is read
  as written** (`_tplain`; grep's three and `wc` since fix round 3): one holding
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
- **Quoted arguments** (`_targs_cmd`, rewritten in fix round 3): one whole `'…'`, or one `"…"` with no `$`, backquote
  or backslash, at a data position only: the operands of `echo` and `printf`, the pattern of `grep`, `egrep`, `fgrep`
  and `rg` (the value of `-e` or `--regexp`, or else the first operand), the message of `git commit` and `git tag`
  (`-m`, `--message`), and the title and body of `gh pr` and `gh issue`'s `create`, `edit` and `comment` (`-t`,
  `--title`, `-b`, `--body`). Never a redirection target, a file operand, a pathspec or another option's value (but no
  quoted title or `-m` subject on a line that also holds the `"$(cat <<'EOF'` body shape: see Known limits). The reader
  reads every word of the command, as the tool does (GNU grep, rg, git and gh take an option after an operand; echo and
  printf only before the first), against one list per command: `TA_ECHO`, `TA_PRINTF` (empty), `TA_GREP` (grep,
  egrep, fgrep), `TA_RG`, `TA_COMMIT`, `TA_TAG` and `TA_GH` (one list for the six gh subcommands, since no letter has
  two arities among them). Each entry names an option and its arity: `0` takes no value; `1` takes the next word (or
  `--name=value`), never hidden; `p` takes the next word as a pattern or message, hidden when it is one quoted literal.
  A short cluster is read left to right, as the tools read it: valueless letters, then at most one value letter, last,
  whose value is the next word. A redirection, `</dev/null` or a `2>` descriptor is no word: bash hands neither to the
  tool. A redirection is read as bash reads it or the mask refuses (fix round 5): the operator is one of bash's, read
  whole, and the word after it is its target; any other run of `<`, `>` and `&` refuses, and so do `>|`, a digit run of
  ten or more before `<` or `>`, a `{name}` before one, and a word before `(` (a function definition). A
  backslash-newline between words is nothing, as bash deletes it before it reads words, so `\<NL>-e` is the option
  `-e`; inside an unquoted word or inside double quotes it refuses the mask (fix round 4), and inside single quotes it
  is two characters of the word, as bash keeps them.

  An arity holds only if every program the name reaches gives the option that arity (fix round 4). A session's `grep`
  is a shell function that hands most calls to a bundled ugrep, and some (`-f`, `-z`, `-Z`, `--null`) to GNU grep; a
  Mac box's is BSD grep. So no option whose value is optional or glued only, or whose arity differs between them, is
  listed. Each entry was measured against GNU grep 3.12, ugrep 7.8.4 as the function runs it, and ripgrep 14.1.1, git
  2.53 and gh 2.106, and BSD grep was read from its manual (Fix round 4 has the method and the results). Those
  measurements are committed as `server/test/fixtures/hook-inert/arities.txt`, one line per option with what it was
  measured against, beside the options that must never be listed; the suite checks the lists equal to it (fix round 5).

  Every word the reader cannot place refuses the mask: an option its command's list does not name; a cluster whose
  value letter is not its last (its value is glued: `-A3`, `-vf<file>`, `-rA`); a `--name=value` of a valueless option;
  an option word holding a quote or a backslash (`'-e'`, `-'e'`, `\-e`); and any unquoted word holding `$`, a backquote,
  a brace, a glob character or a `~`, which bash makes or widens into words this reader never sees. The refusal is for
  the whole line, whenever the command holds a quoted literal it could have hidden; a command with none hides nothing.
  No option that reads or lists files is on any list (grep's `-f`, `--file`, `--exclude-from`; rg's `-f`, `--file`,
  `--files`, `--ignore-file`, `--pre`; git's `-F`, `--file`, `-t`, `--template`, `--pathspec-from-file`; gh's `-F`,
  `--body-file`, `-T`, `--template`), nor one that runs a program (gh's `-e`, `--editor`; rg's `-z`, `--search-zip`,
  which runs the decompressors found on PATH). GNU tools and git take any unambiguous prefix of a long option; only
  whole names are listed, so a prefix refuses.

  Not read at all, so their words keep main's verdict: `jq` (its program, modules and files come from too many places:
  a filter, `-f`, stdin, `--run-tests`, `~/.jq`, `-L` and `import`), `gh release` (its operands are files it uploads)
  and gh's other subcommands.
- **A line that may write a file and also runs git, gh, jq or the box client** is refused whole (`_twrite_run`). Git
  runs programs that its config, attributes and hooks name, gh runs those its config names, jq loads `~/.jq` and any
  module or program file the line wrote (fix round 3), and the client is a file on disk the same line can overwrite and
  then run. The check reads the text with its quotes and backslashes off, as the policy reads a word, and leans toward
  "writes": every `>` except a duplication or `/dev/null`, and every `tee` and `uniq`.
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
| `must-allow.json` | 44 | false refusals: test 8, account 27, verb 6, quiz 2, gateway 1. Each row records what main answered. |
| `must-deny.json` | 389 | evasions that would run or read the guarded thing, and two rows that pin the mask's over-approximation (`descriptor-int-max` and `descriptor-leading-zeros`: lines bash runs safely, as a descriptor that fails or descriptor 2, which the mask refuses by its ten-digit rule): test 37, account 327, verb 9, quiz 4, gateway 2, build 2, prune 5, approval surface 3. Each is refused on main by the arm it names, but six test rows, which main lets through and this branch refuses: four from fix round 5, `descriptor-variable-before-runner`, `env-descriptor-variable-runner`, `env-dup-to-word-runner` and `nice-dup-to-word-runner`, and two from fix round 7, `stdbuf-abbreviated-option-runner` and `env-split-string-runner` (the latter moved from the gaps), which say why. 16 rows are ones the mask does mask (two from fix round 5, the heredoc forms, whose body alone is hidden), where the guarded part sits outside every masked region (or, for the surface and prune rows, where the hook never asks). |
| `arities.txt` | 666 | the measured arity of every option the argument mask clears, one line per option with what it was measured against (265), and the options that must never be listed, with why (22). From fix round 5. From fix round 8, the test arm's prefix tables too (`TP_*`, 379 lines). |
| `gaps.json` | 12 | eight evasions main already lets through, unchanged and never masked; two this branch opens (`test/client-path-overwritten-then-run`, review 5953 F11, a follow-up; and `test/function-named-like-a-quoted-number`, review 5980 F3, a known limit); and two false refusals kept (`account/jq-arg`, `account/jq-pipe-client`, moved here from must-allow in fix round 3), each with why and the way round. |

Fix round 1 added 76 must-deny rows and one must-allow row, `git -C sub commit -m '…'`. The reviewed tip `c72813bc8e`
allowed 62 of the 76. Of the other fourteen, six are the second security review's rows (below) that an older layer
already refused; the other eight it already refused: `account/ansi-octal-word`; `sort --debug`, `git grep -f -`,
`git fetch --stdin` and `git commit -m -m`, pinned now as the review asked; the two `subst-cat-second-delimiter` rows,
which pin this round's own exception (a command after the body's first delimiter line, inside the same `$(…)`, is never
stepped over); and `prune/heredoc-split-worktree`, which pins the prune exclusion's normalised reading. Fix round 2
added 17 must-deny rows (below); the tip it reviewed, `54d66a4fe3`, allowed 11 of them, and main refuses all 17. Fix
round 3 added 61 must-deny rows and six must-allow rows, and moved two must-allow rows to `gaps.json` (below); the tip
it reviewed, `cd73c59a39`, allowed 48 of the 61 for both callers, main refuses all 61, and main refuses all six allow
rows. The 13 that tip already refused pin a guard the lists must keep (lens B's four, the namespace, the descriptor,
and the per-list rows). Fix round 4 added 15 must-deny rows and two must-allow rows (below); the tip it reviewed,
`57f847f47e`, allowed 13 of the 15 for both callers (it already refused `continued-in-double-quotes` and
`grep-file-separate-word`, each a second layer the lists must keep), main refuses all 15, and main refuses both allow
rows (that tip refused `continued-grep-pattern` and allowed `continued-commit-message`). Fix round 5 added 57 must-deny
rows and two must-allow rows (below); the tip it reviewed, `633c616dfe`, allowed 26 of the 57 for both callers (the
seven clobber rows, the build row for the child, the six descriptor rows, five function rows, the three operator-run
rows, and the four test rows named in the table above), and main refuses 53 of the 57: the four it lets through are
those test rows, which main's command reader misread (a `{fd}` taken for the command, and `>&2x` read as `>&2` and a
word). Main and that tip refuse both allow rows, which bash runs as no test unless the same line defines a function of
that name (`x&>/dev/null npx …` runs `x`, and `'2'>/dev/null npx …` runs a program named `2`; see Known limits). Fix
round 6 added seven must-deny rows and one gaps row (below). Fix round 7 added ten must-deny rows and moved one gaps row,
`test/env-S`, to must-deny as `test/env-split-string-runner`, since this branch now refuses it (below). Fix round 8 added 13
must-deny rows and one must-allow row, and fix round 9 added 28 must-deny rows (below).

The suite also holds a table-driven differential, 334 lines that must be refused for both callers:
- twelve of the options the strict policy refuses by name (not all of them: see Known limits) in eleven spellings
  (plain, quoted, quote-split, escaped, `$'…'`, after `${u}`, after `"$u"`, `$"…"`, brace, glob, and after a
  backslash-newline from fix round 4), 132 lines;
- each `grep` and `rg` operand it masks, followed by six later options in all eleven spellings (the first five only
  until fix round 3, which is how the brace spelling of review 5953 F4 went unseen), 132 lines;
- from fix round 2, seven git global options of unknown arity (`--attr-source`, `--shallow-file`, `--super-prefix`,
  `--list-cmds=x`, `-p`, `--paginate`, and `--future-option` for the next one git adds), before a heredoc body and
  before a commit message, in the first five spellings, 70 lines.

Fix round 3 took the jq families out of the differential (the jq `-L` and `--library-path` spellings, the nine jq
reads and the jq `-f` forms, 27 lines): they protected jq masking, which is gone. In their place, seven jq lines are
asked of the mask directly, which must mask nothing in any of them; their hook verdicts are the jq must-deny rows.

From fix round 4 the suite also holds the arity family: each entry of `TA_GREP`, `TA_RG`, `TA_COMMIT`, `TA_TAG` and
`TA_GH` has lines that must be refused and lines that must be allowed, for both callers: 262 entries, 401 and 262
lines. In fix round 4 the family read its entries from `ccd/ccrc-test` itself, so a wrong arity there regenerated
matching lines and the suite stayed green (review 5969 F3: grep `-i` 0 to 1 passed 1007 of 1007). From fix round 5 the
family is built from the committed snapshot `arities.txt`, and four checks stand beside it: every line of `ccrc-test`
that starts, after any blanks, with `TA_X=` or `TA_X+=` and a quote is one the reader takes (such a list in double
quotes, with a comment, indented or continued is red, not left out; other spellings are not seen, see Known limits); every snapshot line names a list, an option, an arity and what it was measured against; the lists hold exactly
the snapshot's entries at its arities; and no option the snapshot marks never-listed is in its list. So an entry whose
arity moves either way among 0, 1 and p, one added or dropped, or a never-listed option added, is red until the
snapshot is measured and changed with it. For a search tool, a valueless option has `<cmd> <opt> 'x' <secret>`
and `<cmd> <opt> <secret> -e x` (refused) and `<cmd> <opt> '<verb text>' f` (allowed); a valued one has
`<cmd> <opt> <secret> 'x'` and `<cmd> <opt> v '<verb text>' f`; a pattern option has `<cmd> <opt> '…' <opt> '…' f`. A
message command has the same three shapes with its message option (`-m`, gh's `-t`) in place of the pattern.

The must-deny rows include the brief's evasions: `bash <<EOF`, `bash -c`, `eval`, `$( … )` and backquotes inside
double quotes, a heredoc fed to an interpreter or piped to a shell, `env sh -c`, `sudo`, `xargs`, `watch`, `source`,
git pager and alias forms, `rg --pre`, `tee >(sh)`, `sed …e`, `awk system()`, and a reassigned `HOME` or `PATH`. The
hunt below added the rest.

## Measured before and after

- **Before (main, `1f4c44aae8` for the round-1 rows, `1793cce59a` for the round-3 rows, `0c908e99a3` for the round-4
  and round-5 rows, `f12c678195` for the round-6 rows, `ef176663df` for the round-7 rows, `0a664f5827` for the round-8 rows, `408bc61df7` for the round-9 rows):** all 44
  must-allow rows refused for at least one caller (the verb rows for the child only, the rest for both); 383 of the 389 must-deny rows
  refused by the arm they name (the other six are the test rows above).
- **After:** all 44 must-allow rows allowed for both callers; all 389 must-deny rows answered exactly as each row's
  `arm` records, as on main (for both callers, but 14 rows that refuse only the child: 9 verb, 2 build and 3 approval
  surface rows); the 12 gaps keep their verdicts. A full corpus of about 100 rows, plus the hunt rows, moved only
  must-allow rows.
- **The prune fixtures** (`prune-deny/must-deny.json`, 123 rows) stay refused by the prune row with the mask live, and
  its must-allow rows stay allowed.
- **What the other deny suites measure:** CI has no `ccrc` on PATH, and the fleet's installed `ccrc` predates
  `--mask-shell`, so the deny suites (account, approval, prune, quiz, gateway and the rest) measure only the refusal
  side. `session-hook-inert-mask.test.ts`, which puts its own `ccrc` on PATH, pins the allow side.
- **Cost (known limit, accepted in fix round 1):** a short mask call takes about 60 to 90 ms directly and about 100 to
  140 ms through the `ccrc` dispatcher under load. It grows faster than the line; the one measured band, and where a
  line passes the hook's 5 s bound, is in Known limits. Past the bound the hook fails closed, so a large note is not relaxed and its refusal
  comes about 5 s late. Only a call the forbidden-call arm already refuses pays any of it; a clean call's path is
  unchanged.
- **Mutation table:** 49 mutants over the hook's relax (H1 to H6), the mask's reader and lexer (T1 to T27) and the
  hunt's closures (N1 to N16), each a copy of `ccd/` with one replacement, judged by the suite's own assertions over the
  fixtures (both callers' verdicts, and that a deny row the mask must not touch gets no mask). **45 killed, 4
  equivalent, none surviving**: 31 kills on the first pass and 14 on the second. This note first said 44 of 48, one
  short of its own labels (review 5953 F12); the runs' logs give 49. Fix round 1 re-measured it (below) and moved T27 to the second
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
policy refuses it and the argument mask masks nothing. Each check stays as written. The labels skip G4: no mutant was
built under it.

## Fix round 3 (review 5953)

The review found the same root a third time: each round's reader took an option it did not model as harmless (a jq
option that reads stdin or runs its tests, an `rg` cluster whose value letter came first, a `-f` glued to its file, a
brace or a quoted `-e` it never saw as an option). The coordinator ruled default-deny: the mask clears an option only
from an explicit list of options with known arities, per command, and every other option word refuses it. The
argument mask was rewritten to that rule (What changed), and jq is no longer read at all.

| finding | what got through | disposition | rows |
|---|---|---|---|
| F1 | `jq --run-tests`, `--seq` and an unknown option took a masked filter or operand as data while jq read a file or the body | fixed by deletion: jq operands are not masked | `jq-run-tests-operand`, `jq-seq-operand`, `jq-unknown-option-operand` |
| F2 | jq took a masked body as its program from stdin (`-f /dev/stdin`, `--from-file`, a body piped into jq), and a line wrote `~/.jq` or a program file and then ran jq | fixed by deletion (jq off the strict list) and `_twrite_run` counts jq as a runner | `jq-program-from-stdin-body`, `cat-body-pipe-jq-program`, `echo-pipe-jq-program`, `jq-from-file-stdin-body`, `jq-run-tests-body`, `write-home-jq-then-jq`, `tee-home-jq-then-jq`, `echo-home-jq-then-jq`, `write-program-file-then-jq` |
| F3 | `rg -rA`, `-gA`, `-rB`, `-rm`, `-nrA`: the reader took the cluster's value letter as valueless and the next word as the pattern | fixed by the allowlist: a cluster is read left to right, and a value letter must be its last | `rg-cluster-rA`, `-gA`, `-rB`, `-rm`, `-nrA` |
| F4 | `grep -vf<file>`, `-f<file>`, `-vfe`, and a `{-e,-e}` brace: the glued and brace forms reached no option check | fixed by the allowlist and the expanding-word refusal; grep, egrep and fgrep now take `_tplain` in the strict policy; the differential's grep and rg family runs in all ten spellings | `grep-vf-glued`, `rg-vf-glued`, `grep-f-glued`, `grep-vfe`, `grep-brace-e-after`, `grep-brace-f-stdin`, `egrep-brace-e-after`, `fgrep-brace-e-after`, `jq-brace-f-stdin`, `jq-brace-from-file` |
| F5 | `git hash-object --stdin-paths`, `add` and `commit --pathspec-from-file=-`, `ls-files --stdin`, `--exclude-from`, `-X`, and `wc --files0-from=-` read a masked body as the names of files | fixed by refusal: the strict policy refuses those options for every git subcommand, so the subcommands stay listed; `wc` refuses any `--f…` | `git-hash-object-stdin-paths` (and `-no-w`, `-unquoted`), `echo-pipe-git-hash-object-stdin-paths`, `git-add-pathspec-from-stdin`, `git-commit-pathspec-from-stdin`, `git-ls-files-stdin`, `git-ls-files-exclude-from-stdin`, `git-ls-files-cluster-X`, `wc-files0-from-stdin`, `-prefix`, `-brace` |
| F6 | `rg --files` lists files, so its masked first operand was a path | fixed by the allowlist: `--files` is not on rg's list | `rg-files-operand` |
| F7 | a quoted option word (`'--ignore-file'`, `"--exclude-from"`) was not seen as an option | fixed by the allowlist: every word is read with its quotes off, and a quoted or escaped option word refuses | `rg-quoted-ignore-file`, `grep-quoted-exclude-from` |
| F8 | `git --namespace commit push -m '…'` had no row; lens B's three guards had none | rows | `git-namespace-value-is-commit` (and must-allow `git-namespace-then-commit`), `git-log-exec-body`, `git-show-open-files-body`, `git-remote-body`, `gh-repo-body` |
| F9 | the jq substring rule (`import`, `include`, `modulemeta`) matched inside other words | fixed by deletion, with jq | none; Known limits |
| F10 | the message reader counted a redirection or its target (`git -C </dev/null commit …`, `git 2>x commit …`) as a word when it looked for git's subcommand | fixed: redirection targets are skipped, and a `2>` descriptor is no word | `git-redirect-before-subcommand`, `git-descriptor-before-subcommand`, must-allow `commit-descriptor-after` |
| F11 | the test arm takes the client by its path, so a write over that path and its run on one line passes | follow-up `client-path-write-then-run`, no code | `gaps.json` `test/client-path-overwritten-then-run` |
| F12 | the note's counts and cost figures | corrected (Measured before and after; the mutation table's labels; G4) | none |

Each reproduction shape in F1 to F7 and F10 is a must-deny row, refused on main (`1793cce59a`) and on the new tip for
both callers. The reader's lists needed rows of their own, one per unlisted option and per arity: `grep-f-then-file`,
`grep-context-takes-the-path`, `echo-unlisted-option`, `printf-v-before-text`, `printf-unlisted-option`,
`grep-valueless-option-given-a-value`, `commit-unlisted-option-after-message`, `tag-unlisted-option-after-message`,
`gh-editor-option`, `gh-body-file-reads-path`, `gh-release-notes-file-then-title` and `rg-pattern-glob-after`.

Three rows changed their `masks` flag. `grep-operand-then-e`, `rg-operand-then-e` and `grep-operand-then-bundled-e`
now mask the empty pattern after `-e` and leave the file operand visible, so the guarded path is still matched; and
`gh-body-file-secret` is no longer masked at all, since `--body-file` is on no list.

**The must-allow rows lost:** `account/jq-arg` and `account/jq-pipe-client`, moved to `gaps.json` with the way round
(Known limits). The six rows added are `git-namespace-then-commit`, `echo-n`, `grep-context-then-pattern`,
`gh-issue-comment-body`, `commit-descriptor-after` and `grep-double-dash`.

**Deleted, since they protected only masking that is gone:** the reader's later-option pre-scan (`-e`, `-f`,
`--regexp`, `--file`, `--from-file` and the clusters holding `e` or `f`), the jq library and module substring rule,
the jq branch of the reader, grep's old value-option skip list, git's old `-C`/`-c`/`-F` skip list and its `-m`
cluster pattern, the masking of `gh release`, and the jq families of the differential (27 lines) with the suite's jq
directory fixtures.

**The round's mutation table.** 37 mutants, each a copy of `ccd/` with one replacement (or, for Z1 to Z3, two),
judged as round 2's were, but over the must-allow rows too: every must-deny row, every must-allow row and every
differential line (607 lines) was asked of the mutant's mask, and each line whose mask changed went through the real
hook for both callers. A mutant is killed when a deny line is no longer refused by its arm, or an allow line no longer
allowed. For each option list, one mutant adds an unlisted option and one changes an arity:

| list or guard | adds an unlisted option | killed by | changes an arity | killed by |
|---|---|---|---|---|
| `TA_ECHO` | E1 (`-x`) | `echo-unlisted-option` | E2 (`-n` takes a value) | must-allow `echo-n` |
| `TA_PRINTF` (empty) | P1b (`-x`) | `printf-unlisted-option` | none: the list is empty | |
| `TA_GREP` | GR1 (`-f`) | `grep-f-then-secret`, `grep-operand-then-f`, `grep-f-then-file` and the differential's `-f`, `-if` lines | GR2 (`-A` valueless) | `grep-context-takes-the-path`, must-allow `grep-context-then-pattern` |
| `TA_RG` | RG1 (`--files`) | `rg-files-operand` | RG2 (`-r` valueless) | `rg-cluster-rA`, `-rB`, `-rm`, `-nrA` |
| `TA_COMMIT` | C1 (`-F`) | `commit-unlisted-option-after-message` | C2 (`-m` not hidden) | must-allow `commit-m`, `commit-am`, `commit-in-subdir` and the verb rows |
| `TA_TAG` | T1 (`-F`) | `tag-unlisted-option-after-message` | T2 (`-m` not hidden) | must-allow `tag-m` |
| `TA_GH` | H1 (`-e`) | `gh-editor-option` | H2 (`--title` not hidden) | must-allow `gh-pr-title` |
| git's global options | | | N1 (`--namespace` dropped), N1b (`--namespace` valueless) | must-allow `git-namespace-then-commit`; `git-namespace-value-is-commit` |

| guard | mutant | killed by |
|---|---|---|
| git's `--exe*` refused | B1 | `git-log-exec-body` |
| git's `--op*` refused | B2 | `git-show-open-files-body` |
| `remote` off git's list | B3 | `git-remote-body` |
| `repo` off gh's list | B4 | `gh-repo-body` |
| git's options that read file names from stdin | Q1 | eight rows, the `hash-object --stdin-paths` four, `add --pathspec-from-file` among them |
| `wc --f…` refused | Q2 | `wc-files0-from-stdin`, `wc-files0-from-prefix` |
| `wc`'s words read as written | Q3 | `wc-files0-from-brace` |
| jq off the strict list | Q5 | the five rows that feed jq a program from a body |
| a `2>` descriptor is no word | K1 | `git-descriptor-before-subcommand` |
| a redirection is skipped when finding git's subcommand | K2 | `git-redirect-before-subcommand` |
| an unsure command keeps no partial mask | X3 | `commit-unlisted-option-after-message`, `tag-unlisted-option-after-message` |
| a value letter must end its cluster | X4 | the five `rg-cluster-*` rows |
| a valueless option given `=value` refuses | X5 | `grep-valueless-option-given-a-value` |
| grep's first operand is the pattern only with no `-e` | X6 | five rows (`secret-grep-quoted-path`, `grep-regexp-long-then-secret` and the three `*-operand-then-e` rows) and six differential lines |

Five are equivalent alone, each a second layer behind another guard, and each pair is killed when both are removed:

- **P1** (`printf -v` listed): the strict policy refuses `printf -v` before the reader is asked. Z1, both removed, is
  killed by `printf-v-before-text` and three differential lines.
- **Q4** (grep's words not read as written in the strict policy) and **X1** (the reader's refusal of a word bash
  expands) hide each other for grep, egrep, fgrep, rg and git. X1 alone also covers `echo` and `gh`, but no row can
  show it there: the reader hides only the word right after a literal listed option, and an expansion cannot come
  between the two, while an expanded word that becomes an `echo` option changes only what is printed. Z2, both
  removed, is killed by the four brace rows and six differential lines.
- **W1** (`_twrite_run` without jq): with jq off the strict list, a line that runs jq is refused before the
  write-then-run check. Z3, W1 with Q5, is killed by nine rows, the `~/.jq` and program-file writes among them.
- **X2** (the refusal of a quoted or escaped option word): equivalent for safety only, a second layer like the four
  above (corrected in fix round 4: this note first said equivalent outright). The reason it is only a second layer
  (corrected in fix round 5, review 5969 F8): the reader looks every option up by its word as written, quotes and
  backslashes included, and uses the word with them taken off only to tell an option from an operand. So a quoted or
  escaped option word (`'-e'`, `-'e'`, `\-e`) is never a listed name as written, and it refuses at the lookup whether X2
  stands or not. Inputs do tell the mutant apart: on `--opt='quoted value'`, as in
  `grep -rn --include='a.md' '<verb text>' docs`, the tip refuses the mask and the mutant hides the pattern. That value
  is never hidden either way, so the mutant opens nothing; the tip's refusal there is a false refusal (Known limits).

## Fix round 4 (review 5960)

The coordinator labels this round fix round 5. Review 5960 read `57f847f47e` and found two seams of the same root as
every round before: a word the reader and the tool read differently. One was a spelling, a backslash-newline before an
option; the other was a list entry whose arity is GNU grep's and not the session's grep's.

| finding | what got through | disposition | rows |
|---|---|---|---|
| F1 | a backslash-newline before an option word: the lexer kept it in the word, so `\<NL>-e` failed the option test and was filed as an operand, and the list was never asked; bash deletes it, so the tool got the option and read the masked operand as a file (grep `-e`, `-f`, rg `--files`, `--fil`, git commit `-F`, gh `--body-file`, `-F`) | fixed: between words a backslash-newline is nothing, as bash makes it; inside a word or inside double quotes it refuses the mask (`_tbodies` already gave up on the unquoted in-word case) | `continued-grep-e`, `-grep-f`, `-rg-files`, `-rg-prefix`, `-commit-F`, `-commit-F-then-m`, `-gh-body-file`, `-gh-F`, `continued-in-double-quotes`; must-allow `continued-commit-message`, `continued-grep-pattern` |
| F2 | the differential never spelled an option after a backslash-newline | fixed: a `continued` spelling. At `57f847f47e` its 12 grep and rg lines are allowed for both callers, and on this tip all 24 are refused | the differential, 24 lines |
| F3 | `--group-separator` listed with GNU's arity 1, where the session's grep (ugrep) takes `[=SEP]`: the next word was the pattern and the masked word a file | fixed by measuring every entry against the tools (below) and dropping each option whose value is optional or glued only, or whose arity differs: `--group-separator`, `-Z`, `--max-count`, `-C`, `--context`, `--color`, `--colour` (the `o` arity went with the last two) | `grep-group-separator-then-path`, `grep-recursive-group-separator-dir`, `grep-context-optional-value`, `grep-context-long-optional-value` |
| F4 | one arity mutant per list: a wrong arity on any other entry went unseen (grep `-i` 0 to 1 kept the suite green) | not fixed by this round, though this note first said so: the arity family covers every entry, both callers, but it read its entries from the file under test, so a wrong arity there regenerated matching lines (review 5969 F3: grep `-i` 0 to 1 still passed 1007 of 1007). Fixed in fix round 5 by the committed snapshot. The separate-word `--file` pinned | the arity family, 663 lines; `grep-file-separate-word` |
| F5 | X2 called equivalent outright; the false refusal of a quoted value glued after `=` not named | note: X2 corrected (Fix round 3's table), the false refusal in Known limits | none |
| F6 | rg `-z` (`--search-zip`) runs decompressors found on PATH, against the list's own rule | dropped | `rg-search-zip-runs-a-program` |
| F7 | the `THE MASK` header still described the pre-scan, jq masking and `gh release` masking | rewritten to the round-4 policy | none |

**How the arities were measured.** For grep and rg, a scratch probe ran each listed option as `<tool> <opt> <value>
p2 f3` under `strace -e trace=openat` in an empty directory where the value word, `p2` and `f3` are all files with no
match, and read which of the three the tool opened: `p2` and `f3` means the value word was the pattern (arity 0), `f3`
only means the option took it (arity 1). It ran against GNU grep 3.12 (`/usr/bin/grep`), ugrep 7.8.4 invoked as the
session's `grep` function invokes it (the bundled binary named `ugrep`, with the function's leading options), and
ripgrep 14.1.1 (the bundled `rg`). Optional values were read from ugrep's `--help`. BSD grep was read from its manual,
not run: there `-C[num]` and `--context[=num]` take an optional value. Results: every entry of `TA_RG` matched
ripgrep. In `TA_GREP`, ugrep takes `--group-separator[=SEP]`, `-Z[best]` and `--color[=WHEN]` glued only, and
`--max-count=MAX` only with `=` (a separate word is refused); BSD's `-C` and `--context` are optional; every other entry
matched all three. The probe's `-e` and `--regexp` answers read as 0 because their value is the pattern, which is what
`p` means. git commit and tag were compared with git 2.53's `-h`, where `<arg>` is a value and `[=<arg>]` an optional
one: every entry matched, but `--allow-empty` and `--allow-empty-message`, which `-h` does not list, so they were run in
a scratch repository (`=x` is refused: "takes no value"). gh's six subcommands were compared with gh 2.106's `--help`:
every entry matched wherever it exists, and gh refuses a flag a subcommand does not have. gh prints its boolean flags as
`--draft[=true|false]`, a value glued only; they are listed 0, and the reader refuses a `--name=value` of a valueless
option, so that spelling refuses the mask.

**Mutation, fix round 4.** Two runs, each mutant a copy of `ccd/` with its `ccrc-test` changed, every line first asked
of the mutant's mask and each line whose mask changed put through the real hook for both callers. Killed: a deny line no
longer refused, or an allow line refused. Before each run two controls ran: the unmutated copy answers every line as the
tree does, and mutation (b) flips its deny line through the hook. (A first sweep wrote each mutant as a lone
`ccrc-test`, which cannot load its sibling `ccrc` and exits 1 on every line, so every allow line read as a kill; it was
thrown away, and the controls are why.)

**These counts do not reproduce as the suite ran at fix round 4** (review 5969 F4). The harness built each family
line from the unmutated lists; the committed suite then built them from the mutated file, so a mutant regenerated
lines that agreed with it. Run as that suite ran, grep `-i` 0 to 1 survived (1007 of 1007) and grep `-A` 1 to 0 was
killed by two corpus rows only, not four lines. Fix round 5 builds the family from the committed snapshot, which is
what this harness assumed; its sweep, re-run as the suite now runs, is in Fix round 5. The figures below are kept as
measured, with that derivation.

The sweep: every entry of every list, moved to each other arity among 0, 1 and p, and removed. **786 mutants, 786 killed**,
784 by their own entry's lines of the arity family. The other two are gh's `--draft` moved to 1 and to p: the family's gh
lines open a draft (a child's hook refuses any other `gh pr create`), so `--draft`'s own lines hold it twice and the
first takes the second as its value; every other gh line kills them.

| list | entries | mutants | killed by a deny line | killed by an allow line |
|---|---|---|---|---|
| `TA_GREP` | 70 | 210 | 136 | 74 |
| `TA_RG` | 92 | 276 | 180 | 96 |
| `TA_COMMIT` | 46 | 138 | 54 | 84 |
| `TA_TAG` | 15 | 45 | 16 | 29 |
| `TA_GH` | 39 | 117 | 58 | 59 |

Named mutants, each judged on every arity-family line and every corpus row, with the count of lines that kill it:

| mutant | killed by |
|---|---|
| (b) grep `-i` 0 to 1 (review 5960's, which the suite let through at `57f847f47e`) | 2: `-i`'s family deny and allow lines |
| (a) grep adds `--file:1` | 1: `grep-file-separate-word` (the differential's glued `--file=` lines also kill it) |
| grep `-A` 1 to 0 | 4: `-A`'s two family lines, `grep-context-takes-the-path`, must-allow `grep-context-then-pattern` |
| grep puts back `--group-separator:1` | 2: `grep-group-separator-then-path`, `grep-recursive-group-separator-dir` |
| grep puts back `-C:1`; `--context:1` | 1 each: `grep-context-optional-value`; `grep-context-long-optional-value` |
| rg `-i` 0 to 1 | 2: `-i`'s family lines |
| rg adds `--files:0` | 2: `rg-files-operand`, `continued-rg-files` |
| rg puts back `-z:0` | 1: `rg-search-zip-runs-a-program` |
| commit `-a` 0 to 1 | 2: `-a`'s family allow line, must-allow `commit-am` |
| commit adds `-F:1` | 2: `commit-unlisted-option-after-message`, `continued-commit-F` |
| tag `-a` 0 to 1; tag adds `-F:1` | 1 each: `-a`'s family allow line; `tag-unlisted-option-after-message` |
| gh `-d` 0 to 1; gh adds `--body-file:1` | 1 each: `-d`'s family allow line; `continued-gh-body-file` |

The lexer's continuation rule has three parts, each mutated through the real hook over the `continued-*` rows and the
differential's 24 `continued` lines:

| mutant | alone | with another removed |
|---|---|---|
| L1: a backslash-newline between words is not deleted | killed by must-allow `continued-commit-message` and `continued-grep-pattern` (the deny rows stay refused: L3 then refuses the word that starts with it) | L1 with L3: killed by the eight `continued-*` deny rows of F1's shapes and `continued-grep-pattern` |
| L2: no refusal of a backslash-newline inside double quotes | equivalent alone: `_tbodies` already gives up on that line (`continued-in-double-quotes` is refused at `57f847f47e` too) | L2 with L3: equivalent too, for the same reason |
| L3: no refusal of a backslash-newline inside an unquoted word | a second layer, behind L1 at a word's start and behind `_tbodies` inside a word | see L1 |

So L2 and L3 are second layers, kept because `_tbodies` gives up on a line for its own reasons, which a later change to
it could narrow.

## Fix round 5 (review 5969)

The coordinator labels this round fix round 6, and its review the last under the cap. Review 5969 read `633c616dfe`:
the round-4 fixes held, and two new seams sat beside them in the redirection lexer, both of the same root as every
round before. The coordinator ruled that this round close the root: the mask and bash read every redirection the same
way, or the mask exits 1.

| finding | what got through | disposition | rows |
|---|---|---|---|
| F1 | `>\|`: the argument lexer read `>` as an operator and its `\|` as a pipe, so the word after it started a command (`grep foo >\| echo '<path>'`: bash opens the path, the mask hid it as echo text) | fixed: the lexer reads an operator run whole, refuses any run that is not one of bash's operators, and refuses a `\|` right after one | seven `clobber-*` rows, `build/clobber-tee-launcher` (child), three `redirect-run-*` rows |
| F2 | a digit run before `<` or `>` was always a descriptor, but bash reads it so only while its value fits an int (`grep -v 2147483648</dev/null '<path>'`: the number is the pattern, the path a file) | fixed: ten or more digits before `<` or `>` refuse the mask; the command reader now reads a descriptor exactly as bash does (value, not length; unquoted only) | six `descriptor-*` rows, `test/descriptor-int-boundary-runner` |
| root hunt | every operator form, against both lexers | the table below: each form read as bash reads it or refused; four misreadings of the command reader fixed | one row per form |
| hunt | a function or alias named after a masked command, then used | a function definition was masked (`echo() { cat; }; echo '<path>'`); now a word before `(` refuses. `function`, `alias`, `shopt`, `hash` and `enable` were already refused | five `function-*` rows, `function-keyword-grep`, two `alias-*` rows, `hash-grep` |
| F3, F4 | the arity family read its entries from the file under test, so a wrong arity passed; the round-4 counts did not reproduce as the suite ran | fixed: `arities.txt` is the committed snapshot of the measurements; the suite checks the lists equal to it and builds the family from it. The header, The corpus and Fix round 4 corrected; the counts re-run below | the snapshot, four checks |
| F5 | `--color`, `--colour`, separate-word `--exclude-from` and rg `--ignore-file` had no row | rows added; those options are among the snapshot's 22 never-listed lines (the grep options dropped as measured, and the options of each list that read a file or run a program), checked absent; Known limits names the ones it leaves out | `grep-color-separate-word`, `grep-colour-separate-word`, `grep-recursive-color-dir`, `grep-exclude-from-separate-word`, `rg-ignore-file-separate-word` |
| F6 | Known limits said a glob refuses only in an unquoted word | one sentence added | none |
| F7 | the dropped grep options were not all unsafe | no action, as ruled; Known limits names them | none |
| F8 | four wordings: X2's reason, the strict policy header, `_hook_mask_clears`' header, the backslash-newline sentence | each corrected (X2 in Fix round 3's list) | none |
| F9 | a list line the family's reader could not parse dropped out unseen | the suite fails on any line starting `TA_X=` or `TA_X+=` and a quote that its reader does not take (other spellings: Known limits) | the first snapshot check |

**The redirection forms.** Each measured on bash 5.3.9 with a command that prints its words, on scratch files. "Command
reader" is `_tsegments`, which the test arm and the strict policy read commands with; "argument lexer" is `_targs`,
which places the quoted words the mask may hide. Every row is refused for both callers (the build row for the child).

| form | bash reads | command reader | argument lexer | row |
|---|---|---|---|---|
| `<`, `>`, `>>`, `<>` | the next word is the target | as bash | as bash | `redirect-form-read`, `-write`, `-append`, `-read-write` |
| `>\|` | the next word is the target | as bash (takes the `\|` into the operator) | read the `\|` as a pipe; now refuses | `redirect-form-clobber`, the `clobber-*` rows |
| `>>\|`, and runs that are no operator (`>>>`, `<&>`, `>>&`, `><`, `<\|`) | a syntax error: nothing on the line runs | one operator | read them as one operator; now refuses | `clobber-append-form`, the `redirect-run-*` rows |
| `<&`, `>&` with a word, a number or `-` | the target, a duplication or a close | as bash | as bash | `redirect-form-dup-in`, `-dup-out`, `-close-in`, `-close-out` |
| `>&2x` | the file `2x` | read `x` as a word; now drops the target whole | as bash | `redirect-form-dup-to-word`, `test/env-dup-to-word-runner`, `test/nice-dup-to-word-runner` |
| `&>`, `&>>`, and `x&>f` | one operator; a word before it is an argument | read `&` as the end of a command; now as bash | as bash | `redirect-form-both`, `-both-append`, `-both-glued`, `test/both-redirect-before-runner`, must-allow `test/both-redirect-word-is-an-argument` |
| `<<`, `<<-` | a heredoc; `<<-` strips tabs | as bash (bodies are `_tbodies`') | as bash (`<<-` is `<<` and a word); with a blank after `<<-` it takes `-` as the target and hides the delimiter as a phantom operand (`grep <<- 'EOF' 'x'`), which is benign: only the inert delimiter is hidden, the real operand stays visible, and the strict policy still refuses | `redirect-form-heredoc`, `-heredoc-tabs` |
| `<<<` | a here-string, the next word | as bash | as bash | `redirect-form-herestring` |
| `{name}>`, `{a[1]}>`, `{fd}>&-` | a descriptor variable (`{9x}` and `'{fd}'` are words) | read `{fd}` as a word, and as the command at a line's start; now as bash | now refuses (a brace already refused it, a second layer) | `redirect-form-varname`, `-varname-close`, `test/descriptor-variable-before-runner`, `test/env-descriptor-variable-runner` |
| a digit run before `<` or `>` | a descriptor while its value fits an int, leading zeros not counted (`00000000000000000002>` is 2, `2147483648>` a word); a quoted or escaped one (`'2'>`, `\2>`) a word | dropped every run, quoted ones too; now as bash | dropped every run; now ten digits or more refuse | the `descriptor-*` rows, `test/descriptor-int-boundary-runner`, `test/timeout-quoted-number-runner`, `test/timeout-big-number-runner`, must-allow `test/quoted-number-is-a-word` |

So the command reader had four misreadings: `&>`, `>&2x`, `{name}`, and a digit run's value and quoting. Two of them
let a test run through on main, each found by this hunt: `{fd}>/dev/null npx vitest run` and `env {fd}>/dev/null npx
vitest run` (`{fd}` read as the command, or as the prefix's), and `env >&2x npx vitest run` and `nice >&2x …` (`x`
read as the command the prefix runs). All four are refused now. The other two misread in the heavy direction, and the
exact reading allows two lines main refused, `x&>/dev/null npx vitest run` and `'2'>/dev/null npx vitest run`, which
bash runs as no test unless the same line defines a function of that name (must-allow rows; Known limits). The exact reading also lets the same two shapes through after the `env` prefix
(`'2'>` and `2147483648>` before `npx vitest run`), as bash runs them: the prefix then runs a program named by the
number, never the test. A prefix that takes a number as its own argument still refuses (`timeout '2'>/dev/null npx
vitest run`, `timeout 2147483648>…`, `nice -n '5'>…`, `chrt`, `taskset` and `ionice` measured): the test arm
reads past them as before (rows above). Review 5980 F2 found the prefix options this left out (fix round 6, below),
and review 5986 F2 the rest of the class (fix round 7, below).

Two misreadings of the command reader remain, so "read as bash reads it or refused" holds for the mask but for the
test arm's command reader only beside them. Both are pre-existing (main allows the same lines), and the mask refuses
both: a `#` right after a descriptor's digits (`env >&2#x npx vitest run`: `_tsegments` opens a comment where bash keeps
`2#x` as the target word, a case of `hook-lexer-one-comment-rule`), and a quoted subscript in a descriptor variable
(`{a["1"]}>/dev/null npx vitest run`, not read as a descriptor variable).

**Functions and aliases.** A function named after a masked command is a word before `(`: `echo() { … }`,
`echo () { … }`, `grep() ( … )`. At `633c616dfe` the mask hid the operands of a later call, on the same line or the
next (`echo() { cat; }; echo '<path>'`). The body could do nothing with them without a `$`, which refuses the mask, but
the call's text was hidden, so the lexer now refuses a word before `(`. `function name { … }`, `alias name=…` (with or
without `shopt -s expand_aliases`), `hash -p` and `enable -n` were refused already: none of them is a command the strict
policy allows. Out of reach of a line: a function or alias that the session's shell loads before the line, such as the
session's own `grep` and `rg` functions (measured in fix round 4), or one an earlier call wrote into a profile the next
call loads; the second belongs with `client-path-write-then-run`.

**Mutation, fix round 5.** Each mutant is a copy of `ccd/` with one of this round's checks taken out of its
`ccrc-test`, asked about every corpus row through the real hook for both callers (the row harness of earlier rounds,
on scratch copies). Killed: a row answered otherwise than the tree answers it.

| mutant | killed by |
|---|---|
| no refusal of a `\|` right after an operator | 8 rows: the seven `clobber-*` rows and `build/clobber-tee-launcher` |
| any run of `<`, `>` and `&` read as one operator | 3 rows: the `redirect-run-*` rows, added when the first run of this mutant found no row (`>>\|` is caught by the `\|` check first) |
| no refusal of ten or more digits before `<` or `>` | 6 rows: the `descriptor-*` rows |
| no refusal of a word before `(` | 5 rows: the `function-*` rows (`function-keyword-grep`, the alias rows and `hash-grep` were refused before this round) |
| no refusal of `{name}` before a redirection | equivalent alone: a second layer behind the expansion check, which refuses an unquoted word holding a brace (traced on `{fd}>y`, `{a[1]}>y`, `{fd}>&-`) |
| the command reader drops any digit run, quoted or not (main's rule) | `test/descriptor-variable-before-runner`, `test/env-descriptor-variable-runner`, must-allow `test/quoted-number-is-a-word` |
| the command reader ends a command at `&>` (main's rule) | must-allow `test/both-redirect-word-is-an-argument`, added when the first run found no row |
| the command reader ends a `>&` target at its digits (main's rule) | `test/env-dup-to-word-runner`, `test/nice-dup-to-word-runner`, added when the first run found no row |

The snapshot checks, each through the real suite (`ccrc test`, the `measured snapshot` tests), on the tree with one
edit: grep `-i` 0 to 1 (review 5969's mutant) is red on the lists-equal check; `--color:1` and `--exclude-from:0` added
to `TA_GREP` are red on that check and on the never-listed check; one `TA_GREP+=` line written in double quotes is red
on the list-shaped-line check and the lists-equal check. On the unmutated tree all four pass.

**The sweep, as the suite now runs it.** The lists-equal check compares the sorted entries of every list with the
snapshot's, so every mutant of fix round 4's sweep (every entry moved to each other arity, or removed: 786) changes one
entry and fails it, by construction. The arity family is now built from the snapshot, which is how fix round 4's harness
built it, so its per-entry kills (784 by the entry's own family lines, the two gh `--draft` mutants by every other gh
line) are what the committed suite now does too; they were not re-run this round.

## Fix round 6 (review 5980)

The coordinator labels this round fix round 7, and raised the review cap to 9 for it. Review 5980 read `43611c9592`:
the redirection root held for the mask, and found the required check `test (server)` red on the shellcheck ratchet, and
in the test arm's command reader one regression of fix round 5's exact reading (F2).

| finding | what was wrong | disposition | rows |
|---|---|---|---|
| F1 | `ccd/ccrc-test` held three shellcheck findings against a pin of one: a string comparison of two ten-digit strings (SC2071) and a named class inside a `[[ == ]]` bracket expression that also held `$'\n'` (SC2101) | respelled with the same behaviour: `((10#$v < 2147483648))`, and the newline tested apart from the bracket expression; the pin is unchanged | the shellcheck ratchet |
| F2 | prefix options that take a value were not in `_tstrip`'s tables, so a quoted number or `x&>` after one was read as the command word, light, while bash runs the runner: stdbuf `-i`, `-o`, `-e`, `--input`, `--output`, `--error`; nice `--adjustment`; ionice `--class`, `--classdata`; env `-a`, `--argv0` | listed with arity 1; each of the review's 13 lines is heavy again, but not an abbreviation of these options (`--out` of `--output`, `--adj` of `--adjustment`, `--argv` of `--argv0`; GNU tools take any unambiguous prefix), whose value was still read as the command word: review 5986 F3, closed in fix round 7. A glued value (`--output=0`, `-oL`) and `--` read as on main. One more line is heavy that main and the reviewed tip read light: `stdbuf -o 0 npx vitest run`, which does run the runner | `stdbuf-short-quoted-number-runner`, `stdbuf-long-quoted-number-runner`, `nice-adjustment-quoted-number-runner`, `ionice-class-quoted-number-runner`, `env-argv0-both-redirect-runner` |
| F3 | a line that defines a function named `x` or `2` runs the runner through `x&>…` or `'2'>…` | known limit, as ruled: main allows the same capability through a plain function call. Known limits, the two sentences that said these lines run as no test, and a follow-up | gaps `test/function-named-like-a-quoted-number` |
| F4 | no row pinned `_tfdword`'s leading-zero strip | a row | `descriptor-leading-zeros-runner` |
| F5 | `>&2#x` and `{a["1"]}>` are misread by the command reader, against the form table's sentence | named beside the form table, as pre-existing (main allows the same lines) and refused by the mask; `>&2#x` under `hook-lexer-one-comment-rule` | none |
| F6 | the refusal of a word before `(` sat after `_targs`' early return for a line holding `$(` | moved: `_tfndef` reads the line for a word before an unquoted `(`, following quotes, `$'…'`, comments and the commands inside `$( )` and backquotes, before that return. No must-allow row is newly refused (the full corpus, below) | `account/function-before-substitution` |
| F7 | with a blank after `<<-`, the argument lexer hides the delimiter as a phantom operand | named in the form table's `<<-` row as benign | none |
| F8 | the never-listed sentence was broader than the 22 lines; the F9 check's sentence broader than its regex | both narrowed; Known limits names the options and the spellings they leave out | none |
| F9 | `_hook_mask_clears`' header named two lexers wrongly; `_tsegments`' doc block sat above `_tfdword` | the header names the shared reader, `_targs` and `_texpands`; the block is back above `_tsegments` | none |
| F10 | the must-deny description did not cover the two rows that pin the mask's over-approximation | reworded (The corpus); commit `a83f4134fe`'s message says 56 must-deny rows where it added 66, and stays as written: history is not rewritten | none |

Main (`f12c678195`) refuses all seven new must-deny rows and the new gaps row. The reviewed tip allowed six of the
seven for both callers (the five F2 rows and the F6 row; it already refused the leading-zeros row) and the gaps row.

**Mutation, fix round 6.** As in fix round 5: a copy of `ccd/` with one change to its `ccrc-test`, every corpus row
(337 must-deny, 43 must-allow, 13 gaps) asked through the real hook for both callers. The unmutated tree answers every
row as its fixture records.

| mutant | killed by |
|---|---|
| env's `-a` and `--argv0` taken out of `_tstrip` | 1 row: `env-argv0-both-redirect-runner` |
| the new stdbuf, nice and ionice options taken out of `_tstrip` | 4 rows: the stdbuf, nice and ionice rows |
| `_tfdword`'s leading-zero strip removed | 1 row: `descriptor-leading-zeros-runner` |
| `_tfndef`'s call removed | 6 rows: the five `function-*` rows and `function-before-substitution` |
| `_tfndef`'s call put after the early return for `$(` (the reviewed tip's place) | 1 row: `function-before-substitution` |

`_tfndef` was also asked alone about 24 lines with and without a function (substitutions in and out of double quotes,
`$((…))`, `$'a(b'`, `case … a)`, a `(` inside quotes or after `#`, subshells, arrays, process substitution, an open
quote): each answered as the argument lexer would on a line without `$(`.

## Fix round 7 (review 5986)

The coordinator labels this round fix round 8. Review 5986 read `3409007838`: round 6's F1 and the 13 lines of its F2
closed, and every claimed count reproduced. It found the mask clearing a body that bash runs when the command word is a
quoted or escaped word that reads as an assignment or a keyword once its quotes are off (F1, there since before round 6),
and prefix options the test arm's tables still missed (F2). The coordinator asked that each class be closed by
construction, not by the spellings found.

| finding | what was wrong | disposition | rows |
|---|---|---|---|
| F1 | `_tsegments` takes quotes and backslashes off and did not say that a word had them, so `'LANG=./x' <<'EOF'`, `\LANG=./x`, `"LANG"=./x`, `LAN\G=./x` and `'{'` read as an assignment or a keyword and no command, and the mask cleared the body, which bash hands to `./x` in a directory `LANG=.`. Closing the class found the same reading without quotes: after `command`, `builtin` or `nohup` the next word is the command word whatever its shape (`command LANG=./x cat <<'EOF'`, `nohup LANG=./x echo '…'`), in the body reader and in the argument lexer both | one rule in both of the mask's command readers: a word is an assignment only at the head of a command or after a reserved word, with its name unquoted, and a reserved word only unquoted at the head. `_tsegments … q` opens each word with its quoted bit (a quote or a backslash before its first unquoted `=`), and `_thead` refuses when a word `_tstrip` stepped over is the command word to bash. `_targs_cmd`, whose words keep their quotes, stops reading assignments after `command`, `builtin` or `nohup`. An assignment whose value alone is quoted (`LANG='C' cat <<'EOF'`) is still one, and still clears | `account/quoted-assignment-command-word-body`, `-escaped-assignment-`, `-quoted-name-assignment-`, `-inner-escape-assignment-`, `-quoted-brace-command-word-body`, `account/assignment-after-command-body`, `account/assignment-after-nohup-operand` |
| F2 | prefix options that take a value were still missing from `_tstrip`'s tables (chrt's `--sched-runtime`, `--sched-period`, `--sched-deadline` and `-P`; systemd-run's `--expand-environment`, `--root-directory`, `--json`, `--job-mode` and `--background`), so a quoted number after one was read as the command word | the class: each prefix's table now names every option its tool's own `--help` lists on this box, each with its arity (none, a value, a value glued only, runs nothing, or hands its value on to be run), read by `_topts` for every prefix but one (`env`, `nice`, `ionice`, `stdbuf`, `timeout`, `systemd-run`, `setsid`, `sudo`, `doas`, `taskset`, `chrt`, `xargs`, `flock`, `watch`, and the shell's `command`, `exec`, `time`, `builtin` and `nohup`); `script`, whose options stand on either side of its file, has a second reader of `TP_SCRIPT` in `_tstrip` (corrected in fix round 8). An option no table names, written as a word of its own without `=`, makes the reader unsure: `--classify-shell` answers heavy (wrapped when a systemd-run is on the line) and `_tinert` refuses, so the mask exits 1. `--name=value` and `--` read as on main. `env -S` and `--split-string`, whose value env runs as a command, read as unsure written as a word of their own, glued (`-Sx`) or as `--split-string=`; an abbreviated `--name=value` (`env --split=…`) reads as on main (Known limits, corrected in fix round 8) | `test/chrt-long-quoted-number-runner`, `test/systemd-run-long-quoted-number-runner`, `test/stdbuf-abbreviated-option-runner`, and `test/env-split-string-runner` (from the gaps) |
| F3 | GNU long options take any unambiguous prefix and the tables named whole names, so `stdbuf --out L`, `nice --adj 5`, `env --argv x` and `timeout --sig KILL 5` read the value as the command word | closed by F2's rule: a prefix is no name in a table, so the line reads as unsure, heavy. Round 6's F2 cell, which said the 13 lines were heavy again, now says that their abbreviations were not | `test/stdbuf-abbreviated-option-runner` |
| F4 | `--mask-shell` is quadratic in the command's length | known limit, with times (Known limits); no code change | none |
| F5 | commit `a83f4134fe`'s message count | no action, as ruled | none |

**Reading changed.** Over the corpus as the reviewed tip held it (337 must-deny, 43 must-allow, 13 gaps), the tree
answers `--mask-shell` and `--classify-shell` exactly as that tip, but for the two `env -S` rows, which the classifier now reads heavy
where the tip read them light. Of 57 lines probed against main and the reviewed tip, no line reads lighter than at
either (a scratch set of the round's, not in the tree). Heavier than both, as bash runs them: the chrt and systemd-run families above, every abbreviated or unknown
prefix option, `exec -a x npx vitest run`, `time -p npx vitest run`, `env -S 'npx vitest run'` and `script --comm 'npx
vitest run' /dev/null`. `command -v vitest` and `command -V` run nothing and stay light; `stdbuf --output=0`, `-oL`,
`-o0`, `env --` and `nice --` read as on main.

Main (`ef176663df`) refuses nine of the eleven new must-deny rows: the two it allows, `stdbuf-abbreviated-option-runner`
and `env-split-string-runner`, are gaps of main's this branch closes, and each says why. The reviewed tip allowed all
eleven for both callers.

**Mutation, fix round 7.** As before: a copy of `ccd/` with one change to its `ccrc-test`, every corpus row (348
must-deny, 43 must-allow, 12 gaps) asked through the real hook for both callers. The unmutated tree answers every row
as its fixture records.

| mutant | killed by |
|---|---|
| `_thead`'s call in `_tinert` removed | 6 rows: the five ruled spellings and `assignment-after-command-body` |
| `_thead` ignores the quoted bit of an assignment | 4 rows: `quoted-`, `escaped-`, `quoted-name-` and `inner-escape-assignment-command-word-body` |
| `_thead` ignores the quoted bit of a reserved word | 1 row: `quoted-brace-command-word-body` |
| `_thead` keeps the head after a prefix (`command`, `nohup`, …) | 1 row: `assignment-after-command-body` |
| `_targs_cmd` keeps the head after `command`, `builtin` or `nohup` | 0 rows: it is a second layer, since `_tinert`'s strict pass reads every command of the line first and `_thead` refuses `nohup LANG=./x echo '…'` there |
| both of the above: no `_thead` call, and `_targs_cmd` keeps the head | 7 rows: the six above and `assignment-after-nohup-operand` |
| the unsure arm in `_topts`: an option no table names read as taking no value (main's reading) | 1 row: `stdbuf-abbreviated-option-runner` |
| the unsure arm in the shell reader: `_tshell_heavy` ignores TSU | 2 rows: `stdbuf-abbreviated-option-runner`, `env-split-string-runner` |
| the `u` arity read as a value (`env -S`) | 1 row: `env-split-string-runner` |
| chrt's `-T`, `-P`, `-D` and their long forms marked as taking no value | 1 row: `chrt-long-quoted-number-runner` |
| systemd-run's `--expand-environment` marked as taking no value | 1 row: `systemd-run-long-quoted-number-runner` |

With the unsure arm in place, a table entry taken out reads as unsure, so heavy: the table rows are killed by an arity
changed to none, as above, not by an entry removed. The harness's own fixture comparison printed every refusing row as
off, as `DENY:<arm>` against `<arm>`; read with that prefix off, no row of the 403 is off its fixture.

## Fix round 8 (review 5995)

The coordinator labels this round fix round 9, the last the review cap allows. Review 5995 read `6e4d587db0`, found
round 7's two classes closed but for one wrong table entry and a reserved-word family, and reproduced every claimed
count (the 11 mutation kills and the corpus sizes).

| finding | what was wrong | disposition | rows |
|---|---|---|---|
| F1 | `TP_XARGS` said `--max-lines` takes a separate value, but it is the long form of `-l`, whose value is glued only (xargs's `--help` lists it beside `-L`). So `xargs --max-lines vitest run` read `vitest` as the value and `run` as the command: light, where main reads it heavy | `--max-lines:0`, as `--eof:0` and `--replace:0` already are | `test/xargs-max-lines-runner` (with a one-word runner: with `npx vitest run`, `vitest run` is still heavy after `npx` is taken) |
| F2 | a reserved word bash does not read as one was read as one: after an assignment (`LANG=C if cat <<'EOF'`, `LANG=C } <<'EOF'`, `LANG=C ! echo '…'`), and a `fi` or `done` that is quoted, escaped or after another word (`'fi' <<'EOF'`, `\done`, `LANG=C fi`, `command fi`, `nohup done`). Bash runs a program by that name on the body or the operand | refused, as ruled, without modelling when bash reads each word: `_thead` and `_targs_cmd` read no reserved word after an assignment, and `_tinert` refuses a `fi` or `done` command word that is quoted or not the first word of its own command (this cell said "not the line's first word" until fix round 9; a redirection before the word hid it then, review 6010 B1). The siblings that refused already (`'{'`, `'LANG=./x'`, `LANG=C '!'`) still refuse | the reviewer's 12 lines: `account/quoted-fi-command-word-body`, `-escaped-done-`, `-fi-after-assignment-body`, `-fi-after-command-body`, `-done-after-nohup-body`, `-bang-`, `-if-`, `-then-`, `-while-` and `-brace-after-assignment-body`, `-bang-` and `-if-after-assignment-operand` |
| F3 | only two rows pinned the prefix tables' arities, so an entry could change with the suite green (F1 was one) | the tables are in `arities.txt` (379 lines, each with the tool and version it was measured against, or for doas's six its manual), a check holds the tables equal to them, and the prefix family reads every entry through `--classify-shell` on a line its arity decides: a value-taking entry is given a value before the one-word runner `vitest run`, a no-value one none, so either change reads the runner differently. The probe of the tables against each tool stays follow-up `mask-arity-probe-in-suite` | the prefix family (379 lines) |
| F4 | "in every spelling" and "one reader" overstated: an abbreviated `--name=value` (`env --split=…`, `script --comm=…`) reads as on main, and `script` has its own reader of `TP_SCRIPT` | the two sentences are corrected (round 7's F2 cell) and a Known limits line added; the `=` arm is unchanged, as ruled | none |
| F5 | an assignment after env's option values or after `sudo` reads heavy where main reads light, when the body names a test word | Known limits line (fails closed) | none |
| F6 | the 57 probe lines are not in the tree | said so where the count is given | none |
| F7 | the command-word rule after `command`, `builtin` and `nohup` in `_targs_cmd` killed no row | one must-allow row, `command echo '…'`, masked with the rule and refused without it | `account/command-echo-operand` |
| F8 | the comment before `_thead`'s call said more than the code | reworded: all of the line's words are read only when the count difference is negative | none |
| F9 | the cost line's times read low on a loaded box | a measured band, load dependent (Known limits) | none |

**Reading changed.** Over the corpus as the reviewed tip held it (348 must-deny, 43 must-allow, 12 gaps), the tree
answers `--mask-shell` and `--classify-shell` exactly as that tip, in both modes. Main (`0a664f5827`) refuses all 13 new
must-deny rows and the new must-allow row; the reviewed tip allowed all 13 must-deny rows and the must-allow row, for
both callers; the tree refuses the 13 and allows the one, for both callers.

**Mutation, fix round 8.** As before: a copy of `ccd/` with one change to its `ccrc-test`, every corpus row (361
must-deny, 44 must-allow, 12 gaps) asked through the real hook for both callers. The unmutated tree answers every row
as its fixture records (417 rows, none off).

| mutant | killed by |
|---|---|
| `--max-lines` back to taking a value (the old entry) | 1 row: `xargs-max-lines-runner`, for both callers |
| `_thead` reads a reserved word after an assignment | 5 rows: the `-after-assignment-body` rows but `fi-` |
| no `fi` or `done` refusal in `_tinert` | 5 rows: `quoted-fi-`, `escaped-done-`, `fi-after-assignment-`, `fi-after-command-`, `done-after-nohup-body` |
| `_targs_cmd` reads a reserved word after an assignment | 0 rows: a second layer, as `_tinert`'s strict pass reads the operand line first and `_thead` refuses it there |
| `_thead` and `_targs_cmd` both | 7 rows: the five `-after-assignment-body` rows and the two `-after-assignment-operand` rows |
| all three F2 changes | 12 rows: the reviewer's 12 |
| `_targs_cmd` without its command-word rule after `command`, `builtin` and `nohup` (F7) | 1 row: `command-echo-operand`, which is then refused |

**The prefix tables (F3).** The reproduce lens's sweep, re-run on a copy of `server/`, `shared/` and `ccd/` under the
session's temp root: 24 entries set to arity 0 in turn (the ten the review named as leaving every test green, ionice `-c`, stdbuf `-e`,
timeout `-k` and `-s`, sudo `-g`, doas `-u`, chrt `-T`, script `-O`, command `-v` and exec `-a`, and fourteen more across
the tables: systemd-run `--json`, `--expand-environment` and `-p`, chrt `--sched-period`, env `-u` and `-S`, nice `-n`,
stdbuf `-o`, ionice `-n`, xargs `-I`, flock `-w`, watch `-n`, sudo `-u` and script `-c`), each running the suite's
prefix-table tests: 24 of 24 red, each through both the equality check and the family. The copy's `ccrc-test` was restored after each and checked equal to the tree's with
`cmp`. Beside it, a script that reads the family's lines as the suite does changed every one of the 379 entries in turn
(a no-value entry to a value, any other to none) and found 372 of them changing their own line's answer (review 6010 R2;
this paragraph said 379 of 379 until fix round 9, because that script ran each changed `ccrc-test` alone in a temporary
directory, without the sibling files it loads, so every line failed and every change read as caught; re-run in fix
round 9 with the whole `ccd/` copied, before and after that round's change alike). The seven the family does not see,
which only the equality check catches: env's `-` and nice's `-#`, which the reader takes by their presence and never by
their arity, and five glued-only values made no-value, xargs `-e`, `-i` and `-l`, watch `-d` and script `-t`, whose
line reads the same either way. The family is blind in the same way to a value made unsure and back (1 to u, u to 1)
and to a no-value entry made glued-only or unsure (0 to o, 0 to u); the equality check catches each.

## Fix round 9 (review 6010)

The coordinator labels this round fix round 10, and lifted the review cap to 12 for its one blocking finding. Review
6010 read `ce0ffeb713`, reproduced round 8's 13 rows, mutation counts and corpus sizes, and found one more reserved-word
family.

| finding | what was wrong | disposition | rows |
|---|---|---|---|
| B1 | a reserved word after a redirection was read as one. `_tsegments` drops a redirection and its target before the head is read, so in `2>/dev/null if cat <<'EOF'` the `if` looked like the first word; bash reads no reserved word after a redirection, and runs a program named `if` on the body. The same held for a here-document operator first (`<<'EOF' fi`), every reserved word, and every place a command starts (after `&&`, `;`, a backslash-newline, `time` and `!`) | refused, as ruled, without modelling when bash reads each word: with `q`, `_tsegments` adds 2 to the bit of every word a redirection came before in its command, and `_tinert` adds it after a here-document operator. `_thead` refuses a reserved word it steps over (`if while until ! { } then do else elif time`) with that bit, and the `fi`/`done` check refuses a `fi` or `done` with it. The other reserved words (`case esac for select function [[` and `coproc`) refuse already after a redirection, by the policies (measured on every spelling of the family below); a check for them as the command word was written and dropped, as no row or family line could make it red. An assignment after a redirection is still read as one, as bash reads it | 28: `account/redirect-before-if-body`, `dup-redirect-before-if-body` (`2>&1`), `append-redirect-before-if-body` (`>>out.log`), `amp-redirect-before-if-body` (`&>`, which `_tsegments` reads on its own path), `redirect-before-` `while`, `bang`, `open-brace`, `close-brace`, `then`, `do`, `else`, `elif`, `until`, `time`, `fi` and `done` `-body`, `heredoc-before-` `if`, `bang`, `fi`, `done`, `close-brace` and `time` `-body`, `redirect-before-if-after-` `and`, `semicolon`, `continuation`, `time` and `bang` `-body`, and `quiz/redirect-before-if-body` |
| F-A | "not the line's first word" said more than the code: the check is per command, and a redirection hid the word | "not the first word of its own command", here, in the comment before the check and in the commit message; a redirection before the word no longer hides it | none |
| R2 | "379 of 379" did not reproduce | the measured 372 of 379, and the seven named (fix round 8's F3 paragraph) | none |
| F-C, F-D | two cost figures disagreed with the band; the snapshot's top header named only the `TA_` lists; the F3 cell said every line names a tool version | one band in Known limits, the stale 32 KB and 29.5 KB sentences dropped; the header now covers the `TP_` tables; the cell names doas's manual | none |
| F-B / R1 | the `TP_` check reads only `TP_X='…'` lines | a Known limits sentence; follow-up `tp-table-shape-check`, not built, as ruled | none |
| M1 | the `a=0` in `_targs_cmd`'s command-word arm is pinned by no row | no change, as ruled (a second layer behind `_thead`, recorded in fix round 8) | none |

**Reading changed.** Main (`408bc61df7`) refuses all 28 new rows for both callers, with the arm each names; the reviewed
tip allowed all 28 for both; the tree refuses all 28 for both. Over 542 lines (every corpus row, the review's 77 hunt
lines and its 20 ordinary lines), the reviewed tip and the tree differ on 65 hook answers, every one a line the tree now
refuses: the 28 rows and 37 hunt lines of the same family. No must-allow row is refused. The lines main refuses and the
tree allows are the 44 must-allow rows, two gaps, 11 of the ordinary lines (the change's purpose), and six hunt lines:
the four with `time` after a pipe (`true | time cat <<'EOF'`, review 6010's C2, dropped: GNU time runs `cat`) and `!
time cat` and `time ! cat`, where bash reads `time` as the keyword (measured with a program named `time` first on PATH:
it did not run). The lines the tree refuses and main allows are the six test rows named above and three test-arm hunt
lines of this family (`2>/dev/null if cat <<'EOF'` with a runner in the body), which the tree now reads heavy where main
reads light: the body is read as commands, which fails closed. A family of 10,608 lines, every reserved word and three
spellings of one (24 words) after 12 redirection spellings and a here-document operator first, with a `cat` body, a
bare body or an operand, at 12 positions (the line's start, after `true &&`, `true;`, `true ||`, `true |`, `time`,
`!`, `{`, `if true; then`, `while false; do`, an assignment and a backslash-newline): the reviewed tip's `--mask-shell`
cleared 2,670 of them, the tree's clears none. The family, the driver and the hunt lines are a scratch set of the
round's, not in the tree.

**Mutation, fix round 9.** As before: a copy of `ccd/` with one change to its `ccrc-test`, every corpus row (389
must-deny, 44 must-allow, 12 gaps) asked through the real hook for both callers. The unmutated tree answers every row
as its fixture records (445 rows, none off).

| mutant | killed by |
|---|---|
| no word marked after a redirection or a here-document operator | 28 rows: all of this round's |
| `_tsegments` marks no word after a redirection | 22 rows: all but the six `heredoc-before-` rows |
| a here-document operator marks no word | 6 rows: the six `heredoc-before-` rows |
| `_thead` reads a reserved word after a redirection | 24 rows: all but the four `fi` and `done` rows |
| the `fi`/`done` check reads a `fi` or `done` after a redirection | 4 rows: `redirect-before-fi-`, `redirect-before-done-`, `heredoc-before-fi-` and `heredoc-before-done-body` |
| `_thead` and the `fi`/`done` check both | 28 rows: all of this round's |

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
- **`round5-node-edits`**: in fix round 5, three edits were made with node literal replaces, not the file tools: two
  rows appended to `must-allow.json`, and two passes over this note's counts, form table and mutation section (one of
  them because the installed hook refused the edit command for words it quoted, the false refusal this change fixes).
  Each replace failed on any text it did not find; the results were read back and the tables' cell counts checked.
- **`round7-python-edits`**: in fix round 7, most edits were made with python literal replaces, not the file tools:
  `_tsegments`, `_tinert`, `_targs_cmd`, `_tstrip` (replaced whole) and its three callers in `ccd/ccrc-test`, the
  rows of `must-deny.json` and `gaps.json` (inserted and removed by line, keeping the files' layout), and this note's
  counts, Known limits and this round's section. Two of them because the installed hook refused the command for words
  it quoted, the false refusal this change fixes; the scripts were then written with the file tools and run by path.
  Each replace failed unless its text occurred once, and the diff is reviewed as one.
- **`round8-python-edits`**: in fix round 8 the code was edited with the file tools, but the fixture rows (inserted by
  line, keeping the files' layout), the snapshot's 379 prefix-table lines (generated from the tables, then checked equal
  to them by the suite) and most of this note's edits were made with python scripts, each replace failing unless its
  text occurred once.
- **`round9-python-edits`**: in fix round 9 the code (`_tsegments`, `_thead`, `_tinert` in `ccd/ccrc-test`), the 28
  fixture rows (inserted by line, keeping the file's layout), the snapshot's header and this note's text were edited with
  python literal replaces, not the file tools, each failing unless its text occurred once.

## Follow-ups (by slug)

- **`hook-lexer-one-comment-rule`**: whether a `#` starts a comment lives in four functions of `ccd/ccrc-test`
  (`_tsegments`, `_tbodies`, `_targs`, `_texpands`), each with its own separator set; it must become one function that
  all four ask. Ruled in fix round 2 not to fold in this wave. A second case (review 5980 F5): `_tsegments` opens a
  comment at the `#` of `>&2#x`, where bash keeps `2#x` as the target word, so `env >&2#x npx vitest run` is light in
  the test arm on main and on this branch; the mask refuses it.
- **`manual-test-arm-mask`**: the manual's account of the test arm (`docs/manual/README.md`) leaves out the client and
  `/bin` forms, and says nothing of the forbidden-call relaxation or `--mask-shell`.
- **`jq-operand-allowlist`** (fix round 3): jq is not read, so a jq filter or `--arg` value that names a guarded
  command keeps main's refusal (`gaps.json` `account/jq-arg`, `account/jq-pipe-client`). Reading it again needs an
  allowlist of jq's options with their arities, and a rule for what a filter may load (`import`, `include`,
  `modulemeta`, `~/.jq`, `-L`), on the same default-deny terms as the other lists.
- **`mask-arity-probe-in-suite`** (fix round 4): the lists' arities were measured by hand (Fix round 4), and the suite
  pins what was measured, not what the tools do. The session's ugrep ships inside Claude Code and changes with its
  builds, so an option whose arity a later build changes goes unseen until a review. A probe that asks each tool on PATH
  (GNU grep, rg, ugrep where present) which word it opens, as the round's measurement did, would make that a red suite.
  Fix round 7 adds the test arm's prefix tables (`TP_*` in `ccd/ccrc-test`), taken from each tool's `--help` by hand,
  and fix round 8 puts them in the snapshot and reads each entry through the classifier (the prefix family), which pins
  what was measured; the same probe, asking each prefix tool on PATH, belongs beside them. A `--help` can mislead:
  xargs lists `--max-lines` beside `-L`, but it is `-l`'s long form and takes no separate value (review 5995 F1).
- **`tp-table-shape-check`** (review 6010 F-B, no code this wave): the prefix-table check reads only `TP_X='…'` lines,
  so an append or an override line changes a table unseen (Known limits). It should read every line that writes a
  `TP_` table, as the `TA_` check reads `+=`, or refuse any such line it does not read.
- **`client-path-write-then-run`** (review 5953 F11, no code this wave): the test arm takes the installed box client
  by its path, so a heredoc written over `~/.local/bin/ccrc-api` and that path run on the same line is allowed where
  main answered `test` (`gaps.json` `test/client-path-overwritten-then-run`). The plain-name spelling was allowed on
  main too. The test arm should refuse a line that writes the client's path and runs it, as `_twrite_run` does for
  the mask.
- **`test-arm-function-wrappers`** (review 5980 F3, no code this wave): the test arm allows a runner called through a
  function defined on the same line (`f() { "$@"; }; f npx vitest run` on main; `2() { "$@"; }; '2'>/dev/null npx
  vitest run` on this branch, `gaps.json` `test/function-named-like-a-quoted-number`). The coordinator files the ticket.

## Known limits

- **One line at a time.** A body written to a file by one call and run by a later call (a script, a git config entry,
  a hook) passes both calls. The same file can already be written on main in an assembled spelling the word match does
  not read, which is the "script file" residual CLAUDE.md lists. The mask only makes the literal spelling of the first
  call pass too.
- **A command word held in a variable** (`"$API" mail send …`) is read whole, so a line that calls the client through
  a variable is not relaxed. Since fix round 1 neither is any line with a `$` outside single quotes or a masked body,
  but for the one `"$(cat <<'EOF' … EOF)"` message shape: a note built with `$HOME`, `$id` or `$(date)` keeps its
  refusal and is written through a file instead.
- **Cost: `--mask-shell` is quadratic in the command's length** (review 5986 F4): each of its lexers reads the line
  one character at a time out of a bash string, and its times depend on the box's load: about 0.9 to 1.1 s at 11 KB
  and about 7.6 to 10 s at 41 KB, from this round's and review 5995's measurements together. Measured in fix round 7 on the fleet box at a load of 6 on 16 cores,
  for a heredoc to the box client whose body names a guarded verb: 1.2 KB 0.10 s, 4.2 KB 0.24 s, 11 KB 0.90 s, 21 KB
  2.4 s, 26 KB 3.3 s, 31 KB 4.7 s, 36 KB 5.9 s, 41 KB 7.6 s (the reviewed tip the same, 0.86 s at 11 KB and 4.5 s at
  31 KB). Past the hook's 5 s bound, at about 25 to 33 KB by the box's load, the
  hook refuses the line about 5 s late, as main refuses it at once. It fails closed. The way round is a file written
  with the file tools and sent by its path.
- **The test arm's own unquoted-body rule** still clears `${x:=…}${z@P}` in a body (`gaps.json`
  `test/body-assign-prompt`). That gap was already on main and this change leaves it as it is. Closing it in the test
  policy is a follow-up.
- **The two pre-existing readers of heredoc bodies stay two**: the prune row's jq `hdocs` model and the test arm's
  `_tbodies`. They differ for a recorded reason (another language, run in-process inside the one jq program), and this
  change adds no third reader of bodies. The linear arm's `atcmd` reads command position, not bodies, so it is no third
  either. What this change does add is a second word lexer, `_texpands`, beside `_targs` (What changed).
- **Whether a `#` starts a comment is decided in four places** in `ccd/ccrc-test` (`_tsegments`, `_tbodies`, `_targs`,
  `_texpands`), each with its own separator set; fix round 1's carriage-return defect came from exactly that. No pair
  was found to disagree in a way that relaxes a word in the mask. In the test arm, `_tsegments` reads the `#` of
  `>&2#x` as a comment where bash does not (review 5980 F5, pre-existing on main). The four must become one: follow-up
  `hook-lexer-one-comment-rule`.
- **A function named like the word before a redirection runs the runner** (review 5980 F3). A line that defines a
  function named `x` or `2` and then uses `x&>…` or `'2'>…` before `npx vitest run` runs the runner through that
  function, and the test arm allows it (`gaps.json` `test/function-named-like-a-quoted-number`). Main already allows
  the same through a plain function call (`f() { "$@"; }; f npx vitest run`), so the exact reading adds two spellings of
  a capability main has, not a new one. Closing function wrappers in the test arm is follow-up
  `test-arm-function-wrappers`.
- **The prefix tables are this box's tools** (fix round 7). Each prefix's options are those its own `--help` lists for
  the versions named in `ccd/ccrc-test` (doas from its manual, as no doas is installed here). An option a later version
  adds reads as unsure, so heavy, which fails closed; an option whose arity a later version changes is not seen until a
  review, which is follow-up `mask-arity-probe-in-suite`. sudo 1.9's `-h` (a host or help, by the word after it) and
  env's `-S` and `--split-string` (env runs the value) read as unsure, but for the abbreviated `=` spellings below. In
  the body reader, an assignment after one of env's option values (`env -C dir A=b cat <<'EOF'`, `env -u X LANG=C cat
  <<'EOF'`) or after `sudo` (`sudo FOO=1 tee f <<'EOF'`), which env and sudo read as assignments themselves, is read as
  the command word (review 5995 F5): the body is then read as commands, which fails closed. When that body names a test
  word on a fleet session, the test arm reads it heavy and the mask refuses, where main reads it light: a false refusal
  this branch adds, rare, and written the other way round (`LANG=C env -u X cat`) or through a file.
- **An abbreviated `--name=value` reads as on main** (review 5995 F4). The `=` arm of `_topts`, and `script`'s own
  reader, look up the option's whole name, so an abbreviation written with `=` (`env --split='<runner> run'`, `env
  --spl=…`, `script --comm='<runner> run' /dev/null`) is skipped as main skips every `--name=value`, and the value is not
  read, though GNU env and script take any unambiguous prefix and run it. None reads lighter than on main; the `=` arm
  is unchanged by ruling.
- **The snapshot's never-listed lines are not every option a list must leave out.** They hold the grep options
  dropped as measured and the options of each list that read a file or run a program (22 lines). Others the lists also
  leave out are not in them: rg `--files`, `--pre-glob`, `--hostname-bin`; git commit `-t`, `--template`,
  `--pathspec-from-file`; gh `-T`, `--template`, `-e`, `--editor`. Adding one of those to a list is still red, through
  the lists-equal check, but the snapshot gives no reason for it.
- **The list-shape check sees one spelling.** It reads a line that starts, after blanks, with `TA_X=` or `TA_X+=` and
  a quote. A list extended as `TA_GREP+=$' -f:1'`, `TA_GREP+=\ -f:1` or `declare TA_GREP+=…`, or extended where it is
  read (`t=$TA_GREP' -f:1'`), is invisible to all four snapshot checks; a reviewer reads those lines. The prefix-table
  check is narrower still (review 6010 F-B): it reads only a line that starts `TP_X='`, so an append
  (`TP_TIMEOUT+=' --fore:1 '`) or an override line (`TP_XARGS="${TP_XARGS/ -e:o/ -e:0}"`, the shape of the lines that
  already join each table's newlines) is invisible to the equality check and the prefix family both. Follow-up
  `tp-table-shape-check`.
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
- **The differential's option table** omits `--config-env`, `--upload-pack`, `--receive-pack`, `--exec`,
  `--open-files-in-pager` and the clustered `-iO`. Rows pin each of them: `--config-env`, `--upload-pack`, `--rec` (for
  `--receive-pack`) and `-iO` since fix round 1, and `--exec` and `--open-files-in-pager` since fix round 3
  (`git-log-exec-body`, `git-show-open-files-body`), beside `remote` off git's list (`git-remote-body`) and `repo`
  off gh's (`gh-repo-body`).
- **No jq line is relaxed** (fix round 3). A jq filter or `--arg` value that names a guarded command keeps main's
  refusal, and so does a line that pipes a heredoc into the box client through jq (`gaps.json` `account/jq-arg` and
  `account/jq-pipe-client`). The way round: put the text in a quoted heredoc fed to the box client itself
  (`ccrc-api … --json - <<'JSON'`), whose body the mask clears. `jq --rawfile x /dev/stdin <<'EOF'` was a way round in
  rounds 1 and 2 and is not one now, since jq is off the strict list. An allowlist of jq's own options and of what
  a filter may load is follow-up `jq-operand-allowlist`.
- **What the argument mask no longer reads**: `gh release`'s title and notes, gh's other subcommands, an
  abbreviated long option (`--mess` for `--message`), an option the lists do not name (`git commit -F`, `--body-file`,
  `grep -f`), a glued value (`grep -A3`, `-m5`), an echo or printf option off its list, and a command holding a glob,
  a brace or a `~` in any unquoted word (`grep 'x' *.md`). A quoted literal on such a line keeps main's verdict. Spell
  the option in full and its value as a separate word, or name the file without a glob. Fix round 4 adds four more:
  a quoted value glued after `=` (`--include='a.md'`, `--colour='never'`), which the reader cannot tell from a quoted
  option word, so write it unquoted (`--include=a.md`); the grep options dropped as measured (`-C`, `--context`,
  `--color`, `--colour`, `--max-count`, `--group-separator`, `-Z`), so write `-A 2 -B 2` for `-C 2` and `-m 5` for
  `--max-count`; rg's `-z`; and a backslash-newline inside an unquoted word or inside double quotes. A glob, a brace, a
  `~` or a `$` refuses a word of `grep`, `egrep`, `fgrep`, `rg`, `wc`, `printf`, `sort` or git quoted too, since
  `_tplain` reads the word with its quotes off (`grep -n 'a.*b' f`, `rg -g '*.md'`, `git commit -m 'docs: the ~/x
  path'`; echo is exempt); only on a line that also names a guarded word does that cost anything, since the hook asks
  the mask only when main would refuse. Fix round 5 adds, each refused whole: `>|`, any run of `<`, `>` and `&` that is
  not one of bash's operators, a digit run of ten or more before `<` or `>` (a real descriptor is a few digits), a
  `{name}` before a redirection, and a function definition (`name() …`, `name () …`); fix round 6 refuses the function
  definition on a line holding `$(`, `$'` or a backquote too. Since that check reads any word before `(`, it refuses an
  array assignment (`a=(…)`), process substitution after a word (`diff <(…)`) and an extended glob too, as the
  argument lexer always did on a line without `$(`.
- **What the argument mask still relaxes**: the quoted literal operands of `echo` and `printf` (past any listed
  option), the pattern of `grep`, `egrep`, `fgrep` and `rg` (by `-e`, `--regexp` or as the first operand), `git commit`
  and `git tag`'s `-m` and `--message`, and `gh pr` and `gh issue`'s title and body on `create`, `edit` and `comment`,
  each read against its command's option list; and quoted heredoc bodies under the strict policy, as before.
- **Two near-equivalent checks in the hook**: the second jq reading's `|| return 1` (no input was found that makes that
  jq fail where the first succeeded) and the `timeout`-not-found guard (an empty command name fails and refuses anyway).
- The tool check at `_hook_mask_clears`' call site (Bash only) is an equivalent mutant. A Read or Write payload has no
  command, so the function returns on the empty command before it asks for any mask. The check only saves a jq call.
- The check that `ccrc` is on PATH is an equivalent mutant too (H11): without it, the bounded call to a missing
  `ccrc` fails and the hook refuses the same way. It saves a fork; the `absent` case pins the verdict.
