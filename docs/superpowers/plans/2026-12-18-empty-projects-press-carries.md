# Empty projects: the press carries (desktop polish wave 271) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each pointer's press is tracked on its own, and a click lands only its own pointer's press, so a second finger, a mouse beside a finger, or a keyboard click never moves or ends another press (review 4409 E1, E2), and the section note says only what is true (E3).

**Architecture:** The press decisions leave the hook in `FleetCards.tsx` (L4) for a pure model, `pwa/src/fleet/cardHand.ts` (L1, context C1 by the `fleet/**` row): a state, a step function over the hand's events, the cards it holds, and the two attribution rules (which press a click lands, which presses a context menu ends). `useCardHand` keeps the listeners and the timers and asks the model. Nothing else changes: `noSessionsCard`, the holds, the section's members and closed default, the card markup, no server field.

**Tech Stack:** React 19, TypeScript, vitest with jsdom, playwright-core over a real Chrome (`browser/`).

**Spec:** the section's task note `docs/superpowers/programs/desktop-polish/empty-projects-section.md` (sections 1 and 5), and the wave brief (run 6331). Measured on `origin/HEAD` `830a7586a2`; the `measured` mail of this run carries the figures.

## Measured on main (summary)

Chrome for Testing 153 sends a touch tap as `pointerdown(pid N, touch)`, `pointerup`, `focusin`, `click` (a `PointerEvent`, `pointerId` N, `detail` 1); a second finger as `pointerdown(pid M, isPrimary false)`, and with two fingers down no click for either; a keyboard Enter on a button as `keydown`, `click` (`pointerId` -1, `pointerType` '', `detail` 0), `keyup`. jsdom's `fireEvent.click` is a `MouseEvent` with no `pointerId` and `detail` 0.

| Item | Class | What a person meets on main |
|---|---|---|
| E1 overwrite | defect | finger 1 on a card of the open section, finger 2 on another card: a session starting in the first card moves it into the list under finger 1 |
| E1 end by release | defect | finger 1 lifts: after the 500 ms tap wait the other finger's press ends, and its card moves under it |
| E1 end by another pointer's click | defect | a mouse click while a finger is held ends the finger's press; its card moves, and the finger's tap lands on the section's toggle and folds the section |
| E2 | defect | a keyboard click while a finger is held lands the finger's press: the hand leaves the focused card, which moves into the list, and focus drops to the page |
| E3 | wording | "Nothing moves under the pointer… While a press is down the hand does not change" is false for E1 and E2, and a card above the pressed one still moves between the list and the section during a press (measured: the release then opens nothing) |

## Global Constraints

- Keep what waves 206 and 208 settled: the section's members and closed default, the hold rules (`noSessionsCard`), the card markup `older-server-render` compares byte for byte, no new server field.
- No new rows, no new words at rest, no new spoken words.
- `pwa/src/fleet/cardHand.ts` imports nothing at runtime (types only); it decides, it does no I/O and holds no timer.
- Fixtures: made-up values only (`lane-a`, `project-a` and so on).
- Tests and typechecks only through `~/.local/bin/ccrc test -- <command>` from inside `pwa/`, vitest with `--maxWorkers=2`, in the foreground.
- Every subagent brief carries, word for word: "Remove only literal paths you have written out, never a path held in a variable or built by a command, a glob after a `cd`, or a path inside `bash -c`. Leave temporary directories to the reaper, or name them in full." and "The approval surface's deny matches names in plain prose, not only commands, so a note, a heredoc or a mail never names the approval files (the verifier script, the signing keys, the approval client verb or the approvals route): describe them in words."
- Commits on `ws/polish-empty-press-271`; one push when the build is complete. This PR edits no existing file under `docs/superpowers/programs/` (call 6349): the section note's new words travel in the task note, and no commit carries a `Ledger-Edit:` trailer.

## Review Focus

1. A pointer whose `pointerup` never arrives (capture lost, a pen leaving range): its card must not stay held for ever. The window's blur ends every press, and a new press of the same pointer id replaces the old one. Task 1 pins the replacement.
2. An engine whose `click` carries no `pointerId` (jsdom, older WebKit): a pointer's click (`detail` above 0) still lands the newest press, and a keyboard's (`detail` 0) lands none. Task 1 pins both; Task 2's existing cases ride this branch.
3. A context menu from the keyboard (`pointerId` -1) while a finger is down: it ends no press; one with no pointer id ends every press, as today. Task 1 pins both.
4. Focus moving while two presses are down: each press records it, and whichever tap lands applies it. Task 1 pins it.
5. A mouse tap while a finger is held (a touch screen laptop): the mouse's tap lands, and the finger's card stays held until the finger's own press ends. Task 2 pins it in jsdom and in Chrome.

---

### Task 1: the hand's model (`cardHand.ts`)

**Files:**
- Create: `pwa/src/fleet/cardHand.ts`
- Test: `pwa/test/cardHand.test.ts`

**Interfaces:**
- Consumes: nothing. `handCards` may return an empty set; `useCardHand` (Task 2) maps an empty set to `rollup.ts`'s `NO_HAND`, so the model keeps no runtime import.
- Produces:
  - `export type HandSaid = string | null | undefined;` (a card, no card, or keep the hand)
  - `export interface HandPress { readonly card: string | null; readonly next: HandSaid; readonly focus: HandSaid }`
  - `export interface HandState { readonly hand: string | null; readonly presses: ReadonlyMap<number, HandPress> }` (insertion order is the press order)
  - `export const HAND_AT_REST: HandState` (`hand` null, no presses)
  - `export type HandEvent = { kind: 'read'; said: HandSaid } | { kind: 'press'; pointerId: number; card: string | null; said: HandSaid } | { kind: 'landed'; pointerId: number } | { kind: 'unclicked'; pointerId: number } | { kind: 'unclicked-all' }`
  - `export function handStep(s: HandState, e: HandEvent): HandState` (never mutates `s`)
  - `export function handCards(s: HandState): ReadonlySet<string>` (the hand and every press's card, nulls left out)
  - `export function clickedPress(s: HandState, click: { readonly pointerId: number | undefined; readonly detail: number }): number | null`
  - `export function menuPresses(s: HandState, pointerId: number | undefined): readonly number[]`

The rules, which the tests below pin:
- `read`: `said` undefined changes nothing; with no press down the hand takes `said`; with presses down each press's `next` and `focus` take `said` and the hand stays.
- `press`: the entry for `pointerId` is removed, then set last (`next` = `said`, `focus` undefined), so a re-press of one pointer is the newest.
- `landed` / `unclicked`: an absent id changes nothing; otherwise the entry goes and the hand takes its `next` (landed) or its `focus` (unclicked) unless that is undefined.
- `unclicked-all`: `unclicked` for each press in press order.
- `clickedPress`: a number lands that press if it is down, else none (a keyboard's -1, another pointer's id); `undefined` lands the newest press when `detail > 0`, else none.
- `menuPresses`: a number gives that press if it is down, else none; `undefined` gives every press.

- [ ] **Step 1: Write the failing tests** in `pwa/test/cardHand.test.ts`, one `it` per row, each building state with `handStep` from `HAND_AT_REST`:
  - "a read with no press down moves the hand" (`read 'project-a'` → `hand` 'project-a'; `read undefined` after it → unchanged).
  - "a read while presses are down moves no hand and is recorded on every press" (presses 2 and 3, `read 'project-z'` → `hand` unchanged; both entries `next` and `focus` 'project-z').
  - "two presses are two entries, and each card is held" (press 2 on 'project-z', press 3 on 'project-a' → `handCards` is {'project-z','project-a'} plus the hand).
  - "one pointer's tap lands its own press only" (presses 2 'project-z' and 3 'project-a', `landed 3` → `hand` 'project-a', press 2 still down, `handCards` holds 'project-z').
  - "one pointer's release with no click ends its own press only" (`unclicked 2` → press 3 still down, its card still held).
  - "a click lands its own pointer's press; a keyboard click lands none" (`clickedPress` with `{pointerId: 3, detail: 1}` → 3; `{pointerId: -1, detail: 0}` → null; `{pointerId: 9, detail: 1}` → null).
  - "a click with no pointer id lands the newest press when it is a pointer's, none when it is a keyboard's" (`{undefined, 1}` → newest; `{undefined, 0}` → null; no press → null).
  - "a re-press of one pointer replaces its entry and is the newest" (press 2, press 3, press 2 again → one entry for 2, order [3, 2]).
  - "a context menu ends its own pointer's press, every press when it names none, none for the keyboard" (`menuPresses` 2 → [2]; undefined → [2,3]; -1 → []).
  - "the window's blur ends every press, each with what focus said" (`unclicked-all` → no presses, `hand` the last defined `focus`).
  - "the state given is never changed" (a frozen copy compared after each step).
- [ ] **Step 2: Run them to see them fail.** `cd pwa && ~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/cardHand.test.ts` → fails: the module does not exist. Record the count for the task note.
- [ ] **Step 3: Implement `cardHand.ts`** to the interfaces and rules above, with a header comment naming review 4409 E1 and E2 and wave 271.
- [ ] **Step 4: Run them to see them pass,** then `~/.local/bin/ccrc test -- npx tsc --noEmit -p .` from `pwa/` → no errors.
- [ ] **Step 5: Commit** `feat(fleet): the card hand's press model, one press per pointer (desktop polish wave 271)`.

### Task 2: `useCardHand` on the model, red first in jsdom and in Chrome

**Files:**
- Modify: `pwa/src/fleet/FleetCards.tsx` (`useCardHand` and its doc comment only)
- Test: `pwa/test/fleet-empty-projects.test.tsx`, `pwa/browser/fleet-empty-projects.browser.test.ts`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces: `useCardHand(list)` keeps its signature and returns `NO_HAND` when nothing is held, and the same set object while its members are unchanged.

- [ ] **Step 1: Write the failing jsdom cases** in the `describe('the selected row (D-6090) and the view-hold key')` block, through `FleetCards` alone over `[A busy in project-a, ARCHIVED]` with the section open, presses sent as Chrome sends them (`fireEvent.pointerDown(el, { pointerType: 'touch', pointerId, isPrimary })`, a click as `new PointerEvent('click', { bubbles: true, cancelable: true, pointerId, pointerType, detail })`):
  - "E1: a second finger down on another card does not take the first finger's press: a session starting under the first moves nothing" → `sectionNames()` stays ['project-z'] and the head stays connected.
  - "E1: one finger's release does not end the other's press" (finger 2 on project-a, finger 3 on project-z's head, finger 2 up, wait 600 ms, session starts in project-z) → stays in the section.
  - "E1: a mouse tap on another card while a finger is held lands the mouse's tap only" (finger 2 on project-z's head, mouse pointerdown/pointerup/click pid 1 on project-a's head, settle, session starts in project-z) → project-z stays in the section; then the finger's pointerup and click (pid 2, detail 1) on the same head → after settle the hand is on project-z and it stays.
  - "E2: a keyboard click while a finger is held lands no press: the focused card keeps the hand" (project-z's head focused, finger on project-a's head, keyboard click pid -1 detail 0 on the focused head, settle, session starts in project-z) → project-z in the section, `document.activeElement` is the head.
- [ ] **Step 2: Write the failing Chrome cases** in `fleet-empty-projects.browser.test.ts`, per skin at 1440 with `touch: true` passed to `openApp` for these cases only, touch through a DevTools session (`ctx.newCDPSession(page)`, `Input.dispatchTouchEvent`; two points on `touchStart`; `touchEnd` with no points ends them):
  - "at 1440: a second finger does not take the first finger's press: nothing moves under it" (finger 1 on project-e's head in the open section, finger 2 on a listed card's head, session starts in project-e) → `elementFromPoint` at finger 1 is still inside project-e's head toggle, and `inSection` still holds project-e.
  - "at 1440: a mouse tap while a finger is held: the finger's card stays and its tap lands where it was aimed" → after the mouse tap and the session frame, project-e is still in the section; after the finger lifts, the section is still open (`aria-expanded` 'true').
  - "at 1440: a keyboard Enter while a finger is held keeps the focused card and its focus" (focus project-e's head toggle, finger on a listed card, `page.keyboard.press('Enter')`, session starts in project-e) → project-e in the section and focus still on its head toggle.
- [ ] **Step 3: Run both to see them fail on main's hook.** From `pwa/`: `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/fleet-empty-projects.test.tsx` (the four new rows red, every old row green) and `~/.local/bin/ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/fleet-empty-projects.browser.test.ts` (the six new rows red, every old row green). Record the counts.
- [ ] **Step 4: Rewire `useCardHand`.** The model state lives in a ref, every listener applies `handStep` and then sets the returned set only when its members changed. Timers per pointer id: `Map<number, timeout>` for the click wait and for the landing. `pointerdown` (button 0 only) clears that pointer's timers and applies `press`; `pointerup` (button 0, a press of that id down) arms that pointer's click wait (0 ms for a mouse, `TAP_CLICK_WAIT_MS` otherwise) ending in `unclicked`; `pointercancel` applies `unclicked` for its id; `contextmenu` applies `unclicked` for each of `menuPresses`; `click` asks `clickedPress` and, for a press, clears its click wait and arms a 0 ms landing ending in `landed`; the window's `blur` clears every timer and applies `unclicked-all`. A pointer id is read as `typeof (e as PointerEvent).pointerId === 'number' ? … : undefined`. Rewrite the doc comment to say each pointer's press is its own and a click lands only its own pointer's press (review 4409 E1, E2, wave 271), keeping the F1 to F3 sentences.
- [ ] **Step 5: Give the existing clicks a pointer's shape.** In `fleet-empty-projects.test.tsx` every `fireEvent.click` that ends a press (the `tap` helper and each case that sends `pointerDown`, `pointerUp`, `click` by hand) becomes `fireEvent.click(el, { detail: 1 })`: a `MouseEvent` with no pointer id, the shape of a pointer's click in an engine whose click carries none. No other line of those cases changes.
- [ ] **Step 6: Run to see them pass:** the same two commands as Step 3, all rows green; then the pwa typecheck. Then every pwa suite that renders the fleet list, each alone: `fleet-screen.test.tsx`, `rollup.test.ts`, `landing-line-hold.test.tsx`, `instrument-list.test.tsx`, `overview-card.test.tsx`, `overview-handle.test.tsx`, `fleet-class-chooser.test.tsx`.
- [ ] **Step 7: Commit** `fix(fleet): each pointer's press is its own, and a click lands only its own pointer's press (desktop polish wave 271)`.

### Task 3: the words, the mutants and the task note

**Files:**
- Create: `docs/superpowers/programs/desktop-polish/empty-projects-press-carries.md`

The coordinator's go (call 6349) moved the section note's words into the task note; the section note itself is not edited here.

- [ ] **Step 1: Run the named mutants**, each alone on the tip and restored, through `cardHand.test.ts`, `fleet-empty-projects.test.tsx` and the browser file (the browser file only for M1, M3 and M4), with `mutation-run.py` where it fits the model and by hand for the hook. Expected red:

| Mutant | Expected red |
|---|---|
| M1 one slot: the hook passes pointer id 0 for every event | the three E1 rows (jsdom and Chrome) |
| M2 a release ends every press (`unclicked-all` at the click wait) | "one finger's release does not end the other's press" |
| M3 `clickedPress` ignores a numeric pointer id (newest press) | the mouse-tap rows and both E2 rows |
| M4 `clickedPress` lands the newest press for pointer id -1 | both E2 rows |
| M5 the no-pointer-id branch ignores `detail` | the model's "no pointer id" row |
| M6 `handCards` holds only the newest press's card | the E1 overwrite rows |
| M7 a re-press keeps its old place (no remove before set) | the model's re-press row |

A mutant that stays green is reported in the task note with why, never dropped.
- [ ] **Step 2: Write the section note's words into the task note** (call 6349: the coordinator folds them on its ledger PR; this PR does not edit the section note), under a heading saying they are for the section note, as exact replacement text. Section 1: the bold lead becomes "**Nothing the hold covers moves under the pointer**", and the paragraph gains: each pointer's press is its own, so a second finger, or a mouse or pen beside a finger, neither moves nor ends another pointer's press, and a click lands only its own pointer's press, a keyboard's click none (review 4409 E1, E2, wave 271); what the hold does not cover: a card neither pressed nor in the hand still moves between the list and the section during a press, so the cards below it shift, and rows a fleet frame adds or removes above the pointer shift what is under it (review 4409 E3, measured in a real Chrome, wave 271). Section 5's F2 paragraph: "the card a press is down on" becomes "the card each press is down on", with one sentence pointing to wave 271's note.
- [ ] **Step 3: Write the task note** `empty-projects-press-carries.md`: the measured table (from this plan), the Chrome order pinned, the cure, red-first figures (Task 1 Step 2, Task 2 Step 3) and green figures, the mutant table with results, the section note's edit, and any `D-TBD-<slug>` departure with its reason.
- [ ] **Step 4: Run the section's whole browser family and the guards:** from `pwa/`, `browser/fleet-empty-projects.browser.test.ts` whole and the full pwa suite; from `server/`, `test/fleet-health.test.ts`, `test/delegation-wave3.integration.test.ts`, `test/rings/totality.test.ts`, `test/rings/pwa-rings.test.ts`, `test/growth-caps.test.ts` and, after `git fetch origin main`, `test/deviation-refs.test.ts`; then `.github/ci/ledger-guard.mjs` against `origin/main`, which must pass with no trailer.
- [ ] **Step 5: Commit** `docs(desktop-polish): wave 271's task note` with no `Ledger-Edit:` trailer. This is the head commit at the push.

## Fix round 1 (review 6336, coordinator mail of the round, call 6363)

- **T1 (F2, F4):** a primary touch or pen press ends every other held press of its own pointer type, as a press ended with no click. The model decides it (`press` carries `pointerType` and `primary`, and `HandPress` carries `pointerType`). The hook passes both. The round's review found that clearing the ended presses' timers guarded nothing, so it was removed (a leftover timer acts on an absent press, which the model ignores). Red first: a jsdom row (a finger press with no release, then a new primary finger's tap, then a session on the first card), red at `062bdffb1b`. Five model rows. Mutant M8 removes the rule. F4 rewords the hook's doc comment and the model header.
- **T2 (F1, F3, F5):** four jsdom rows pinning the hook's attribution, each red only under its own mutant (O2 a cancel ends every press, O3 a context menu ends every press, O4 a click clears every click wait, O5 a press clears every landing). The archived-row tap's click gets `{ detail: 1 }` and its comment is corrected. The Chrome mouse-tap case is retitled to what it checks.
- **Notes (F2, F5, F6, F7):** the task note's open item, M3 reason, departures (D-9934, below, and the section-note words beyond Task 3 Step 2), the single-pointer differences, the mutant rows and the section replacement words.

## Fix round 2 (review 6340, the operator's ruling on the round, the last round)

No behaviour change: rows and words only.

- **T3 (F1, F2, F3):** three model rows, each red under its own mutant of the press rule: N3 (the stale press ends with `'next'`, not `'focus'`), N5 (the same-id exclusion removed) and N8 (the type match widened to every type but mouse). One jsdom row, "E1, a recorded limit (review 6340 F1)", pins that a primary finger's press ends a released finger's tap still waiting to land; the existing row with a non-primary finger 3 stays. The model header and the hook's doc comment say the rule cannot tell a lost release from such a tap, and that a primary touch or pen press first ends the stale presses of its type.
- **Notes (F1, F3, F4, F5):** the task note's words on the rule, the section replacement words, an open item for the recorded limit, the mutant table (N3, N5, N8, and M1 and M8 re-measured) and the round's counts; the pull request's description refreshed from the note. F6 is recorded only.

## Deviations found

- **D-9934 (2026-12-18)** — `hook-pointer-zero` (wave 271, fix round 1, review 6336 F6a; issued by the coordinator):
  Task 2 Step 4 reads a pointer id that is not a number as `undefined`. The hook reads it as pointer 0 for
  `pointerdown`, `pointerup` and `pointercancel`, and as no pointer only for a click or a context menu. The model keys
  each press by a number, and every pointer event a browser sends carries one. Id-less pointer events, such as jsdom's,
  become one pointer (the one slot `main` had), so the existing cases that send them keep their meaning.
