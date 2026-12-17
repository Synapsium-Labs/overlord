# Kit wave 28: projects checks (the public-text check's team keys, a session's project placement)

Run 6220, epic `projects-checks`, ticket `projects-team-pool-fix`. Plan:
`docs/superpowers/plans/2026-12-17-projects-team-pool-fix.md`. Deviations D-9886, D-9887, D-9888, D-9889, and D-9890, a
known limit left for a follow-up wave (the issued block's last number is unused).

## What each check now reads

1. **The plan verbs' public-text check** judges a text against every distinct team key that speaks for it: the project's
   team (through `linkingFor`, D-9814) and the issue's own team when it differs, ignoring case. One key, or two equal keys,
   answers as before. The one decider is `textFactsOfTeam` (`server/src/linear/planSyncPolicy.ts`); `textVerdictOf` is the one
   verdict and `textRefusalOf` derives from it. Callers through it: the plan routes' door (`planRoutes.ts`), the drift
   restore's comment (`textFactsOf`), the inbound lane's close re-check (its keys are equal by construction, so no answer
   changes), and the plan sync's ticket, review-note, epic and checkpoint steps, whose binding can hold another team than
   the project's current one (measured for tickets: a step was sent there before this wave; an epic's binding keeps the team
   of its last write, a milestone's its team at creation). An initiative is a workspace object with no team: its binding's
   team key is null by construction and its facts are already every placed epic's project fact, so the decider adds nothing
   there, as `textFactsOf` answers for a programme binding. The issue's key is judged under the owner's mode (D-9886): the
   mode is where the text lands, the key is only a pattern to find in it.
2. **Dispatch's project.** `--product` is passed only when the run's repository is one of the programme's project's
   repositories, decided by `productArgvOf` (L1, `server/src/workspaceCreate.ts`) from `productOfProgramme` and the new store
   read `productRepositoriesOf`; otherwise nothing is sent and the run journals `product-omitted:repository-not-in-product`
   (membership is judged before the capability). The console create that names a project refuses
   `409 repository-not-in-product` through the same decider, before any ccd run (D-9887).
3. **ccd's placement by a project.** A project's repositories reach the fleet box in a sibling file, `$REG/product-repos`
   (`product <id>` per project covered, `repo <id> <repository>` per membership), written by the same `ccd-pool-sync` pull
   after `$REG/product-pools`, which is byte for byte what it was (pinned). `_product_pool_source <id> <repository>` asks
   its one reader, `_product_repos_member`: a member keeps the project's pool; a named project without the repository places
   the session by its repository, as a session with no project is; a file that cannot answer (absent, unreadable, torn,
   stale, malformed, of another epoch than `product-pools`, or silent about the project) keeps the project's pool with one
   note per session (D-9888). Growth waiver D-9889: `ccd/lib/pool-set.sh` +43 net code lines (limit 40), the ccd program row
   +43, after trims; the reader sits beside its pairing partner.

## Effect on a live fleet (the coordinator's ruling)

After the fleet box installs this build and its first pull writes `$REG/product-repos`, a live session whose project does not
hold its repository is placed by its repository's pool. That is what this wave changes: which pool such a session is placed
by. How the existing supervisor tick then moves a session whose pool changed is unchanged, and is in
`ccd/ccd#_auto_swap_check`, `ccd/ccd#_swap_target` and `ccd/ccd#_affinity_cur_serves`. For example:
- it may re-seed the session's home to fit the pool;
- it may swap the session off an account that fails the pool rule;
- it may return the session to a re-seeded home as an `auto-home` swap;
- where no account serves the pool, it may strand the session at a hard block.

The swap log records these moves. When that repository's own tag is unreadable or malformed, the existing rule for an
undecidable tag applies to it, as before P2 (Ruling 4 Q, call 6165): a note on a quiet tick, a strand at a hard block.

Before that first pull, and on a box with no pool sync, nothing moves.

**The flip back on an unmeasured read (accepted, calls 6165 and 6173).** It affects a session with a `.product` whose project
the membership file says does not hold its repository, for example:
- a session whose repository was removed from its project;
- a session given `--product` by the operator's own hand or by a top-level session's own `ccd ws-add --product`;
- a session minted before this build.

When the membership file cannot answer, `_product_pool_source` answers the project's source tag again, while `product-pools`
is whole, in its lease, and names the project with a source repository; otherwise the session stays placed by its
repository. The membership file cannot answer:
- in the window between the two renames of one pull when the epoch moved (`product-pools` is renamed first, so a read between
  them pairs a new epoch with the old sibling);
- after a failed sibling write. If the epoch moved, it cannot answer from that pull until a write succeeds. If the epoch did
  not move, the old file still answers, possibly outdated, until its lease lapses, and then cannot answer until a write
  succeeds;
- after `product-pools` fails to render or install while the sibling installs (when the epoch moved): the sibling then
  carries the new epoch and `product-pools` the old one, until a pull writes both.

A flip changes which pool the session is placed by, and the existing tick may then move it as above; the next measured read
changes it back. The swap cooldown (`SWAP_COOLDOWN`, 900 s) spaces swaps, not a home re-seed. `.productnote` keeps one
reason, so a flip logs again. By the ruling nothing keeps the last measured word; the reader is unchanged. A rollback is a
different mechanism, under Mixed versions below.

## Measurements

- Red before each fix, green after, through `ccrc test --` with `--maxWorkers=2`: Task 1, 8 failed before; Task 2, 8 failed
  before; Task 3, 31 failed before.
- Mutations, each red then reverted: Task 1, `textFactsOfTeam` answering the owner's fact alone (7 failed); Task 2,
  `productArgvOf` skipping membership (3 failed); Task 3, five, one per condition: an unnamed project read as a member, the
  epoch pairing dropped, a line added to `product-pools`, the sibling write skipped at an unchanged epoch, the unmeasured
  note logged on every read.
- Measured after f34f3060cf added them (the counts above predate them): reverting the epic step to `facts: [pl.fact]`, and
  separately the checkpoint step, turns its one case red (1 failed, 147 passed), and only that case.
- Added in the review fix round:
  - **A3:** a membership document of about 82.6 KB is refused. Only a large raise of the bound in `ccd/ccd-pool-sync` turned
    it red; the boundary itself is pinned by the cases added in the last fix round (below).
  - **A6:** the supervisor tick case below. Folding `unmeasured` into `not-member` in `_product_pool_source` turned it red:
    the tick then swapped the session. The case's own control half, with a membership file naming the project without the
    repository, does swap.
  - **A2:** a project whose `repositories` is `[]`, as a `productArgvOf` table row (`workspace-create-plan.test.ts`) and as a
    dispatch case journalling `product-omitted:repository-not-in-product` (`dispatch-product-argv.test.ts`). Treating an
    empty list as a member turned both red.
- Added in the last fix round (fcef1d5ebf), each mutant applied, run red, then restored:
  - **F8, the writer's bound at the boundary** (`ccd-pool-sync.test.ts`): "(P) a membership document of exactly 65535 bytes
    is written whole" and "(P) a membership document of exactly 65536 bytes leaves the file as it was (or absent)…", each
    asserting its exact rendered size as a premise. The off-by-one `> 65536` turns the 65536 case red. `>= 65535` turns the
    65535 case red.
  - **F9, the reader's bound and last line** (`ccd-product-pool.test.ts`). Both mutants left the file green before these
    cases:
    - "(bound) a well-formed membership file of 65535 bytes is read whole…" and "…of 65536 bytes fills the read:
      unmeasured". Reading with `-n 9999999` turns the 65536 case red; `-n 65537` and `-n 65535` are caught too.
    - "a malformed file (an end line that is not the last line) is unmeasured": `end` followed by an on-grammar line, a
      shape only the last-line check refuses. Replacing that check with `[[ 1 ]]` turns it red.
- The seven conditions of Ruling 4 P, each held by:
  1. `product-pools` unchanged: `ccd-pool-sync.test.ts` "pins the exact bytes of the products file…". It was committed
     before the change (f8eeca784d) and not edited after; adding a line to `product-pools` turned it red.
  2. A project the file does not name is unmeasured: `ccd-product-pool.test.ts` "(2) a file that does not name the
     project is unmeasured…". The not-member branch beside it is held by "(2) a project the file names with no repo line at
     all is not a member either" and "(2) an unreadable repository tag stays undecidable…".
  3. Another epoch is unmeasured: "(3) a file of another epoch than the products file is unmeasured". Dropping the epoch
     pairing turned it red.
  4. Convergence: `ccd-pool-sync.test.ts` "(4) with the epoch unchanged and the file absent, one pull writes it" and "(4)
     with the epoch unchanged and new repositories, one pull rewrites it". Skipping the write at an unchanged epoch turned
     them red.
  5. Unmeasured keeps the project's pool, never untagged, never refused:
     - the reader cases "an absent file…", "an unreadable file…", "a file past its lease…", "(2) a file that does not
       name the project is unmeasured…" and "(3) a file of another epoch…", each answering the source's tag;
     - the tick case "(unmeasured) a tick leaves the session on its account…" (A6);
     - D-9888's prose in the plan states the argument and its exceptions.
  6. One note per session: "(6) two reads of an unmeasured session write one note; a different reason is logged once more".
     Logging on every read turned it red.
  7. Mirrors D-9812: the grep below names no census, doctor check, purge or manual line for either file, and the reader
     has its `ccd/contexts.tsv` row. The session-id collision of a dotless name that plan Step 3 asks
     about is no different from `product-pools`'. A session's own files are `$REG/<id>.<field>`, so a session whose id is
     `product-repos` would write beside the file, never to it. ccd reserves no root file name from session ids, for
     `product-pools` or any other, so there was nothing to mirror.
- `ccd-pool-sync` renders each file from the pull's answer and installs it when its render and its install succeed (a
  staging failure, a directory at the path or a failed rename leaves that file as it was, with a WARN); nothing compares the
  epoch.
  - **Neither file is written** on a curl failure or a non-200 answer, an account document it does not recognise or cannot
    stage or install, an answer without `products`, and a products row that is not an object or has a bad id (both
    renderers refuse it).
  - **The membership file alone is left as it was** when a `repositories` value is absent or not a list of strings, or its
    rendered document is 65536 bytes or more (the bound is on the rendered document, not the HTTP body).
- A live session whose pool side moves to its repository's tag is then moved, or not, by the existing tick
  (`ccd/ccd#_auto_swap_check`, `ccd/ccd#_swap_target`, `ccd/ccd#_affinity_cur_serves`), as "Effect on a live fleet" says.
  Read from those functions, for a session that is not hard-blocked: a swap off an account that fails the pool rule is a
  leave, and is not delayed by the stagger. It takes the dispatch jitter of up to 120 s (`SWAP_JITTER`), and the idle
  gate, the cooldown, pins and holds apply. A hard-blocked session takes the rescue arm first, as it does today.
- What touches `product-pools` (condition 7), from the worktree root:
  `grep -rn "product-pools\|PRODUCT_POOLS_NAME" ccd server/src shared agent/src deploy docs/manual` names the writer, the
  reader and one comment on the epoch route, and no census, doctor check, context-map row, purge or manual line. The new
  reader got its context-map row in `ccd/contexts.tsv`. No edge row was added, because the edges file lists only
  cross-context edges.
- Growth check, armed (`GROWTH_CHECK=1`): the count passed, and the +43 on `ccd/lib/pool-set.sh` reproduced (170 to 213 net code
  lines; the program row +43; `ccd/ccd` +0; `ccd/ccd-pool-sync` +40, a file no growth list or waiver covers). The waiver's authority is the coordinator's
  call 6122. Run alone without `GROWTH_CHECK=1`, `growth-check.test.ts` was green too, including its two armed-path rows.
- Who writes a session's project (D-9888's argument): `--product` is built only by `productFlags` (`server/src/ccdargv.ts`),
  and passed with a project only by dispatch (through `productArgvOf`) and the console create (behind its 409); the overlord
  body's named create passes none, and the base-commit worker builder has no caller. In ccd, `cmd_ws_add` alone parses it
  and writes `$REG/<id>.product`; no script under `ccd/` or `deploy/` composes it. Two writers check no membership:
  - the operator's own `ccd ws-add --product`, by hand;
  - a top-level session's own `ccd ws-add --product` (only a child is refused `ws-add`).

  Neither the flag parse nor the write checks membership. Their sessions, and sessions minted before this build, keep the
  project's pool under an unmeasured read, while `product-pools` is whole, in its lease and names the project with a source
  repository (see "The flip back").

## Known limit (D-9890, call 6186)

A session row with a `.product` but no `.project` field gives `_product_pool_source` an empty repository. With a membership
file that names the project, that reads `untagged`, not unmeasured, where before this wave the row got its project's pool.
It is reached through a failed or purged `.project` write or a hand-made row: `cmd_ws_add` writes `.project` first and
does not check that write, so only a failed write there reaches it. The fix is a ccd change, and `ccd/lib/pool-set.sh` is at its growth waiver, so it is a follow-up wave.

## Mixed versions

Newer server, older ccd: the server withholds a non-member project; ccd places as P2 does. Older ccd reading newer files (a
rollback): it never reads `product-repos`, and `product-pools` is unchanged, so the files themselves change nothing. But once
the steady state above has run, the older ccd reads the project's source tag directly, so a session with a `.product` whose
project the membership file said does not hold its repository is placed by its project's pool again, under the same
qualifier as "The flip back" (while `product-pools` is whole, in its lease and names the project with a source repository).
The existing tick may then move it (an `auto-home` return included), as "Effect on a live fleet" says, and a roll-forward changes its pool once more
(accepted, calls 6165, 6173 and 6185). Other
sessions, except the D-9890 row, are placed by the older build as by the newer one. Newer ccd before its first
pull: membership unmeasured, the project's pool, one note per session. No new ccd verb or capability token.

## Slips

Three tracked edits were made outside the file tools, and in each case a task reviewer read the bytes and found them sound:
- one plan heading (`sed`);
- the handed-close test block in `server/test/plan-inbound.test.ts` (heredoc);
- the Task 3 describe blocks in `server/test/ccd-product-pool.test.ts` (heredoc).

The first Task 3 reviewer was launched on a larger model class than the routing names. It was stopped at once and relaunched
on the named class.
