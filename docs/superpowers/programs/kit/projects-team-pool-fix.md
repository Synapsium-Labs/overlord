# Kit wave 28: projects checks (the public-text check's team keys, a session's project placement)

Run 6220, epic `projects-checks`, ticket `projects-team-pool-fix`. Plan:
`docs/superpowers/plans/2026-12-17-projects-team-pool-fix.md`. Deviations D-9886, D-9887, D-9888, D-9889 (the issued block's
last two numbers are unused).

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
hold its repository is placed by its repository's pool. Three outcomes follow on a supervisor tick:

- **Swap.** When its account does not serve that pool, the next supervisor tick moves it by the normal gated auto-pool swap
  (cooldowns, pins, holds, the idle gate and the stagger apply). The swap log shows each such move.
- **Strand.** When that repository's own tag is unreadable or malformed, the session strands at a hard block when it hits a
  limit (`_swap_target` rc 4, `_strand_mark`). This is the existing rule for an undecidable tag, applied to that repository,
  as before P2 (Ruling 4 Q, call 6165). On a quiet tick an undecidable tag only logs a note.
- **Nothing.** Same pool or untagged: nothing moves.

Before that first pull, and on a box with no pool sync, nothing moves.

**The flip back on an unmeasured read (accepted, call 6165).** It affects a session placed by its repository whose project
does not hold that repository:
- a session whose repository was removed from its project;
- a session given `--product` by hand;
- a session minted before this build.

Any read in which the membership file cannot answer returns such a session to its project's pool, for as long as the file
cannot answer. That happens:
- in the window between the two renames of one pull when the epoch moved (`product-pools` is renamed first, so a read between
  them pairs a new epoch with the old sibling);
- after a failed sibling write, until the write succeeds or the old file's lease lapses;
- after a rollback.

On each such change the tick re-homes the session, and may swap it by the gated auto-pool swap. The next measured read moves
it back the same way. `SWAP_COOLDOWN` (900 s) bounds each move. `.productnote` keeps one reason, so each flip logs again.
Nothing keeps the last measured word, by the ruling: the reader is unchanged.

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
  - **A3:** the byte bound case below. Raising the 65536 bound in `ccd/ccd-pool-sync` turned it red.
  - **A6:** the supervisor tick case below. Folding `unmeasured` into `not-member` in `_product_pool_source` turned it red:
    the tick then swapped the session. The case's own control half, with a membership file naming the project without the
    repository, does swap.
  - **A2:** a project whose `repositories` is `[]`, as a `productArgvOf` table row (`workspace-create-plan.test.ts`) and as a
    dispatch case journalling `product-omitted:repository-not-in-product` (`dispatch-product-argv.test.ts`). Treating an
    empty list as a member turned both red.
- The seven conditions of Ruling 4 P, each held by:
  1. `product-pools` unchanged: `ccd-pool-sync.test.ts` "pins the exact bytes of the products file…". It was committed
     before the change (f8eeca784d) and not edited after; adding a line to `product-pools` turned it red.
  2. A project the file does not name is unmeasured: `ccd-product-pool.test.ts` "(2) a file that does not name the
     project is unmeasured…", "(2) a project the file names with no repo line at all is not a member either", and "(2) an
     unreadable repository tag stays undecidable…".
  3. Another epoch is unmeasured: "(3) a file of another epoch than the products file is unmeasured". Dropping the epoch
     pairing turned it red.
  4. Convergence: `ccd-pool-sync.test.ts` "(4) with the epoch unchanged and the file absent, one pull writes it" and "(4)
     with the epoch unchanged and new repositories, one pull rewrites it". Skipping the write at an unchanged epoch turned
     them red.
  5. Unmeasured keeps the project's pool, never untagged, never refused:
     - the reader cases "an absent file…", "an unreadable file…", "a file past its lease…" and the (2)/(3) cases above,
       each answering the source's tag;
     - the tick case "(unmeasured) a tick leaves the session on its account…" (A6);
     - D-9888's prose in the plan states the argument and its exceptions.
  6. One note per session: "(6) two reads of an unmeasured session write one note; a different reason is logged once more".
     Logging on every read turned it red.
  7. Mirrors D-9812: the grep below names no census, doctor check, purge or manual line for either file, and the reader
     has its `ccd/contexts.tsv` row.
- `ccd-pool-sync` rewrites both files on every accepted answer; nothing compares the epoch. These cases leave a file as it was:
  - an answer whose account document is not recognised writes neither file;
  - an unrenderable products row leaves that file as it was;
  - a repositories value that is absent or not a list of strings leaves the membership file as it was;
  - a rendered document over 65535 bytes leaves that file as it was.
- One supervisor tick, a live session whose pool side moves to its repository's tag (read from `_auto_swap_check`,
  `_pool_ok` and `_swap_target`):
  - same pool or untagged: nothing;
  - a pool its account does not serve: the gated auto-pool swap;
  - an unreadable or malformed tag: a note only, on a quiet tick. At a limit, the hard-blocked path strands it (`_swap_target`
    rc 4, `_strand_mark`; see "Effect on a live fleet").
- What touches `product-pools` (condition 7), from the worktree root:
  `grep -rn "product-pools\|PRODUCT_POOLS_NAME" ccd server/src shared agent/src deploy docs/manual` names the writer, the
  reader and one comment on the epoch route, and no census, doctor check, context-map row, purge or manual line. The new
  reader got its context-map row in `ccd/contexts.tsv`. No edge row was added, because the edges file lists only
  cross-context edges.
- Growth check, armed (`GROWTH_CHECK=1`): the count passed, and the +43 on `ccd/lib/pool-set.sh` reproduced (170 to 213 net code
  lines; the program row +43; `ccd/ccd` +0; `ccd/ccd-pool-sync` +40, at its limit). The waiver's authority is the coordinator's
  call 6122. Run alone without `GROWTH_CHECK=1`, `growth-check.test.ts` was green too, including its two armed-path rows.
- Who writes a session's project (D-9888's argument): `--product` is built only by `productFlags` (`server/src/ccdargv.ts`),
  and passed with a project only by dispatch (through `productArgvOf`) and the console create (behind its 409); the overlord
  body's named create passes none, and the base-commit worker builder has no caller. In ccd, `cmd_ws_add` alone parses it
  and writes `$REG/<id>.product`; no script under `ccd/` or `deploy/` composes it. Two writers check no membership:
  - the operator's own `ccd ws-add --product`, by hand;
  - a top-level session's own `ccd ws-add --product` (only a child is refused `ws-add`).

  Neither the flag parse nor the write checks membership. Their sessions, and sessions minted before this build, keep the
  project's pool under an unmeasured read.

## Mixed versions

Newer server, older ccd: the server withholds a non-member project; ccd places as P2 does. Older ccd reading newer files (a
rollback): it never reads `product-repos`, and `product-pools` is unchanged, so the files themselves change nothing. But once
the steady state above has run, the older ccd reads the project's source tag again for every session the newer build placed
by its repository. The next tick moves each of them back to its project's pool by the gated auto-pool swap, and a
roll-forward moves them once more (accepted, call 6165). Newer ccd before its first
pull: membership unmeasured, the project's pool, one note per session. No new ccd verb or capability token.

## Slips

Three tracked edits were made outside the file tools, and in each case a task reviewer read the bytes and found them sound:
- one plan heading (`sed`);
- the handed-close test block in `server/test/plan-inbound.test.ts` (heredoc);
- the Task 3 describe blocks in `server/test/ccd-product-pool.test.ts` (heredoc).

The first Task 3 reviewer was launched on a larger model class than the routing names. It was stopped at once and relaunched
on the named class.
