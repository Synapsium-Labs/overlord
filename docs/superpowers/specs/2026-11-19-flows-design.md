# Flows: the method a programme follows, as data the operator edits

**Spec** · 2026-11-19 · Status: Draft, for the operator · Owner: the operator · Linear: none · Related:
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` (rings, contexts, the Rejected list),
`docs/superpowers/specs/2026-09-14-review-runs-design.md` (work and review runs), `docs/superpowers/plans/2026-11-19-flows-w1.md`
(wave 1's build)

## In short

ccrc's method — brainstorm, spec, plan, dispatch waves, re-measure wave-done, review, merge — is written today as prose in
three skills and as constants in the server. Nobody can change it without a ccrc release. This design makes the method
**data**: a **Flow** is a graph of **blocks** joined by **outcome edges**, each block carrying the prompt a session is given
when a programme reaches it. ccrc ships **templates** (its own flow, `ccrc`); a plugin may ship more (a lifecycle of its own,
for one). The operator can build a draft by chatting with a session (§14.5), or edit it in the PWA — drag and drop on
the desk, an outline on the phone. The operator publishes immutable versions. A programme **pins** the version it opened
with, and moves to a later one only when the operator asks (§13 Q1). ccrc's fleet protocol (open a run, dispatch,
re-measured wave-done, the review handoff) appears as **locked blocks**: they can be placed, never edited or deleted,
because the server's re-measurement depends on them. Wave 1 builds the definitions, their store and the editor; **nothing
executes a flow until wave 3**, and then in shadow first.

## 1. Context

The operator, 2026-11-18, asked for colleagues to use a lifecycle plugin inside ccrc, then widened it: "the workflows have
to be programmatically managed, to be able to install plugins in the future and modify it. So people can select predefined
[flows: ccrc's own, a plugin's lifecycle] etc." Ruled in the conversation since:

- **The name is Flow.** "Workflow" is Claude Code's own word in ccrc (`server/src/workflows/`, `WorkflowStrip`, `wf_` ids,
  coordinator and worker clause 19) and stays as it is.
- **Flows are per operator** (per installation; ccrc has one operator). **Templates are shared from code**: ccrc's in this
  tree, a plugin's in its own repository.
- **A flow is a graph** — branches and loops, drag-and-drop editing, an editable prompt on every block — not a line of stages.
- **A step is an instruction or a gate, set per block.** A gate is checked by the server from a closed catalogue.
- **The server runs the flow** (approach A below), not generated skills and not a session-side engine.
- **The editor's look** is the mockup approved 2026-11-18, kept in [`docs/design/2026-11-19-flows-design/mockup.html`](../../design/2026-11-19-flows-design/mockup.html)
  (rendered to [`desktop.png`](../../design/2026-11-19-flows-design/desktop.png); not product code): desk tab "Flows" (palette, canvas in a well, inspector of Section cards),
  phone outline with lock marks and live counts, built on `@ccrc/ui`. Its diagram predates §4's wave skeleton; §4 governs.
- Instruction to the builder: implement it, acting as architect and principal engineer, challenging as it goes (§11).

## 2. Measured today

- **The installer names a fixed list.** `_inst_skills` (`ccd/ccrc`) installs coordinator, worker, reviewer, history and
  linear skills into every rostered home. It installs no plugin.
- **The brief's first sentence is a constant.** `WORKER_KICKOFF_PREFIX` and its reviewer twin (`server/src/coord/dispatch.ts`)
  name the `ccrc-worker` / `ccrc-reviewer` skill; the coordinator writes the rest of the brief.
- **The skills mix protocol and method.** The worker's twenty clauses hold both the fleet protocol (`ws/<slug>` branch, ack,
  claims, the done fingerprint, `ccrc test --`) and method (which executor, routing). They are pinned word for word.
- **The run machine is code.** `RunState` and `RunKind` (`shared/api.ts`) with their transition tables; `ACTIVE_RUN_STATES`
  counts the dispatch cap.
- **A plugin on a home fails doctor** for an account that can serve the Overlord (`overlord-mods`, `ccd/ccrc-doctor-checks`),
  because a plugin's hooks can approve what the Overlord's profile denies.
- **The exec surface is closed**: `EXEC_COMMANDS = ['tmux','ccd']`. The server runs no arbitrary command on the fleet.

## 3. Goals, non-goals, anti-goals

Goals: the method is data; the operator can build and refine a draft by chatting with a session or edit it directly in
the PWA; templates ship from code and from plugins; a programme follows one pinned version; gates the server can measure
are enforced; the PWA shows where every programme is on its flow.

Non-goals: multi-user ownership; a hosted service for sharing flows (sharing is a file, §14); a generic workflow
engine for anything but ccrc programmes; replacing Claude Code's own Workflow tool.

Anti-goals — the design has failed, even if it works, if:
- an edited flow can remove or reorder the fleet protocol, and a programme wedges `stale-tip` or skips re-measurement;
- the server gains a way to run arbitrary commands on the fleet box;
- a flow edit changes a programme already running (publishing a version moves no programme; only the operator's
  "Move to vN" does, §13 Q1);
- a second writer appears for a run's state.

## 4. The model (L0, `shared/flows.ts`)

```ts
type BlockKind = 'instruction' | 'skill' | 'gate' | 'protocol';
type Role = 'coordinator' | 'worker' | 'reviewer' | 'operator';
type GateKind = 'approval' | 'pr-state' | 'attested';
type ProtocolStep = 'open-wave' | 'dispatch' | 'verify' | 'review' | 'close-wave' | 'end';

interface FlowBlock {
  id: string;              // stable within the flow: [a-z0-9-]{1,40}
  kind: BlockKind;
  title: string;           // ≤ 80 chars
  role: Role;
  prompt?: string;         // instruction/skill; ≤ PROMPT_MAX chars; {{var}} from FLOW_VARS only
  skill?: string;          // skill: `plugin:skill` or a bare skill name
  gate?: { kind: GateKind; prState?: 'open' | 'merged' };   // gate only
  step?: ProtocolStep;     // protocol only
  outcomes: string[];      // names this block can answer, e.g. ['done'], ['clean','findings']
  at: { x: number; y: number };  // canvas position; layout is part of the document from v1
}
interface FlowEdge { from: string; outcome: string; to: string }
interface FlowDoc { schema: 1; title: string; start: string; blocks: FlowBlock[]; edges: FlowEdge[] }
```

- **Template**: a `FlowDoc` shipped in code, with an id and a version (`ccrc@1`). Read-only. The operator may **hide** one
  (§13 Q2): one hidden list per installation, which changes only the Flows list.
- **Flow**: the operator's, `{ id, title, source?: { template, version } }`, holding one mutable **draft** and any number of
  immutable **published versions** (1, 2, 3…).
- **Pin** (wave 2): a programme's `(flowId, version)`, written once when the programme starts — before its first run,
  because the blocks before `open-wave` (brainstorm, spec, plan) are the programme's too. The operator's "Move to vN" re-pins
  it (§13 Q1); every earlier pin is kept and stays readable, so a pin is a history, not one field.
- **Position** (wave 3): the block a programme is on, with its history.

**One flow covers a whole programme**; the protocol skeleton is **one wave**, and the flow loops through it once per wave
(ruled 2026-11-19 by the builder as architect, answering the builder check's Q1). Each protocol step stands for one fact the
run machine already reports, so wave 3 maps names, never invents them:

| Step | Stands for | `PROTOCOL_OUTCOMES` |
|---|---|---|
| `open-wave` | `POST /api/runs` opened the wave's work run (`planned`) | `opened` |
| `dispatch` | the run reached `dispatched` | `dispatched` |
| `verify` | `/advance` accepted the worker's wave-done fingerprint (`awaiting-review`) | `verified` |
| `review` | the review run closed and the coordinator ruled on its report | `clean`, `findings` |
| `close-wave` | the work run reached `done` | `next-wave`, `last` |
| `end` | the programme ended | (none) |

The **phase** of a block says which part of the wave it belongs to: a protocol block's phase is its rank (`open-wave` 1 …
`close-wave` 5, `end` 6); any other block's phase is the lowest phase of the blocks with an edge into it (0 when it is
`start`, or reached only from phase-0 blocks).
`validateFlow(doc): FlowProblem[]` is pure and lives beside the type. Publish refuses a doc with any problem; a draft may hold
problems (it is a draft). The rules:

1. `start` names a block; every block is reachable from it; ids unique.
2. Every edge's `from`/`to` exist and its `outcome` is one of `from`'s outcomes; each `(from, outcome)` has exactly one edge;
   every outcome has its edge. `end` is the only block without outcomes, and `end` is reachable.
3. **The protocol skeleton is present and ordered**: exactly one block for each `ProtocolStep`. Every edge is one of:
   - **forward**: into a non-protocol block of the same phase as its source;
   - **a step**: into protocol rank r from phase r−1, except `open-wave`, entered from phase 0 or 5, and `end`, from phase 5;
   - **rework**, the one backward edge: from phase 3 or 4 (after verify, after review) into a non-protocol block of
     phase 2 (between dispatch and verify) — the fix round, which must then pass `verify` again.
   Anything else is a problem naming the edge.
4. Protocol blocks have no `prompt`, `skill` or `gate`; their outcomes are exactly `PROTOCOL_OUTCOMES[step]`.
5. A gate's kind is from `GATE_KINDS`; `pr-state` names a state; `approval` has role `operator`, and no other block does (the
   operator answers only gates). A gate carries no `prompt`: a prompt is an instruction's or a skill's.
6. `{{var}}` names only `FLOW_VARS` (`plan.path`, `wave.tasks`, `run.id`, `programme.slug`, `review.report`).
7. Sizes: ≤ 60 blocks, prompt ≤ 4000 chars, title ≤ 80, and a block's `at.x` and `at.y` each from 0 to 10000 (D-9210), so an
   imported file can neither size the diagram past any screen nor draw a block off its edge.
8. `requires` (§14.3): each entry's `package` and `version` use the kit's route grammar, its `source` is 1 to 96 characters
   of the same name class, no `package`/`source` pair appears twice, there are at most 20 entries, and `package` is never the
   built-in `ccrc`. *As built (`plans/2026-12-16-kit-w6-flow.md`, Kit wave 19, D-9835):* like rules 1 to 7 it runs at
   publish; the parser checks shape only. Neither `package` nor `source` holds an `@`, since the store's name is composed
   `<package>@<source>` and an `@` inside either would make it ambiguous.

Every list here (`BLOCK_KINDS`, `ROLES`, `GATE_KINDS`, `PROTOCOL_STEPS`, `FLOW_VARS`) is derived once from its type, per the
single-definition rule.

## 5. How a flow runs (approach A, waves 2–4)

- **Protocol blocks are observations, never acts.** The engine moves a programme past `dispatch`, `verify` or
  `review` when the run machine reports that transition. It never writes a run's state: the run routes stay its one
  writer.
- **An instruction or skill block** is entered live by sending its prompt (vars filled, the role's kickoff prefix first)
  to the role's session by mail — the path briefs take today. In wave 3b, only the programme's bound coordinator, checked
  by its current UUID (D-8985), reports a declared outcome through the box-token door
  `POST /api/coord/programmes/:slug/flow-outcome` (D-8896). The L1 `decideOutcome` checks the pinned version and returns
  the next block and what entering it would do; wave 3b records that in shadow without sending a prompt.
- **A gate** is measured by the server: `approval` raises a Waiting-on-you item and passes when the operator ticks it;
  `pr-state` reads the PR phase ccrc already measures. **`attested`** is the honest name for "a command passes": the session
  reports the outcome with evidence and the server records who attested it. The server never runs the command (§2, the
  closed exec surface).
- **Shadow first.** Wave 3 records where each programme *would* be and what it *would* send, beside what the coordinator
  actually did, until the operator arms it — ccrc's usual shadow → live lane.

## 6. Templates and plugins

- `ccrc@1` lives in `server/src/flows/templates.ts` and is **descriptive**: its prompts are one-line summaries of
  today's method and say so, because nothing reads them before wave 3 and a word-for-word copy of the skills' clauses would
  be a second copy of pinned text. Wave 2 moves the method half of the clauses out of the skills into **`ccrc@2`**, the
  one copy (characterization tests first); an operator's copy of `ccrc@1` then shows "template moved to v2" (builder check Q5).
  *As built (`plans/2026-11-19-flows-w2.md`, D-8893):* wave 2 does not move the clauses; `ccrc@2` and the split ship with
  the wave that sends the composed brief live, because removing the method from the skills before then removes it from
  every session. Until then `ccrc@1` stays the only template.
- A plugin contributes templates as `flows/*.json` in its own tree (wave 6, which is Kit wave 19). ccrc's repository is
  public, so no private plugin's template, name or marketplace is ever written here.
  *As built (`plans/2026-12-16-kit-w6-flow.md`, Kit wave 19, D-9839):* a template file is `flows/<stem>.json`, a shared flow
  file (§14.1) with an optional `template` key (a version, default 1, and a note of up to 200 characters). Its id is
  `<package>:<stem>`, it is listed beside `ccrc@1` with its package named, and a file that does not read or breaks a rule is
  listed as skipped with its reason. Hide applies by id (§13 Q2). The catalogue's package source is a port with no adapter
  until Kit's install path (wave 25) first reads a package's contents: the fleet box holds no package tree today.
- A flow lists the plugins it needs (§14.3). Kit's store is the one install path (Kit design K16), so there is no second
  install verb here: a flow's `requires`, and the plugin of every `skill` block, join the kit of the sessions a programme's
  runs are given, per session and never by enabling a plugin in the home (the `overlord-mods` check stays green). Wave 6
  is Kit wave 19, and it shrinks to that. *As built (D-9836):* the flow layer is resolved at every read, never stored.

## 7. Storage (coord.db; context C5 Coordination)

Two tables, one writer (`CoordStore`, through `server/src/flows/flowsStore.ts`): `flows (id, title, sourceTemplate,
sourceVersion, draft, createdAt, updatedAt)` and `flow_versions (flowId, version, doc, publishedAt, PRIMARY KEY (flowId,
version))`. Docs are stored as JSON.
**A read checks shape, never policy**: `parseFlowDoc` answers a row that does not parse, or whose shape (or `schema` number)
it does not know, as `unreadable`, never folded into absent. The rules of §4 run at publish only, so tightening them later
never turns a published version unreadable; a change to the document's shape bumps `schema`, and the parser keeps reading
every `schema` it ever shipped (builder check Q2). A published version is never updated. Deleting a flow any programme
pins is refused with its own word, `flow-pinned` (409, with "pinned by N programmes"), and deletes nothing (wave 2);
deleting a flow nothing pins deletes its published versions with it and clears it as the default, and the console says
both. Wave 2 adds `flow_settings` (one row: `defaultFlowId`, the flow new programmes pin) and the programme's pin,
`programs.flowId` and `programs.flowVersion`, written by the programme row's creator. Wave 3b adds the append-only
`flow_outcomes (id, program, flowId, version, blockId, outcome, nextBlock, wouldSend, byId, at)`, indexed by programme,
flow and time. The programmes read selects the latest outcome per programme and flow. A deleted flow's outcomes remain
as history; its auto-incremented ID is never reused. coord.db's snapshot carries every Flows table (wave 17 added the pin
history, `flow_pin_moves`; `plans/2026-12-15-kit-flows-move-vn.md`).
*As built (`plans/2026-12-15-kit-flows-w5b.md`, Kit wave 18, D-9801):* the hidden templates list (§13 Q2) is one more table,
`flow_hidden_templates (template TEXT PRIMARY KEY, at INTEGER NOT NULL)`, one row per hidden template id, so every version of
a hidden template stays hidden. `flowsStore.ts#setTemplateHidden` is its one writer, and the list answer is its one reader.

## 8. Doors (all session-gated operator doors; no box token)

`GET /api/flows` (the operator's flows and the templates), `GET /api/flows/:id` (draft, versions, problems),
`POST /api/flows` (new, empty, from a template, or from an imported file's document, §14.1), `PUT /api/flows/:id/draft` (save; returns problems),
`POST /api/flows/:id/publish` (refuses with the problems), `DELETE /api/flows/:id` (refused `flow-pinned` while a programme
pins the flow, wave 2), `GET /api/flows/:id/versions/:v`, and `PUT /api/flows/default` (wave 2: `{ flowId }`, the flow new programmes pin, or
null; refuses a flow with no published version).
Registered from `server/src/flows/routes.ts`, a lane source the box-token census reads with a hand-kept `FLOW_DOORS`.
*As built (`plans/2026-12-15-kit-flows-w5b.md`, Kit wave 18, D-9801):* `PUT /api/flows/templates/hidden` (`{ template, hidden }`)
hides or shows one template in the Flows list. It asks the account gate with no step-up, so it refuses `auth-off` while
sign-in is dark, and it changes no flow or programme. `GET /api/flows` answers the list as `hiddenTemplates`.

## 9. The PWA

Desk: a **Flows** tab — the operator's flows and the templates; a flow opens in an editor of Section cards: the diagram
(blocks at their stored places, outcome edges drawn from the blocks' geometry, locked protocol blocks dashed and matte, a
fix round dashed in the attention hue), the outline of steps, and an inspector (kind, role, skill, gate, prompt in mono,
outcomes), with Save draft and Publish. The problems `validateFlow` finds are listed live. Phone: the same editor as an
outline; Flows is not on the phone bar (its six doors are full) and is reached through the palette's "Go to Flows".
Refined's desk bar draws the Flows tab from 1200 px wide; below that it leaves Flows off, with or without the Overlord's
door, so the default bar keeps its five uncrowded tabs, and a desk reaches Flows there through the palette too (D-9209).
Wave 1's diagram takes no input — the outline selects — and kinds are told apart by label and shape; the canvas wave adds
dragging, selection on the canvas, kind colour tokens (generated with the theme seeds, through the contrast gate; account
hues stay accounts') and live positions (a breathing dot on a block).
*As built (`plans/2026-12-15-kit-flows-w5b.md`, 5b):*
- **Selection** on the canvas goes through the editor's one selection; the diagram keeps no copy.
- **Connecting**: each outcome has a handle on its step's bottom edge. A drag from it to another step connects that outcome
  there; so do Enter, Space or a click on the handle followed by a press on the step. Escape, or a second press on the
  same handle, cancels, and the diagram's status line says each step. A release still on the handle (inside its hit
  circle) is no drag, and a release strictly within the pointer's slop of its own press point is no drag either (under 4 px
  for a mouse, under 10 px for a finger, the slops the step move uses). A release in the body of its own step beyond both
  still connects, as a loop. The drop is where the pointer is.
- **Kind colours**: each kind has a `--kind-*` token. The theme seeds generate it in ten palettes; the two hand-tuned
  palettes, which have no seeds, carry hand values (D-9800). The contrast gate holds each at 3:1 on the surface and on the
  raised surface, and no kind takes an account or a status colour of its own palette (kept apart by value, D-9805).
- **Live positions**: a pinned flow's diagram draws a breathing dot where each programme stands, from the one programmes
  read. A programme on `end` is a still dot, and one on a step the draft no longer has is listed but not drawn (D-9803).
- **Hide a template** (§13 Q2): Hide on each template in the Flows list, and "Show hidden" brings it back.

## 10. Waves

1. **Definitions.** `shared/flows.ts` (model, lists, validator), `ccrc@1` template (descriptive), coord.db tables,
   `CoordStore` methods, the doors, the PWA Flows tab: list, create from template, outline editor (edit block, add block,
   connect outcomes), read-only diagram, validate, publish. Nothing executes.
1b. **Share** (§14.1): export a published version to a file, import a file as a new flow's draft. Nothing executes.
2. **Pins and the brief.** Split protocol from method in the three skills (characterization tests first); programmes pin a
   version; dispatch composes the brief from the pinned flow, shadow-compared to today's. *As built
   (`plans/2026-11-19-flows-w2.md`):* the operator names a default flow; a programme pins its newest version at the
   programme row's first write; every dispatch whose brief is queued records a `flow-brief:` shadow event (a dispatch
   whose `/clear` was refused queues no brief and records none). The skill split moved to the wave that
   sends the composed brief live, because removing the method from the skills before then removes it from every session.
3. **The engine, shadow then live**: positions, the outcome door, instruction and skill blocks. *As built so far
   (`plans/2026-11-20-flows-w3a.md`, 3a):* a programme's position on the protocol blocks, derived from its runs on every read
   and shown on the flow's page. 3b (`plans/2026-11-20-flows-w3b.md`): the outcome door, as
   `POST /api/coord/programmes/:slug/flow-outcome` (the programme's bound coordinator by current UUID, D-8985; instruction
   and skill blocks only), records in shadow what the engine would do next. Going live is the operator's arm, after the
   shadow has run.
4. **Gates**: approval, PR state, attested. *As built so far (`plans/2026-11-20-flows-w4a.md`, 4a):* `attested`, through the
   outcome door with required evidence (one to 2000 characters), recorded with who attested it and never run; approval and
   PR state are 4b (D-8897).
5. **The canvas**: drag and drop, connect by dragging, live positions. *As built so far (`plans/2026-11-20-flows-w5a.md`, 5a):*
   moving a step by pointer or keyboard, with no library; connecting and live positions are 5b (D-8898).
   *As built (`plans/2026-12-15-kit-flows-w5b.md`, 5b):* connecting by drag with its keyboard twin, selection on the
   canvas, the kind colour tokens and live positions, still with no library (§9). The canvas wave is complete.
6. **Plugins**: per-session loading, plugin templates, `requires` and the confirm-to-install screen (§14.3). This wave is
   Kit wave 19 (Kit design K16: Kit's store is the one install path, so the wave shrinks to a flow's `requires` joining the
   kit). *As built (`plans/2026-12-16-kit-w6-flow.md`, Kit wave 19):* everything in it but the install: `requires`, the flow
   layer, the refusals, and package templates with their source unwired (§6, §14.3). The install verb and the confirm screen
   are Kit's open-install wave 25.
7. **Harnesses** (§14.2), once the harness adapter seam exists: capability tables, derived support levels, the policy hook.
8. **Managed flows** (§14.4): the managed door and read-only managed flows.

Placed by the operator's rulings of 2026-11-25 (§13), not numbered above: **Move to vN** (Q1), a small wave of its own after
3b, beside 4b; **Hide a template** (Q2), small, in any later wave.

## 11. Challenges the design answers (principal engineer's notes)

- **"Command passes" as a server gate was refused**: it would open the closed exec surface. It became `attested`.
- **Protocol blocks are observations**: otherwise the flow engine becomes a second writer of run state.
- **Flows join C5 Coordination, not a twelfth context**: a flow is the method coordination follows, its only consumer
  is coordination, and a new context would add a map row, an id and a boundary with nothing on the other side of it.
- **The step is `verify`, not `wave-done`**: it stands for the server's re-measurement accepted, and `wave-done` is the
  worker's mail subject, spelled once (`shared/api.ts#WAVE_DONE_SUBJECT`).
- **`FlowRole` reuses `FleetRole`** (`shared/fleetRoles.ts`, the one role vocabulary) for the three session roles and
  adds only `operator`, who is no session.
- **Layout lives in the document from v1**, so the canvas wave needs no migration.
- **Drafts may be invalid; versions may not**: editing stays fluid, and only what a programme can pin is held to the rules.
- **No auto-merge of template updates**: a copy shows "template moved to vN" and a diff; merging an operator's edited prompt
  silently is how a method changes nobody chose.
- **Wave 1 executes nothing**: the definitions and the editor are useful and safe alone, and the risky part ships in shadow.
- **The canvas is wave 5, not wave 1**: the outline edits the whole graph on any screen, and a drag-and-drop library is a
  dependency decision worth its own measurement (bundle, accessibility, licence).

## 12. Rejected

Renaming Claude Code's "workflow" in ccrc; compiling flows into generated skills; a session-side engine; a server-run command
gate; editable protocol blocks; per-home plugin enablement.

## 13. Waiting on you

- Q1 (ruled by the operator 2026-11-25: yes, a running programme may move to a newly published version; this replaces the
  draft's "only new"). The §3 anti-goal holds because the move is the operator's explicit act: publishing a version changes
  no running programme by itself.
  - **The act**: "Move to vN" on a programme re-pins `(flowId, version)` and keeps the pin history; every earlier pin stays
    readable.
  - **Where it lands**: the current block is mapped by id. If vN has no block with that id, the operator picks the target
    block before the move. Protocol blocks are in every version, so a programme on one always maps.
  - **Timing**: between waves and mid-wave. The run is untouched, because protocol blocks only observe the run machine and
    never write it. A brief already sent keeps its words; the new prompts apply from the next block entered.
  - **Before confirming**: a preview of the changed prompts and removed blocks, and the harness support level recomputed for
    vN once §14.2 exists. The move is shadow-then-live, like the rest of the engine.
  - **Placement**: its own small wave after 3b, beside 4b (§10).
- Q2 (ruled by the operator 2026-11-25: yes). A Hide action on each template in the Flows list, with "Show hidden" to bring
  it back; one hidden list per installation, like flows. Hiding changes only the list: a flow copied from a hidden template
  keeps working and still gets its "template moved to vN" notice. Small; it fits any later wave (§10).
  *As built (`plans/2026-12-15-kit-flows-w5b.md`, Kit wave 18):* Hide and Unhide on each template, and "Show hidden (N)".
  The "template moved to vN" notice does not exist until `ccrc@2` ships (D-8893), so the rule is held by construction: the
  hidden list's one reader is the list answer, the template catalogue never reads it, and a hidden template can still be
  copied (D-9802).
- Q3 (ruled by the operator 2026-11-19: anything may be added, with a notice that the source is unknown and an offer to
  trust it; once trusted, it is not asked again). The confirm screen marks a package from an unknown source and offers
  "Trust this source"; a trusted source is never asked about again, and the confirm screen still lists what each package
  brings. A deployment may route acceptance to someone else through the policy hook (§14.2).

## 14. Sharing, harness support and required plugins (added 2026-11-19)

The operator, 2026-11-19: flows are shared between users, for now simply as a saved JSON file; a flow may require plugins,
and the user confirms installing them, with the UX done properly; every flow states which harnesses it supports. These
fields are **additive** to `FlowDoc` (`schema` stays 1, absence permits: no `harnesses` reads as "Claude Code, supported",
no `requires` as "none"), and each lands with the wave that reads it.

### 14.1 Sharing (wave 1b)

- **Export** writes one published version as a file: the `FlowDoc` plus `{ exportedFrom: { title, version } }`. Drafts are
  not exported: only what passed the validator leaves.
- **Import** reads a file into a **new flow's draft**, never a published version. The file is untrusted input: it passes the
  same `validateFlow` (sizes, protocol skeleton, `FLOW_VARS`), a byte cap on the whole file before parsing, and refuses an
  unknown `schema`. Protocol blocks in the file are checked like any draft's.
- **The operator reads before publishing.** A shared prompt becomes what a session is told, so the import screen lists every
  block's prompt and every `requires` entry before the draft opens. Publishing stays the operator's act.

### 14.2 Harness support (wave 7)

A flow states, per harness, one of three levels:

| Level | Means | Who sets it |
|---|---|---|
| `supported` | every block works on it | derived |
| `limited` | it runs, with a listed limitation per block that needs a capability the harness lacks or provides weakly | derived, the author may add notes |
| `excluded` | the author does not consider it | the author only |

- **Derived, not declared.** Each block kind and gate needs capabilities (`skill`, `pre-tool-hook`, `approval-answer`, …);
  each harness adapter publishes a capability table (`full`, `weak` with a reason, `none`). A pure L1 decider compares them,
  so a harness update that closes a gap changes the level without anyone editing a flow. The author can only narrow:
  exclude a harness or add a note, never mark a gap as supported.
- **The harness is chosen per programme** and pinned with its flow version. The level is computed then and kept: a later
  capability change shows a notice on the running programme and applies only to new pins (the §3 anti-goal: an edit never
  changes a programme already running).
- **Limitations are shown, then decided.** Choosing a `limited` flow for a programme shows its limitations and asks for a
  confirmation. On a single-operator install the operator is the one who confirms. A policy hook (configuration, or the
  existing policy-decision-point seam) may instead refuse `limited`, route the confirmation to someone else, restrict the
  harnesses offered, and refuse or route a package install (§14.3). ccrc decides nothing about who that is.
- **Wave 7 waits for the harness adapter seam**; it adds capability tables and levels to it and does not build it.
- **One policy, a shim per harness.** Guards that run before a tool call are written once on the server (today's
  `approvalguard.ts` and the Overlord's deciders). Each harness gets a thin shim (a hook or plugin that asks the server),
  installed by the adapter. Where a harness has no hook, or one with a known gap, its table says `weak` or `none` and the
  level follows. Pre-prompt checks (what ccrc sends a session) need no harness support, because ccrc composes those prompts.

### 14.3 Required plugins (wave 6)

- `requires: { package, source, version? }[]`. A **package** is ccrc's harness-neutral unit: a manifest (name, version,
  harnesses, signature), flow templates, MCP servers, skills, and a part per harness that the adapter's `install` turns into
  that harness's format. A Claude Code plugin is a package with one `claude-code` part, so today's plugins need no repackaging.
  Every `skill` block's `plugin:skill` adds its package automatically. Authors list only packages no block names (hooks, MCP
  servers).
- **Signatures** are checked by ccrc before install, against publisher keys the operator trusts (Settings). An unsigned
  package installs only if the operator has allowed unsigned packages from that source.
- **If Claude Code cannot load a plugin for one session only** (the wave 6 measurement fails), wave 6 stops there and comes
  back to the operator as a decision; it does not fall back to enabling plugins for a whole home. *Superseded: K16 makes the
  per-session load Kit's, so this measurement and stop are not this wave's; see the as-built paragraph below.*
- A flow with an unmet requirement can be edited but **not published or pinned**, and shows "needs N plugins · Install".
  *Superseded: Publish, naming the default and Move refuse it, but a first pin follows the default unchecked, versions
  published before are not re-checked, and no Install is drawn until wave 25; see the as-built paragraph below.*
- **The confirm screen** lists, per plugin: name, source, version, already installed or not, and what it brings (skills,
  agents, MCP servers, hooks). **Hooks get a warning line**, because a plugin's hook can approve what a guard denies (§2,
  `overlord-mods`). Buttons: "Install and continue", and "Continue without" (the flow stays blocked).
- **The install is a server-composed `ccd` verb** with validated arguments (the exec surface stays closed): it adds the plugin
  to the operator's allowlist, installs it, and re-measures that it is present. The PWA shows its progress like any job.
  Loading stays per session; enabling a plugin for a whole home stays rejected (§12).
- **A plugin declares its harnesses too.** Its parts per harness feed the same capability tables, so a flow's level
  accounts for the plugins it requires.

*As built (`plans/2026-12-16-kit-w6-flow.md`, Kit wave 19; wave 6 is Kit wave 19, and Kit's store is the one install path,
K16):*
- **The requirement** is `requires: { package, source, version? }[]`, optional and additive, `schema` still 1. An empty list
  is not carried, so a document with `requires: []` and one without are the same canonical text. Publish rule 8 (§4)
  checks it (D-9835).
- **Resolution** happens at every read, never stored. A `requires` entry names the store package `<package>@<source>`. A
  `skill` block's `plugin:skill` names the one store package of that plugin name, and a `requires` entry settles which
  source when two share it. The built-in `ccrc` and a bare skill name need nothing. A package the flow names and the store
  cannot serve is a **need**, of five kinds: `absent`, `not-seeded` (a store never seeded, whose remedy is the seed),
  `ambiguous`, `untrusted-source`, `other-version`. The store rule
  is the kit decider's own, called by both. The met packages join the kits a dispatch mints for a programme's runs (workers
  and reviewers); a coordinator, a console create, the Overlord and a hand run get no flow layer. An unmet need never
  refuses the kit (D-9836, the coordinator's call 5958): it is left out of the kit, journalled by the dispatch as
  `kit-flow-needs:<n>`, and named in the drift's flow line, so the role and project layers always compose, with one
  exception. A flow whose met packages push the encoded route past `KIT_ROUTE_MAX_BYTES` makes the mint answer
  `too-large`: the whole kit is omitted and journalled `kit-omitted:too-large`, without `kit-flow-needs`. That limit is
  known, and the follow-up `kit-flow-budget-1` (Publish, the default and a move refuse a version whose flow layer alone
  cannot fit the budget) is owed before any Kit launch row goes Live. A pin or version that cannot be read refuses the kit
  `flow-unreadable`.
- **Three refusals** (D-9837): Publish, naming a flow the default, and Move to vN refuse a version with needs,
  `needs-packages` (409) with the list, and a version whose needs cannot be read because the kit store cannot be read,
  `store-unreadable` (503) with why. A move is refused at its preview, and again at its apply if the store changed in
  between. A draft with needs can be edited and saved, and shows "needs N plugins". A
  programme's first pin follows the default unchecked, and versions published before this wave are not re-checked, because
  the rules run at publish only (§7); at a dispatch their unmet needs are left out of the kit, never refuse it.
- **Open Kit until Install a package** (D-9838): the needs line names each package's remedy ("not in the kit store", or
  "its source is not trusted") and offers Open Kit. No Install button is drawn that does nothing.
- **Not built here:** the install verb and its confirm screen (the bullets above on signatures, the confirm screen and the
  `ccd` verb) are the open-install spec's wave 25 (`2026-12-08-kit-open-install-design.md`), through Kit's one install path,
  not a second one.

### 14.4 Managed flows (wave 8)

- A deployment that runs many ccrc servers may push flows into each one as **managed** flows: read-only there, labelled
  with their manager, versioned and pinned like any flow. The operator can copy one into a flow of their own unless the
  policy hook forbids it.
- They arrive through one new door with its own credential (not the operator's session, not the box token). It is a door
  like any other: it joins the door census, and `CoordStore` stays the one writer of the flow tables.

### 14.5 Authoring a flow in session chat

The operator can describe a method in plain language in a session they are already chatting with, refine it over
several turns, and get a reviewable flow draft without recreating blocks and edges in Settings or editing JSON by hand.
For example: "Start from the standard flow. If review finds issues, send them back to the worker and run review again."
The console editor remains a full alternative, not a prerequisite for authoring.

The initial design uses the existing `FlowDoc` and the draft-import path (§14.1): the session prepares a proposal, and
Overlord validates it and shows the graph, prompts and package requirements before the operator accepts it as a draft.
Validation errors must be specific enough to take back to the chat and fix. Model output is untrusted data, not an
authorization: it cannot write a flow directly, unlock protocol blocks, install packages, publish, set a default, or
move a running programme. Publishing still requires the operator's separate step-up for the exact draft shown.

Acceptance: from a normal session conversation, create and refine a branching flow, bring it into Overlord for review
without manually reconstructing it, and publish it by the existing operator action. Before that action no new version
exists, and publishing by itself changes no running programme's pin. The build plan will settle how the proposal opens
in the review screen; it does not need a new model provider or chat surface.
