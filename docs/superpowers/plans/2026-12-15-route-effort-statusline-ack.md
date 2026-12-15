# A live effort route confirms by the status line, and a helper with no effort inherits the session's

## Goal

Make a live effort change to a running Claude Code session confirm by what the pane measurably shows, not by one
sentence Claude Code no longer prints. Also stop showing a helper whose meta names no effort as if its effort were
unknown.

## What was measured (one fleet, the last 48 h, read only)

- `ccd route --session <id> --set effort=<level>` types `/effort`, the slider keys and `s`, then
  `_route_effort_ack_wait` waited for `Set effort level to <level> (this session only)`. Claude Code 2.1.347 no longer
  prints that line. Its string table has other wordings ("is session-only (nothing saved)", "overrides effort this
  session"), but no pane capture of them exists, so their exact text is not known.
- The result: 13 live effort changes and 0 confirmed. swap.log had 67 `apply-gave-up` lines and 19 `route-escape`
  lines. The keys did land: one session's status line read `xhigh` while its `routeapplied` record still said
  `effort=high`. An effort set at spawn (`--effort` on the spawn line) works.
- A Workflow's agents write a `meta.json` with no `effort` key. The helper view showed their effort as missing, and
  coordinators read that as "low". A Claude Code subagent runs at the session's effort.

## The change

1. **The status line is a witness of its own** (`ccd/ccd`). `_pane_effort_word` reads the effort word from the status
   line row's `🤖 … · <effort>` segment, and only while the prompt box is up.
   - `_route_type_effort` reads the row before it types anything. If the row already shows the level, it answers rc 4:
     nothing is typed, nothing is Escaped and no attempt is counted. `_route_apply_now` then records the effort with
     `effortseen=1` beside it and logs `route-effort-seen <id>: effort=<level> already on the status line …`.
   - After typing, `_route_effort_ack_wait` confirms when the row shows the level and either the row changed during
     this act (the word read before typing was a different level) or the old acknowledgement line is there. The new
     wording is not an acceptor, because nothing in the fixtures grounds it. Every confirmed apply logs one
     `route-effort-confirmed <id>: effort=<level> by status-line <before> -> <shown>` or `… by ack line`.
   - `ultracode` is never read off the row, because the row shows it as `xhigh`. A pass that typed a `/model` also
     skips the row: the model acknowledgement does not wait for the row, so it may still show the old model's default
     level. A pane with no row on screen before typing leaves only the acknowledgement line as a witness.
2. **A level that was only seen goes with the class.** A level the row showed without ccd typing it may be the model's
   default, and a default changes with the model (review finding 6 of the class read-back). So a class change drops
   `effort=` along with `effortseen=` (`_route_applied_unpick_to`), and the next pass measures the effort again. An
   `effort` write drops `effortseen=`.
3. **`apply-gave-up` says what the status line says.** `_route_gaveup_seen` adds `; the status line already shows
   <level> (<age>s ago)` when the usage sidecar holds a reading of this process (its `uuid` matches the registry's) at
   the wanted level. A session that has given up is still never captured: the sidecar is the status line's file, read
   without tmux.
4. **A helper with no `effort` key inherits the session's effort** (`server/src/workflows/model.ts#parseHelperMeta`).
   The meta and the row carry an additive `effortInherited: true` (`shared/workflows.ts`). The PWA's words
   (`helperEffortWord`) show `inherits <level>` when the fleet row has the session's effort, and `inherits the
   session's effort` when it does not. A key that is present but unreadable stays a bare null.

## Tests

- `server/test/ccd-route-apply.test.ts`, describe "an effort route confirmed by the status line (D-9781)", ten cases
  run on a FIXTURE HOME through the recording tmux stub:
  - the row moves to the level: confirmed, with no Escape and one `route-effort-confirmed` line;
  - the old wording still confirms;
  - the row is already at the level: nothing typed and nothing journalled, recorded with `effortseen=1`, the tries
    cleared;
  - a row read while the prompt box is not up is not a reading;
  - the row shows another level after the keys: Escape, `apply-unconfirmed` and a counted attempt, as before;
  - no row before typing: the row alone confirms nothing;
  - `ultracode` over an `xhigh` row is typed, and an unmoved row with no acknowledgement confirms nothing;
  - a `/model` typed this pass turns the row reading off for the effort;
  - a class change drops a seen effort and keeps a typed one;
  - `apply-gave-up` names the sidecar's level for this process only.
  Three existing cases started their pane at `xhigh` while asking for `xhigh` (or at the applied level). They now start
  at another level, because a row already at the level is no longer typed into.
- Each ccd guard was removed in turn, and the suite went red each time: the status-line acceptor, the read before
  typing, the `ultracode` exclusion, the empty-`before` guard, the `moved` guard, the class-change drop, the `effort`
  write's drop, the prompt-box gate, the give-up suffix and its `uuid` check, and the confirmation line.
- `server/test/helpers-frame.test.ts`, `helpers-decision.test.ts` and `helpers-read.test.ts` cover the inherit mark from
  the parse, through the reader, to the row. `pwa/test/helpers-words.test.ts` covers the three words. Each goes red
  with its line removed.

## Deviations found

- **D-9781** (`route-effort-statusline-ack`): a live effort route is confirmed by the status line, not only by Claude
  Code's acknowledgement line. That line's wording changed in 2.1.347, and every live effort change since went
  unconfirmed, was Escaped, retried three times and then reported `apply-gave-up` every 30 minutes, although its keys
  had landed. Also, a helper meta with no `effort` key is shown as inheriting the session's effort, not as unknown.
  Residuals:
  - A session that already gave up stays given up until its counter clears (a new `cmd_route` write or a spawn). Its
    give-up line now names the status line's level.
  - A class and an effort applied in one pass still depend on the acknowledgement line for the effort. On the new
    build that pass ends unconfirmed, and the retry after the backoff reads the settled row.
  - The new build's wordings are not acceptors until a pane capture grounds them.
