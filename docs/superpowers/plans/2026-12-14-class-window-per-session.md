# A session takes its own class's context window

Status: built 2026-12-14. One pull request.

## Why

A lane's settings state one context window, `CLAUDE_CODE_MAX_CONTEXT_TOKENS`. `shared/modelenv.mjs#contextWindowFor`
chooses the smallest window among the lane's class models, because Claude Code applies the one value to every model in a
session. On a lane whose Fable and Haiku models promise 272k and whose Opus and Sonnet models promise 500k, every session
therefore ran at 272k, the Opus sessions included.

The renewal thresholds follow the window the session reports: the hard cap is the smaller of 250k and half the window,
and a resume counts as long above half of that. At 272k that is a hard cap of 136k and a long resume above 68k, where a
coordinator's fresh conversation already holds about 66k. Measured on one fleet over seven days: 10 of the 13 renewals
on such lanes were `resumed-long` hard renewals, against 7 of 37 on Anthropic lanes, so nearly every wake or swap of a
session there began a new conversation.

## What changes

- `shared/modelenv.mjs`: the per-model half of the window rule is one function, `modelWindow`, which
  `contextWindowFor` and the new `sessionWindowFor` both ask. `sessionWindowFor(registry, catalogue, windows, class)`
  is the smallest window among the models that carry a session's conversation: its own class model (`default`: the
  lane's `ANTHROPIC_MODEL`) and the subagent class's model. The quick-task model is left out; it receives short prompts.
  `classWindowsTsv` renders, for `default` and each class, the window and the settings fragment that states it.
- `deploy/models-op.mjs`: `materialise` writes `<lane>.classwindows.tsv` beside `<lane>.classes.tsv`, the check renders it
  too, and `rm` removes it.
- `ccd/lib/model-aliases.sh`: `_lane_stated_window_to` is the one reader of the window a lane's settings state
  (`_provider_move_fits` now asks it), and `_class_window_compose` merges a session's fragment into its one `--settings`
  at the spawn, only when it raises the window the lane states. With no table, no stated lane window, an unreadable
  settings file or a malformed row, it composes nothing, so a session never runs below the lane's rule.

The lane's own window is unchanged. A table is written at the lane's next materialise, which the hourly refresh runs.

## Deviations found

- **D-9708** (`class-window-per-session`): a session's window was the lane's smallest class model's window, so a lane
  whose Fable or Haiku model had the smaller window held its Opus sessions to it, and the renewal thresholds fired at
  about half the window the session's model promises. A session now takes the window of the models that carry its
  conversation, merged at the spawn only when it raises the lane's.
