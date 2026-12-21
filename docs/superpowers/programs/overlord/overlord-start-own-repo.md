# The Overlord's start refused: a profiled workspace is a linked worktree (wave 373)

Pressing Start now drew "Refused: fleetFailed" and started nothing. Every start since sandbox A2 (#2889) failed the same
way. This wave makes the start work through the one workspace-create path, keeps A2's guarantee whole, shows the refusal's
reason in the console, and records what happens to the rows the failed starts left. The coordinator folds this note into
the ledger; no plan, spec or ledger is edited here, and no deviation number was allocated or defined.

Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md` (C33, and the seam row "Start hooks and own repositories").
Plan: `docs/superpowers/plans/2026-11-14-overlord-w1/w1-sandbox.md` (Task 6) and its `w1-sandbox/notes-a2.md` (fix round 1 F5).

## Cause

The start door's create (`server/src/coord/overlordBody.ts#create`, reached from `overlordStartSteps.ts#createBody`) runs
`ccd ws-add --title Overlord --wrapper <lane> --route class=…,profile=overlord,profiledigest=…,kit=… overlord <slug>`.
`ws-add` makes every workspace a linked worktree of the project (`git worktree add`), so the workspace's `.git` is a file.
The spawn then asks the launch profile's workspace step (`_profile_workspace` in `ccd/ccd`), which required the workspace
to be its own repository: a `.git` directory, because a linked worktree's `info/exclude` is the parent repository's file,
shared by every sibling worktree, and ccd must never write it (F5). Nothing makes a profiled workspace its own repository,
so the step refused every start:

    ccd: error: overlord-<slug>: launch profile refused: the workspace is not its own repository: .git is not a directory

`ws-add` exits 1, the create answers `fleetFailed` with that line as its detail, and the console drew the word alone.

## How the A2 tests missed it

`server/test/ccd-launch-surface.test.ts` seeds the workspace as a directory it `git init`s itself and points the registry
row at it. No case ran `ws-add`, so no case had the workspace the server actually makes. F5's own case went further: it
built a linked worktree and pinned its refusal as the intended behaviour, so the suite asserted the defect.
`server/test/ccd-overlord-ws-add.test.ts` now runs the server's own argv (`CCD_ARGV.wsAddNamed` with the profiled route,
the kit included) through `cmd_ws_add` and the real spawn, over a project `project-add --empty` made. On main it is red
with the exact refusal above.

## The fix, and why this owner

| Option | What it does | Verdict |
|---|---|---|
| A. `ws-add` gives a profiled workspace its own repository (a clone) | The workspace step stays as it is | Rejected. Every lifecycle verb (archive, expire, reclaim, the sweeps, `ws-audit`) finds a workspace through `git -C <project> worktree list` and removes it with `git worktree remove`, so each would refuse a clone, for good. Clone mode is #472's open scope, off by default, and C33 sends the Overlord through the one workspace-create path, the operator's own. |
| A per-worktree exclude file (the worktree's private gitdir `info/exclude`, or `config.worktree` with `core.excludesFile`) | Keeps the exclude out of the tree | Rejected by measurement: git 2.53 reads `info/exclude` from the common directory only, and `config.worktree` needs `extensions.worktreeConfig` in the shared config, a write A2 forbids. |
| **B. The workspace step accepts a linked worktree and excludes the entries in that tree's own `.gitignore`** | `ccd` alone changes, in the step that owns the entries | **Ruled B** by the coordinator as a routine call (mail 61887), with five conditions, each met below. |

What B does, in `_profile_workspace`:

- `.git` a directory (its own repository): as before, `.git/info/exclude`.
- `.git` a regular file (a linked worktree): the entries are excluded in the tree's own top-level `.gitignore`. Its first
  line is ccd's mark (`PROFILE_GITIGNORE_HEAD`) and its second is `/.gitignore`, so it ignores itself and is never
  committed. Nothing a sibling worktree or the parent repository reads is written: F5's guarantee is kept.
- ccd writes that file only where none stands, and appends only to an untracked regular file whose first line is exactly
  the mark. Anything else refuses, before the first write, naming the file and why:
  - `the workspace's .gitignore is not ccd's: it is a link`;
  - `… it is not a regular file`;
  - `… its first line is not ccd's mark` (a project's file, an empty one, the mark on a later line or with a trailing space);
  - `… it is tracked` (git tracks it, even one that reads as ccd's, or one deleted from the tree);
  - `the workspace's .gitignore could not be checked: it cannot be read`;
  - `the workspace's .gitignore could not be checked: git could not read the work tree`.
- The one git read in the check (is the `.gitignore` tracked) runs under `_ws_reclaim_contained`, ccd's owner for contained git
  calls: no hook, no `core.fsmonitor` and no inherited `GIT_DIR` of the tree's repository. Measured: the bare call ran a
  configured fsmonitor. Before this wave the check ran no git command at all.
- The spawn creates the `.gitignore` with noclobber, so a link planted after the checks is never followed and ccd's own file is
  never truncated. The file must then be a regular file before any append, and a lost self-ignore line is restored.
- Any other `.git` (a link, or none) refuses: `the workspace is not a git work tree: .git is neither a directory nor a
  regular file`.

The file is claimed by run 5902. Its holder agreed to each hunk as an exact packet against main before it was committed
(r2, mail 61918; r3, after the review below), and the committed `ccd/ccd` is byte for byte the packet it read. The holder's
hunks are in the launchd helpers, far from this one.

A review of the change against A2's guarantees (one Opus reviewer) found no blocker. It found two items to fix, both in r3:
the git read was not contained, and the spawn's writes followed a link planted after the checks. A third, the lost
self-ignore line, is also in r3. Of its notes, the unreadable file's own reason and the path cut's brackets are taken, and
the checkout that replaces the file is under Known limits.

## The refusal's reason in the console

- `detailOf` (`server/src/coord/overlordBody.ts`) took ccd's first stderr line, so a warning printed first (a missing deny
  file, a failed fetch) became the whole detail. It now takes the first line that is not one of ccd's warnings
  (`ccd: warn:` or `warn:`), and the first line when every line is one.
- `detailOf` masks token-shaped strings with `redactCommand` (`server/src/coord/redact.ts`), the one egress redactor, on
  both arms. The detail is answered to the console and written to the server log.
- The console (`pwa/src/lib/refusalWords.ts`, L1) gives `fleetFailed` a sentence in the place's table: "The fleet box
  refused to start The Overlord's session, so it is not running." The reason is drawn beside it in brackets. Start,
  Rebind and Restart answer this word, and each means the session did not start. The reason (`fleetDetailText`) is its first
  line, every absolute path cut to its last segment (`…/CLAUDE.md`), at most 300 code points.

## The leftover rows

Each failed start left one row: the session's registry row, its branch `ws/<slug>`, and a linked worktree holding only its
`.git` file. The fleet box holds three such rows. The create's `fail()` drained what each attempt owed (the keep-awake
markers off, the route's set and profile cleared, the stop), so each is stopped, with no pane, no unit and no profile.

- **Nothing reuses them, and a start does not need them gone.** Every attempt mints a fresh slug (`shortId()`), so a retry
  never meets a leftover. With the fix deployed, a retry starts while they stand.
- **What drains them.** The stale-archive arm (`server/src/coord/staleArchive.ts`, verdict
  `archivedExpiry.ts#staleArchiveVerdict`) archives a stopped, never-claimed workspace that has had no pane for 14 days
  (`STALE_ARCHIVE_AFTER_MS`, measured from the stop). It has no exemption for a named row. Expiry removes an archived
  workspace 7 days later through `ws-expire`, which works on a linked worktree. Both arms are live on the fleet box. So each
  leftover goes about 21 days after its stop, and nothing removes one sooner. No new reaper was added, and none was removed
  by hand.
- **How many more can appear.** The auto-start lane (`overlordStartPass.ts`, its decider `overlordAutoStart.ts`) waits 5,
  then 30 minutes after a failed start and stops after three on one digest (`third`), or three in its window (`ceiling`).
  So it adds at most three rows per spell. Each Start now or Try again that fails adds one more.

## Before and after

| | Before | After |
|---|---|---|
| The create | `ws-add` exits 1: "the workspace is not its own repository" | `ws-add` makes the linked worktree; the links and the `.gitignore` are written; the pane starts |
| The workspace | — | `git status`, `status -uall` and an `add -A` dry run are empty; the project's common exclude holds none of the entries |
| A respawn (renewal, resume) | — | finds its own `.gitignore` and links, and makes nothing new |
| Removal | — | `git worktree remove` (no `--force`) takes the tree and leaves the link targets; the reaper's ignored scan finds nothing sensitive |
| The console on a refusal | "Refused: fleetFailed" | "The fleet box refused to start The Overlord's session, so it is not running. (ws-add exited 1: ccd: error: overlord-<slug>: launch profile refused: …)" |

## Tests

| File | What it pins |
|---|---|
| `server/test/ccd-overlord-ws-add.test.ts` (new) | The server's argv through the real `ws-add`: it starts; the tree reads clean; a sibling starts clean; the move check passes and a respawn makes nothing new; the tree is removable and nothing in it reads sensitive; a project that tracks a `.gitignore` is refused, and the body adapter carries ccd's reason, past the warning ccd prints first, into the detail. |
| `server/test/ccd-launch-surface.test.ts` | F5's case flipped: a linked worktree is accepted with its own `.gitignore`, the parent's exclude untouched, a sibling unaffected; ccd's file kept and added to, a lost self-ignore line restored, and a rerun idempotent; the move check writes nothing; nine refusals of a `.gitignore` that is not ccd's and one it cannot read, each naming why, with nothing written; a `.git` link to a directory or to a gitfile, and a tree git cannot read, refused; a configured `core.fsmonitor` never runs; a link planted after the checks (dangling, or to the parent's exclude file) is never written through. An own repository still writes `.git/info/exclude` and no `.gitignore`. |
| `server/test/overlord-body.test.ts` | The detail skips ccd's warnings; a token in ccd's words is masked on both arms. |
| `pwa/test/overlord-refusal-words.test.ts` | `fleetFailed` draws its sentence and the reason for Start, Rebind and Restart; no reason, or one this console cannot read, draws the sentence alone; one line, paths cut, a runaway line bounded; a one-segment name and a URL are left as they are. |

Every new or changed case is red on main (the `ws-add` suite with the exact refusal). Mutants, one text change each, run in
a scratch checkout and restored: ten of `ccd`'s new checks (any `.gitignore` accepted, no tracked check, no link check,
no self-ignore line, a `.git` link to a gitfile accepted, a prefix match on the mark, no regular-file check, a git failure
passing, the warning not skipped, the common exclude written), five of the review's fixes (no noclobber, no regular-file
test before the appends, the git read uncontained, no unreadable arm, no self-ignore repair), two of the masking (each arm
unmasked) and four of the console words (no path cut, no reason drawn, no cap, every line drawn). All twenty-one are killed.
Two race cases first passed against the code they were meant to fail (the link was planted before the `find`, which refuses
any link); they now plant it after the `find` returns, and are red against the earlier hunk. The skill's mutation runner
mutates Python modules only, so these were run by hand.

## Departures (by slug)

- **`profiled-linked-worktree-gitignore`** (D-9660): F5 ruled `overlord-workdir-is-its-own-repository` (`notes-a2.md`).
  That rule
  is replaced: a linked worktree is accepted, its entries excluded in its own self-ignoring `.gitignore`, F5's reason (the
  shared exclude file) kept. Ruled B (mail 61887).
- **`fleet-detail-mask-on-the-server`** (D-9661): the brief placed the redaction in the console's words module.
  The credential
  shapes have one reader, and a guard refuses another (`single-definition/late-census.test.ts`), so the mask runs on the
  server, in `detailOf`, through the existing redactor. The console's words keep the sentence, the one line, the path cut
  and the bound.
- **`body-detail-skips-warnings`**: `detailOf` now skips ccd's warning lines for every body call, not only the create.
- **`tree-edit-by-script`**: one edit of `server/test/ccd-launch-surface.test.ts` (the refusal table) was made by a short
  script, not the file tools. The result was then read and corrected with the file tools.

## Known limits

- A profiled workspace on a project that tracks a top-level `.gitignore` is refused, naming why. The `overlord` project,
  made by `project-add --empty`, tracks none.
- The `.gitignore` stands in the tree, ignored. If the Overlord force-adds and commits it, a later spawn refuses it as
  tracked, with that reason in the console. Git also treats an ignored file as expendable: a checkout or merge on the
  workspace branch of a commit that tracks a top-level `.gitignore` replaces ccd's file without a word, and the next
  renewal or resume is refused as tracked.
- A link swapped in for ccd's own `.gitignore` between the spawn's last test and its appends is still followed: bash cannot
  close that window. The own-repository arm's `.git/info/exclude` has the same one. Only another process of the same user
  could do it: the Overlord's launch profile gives it no command or editing tool (spec R12).
- The check runs one `git ls-files` for a linked worktree on every move that asks it.
- The fix is in `ccd`, so it reaches the fleet box with an update. Until then a start stays refused, and once the server
  carries the words, the console says why.
- `shellcheck-ratchet.test.ts` could not be measured here: the test slice ends its run (exit 143). The suite runs two files
  at once, and shellcheck on the `ccd` program alone peaks near 7 GB. The changed function alone shows the same one finding before and after
  (SC2034 on `PROFILE_DIGEST_WHY`, which is an artifact of cutting the function out of the program). The pull request's
  checks are the measure.
