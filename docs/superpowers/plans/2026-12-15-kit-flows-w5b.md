# Kit wave 18, Flows W5b: the canvas finished, and Hide a template

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the flow editor's diagram connects two steps by dragging, selects on the canvas with one owner, colours each
kind with its own generated token and shows a breathing dot where each programme stands; the Flows list can hide a
template and bring it back. Wave 17's last review finding (F1 with A-1) is fixed on the way.

**Architecture:** every decision stays in L1 (`pwa/src/flows/flowCanvas.ts` new, `flowEdits.ts`, `flowWords.ts`,
`server/src/flows/doors.ts`); the diagram and the screen (L4) only draw and act. The programmes read moves up to the editor,
on the PWA's one poll primitive (`lib/usePoll.ts`), and feeds both the "Programmes on this flow" section and the dots, so
there is one reader of position. The hidden list is one coord.db table with one writer (`flowsStore.ts`), read into the
list answer, written through one new session-gated door behind the account gate with no step-up.

**Tech Stack:** TypeScript, React (SVG), Fastify, `node:sqlite`, vitest (jsdom), the browser suite (Playwright).

**Spec:** `docs/superpowers/specs/2026-11-19-flows-design.md` §3 (anti-goals), §4 (Template, the hide sentence), §7, §8,
§9 (the canvas paragraph), §10 item 5, §11 (the drag-and-drop library note), §13 Q2. Builds on
`plans/2026-11-20-flows-w5a.md` (moving; D-8898 left connecting and live positions to 5b), `plans/2026-11-20-flows-w3a.md`
(the programmes read) and `plans/2026-12-15-kit-flows-move-vn.md` with its note `programs/kit/flows-move-vn.md` (the Move
section). Wave 17's final review: `review-6085-3a7e0f63.md` (F1, A-1).

## Global Constraints

- Imports point inward; decide in L1, act in L4. `shared/*.ts` imports nothing. No new second writer of any fact.
- No drag-and-drop library (Decision 1). No new dependency of any kind.
- Every pointer act on the canvas has a keyboard twin, and each act and its result reach a screen reader.
- Account hues stay accounts': a kind is drawn only through a `--kind-*` token, and no `--kind-*` value names an
  `--acct-*` or `--status-*` token. A generated value in `ui/src/styles/tokens.css` is never hand-edited: change the seed
  table in `ui/design/make-themes.mjs` and run `npm run themes` in `ui/`.
- Hiding changes the Flows list only: no flow, version, pin, programme or prompt changes, and a copy of a hidden template
  reads, saves, publishes and keeps its `source` (§13 Q2).
- Wire additive, absence permits: an older server's list answer has no `hiddenTemplates`, which reads as none hidden.
- Migration slots are positional: take the next free slot on `origin/main` when the migration is written (181 at this
  plan; 180 is wave 17's) and re-measure at every land-sync with
  `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`.
- R7: no home is edited. Do not edit `ccd/coordinator-skill/`. Do not edit an existing file under
  `docs/superpowers/programs/` or `docs/superpowers/plans/` other than this plan.
- Every test and typecheck runs through `ccrc test --` (vitest with `--maxWorkers=2`), never bare. Each new guard is
  measured red with its change removed before the wave-done, and only what was measured is claimed.
- Copy in plain English, short sentences, no em dashes in new UI words.

## Decisions this plan makes

1. **No library for connecting either.** A connection is one pointer gesture from an outcome's handle to a step, ended by
   a hit test against the blocks' own stored geometry (`blockAt`, L1), which jsdom can test and which needs no DOM
   measurement. That is the same shape as 5a's move (pointer events, capture, deltas). §11 asked for a measurement before a
   library (bundle, accessibility, licence): none is needed when nothing the canvas does is beyond 200 lines of React.
   *Changed in review (see the Outcome):* the drop is measured against the svg's box at the press, at each move and at the
   release (`toDiagram`), and hit-tested at the pointer's own point, not the handle's centre plus deltas (fix round 1). A
   release within the handle's hit circle, or within the pointer's slop of its own press point, is a press (fix round 2).
2. **Outcome handles are siblings, never children, of a step's button.** A handle is its own focusable `role="button"`,
   drawn right after its step in document order (so Tab reaches a step, then its handles), because a button inside a
   button is an accessibility error and a pointer down on a child would also start the step's move. Handle `i` of `n` sits
   on the step's bottom edge (y = `STEP_H`), centres from x = `STEP_W - 16` leftwards every 28 px; above six outcomes the
   gap shrinks evenly so all fit between x = 16 and x = `STEP_W - 16`. Each draws a 5 px dot and a transparent 12 px hit
   circle (a 24 px target).
3. **The keyboard twin of a connection** (and the pointer's click twin): Enter, Space or a click on a handle starts
   connecting that outcome; the diagram's status line says so; the next step pressed (click, Enter or Space) becomes the
   target; Escape, pressed anywhere in the diagram, cancels. A finished connection selects its source step through the one
   owner, so the inspector shows the new target, and focus returns to the handle. A pointer drag from a handle draws a
   dashed line to the pointer and connects on release over a step; released over nothing it cancels with a word.
4. **Selection has one owner: the editor's `selected`.** The diagram keeps no copy; it reads `selected` and calls
   `onSelect`. 5a made a step a button only when the diagram could move it; 5b makes a step a button whenever the diagram
   has any handler (`onSelect`, `onMove` or `onConnect`), and only `onMove` adds the arrow keys. While connecting, pressing a
   step connects instead of selecting.
5. **Kind colours are four tokens**, `--kind-instruction`, `--kind-skill`, `--kind-gate`, `--kind-protocol`, fitted by the
   generator from the seed hues `blue`, `violet`, `attention` and `idle` (the approved mockup's families, read from the seed,
   never from the account or status tokens) to the non-text 3:1 floor on the two grounds a step is drawn on, `--bg-surface`
   and `--bg-raised`. The two hand-tuned palettes (`:root` and `[data-theme='light']`) are not generated, so they get hand
   values in the same families, measured by the gate like every other palette (D-9800). A step draws an 8 px swatch in its
   kind's token before its kind word; the word still names the kind, so colour is never the only cue.
6. **Live positions come from the one programmes read.** `useFlowProgrammes` (new, L4) owns `api.flowProgrammes` on
   `usePoll` at `FLOW_PROGRAMMES_POLL_MS = 30_000` and on every return to the page, only while the flow is pinned. The
   editor passes its rows to "Programmes on this flow" (which loses its own `useEffect` read) and, through
   `livePositionsOf` (L1), to the diagram. A position names a block of the programme's pinned version; the dot is drawn on
   the draft's step with that id, since ids are stable within a flow (§4), and a programme whose step the draft no longer
   has is listed below but not drawn (D-9803). A programme on the `end` step is drawn as a still dot in `--status-done`;
   every other one breathes in `--status-busy` (`dot-breathe`, still under `prefers-reduced-motion: reduce`). The step's
   accessible name and a `<title>` name the programmes there.
7. **The hidden list** is a coord.db table, `flow_hidden_templates (template TEXT PRIMARY KEY, at INTEGER NOT NULL)`, with
   `flowsStore.ts` its one writer (an INSERT on hide, a DELETE on show) (D-9801). Why coord.db: every Flows fact lives
   there (§7), coord.db's snapshot carries it, and a table per setting is how this store keeps each fact. It is **keyed by
   template id**, so hiding a template hides every version of it: §13 Q2 says a copy of a hidden template still gets its
   notice when the template moves to a new version, which is a template that stays hidden while it moves.
8. **The door** is `PUT /api/flows/templates/hidden`, body `{ template, hidden }`, answering
   `{ ok: true, hiddenTemplates }`. It asks the account gate first with **no step-up** (so it refuses `auth-off` while
   sign-in is dark and `unauthenticated` without a session), beside a new flow, a draft and a delete: hiding and showing
   are reversible in one tap and change no flow, version or programme, while Publish, a default that names a flow and a
   move's apply take the step-up because each changes what programmes pin or are sent. Hiding a template id the server
   does not ship is `not-found`; showing any id is allowed (a stale row of a template no longer shipped can be cleared).
   `GET /api/flows` answers `hiddenTemplates` (sorted), and a failed read of the list refuses the answer `unavailable`
   rather than reading as none hidden.
9. **The Move note has one owner too** (F1 with A-1). The editor's page note becomes `{ text, owner }`: the editor's own
   acts set it with no owner; a row's move claims it under `move:<slug>` and can only release it while it still owns it.
   Cancel, a successful move and a refused move (not a step-up) release it; anything else that sets the note takes the
   ownership away. So a second Confirm no longer loses the ownership, and Cancel never clears another act's note. The
   success path's `onNote('')`, which wiped an unrelated note (the move-vn note §6 minor), goes with it (D-9804).

## Review Focus

- A drag from a handle released on the empty canvas, or on its own step: no edit on the canvas, and its own step
  connects (a loop is the validator's to judge, as the outline's select allows it) (Task 6). Since review, the drop is
  measured against the svg's box at the press, each move and the release (`toDiagram`), and a release within the handle's
  hit circle or within the pointer's slop of its own press point is a press, not a drag (see the Outcome).
- Escape while not connecting, and Tab away while connecting: nothing changes, and the mode stays until Escape or a press
  (Task 6).
- A programme row whose `position` is missing or `null`, or names a block the draft has not got: no dot, no throw
  (Task 5).
- The Flows list from an older server (no `hiddenTemplates`), and with every template hidden: every template shown; an
  empty Templates section that still offers Show hidden (Task 3).
- Two quick hides whose answers land out of order: the list shows the newer answer, never the older one (Task 3: an act's
  answer applies unless a later act's answer has already been applied).

---

### Task 1: the hidden list in coord.db, with its one writer

**Files:**
- Modify: `server/src/coord/schema.ts` (slot 181, appended after 180 in the house comment shape: plan, decision, writer,
  the positional note and the re-measure line)
- Modify: `server/src/flows/flowsStore.ts`, `server/src/coord/store.ts` (two delegates beside `readDefaultFlow`)
- Test: `server/test/flows-hidden-templates.test.ts` (new); `server/test/coord-db.test.ts` (the version and
  `MIGRATIONS.length` pins 180 → 181, a slot case like 180's); the four rewind tests that drop `flow_pin_moves`
  (`limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`, `run-close-switch`) drop
  `flow_hidden_templates` too; `server/test/migration-slots.test.ts`; `server/test/single-definition/writers-map.test.ts`
  (the table list and `flow_hidden_templates: ['server/src/flows/flowsStore.ts#setTemplateHidden']`)

**Interfaces:**
- Produces: `readHiddenTemplates(db: DatabaseSync): FlowsRead<string[]>` (template ids, sorted ascending);
  `setTemplateHidden(db: DatabaseSync, template: string, hidden: boolean, at: number): FlowsRead<string[]>` (one
  transaction: `INSERT OR IGNORE` on hide, which keeps the first `at`; `DELETE` on show; then the list as
  `readHiddenTemplates` answers it). `CoordStore.readHiddenTemplates()` and
  `CoordStore.setTemplateHidden(template, hidden, at)` delegate.

- [ ] **Step 1: Write the failing tests** in `flows-hidden-templates.test.ts` on a fresh `openCoordDb` in a fixture dir:
  `'hides a template once, keeps its first time, and lists ids sorted'` (hide `b`, hide `a`, hide `a` again at a later
  `at`: `['a', 'b']`, and `a`'s row keeps the first `at`); `'shows a template again, and showing one never hidden changes
  nothing'`; `'a hidden template changes no flow: a copy keeps its source and still publishes'` (create a flow from
  `ccrc@1` through the store, hide `ccrc`, then `readFlow` answers the same `source` and `publishFlow` of its draft is ok).
- [ ] **Step 2:** `cd server && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/flows-hidden-templates.test.ts`
  — FAIL (no table, no functions).
- [ ] **Step 3: Implement** slot 181, the two store functions and the two delegates; update the coord-db pins, the rewind
  tests, migration-slots and the writers map.
- [ ] **Step 4:** run `flows-hidden-templates`, `coord-db`, `migration-slots`, the four rewind tests and
  `single-definition/writers-map` — PASS.
- [ ] **Step 5: Commit** `feat(flows): the hidden templates list in coord.db, one writer (Kit wave 18)`.

### Task 2: the door, the list answer, the census and CLAUDE.md

**Files:**
- Modify: `shared/flows.ts` (beside `FlowsListAnswer`), `server/src/flows/doors.ts`, `server/src/flows/routes.ts`
- Modify: `CLAUDE.md` (the Flows doors sentence in the box-token bullet)
- Test: `server/test/flows-routes.test.ts` (or the Flows door test file the existing `PUT /api/flows/default` cases live
  in), `server/test/box-token-census.test.ts`, `server/test/auth-gate.test.ts`

**Interfaces:**
- Consumes: Task 1's delegates.
- Produces (L0): `FlowsListAnswer.hiddenTemplates?: string[]` ("template ids hidden from the list, §13 Q2; absent from an
  older server reads as none"); `interface FlowTemplateHiddenAnswer { ok: true; hiddenTemplates: string[] }`.
- Produces (L1): `decideTemplateHidden(body: unknown): { ok: true; template: string; hidden: boolean } | DoorRefusal` —
  `template` a string of 1 to 200 characters and `hidden` a boolean, else `bad-request` with detail
  `'the body is { template, hidden }'`; `hidden: true` with no `findTemplate(template)` is `not-found`,
  `'no such template'`.
- Produces (L4): `PUT /api/flows/templates/hidden`, registered before the `:id` routes.

- [ ] **Step 1: Write the failing tests.** Door cases: `'hides and shows a template, and the list answers it'` (PUT
  `{template:'ccrc', hidden:true}` → 200 `{ok:true, hiddenTemplates:['ccrc']}`; `GET /api/flows` has
  `hiddenTemplates: ['ccrc']` and still lists the template; PUT `hidden:false` → `[]`); `'hiding an unknown template is
  not-found, showing one is allowed'`; `'a bad body is bad-request'` (missing `hidden`, `hidden: 'yes'`, empty template);
  `'the door asks the account gate with no step-up'` (dark: 403 `auth-off`, nothing written; armed with no session:
  `unauthenticated`; armed with a session and a stale step-up: 200); `'creating from a hidden template still works'`
  (POST `/api/flows {template:'ccrc'}` after the hide → 200). Census: `FLOW_DOORS` gains
  `'PUT /api/flows/templates/hidden'`, the describe says eleven, the account-gate ask count 8 → 9 and the step-up count stays
  3; the CLAUDE.md phrase checks become `'each of the seven writes asks it first'` and
  `"a move's preview, a new flow, a draft, a delete, clearing the default and hiding or showing a template take none"`, and
  the slice ends at `'All eleven register from'`. auth-gate: the route total 426 → 427, the HTTP half 423 → 424, gated
  275 → 276, exempt-HTTP stays 148, and the new door in the same account-gate lists `PUT /api/flows/default` is in.
- [ ] **Step 2:** run the door file, `box-token-census` and `auth-gate` — FAIL.
- [ ] **Step 3: Implement** the L0 types, `decideTemplateHidden`, the route (gate first, then `unavailable` without a
  store, then the decision, then `setTemplateHidden(…, now())`), and `hiddenTemplates` on `GET /api/flows` (a failed
  read refuses `unavailable` with its detail). In CLAUDE.md, the sentence names Kit wave 18's
  `PUT /api/flows/templates/hidden` (hide or show a template in the Flows list; one hidden list per installation, changing
  no flow or programme), says seven writes and eleven doors, and adds hiding or showing a template to the writes that take
  no step-up.
- [ ] **Step 4:** the three files plus `flows-*` in `server/test` — PASS.
- [ ] **Step 5: Commit** `feat(flows): hide a template from the Flows list, one session-gated door (Kit wave 18)`.

### Task 3: Hide and Show hidden in the Flows list

**Files:**
- Modify: `pwa/src/lib/api.ts` (beside `setDefaultFlow`), `pwa/src/flows/flowWords.ts`, `pwa/src/flows/FlowsScreen.tsx`
  (`FlowsList` only)
- Test: `pwa/test/flows-screen.test.tsx`

**Interfaces:**
- Consumes: Task 2's wire.
- Produces: `api.setFlowTemplateHidden(template: string, hidden: boolean): Promise<FlowTemplateHiddenAnswer>` (PUT, JSON
  body); words `FLOW_TEMPLATE_HIDE = 'Hide'`, `FLOW_TEMPLATE_UNHIDE = 'Unhide'`,
  `flowTemplateHideName(title: string): string` → `` `Hide the template ${title}` ``,
  `flowTemplateUnhideName(title)` → `` `Unhide the template ${title}` ``, `flowShowHiddenWord(n: number)` →
  `` `Show hidden (${n})` ``, `FLOW_TEMPLATES_ALL_HIDDEN = 'Every template is hidden.'`.

- [ ] **Step 1: Write the failing tests:** `'Hide takes a template off the list, and Show hidden brings it back'` (the
  row's Hide sends `{template:'ccrc', hidden:true}`; the row leaves the Templates list; a `Show hidden (1)` button with
  `aria-expanded="false"` appears; pressing it lists the template with a `hidden` chip, Use template and Unhide; Unhide
  sends `hidden:false` and the row is back in the list); `'an older server's list shows every template'` (no
  `hiddenTemplates`); `'every template hidden: the section says so and still offers Show hidden'`; `'a refused hide says
  why and keeps the list'` (403 `auth-off` → the alert reads `Not hidden: ` and the gate's words); `'the newer of two
  hide answers wins'` (the first PUT resolves after the second: the list shows the second answer).
- [ ] **Step 2:** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/flows-screen.test.tsx` — FAIL.
- [ ] **Step 3: Implement.** `FlowsList` splits `list.templates` by `list.hiddenTemplates ?? []`; an act counter keeps
  only the newest act's answer; the disclosure is a ghost Button with `aria-expanded` and `aria-controls`.
- [ ] **Step 4:** the file, then every pwa copy and a11y census suite (`ccrc test -- … vitest run --maxWorkers=2` over
  `test/*copy*`, `test/*census*`, `test/a11y*`) — PASS.
- [ ] **Step 5: Commit** `feat(flows): Hide a template and Show hidden in the Flows list (Kit wave 18, §13 Q2)`.

### Task 4: the Move note's one owner (wave 17 review F1, A-1)

**Files:**
- Modify: `pwa/src/flows/FlowsScreen.tsx` (`FlowEditor`'s note, `ProgrammesOnFlow`, `ProgrammeMove`)
- Test: `pwa/test/flows-screen.test.tsx`

**Interfaces:**
- Produces (inside the file): the editor's note state `{ text: string; owner: string | null }`; `setNote(text)` sets
  owner null; `claimNote(owner: string, text: string)`; `releaseNote(owner: string)` clears only while `owner` holds it
  (a functional update). `ProgrammesOnFlow` and `ProgrammeMove` take `claimNote`/`releaseNote` in place of `onNote`, the
  row's owner key being `` `move:${slug}` ``. `needStep` keeps only the row's own echo line.

- [ ] **Step 1: Write the failing tests** beside the two step-up cases: `'a second refusal after the step-up, then Cancel:
  the move's note is gone'` (apply 1 → 403 `step-up-required`; confirm it's you; apply 2 → 409 `superseded`; the page note
  no longer reads "Nothing changed yet. Confirm it's you, then press Confirm the move again." after the refusal, nor after
  Cancel); `'Cancel leaves a note another act set while the preview was open'` (step-up refusal, then edit the title and
  Save draft: "Draft saved."; Cancel; "Draft saved." stays); `'a move that succeeds leaves another act's note alone'`.
- [ ] **Step 2:** run `flows-screen` — the three new cases FAIL on today's code (measure and keep the output).
- [ ] **Step 3: Implement** Decision 9.
- [ ] **Step 4:** run `flows-screen` — PASS. Then measure each guard red with its change removed: `releaseNote` without the
  owner check (the Cancel case goes red), the refusal path without its release (the second-refusal case goes red), the
  success path back on `setNote('')` (the success case goes red). Restore after each with `git checkout -- <file>`.
- [ ] **Step 5: Commit** `fix(flows): the Move note keeps its owner across a second Confirm (wave 17 review F1, A-1)`.

### Task 5: the programmes read in one place, and live positions on the canvas

**Files:**
- Create: `pwa/src/flows/flowCanvas.ts` (L1: canvas geometry and reads), `pwa/src/flows/useFlowProgrammes.ts` (L4 hook)
- Modify: `pwa/src/flows/FlowDiagram.tsx`, `pwa/src/flows/FlowsScreen.tsx`, `pwa/src/flows/flowWords.ts`,
  `pwa/src/flows/flows.css`
- Test: `pwa/test/flow-canvas.test.ts` (new), `pwa/test/flow-diagram.test.tsx`, `pwa/test/flows-screen.test.tsx`

**Interfaces:**
- Produces (L1, `flowCanvas.ts`): `STEP_W = 176`, `STEP_H = 64` (moved from `FlowDiagram.tsx`, which imports them);
  `interface LiveHere { titles: string[]; ended: boolean }`;
  `livePositionsOf(rows: readonly FlowProgrammeRow[], doc: FlowDoc): ReadonlyMap<string, LiveHere>` (rows in their order;
  a row with no position, a `null` block or a block the draft lacks is skipped; `ended` when the block is the draft's
  protocol `end` step).
- Produces (L4): `useFlowProgrammes(id: number, pinned: boolean): { rows: FlowProgrammeRow[] | 'loading' | { failed: string }; reload: () => void }`
  on `usePoll({ pollMs: pinned ? FLOW_PROGRAMMES_POLL_MS : 0, … })`.
- Produces: `FlowDiagram`'s new prop `here?: ReadonlyMap<string, LiveHere>`; `stepButtonName(b, here?: LiveHere)` adds
  `` `, ${n} programme${n === 1 ? '' : 's'} here: ${titles.join(', ')}` `` before the key hint.

- [ ] **Step 1: Write the failing tests:** `flow-canvas.test.ts` — `livePositionsOf` groups two programmes on one block,
  skips a missing position, a `null` block and an id the draft lacks, and marks the `end` step `ended`. `flow-diagram` —
  a block with `here` draws one `.flow-live` circle (breathing class, `--status-busy` fill) and a count of 2 as text, an
  `ended` one draws `.flow-live--ended` (`--status-done`); the step's accessible name includes "2 programmes here: A, B";
  no `here` draws no dot. `flows-screen` — `api.flowProgrammes` is called once for a pinned flow and never for an
  unpinned one; a move's success reads it again (two calls); a programme's dot is on its step in the diagram.
- [ ] **Step 2:** run the three files — FAIL.
- [ ] **Step 3: Implement** Decision 6. In `flows.css`, `.flow-live` uses `animation: dot-breathe var(--breathe-period)
  var(--curve-breathe) infinite alternate` and `filter: drop-shadow(0 0 3px var(--status-busy))`, `.flow-live--ended`
  none of either, and a `@media (prefers-reduced-motion: reduce)` rule stops the animation. The dot sits inside the step's
  top-right corner (centre `STEP_W - 14`, 14; r 4), the count to its left in the kind word's type.
- [ ] **Step 4:** run the three files, the pwa typecheck (`cd pwa && ccrc test -- npx tsc --noEmit -p .`), then the
  server's `rings/pwa-rings` and `rings/pwa-one-owner` (the new files take their ring from the house rules;
  `useFlowProgrammes` subscribes to no page event itself, `usePoll` does) — PASS.
- [ ] **Step 5: Commit** `feat(flows): live positions on the canvas, from the one programmes read (Kit wave 18)`.

### Task 6: connect by dragging, its keyboard twin, and selection's one owner

**Files:**
- Modify: `pwa/src/flows/flowCanvas.ts`, `pwa/src/flows/FlowDiagram.tsx`, `pwa/src/flows/FlowsScreen.tsx` (pass
  `onConnect`), `pwa/src/flows/flowWords.ts`, `pwa/src/flows/flows.css`
- Test: `pwa/test/flow-canvas.test.ts`, `pwa/test/flow-diagram.test.tsx`, `pwa/test/flows-screen.test.tsx`

**Interfaces:**
- Produces (L1): `blockAt(doc: FlowDoc, p: { x: number; y: number }): string | null` (the last block in `doc.blocks`
  whose `STEP_W × STEP_H` box at `at` holds `p`, edges included); `outcomeHandles(b: FlowBlock): { outcome: string; x: number; y: number }[]`
  (Decision 2's places, relative to the block).
- Produces: `FlowDiagram`'s `onConnect?: (from: string, outcome: string, to: string) => void`; the editor passes
  `(f, o, t) => { edit(setTarget(doc, f, o, t)); setSelected(f); }`.
- Produces (words): `flowHandleName(outcome, from, to: string | null)` →
  `` `Connect ${outcome} from ${from}; it leads to ${to ?? 'nowhere yet'}` ``;
  `flowConnectingWords(outcome, from)` → `` `Connecting ${outcome} from ${from}. Press a step to lead it there, or Escape to cancel.` ``;
  `flowConnectedWords(outcome, from, to)` → `` `${outcome} from ${from} now leads to ${to}.` ``;
  `FLOW_CONNECT_CANCELLED = 'Not connected.'`; `FLOW_CONNECT_MISSED = 'Not connected: release over a step.'`.

- [ ] **Step 1: Write the failing tests:** `flow-canvas` — `blockAt` finds the topmost of two overlapping blocks, a point
  on an edge, and none in a gap; `outcomeHandles` for 1, 2 and 8 outcomes (all inside 16 … `STEP_W - 16`, 28 apart up to
  six). `flow-diagram` — Enter on a handle, then Enter on another step calls `onConnect(from, outcome, to)` once and the
  status line reads the connected words; Escape cancels with `Not connected.` and calls nothing; a click on a handle then
  a click on a step connects; a pointer drag from a handle released over a step connects (pointer deltas from the
  handle's place, as 5a's move test drives them), released over the gap calls nothing and says the missed words, released
  over its own step connects the loop; Escape while not connecting changes nothing and says nothing; Tab to another step
  while connecting keeps the mode (the status line stays) until a press or Escape; a handle's pointer down never starts the
  step's move; a step is a button with `onSelect` alone (no `onMove`) and takes no arrow key then; while connecting, Enter
  on a step does not call `onSelect`. `flows-screen` — a keyboard connection
  changes the outline's "outcome → target" text, marks the draft unsaved and selects the source step (its outline row
  `aria-pressed="true"`, the inspector titled by it); selecting on the canvas presses the outline row, and selecting in
  the outline presses the canvas step.
- [ ] **Step 2:** run the three files — FAIL.
- [ ] **Step 3: Implement** Decisions 2 to 4. The connecting state is the diagram's own (which handle, the pointer's
  place), never the selection; the status line is a visible `role="status"` paragraph under the svg; the dashed line uses
  the fix-round dash and `--accent`. The 5a touchmove hold (D-9216) covers a handle as it covers a step: its `closest`
  matches the handle's class too (walked in Task 8).
- [ ] **Step 4:** run the three files and the pwa typecheck — PASS. Measure red with its change removed: the handle's
  pointer down without `stopPropagation` (the "never starts the move" case), and connecting mode's step press falling
  through to `onSelect` (the "does not select" case).
- [ ] **Step 5: Commit** `feat(flows): connect two steps by dragging, with a keyboard twin (Kit wave 18)`.

### Task 7: kind colour tokens

**Files:**
- Modify: `ui/design/make-themes.mjs` (one `KIND_HUE` table beside the account loop in `build`), `ui/src/styles/tokens.css`
  (generated blocks by `npm run themes`; `:root` and `[data-theme='light']` by hand, D-9800), `pwa/design/contrast-check.mjs`
  (two pairs per kind per palette), `pwa/src/flows/FlowDiagram.tsx` (the swatch)
- Test: `pwa/test/theme-catalogue.test.ts` (runs `themes:check`), `pwa/test/contrast.test.ts`,
  `pwa/test/flow-diagram.test.tsx`, a new case in `pwa/test/flow-canvas.test.ts` or a `kind-tokens` case beside the theme
  catalogue: no `--kind-*` declaration in `tokens.css` holds `var(--acct-` or `var(--status-`, and every palette block
  declares all four

**Interfaces:**
- Produces: `KIND_HUE = { instruction: 'blue', skill: 'violet', gate: 'attention', protocol: 'idle' }` in the generator,
  and for each kind `k` the token `--kind-<k>` fitted with
  ``fit(`${name} kind-${k}`, hues[KIND_HUE[k]], [surface, raised], 3, up, 0.1)``; contract rows
  ``${name} kind-<k> / surface (UI 3:1)`` and ``${name} kind-<k> / raised (UI 3:1)``.

- [ ] **Step 1: Write the failing tests:** the token guard above; `flow-diagram` — each kind's step draws a swatch whose
  fill is `var(--kind-<kind>)` and which is `aria-hidden`.
- [ ] **Step 2:** run them — FAIL.
- [ ] **Step 3: Implement.** Add the table and the fit; `cd ui && npm run themes`; write the two hand palettes' values in
  the same families; add the contract rows; draw the swatch (8 × 8, rx 2, at 12, 12; the kind word moves to x 24).
- [ ] **Step 4:** `cd ui && npm run themes:check`; `cd pwa && node design/contrast-check.mjs` (exit 0, every kind row
  PASS); `theme-catalogue`, `contrast`, `flow-diagram` and the guard — PASS. Measure red: the generator without the kind
  lines fails `themes:check`; a `:root` kind value set to a ground's own colour fails the gate (restore after).
- [ ] **Step 5: Commit** `feat(flows): kind colour tokens from the theme seeds, through the contrast gate (Kit wave 18)`.

### Task 8: the walk in a real browser

**Files:**
- Create: `pwa/browser/flows-connect.browser.test.ts` (on `flows-move.browser.test.ts`'s fixture and helpers)

- [ ] **Step 1: Write the walk** at 1440 wide, light and dark: a mouse drag from a handle to another step connects (the
  arrow is drawn to it); the keyboard twin connects and the status line reads it; a pinned programme's dot is on its step
  and breathes, and under reduced motion it does not animate; every kind swatch's computed fill differs from the other
  three. At 390 wide, a touch drag from a handle connects in the phone emulation and the page does not pan (Task 6's
  extended hold).
- [ ] **Step 2:** run it through `ccrc test --` where the browser suite can run on this box; where it cannot, say so in
  the wave-done and leave it to the merge queue's browser shards (a pull request run's browser shards skip their test
  step, so a green there is not evidence).
- [ ] **Step 3: Commit** `test(flows): walk connecting and live positions in the browser (Kit wave 18)`.

### Task 9: the notes

**Files:**
- Modify: `docs/superpowers/specs/2026-11-19-flows-design.md` (an "as built" sentence in §7, §8, §9, §10 item 5 and
  §13 Q2, naming this plan)
- Create: `docs/superpowers/programs/kit/flows-w5b.md` (the task note: what changed, the migration and its slot, the tests,
  the deviations, the guards measured red, the minor from move-vn §6 taken here and the ones left, rollback reading)
- Modify: this plan's Outcome and Deviations found

- [ ] **Step 1:** write both; run `server/test/deviation-refs.test.ts` and `anchors.test.ts` after `git fetch origin main`,
  and the ledger guard's layout rule by reading it against the new file names.
- [ ] **Step 2: Commit** `docs(flows): W5b as built, the task note (Kit wave 18)`.

## Deviations found

- **D-9800:** the spec's kind colours are "generated with the theme seeds"; the two hand-tuned palettes (`:root`, the
  default Phosphor & Ink, and `[data-theme='light']`) have no seed, so their four `--kind-*` values are written by hand in
  the same hue families and held by the same contrast rows as the generated ten.
- **D-9801:** the hidden list adds a Flows table to §7 (the sixth in the schema, after wave 17's `flow_pin_moves`),
  `flow_hidden_templates` (slot 181 at this plan, positional; now at 185, see Outcome),
  keyed by template id so every version of a hidden template stays hidden, and an eleventh door to §8,
  `PUT /api/flows/templates/hidden`, behind the account gate with no step-up.
- **D-9802:** §13 Q2's "still gets its template moved to vN notice" cannot be tested against a notice, because none exists
  until `ccrc@2` ships (D-8893). It is held by construction: the hidden list's one reader is the list answer, the
  template catalogue (`findTemplate`) never reads it, and Task 1 and Task 2 pin that a copy of a hidden template reads and
  publishes and that a hidden template can still be copied.
- **D-9803:** a live position is drawn on the draft's step with the position's block id; a programme on a step the draft
  no longer has is listed but not drawn, and a programme on `end` is a still dot in the done hue, not a breathing one.
- **D-9804:** wave 17's F1 fix also releases the move's own note when an apply is refused for any reason but the step-up,
  and on success, so the success path no longer wipes another act's note (the move-vn note §6 minor, taken here because it
  is the same state in the same file).
- **D-9805:** review 6117's F2 and the coordinator's call 5834: every `--kind-*` value is kept at least 0.06 OKLab from
  each six-digit hex `--status-*` value of its own palette (the `colour-mix` tint is skipped), and never equal to one.
  Where a palette cannot meet 0.06 with 3:1 kept, the generator steps the distance down by 0.005 to the largest one that
  still fits, never below 0.03. No palette needed the step-down: every pair is at least 0.06 (the closest is 0.0600, in
  dracula; the other palettes' closest are between 0.0601 and 0.0971). Decision 5's gate and protocol still draw from
  the attention and idle seeds, but they no longer sit near those status values by value.

## Outcome

Built as planned, with these differences. The task note, `docs/superpowers/programs/kit/flows-w5b.md`, has the detail.

- **Order.** Task 7 (the kind tokens) was built first, by the coordinator's leave; then Tasks 1 to 6, 8 and 9.
- **Slot.** D-9770 (#5048) landed a migration at 181 first, so this branch merged `origin/main` and renumbered
  `flow_hidden_templates` to 182 in a commit of its own, with the coord-db pins, the migration-slots row, the four rewind
  tests and the limit-samples offset. Then D-9771 (#5050) landed at 182 before this branch's first push, so, by the
  coordinator's leave, it merged `origin/main` once more and renumbered to 183 the same way. After fix round 1, the
  own-lists capture (#5081) landed at 183, so, by the coordinator's ruling under call 5813 (whoever lands second
  renumbers), the branch merged `origin/main` a third time and moved the table to 184 in the merge's resolution: the
  coord-db pins (184), the migration-slots row (index 183), the four rewind tests and the limit-samples offset (59).
  Then Projects P1 (#5105) landed at 184 after that push. By the coordinator's ruling (call 5879), the branch made one
  final merge of `origin/main` (47b4b5154f) at the end of fix round 2 and took the next free slot, 185: the coord-db pins
  (185), the migration-slots row (index 184), the four rewind tests (this table, then P1's tables and column) and the
  limit-samples offset (60). The same merge moved the auth gate's route count to 430 HTTP routes (`ROUTES.length` 433).
  While the round's checks ran, Projects P2 (#5108) landed with one more door and no migration. The branch then
  conflicted on the gate's route count, so, still before the round's one push, it merged `origin/main` (b9ec0ed384)
  once more: 431 HTTP routes, `ROUTES.length` 434. The slot stayed 185.
- **Task 3's answer guard.** Its rule became "apply an answer only if no later act's answer has been applied", so a
  refused newer act no longer drops an older act's good answer (review ruling).
- **Task 5** added, in review, a stale line for a failed read after a good one, a guard on an answer with no list, and dots
  only while the flow is pinned. `failWord` moved to `flowWords.ts` so the new hook can use it.
- **Task 6's red measurement.** Removing the handle's `stopPropagation` cannot turn "never starts the step's move" red,
  since handles are siblings; the guard was measured with a handle press that starts the move instead. `stepButtonName`
  gained `movable`, so a diagram that cannot move a step does not offer the arrow keys.
- **Task 8** found 5a's browser walk stale: Tab now reaches a step's handles before the next step, as Decision 2 orders it.
  The walk was updated to tab through them.
- **`useFlowProgrammes`** returns `{ rows, stale, reload }`; Task 5 listed `{ rows, reload }`. What an answer means is
  `readProgrammes` in `flowCanvas.ts` (fix round 1, F13), and a list holding a row that is not an object is a failed
  read (F3).
- **`stepButtonName(b, here, movable)`** is the signature (see Task 6's bullet above).
- **The generator's `fit()`** gained an `apart` argument, a list of colours with a minimum OKLab distance (Decision 5
  names `fit(...)` without it). Since fix round 1 it measures the hex it will write (F4).
- **Decision 1 changed in fix round 1** (F1 and F8, call 5833). It said the connect hit test needs no DOM measurement.
  The diagram now reads the svg's box at the press, at each move and at the release, and hit-tests at the pointer's own
  diagram point through `toDiagram`. A release still inside the source handle's 12 px hit circle (`HANDLE_HIT_R`) is no
  drag. "Its own step connects" stands: a deliberate release in the body of its own step still connects.
- **Fix round 2 refined it** (review 6133 F1, call 5879, refining call 5833). A press may land anywhere in the 12 px
  circle, whose upper half lies over the step's own body. So a centre-based rule alone let an off-centre press that slid a
  few pixels up write a loop. A release is now a press when EITHER it is inside the hit circle of the handle's centre, OR
  it is within the pointer's slop of its own press point (4 px for a mouse, 10 px for a finger, strictly less, as the
  step move counts it). The link keeps its press point beside the centre, and `linkRelease` takes both and the slop.
  Beyond both, a release in the body of its own step still connects.
- **F9's choice:** a waiting connection whose outcome leaves the draft clears at once and says the cancel word. Since fix
  round 2 (F2) a pointer drag whose outcome leaves the draft clears in the same effect and says the same word. Whether
  Escape ends a connection is `escapeEnds` in `flowCanvas.ts`, whose test fails if it reads "a wire is set" again. During
  a pointer drag the status line says to release over a step (`flowDraggingWords`, F6).
- **F2 (call 5834):** kinds are kept at least 0.06 OKLab from every six-digit hex `--status-*` value of their palette
  (the `colour-mix` tint is skipped), and at least 0.07 from each other and from every account colour, on the shipped
  hex (D-9805). Every palette met 0.06 with no step-down; the closest pair is 0.0600, in dracula.
- **F10:** 5a's walk now asserts the exact number of Tab presses (a step's outcome count plus one), so it fails if
  handles stop being tabbable. Measured: with the handle's `tabIndex` at -1 the four cases of that walk fail.
