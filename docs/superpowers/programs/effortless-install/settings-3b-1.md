# `settings-3b` (plan wave S6): the box op, the box keys and the command line

Programme effortless-install, wave 23, run 6456, merged as #5615. Plan:
`docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`, section S6, Tasks 1 to 4, and its "Open for
this wave" point (review 5989's F8, D-9690). Its tests came first in #5598 and #5606. This note keeps what the programme
ledger should learn from the wave; the worker's full account, with the tests table, is in the PR.

## What landed

- **The op** (Task 1). Its words are in their own file, `shared/settings-write.ts` (D-9991), on the
  `shared/account-argv.ts` shape. It takes no free argv: `show` is `ccrc settings --json`, and `set` is
  `ccrc settings set <KEY> <VALUE>|--unset --expect <old> --from console`, with bounded keys, values and expects. The
  agent's spawn port (`agent/src/settingsOp.ts`) is `modelsop.ts`'s, with a one-slot gate of its own, and
  `settings-write` is a ready op.
- **The fresh read** (Task 2). Export, Check and Apply each read every box fresh, and the read keeps every failure word.
  Apply reads before the coordination serialiser, re-plans inside it and writes outside it, so no box round trip runs
  inside the hold. The box writer's `check` reads the newest fresh read, not a new one (D-9993). The five-minute
  `box-settings.json` stays for the Box settings card alone.
- **The box writer** (Task 3). One writer per writable box key, derived from `SETTINGS_CATALOGUE`; the test box's keys
  are not among them. A box whose agent predates the op answers `place` (its own terminal), and a key the box calls
  `refused` answers the hand-repair refusal (call 6658). The planner reads a box key's writer first (D-9990).
- **The command line** (Task 4). `ccrc settings export` prints the console's document through a new `ccrc-api` row.
  `ccrc settings apply <file> --box-only [--box <key>]` writes this box's own keys from an export. Its function,
  `_settings_box_apply`, holds no guard, because S9's install step calls it with no terminal; the operator-only guard
  is in the verb. It decides on the placed tree's built shared modules, so there is no second checker, and it writes
  the rest of the file to `~/.ccrc/settings-console.json` for the console. A failed line never undoes an earlier one.
  `ccd/ccrc` grows by 65 lines under a waiver (D-9992).

## Two choices the plan left open

- The console file leaves out `write: 'never'` entries (a box's role, address and ports), which every export would
  otherwise list as changes.
- A concrete value over a derived one with the same text is written, which pins it, as the console planner does.

## The review's three security points

Each was fixed with a test watched going red with the fix removed.

- **Compare-and-set.** A line planned from a derived `auto` could take a newer read's `--expect`. The box writer now
  answers `moved` and sends nothing when that read shows the key set.
- **Step-up.** Every box key was `ordinary`, so none asked a step-up. A one-row table, `BOX_PROTECTION_ORDER`, now
  orders `CCRC_ADMIN_MERGE` `off` then `auto`, so turning the admin-merge door on, or back to `auto`, is a widening line:
  Check marks it and Apply asks the step-up.
- **Raw terminal text.** The box-only apply turns control and bidirectional characters into spaces, names entries and
  roles only in their own shapes, and never names a secret by a path through its name.

## Censuses

The client census changed first in a rules-only PR, #5613, so the implementation PR took its 132-row arm. The `~/.ccrc`
census gained a `settings-console.json` row.

## Still owed

The root `CLAUDE.md` sentence on `ccrc settings export` and `agent/CLAUDE.md`'s paragraph for the op land in their own
docs PR, after #5615.

## Deviations

D-9990 to D-9993, defined in the plan's "Deviations found".
