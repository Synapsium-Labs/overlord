# Kit wave 19: a flow's packages join the kit, and packages contribute flow templates

Plan: `docs/superpowers/plans/2026-12-16-kit-w6-flow.md` (tasks 1 to 10, and the `server.ts` wiring done last).
Specs: `docs/superpowers/specs/2026-11-27-kit-design.md` (W6, K16, §9 anti-goals) and
`docs/superpowers/specs/2026-11-19-flows-design.md` (§3 anti-goals, §4, §6, §9, §10 item 6, §14.3). This wave is the Kit
spec's W6 and Flows wave 6, and it carries review 6155's F1 to F7 from wave 18 (`flows-w5b.md`).

## In short

A programme's pinned flow is now the kit's third layer, after the role and project layers.

- **A flow names the packages it needs.** `requires` lists `{ package, source, version? }` entries. A skill step's
  plugin names one too.
- **The flow layer joins the kit at the mint.** A dispatched run's kit gets the flow's packages through the one decider,
  `decideKit`. Only packages the kit store holds, from a trusted source, at the named version, join. An unmet need never
  refuses the kit (the coordinator's call 5958). It is left out, journalled by the dispatch (`kit-flow-needs:<n>`) and
  named in the drift's flow line. A pin or version that cannot be read refuses the kit (`flow-unreadable`).
- **A flow the store cannot serve can still be edited.** Publish, naming it the default for new programmes, and Move to vN
  refuse with `needs-packages` (409). The editor says "Needs N plugins", names each package's remedy and offers Open Kit.
  The Publish button stays off while needs stand. Installing a package is wave 25, so no install button or verb exists.
- **Packages contribute flow templates.** A package's `flows/<stem>.json` is listed beside ccrc's own, as
  `<package>:<stem>`. A file that does not read or breaks a rule is listed as skipped, with its reason. The package source
  is a port with no adapter until wave 25, so today's list is ccrc's own templates only.
- **The Kit place shows the flow layer.** Each drift row names its session's flow layer and needs. The Layers list draws
  one read-only row per pinned flow version, naming its programmes.
- **Wave 18's carries are done.** The diagram's dead-link and pointer-cancel fixes are in, its short-slide tests now
  convert from screen to diagram coordinates, and the kind-token comments are corrected. Review 6117's F7 (unhide a stale
  hidden template id) is taken here.

## 1. What changed

### The requirement and rule 8 (D-9835)

- `shared/flows.ts`: `FlowRequirement`, `FlowDoc.requires?`, and `FLOW_LIMITS.requires = 20`. `parseFlowDoc` reads
  `requires`. An empty list is not carried, so `[]` and an absent field give one canonical text.
- Publish rule 8: package and source match Kit's name grammar (`KIT_ROUTE_NAME_RE`, up to 96 characters), no pair twice,
  at most 20 entries, and never the built-in `ccrc`. Like rules 1 to 7, it runs at publish only.
- `flowPackageNamesOf(doc)` (`shared/flows.ts`) is the one reader of how a flow names packages: its `requires` entries,
  and the plugin of each `plugin:skill` step. The server's flow layer and the Flows screen's Plugins section both use it.

### The flow layer (D-9836)

- `server/src/kit/decideKit.ts`: the store rule is extracted as `storeGapsOf(names, store)`, and `decideKit` asks it. One
  observable change: the refusal's package lists are now sorted and unique, where they were in insertion order.
- `server/src/kit/flowLayer.ts`: `flowLayerOf(doc, store)` answers `{ packages, needs }`. `packages` are met store names
  only. A need is `absent`, `ambiguous` (two or more store packages share the plugin name, with its candidates),
  `untrusted-source` or `other-version`. A `requires` entry settles which source a skill step's plugin comes from. The
  built-in ccrc and gateway packages need nothing.
- `server/src/kit/flowLayerRead.ts`: `flowLayerOfProgramme`, `pinnedFlowLayersOf`, `sessionFlowView` and `flowNeedsOf`
  read a programme's pin, the pinned version and the store. No second reader of a programme's pinned flow exists. An
  ended programme is skipped.
- `server/src/kit/kitRoute.ts` and `kitDispatch.ts`: `kitRouteForDispatch` passes the run's programme, so the dispatch
  mints that programme's flow layer into the kit. `server/src/coord/dispatch.ts` journals `kit-flow-needs:<n>` beside the
  minted kit. A coordinator, a console create, the Overlord and a hand run get no flow layer.
- `kitStoreOrNull(db)` and `flowNeedsPortOf(db)` in `kitDispatch.ts` are the one store read behind the mint, the drift and
  the Flows doors' needs port.

### The three refusals (D-9837)

- `needsRefusalOf(view)` (`server/src/flows/doors.ts`) is the one rule. Needs answer `needs-packages` (409) with the needs
  and "needs N plugin(s)". A store that cannot be read answers `store-unreadable` (503). A flow that names no package is
  never checked against the store.
- Publish asks it for the shown draft, `PUT /api/flows/default` for the newest version, and `decideMove` for the `to`
  version only (a programme may leave a version whose needs stand).
- The default door refuses a newest version it cannot read: `conflict` (409) for a stored document that does not parse,
  and `unavailable` (503) for a version row it cannot find. Both go through `versionDocOf`, the move door's reader, now
  shared (fix round 1 of task 4).
- `GET /api/flows/:id` and `PUT /api/flows/:id/draft` answer `needs` for the draft.
- A programme's first pin still follows the default inside its row's insert, unchecked. Versions published before this
  wave are not re-checked: rules run at publish only (spec §7). At a mint, their unmet needs are left out of the kit.

### The Flows screen (D-9838)

- The needs block names each package's remedy and offers Open Kit, a link to `/kit`. A refusal from Publish, the default
  or Move shows the same block.
- The Publish gate is a pure function, `flowPublishGated` (`pwa/src/flows/flowWords.ts`). Publish is off while the saved
  draft has needs or its needs read was unreadable. A dirty draft saves first and does not publish if the save answers
  needs.
- The Plugins section edits `requires` entries and lists, under From steps, the plugins the steps name, read through
  `flowPackageNamesOf`.
- Template rows name their package. A skipped-templates line lists files that could not be offered. Show hidden lists a
  hidden id no template carries any more as "no longer offered", with Unhide (review 6117 F7).
- `flowNeedWords(n, at)` takes a place, `flows` by default or `kit`. Only the pointer clause changes ("trust it on the Kit
  page" in Flows, nothing on the Kit page; "name one in Flows, under Plugins" on the Kit page).

### Package templates (D-9839)

- `server/src/flows/templates.ts`: `packageTemplatesOf(files)` reads each `flows/<stem>.json` (stem `[a-z0-9-]{1,40}`)
  through `readFlowFile`, then its optional `template` key (`version`, default 1, and `note`, up to 200 characters), then
  `validateFlow`. Every reject is a skipped entry with its reason, and so is a second file with the same id.
- `templateCatalogueOf(files)` is ccrc's own templates followed by the packages'. `findTemplate(catalogue, id, version?)`
  is the one finder. With no version it now picks the highest version; it used to pick the last in list order.
- `decideCreate` and `decideTemplateHidden` take the catalogue. A copy of a package template records
  `source: { template, version }`, as a ccrc copy does. Hide applies by id, in the one list per installation.
- `FlowsRouteOpts.packageTemplateFiles` is the port, with no adapter until wave 25. `GET /api/flows` answers
  `skippedTemplates`.

### The drift and the Kit place (D-9836)

- `server/src/kit/driftOf.ts`: a row's kit is decided with the union of its session's flow layers' met packages. A flow
  view that cannot be read makes the row `unmeasured` (`kit-refused:flow-unreadable`), as the mint refuses it. The row
  carries `flow`.
- `server/src/kit/routes.ts`: `GET /api/kit/drift` reads `sessionFlowView` per live session, and `GET /api/kit` answers
  `flowLayers` (rows, or `{ unreadable }`). Both go through the `flowReads` port; absent, both answers are as before.
- `pwa/src/kit/kitWords.ts` and `KitScreen.tsx`: `driftFlowLinesOf` draws the flow lines under a drift row's head, and
  `flowLayerRowsOf` draws read-only rows keyed `flow:<id>@<version>`, after the project rows, each with
  "Set by the flow; edit it in Flows." and its programmes. `driftRowOf` reads `flow` only through `reviveDriftFlowView`
  and drops one that does not revive.

### The composition root

`server/src/server.ts` changes in three places only: the `flowNeedsPortOf` import, `needsOf` on `registerFlowsRoutes`, and
`flowReads` on `registerKitRoutes`. The file was claimed by another session. When the coordinator ruled, the holder was
claim 11078. By the time the wiring was due that claim was gone, and the file was held by claim 11155. The peer packet
went to the current holder with the exact hunk against `origin/main`, and the holder agreed. It moved one of its own
changes off the line next to the import, and measured a clean three-way merge. The edit was made after that answer.

### Wave 18's carries (review 6155)

- **F1:** the short-slide tests now convert the press through the diagram's box, so an off-centre press is a real case.
- **F2:** a dead link is cleared whether or not it was off (`FlowDiagram.tsx`'s `deadLink`).
- **F3, F4, F5:** wave 18's note now says "not distinguishable under act()", its ink-distance sentence adds tokyo-night
  (0.0074) and catppuccin-mocha (0.0084) and drops the gate, and it says "at least the slop". The Flows spec's §9
  Connecting paragraph gains the slop arm.
- **F6:** the kind-tokens comments state the measured count and attribute it to review 6155.
- **F7:** `onPointerCancel` checks the pointer id, and the dead `said` is gone.
- Of wave 18's open follow-ups, review 6117 F7 is taken (above), because the Flows screen's hidden list was already being
  changed. The rest stay open (section 7).

### The Flows spec

§4 gains rule 8. §6's plugin bullets and §10 item 6 say Flows wave 6 is Kit wave 19 and the install path is Kit's store
(K16), with as-built lines for package templates and the flow layer. §14.3 gains an as-built paragraph: the requirement's
shape and rule 8, resolution and needs, the three refusals, Open Kit until wave 25, and that the install verb and its
confirm screen are wave 25. §9 gains the slop arm.

## 2. The migration

None. `requires` lives inside a flow's document, which is stored as JSON, and nothing else gained a column. No migration
slot was taken.

## 3. Guards measured red

Each line names the change removed and what went red; each was restored and measured green.

| Guard | Removed | Red |
|---|---|---|
| Rule 8's source grammar | the `KIT_ROUTE_NAME_RE` check on `source` | 1 failed, 74 passed (`flows-model`) |
| A `requires` entry settles a skill's plugin | the tie-break | 2 (`kit-flow-layer`) |
| The store's trust check | `storeGapsOf`'s trust arm | 6 (`kit-decide`, `kit-flow-layer`) |
| An unmet name never reaches `decideKit` | an absent `requires` name added to `packages` | 1 (`kit-flow-layer`) |
| The mint refuses a flow it cannot read | `flow-unreadable` ignored | 2 (`kit-route`, `coord-dispatch-kit`) |
| The flow layer joins the minted kit | `flowPackages: []` | 3 (`kit-route`, `coord-dispatch-kit`) |
| The dispatch journals unmet needs | the journal line | 1 (`coord-dispatch-kit`) |
| Publish refuses needs | its needs check | 3 (`flows-routes`, `flows-doors-account-gate`) |
| The default refuses needs | its needs check | 3 (same files) |
| Move refuses the target's needs | `decideMove`'s check | 5 (`flows-move` 3, `flows-move-route` 2) |
| Move reads the target's needs | the route passing `toNeeds: null` | 2 (`flows-move-route`) |
| The default refuses a version it cannot read | the old `'doc' in version` branch | 2 (`flows-routes`) |
| A package template is validated | `validateFlow` replaced by no problems | 1 (`flows-package-templates`) |
| The drift's flow layer decides the kit | `flowPackages: []` in the drift's `decideKit` call | 2 (`kit-routes`) |
| A drift row with an unreadable flow is unmeasured | the `flow-unreadable` branch in `driftOf` | 2 (`kit-drift`, `kit-routes`) |
| The needs port reads the store | `flowNeedsPortOf` answering an empty store | 4 (`kit-flow-needs-port` 2, `flows-needs-composed` 2) |
| The server wires the needs port | `needsOf:` in `server.ts` | 2 (`flows-needs-composed`) |
| The server wires the flow reads | `flowReads:` in `server.ts` | 1 (`flows-needs-composed`) |
| Publish is off while needs stand | `flowPublishGated` in Publish's `disabled` | 3 (`flows-screen`) |
| A save that answers needs does not publish | the after-save check | 1 (`flows-screen`) |
| Flow rows are read-only | a Remove button on a flow row | 1 (`kit-screen`) |
| The drift draws its flow lines | `driftFlowLinesOf` replaced by `[]` | 2 (`kit-screen`) |
| Need lines key by position | the old `key={line}` and `key={n}` | 1 of 3 (`kit-screen`) |
| The Kit page's need sentences | the place argument | 2 of 3 (`kit-words`, `flow-words`) |
| F1's off-centre slide | the press without the box | 2 (`flow-diagram`) |
| F2's dead link clears | the old `!link.off` | 1 (`flow-diagram`) |
| F7's pointer id on cancel | the handle and step checks | 1 each (`flow-diagram`) |

Not measured red: the `flow-words` and `flow-edits` pure cases of task 7, written after their code (the screen cases that
use them were measured), and the extraction of `kitStoreOrNull`, which is a characterization move whose existing cases
stayed green unchanged.

## 4. Before the push

PLACEHOLDER: filled from the measured runs before the push.

## 5. Deviations

- **D-9835:** the requirement's shape and publish rule 8.
- **D-9836:** the flow layer is resolved at every read, never stored. Only met names join the kit, an unmet need never
  refuses it, and the dispatch journals the unmet count. An unreadable pin or version refuses `flow-unreadable`.
- **D-9837:** Publish, the default and Move to vN refuse `needs-packages`. The first pin is unchecked, and older versions
  are not re-checked.
- **D-9838:** until wave 25, the needs line names each remedy and offers Open Kit, and nothing installs.
- **D-9839:** the package template format, the catalogue, the unwired port, and Hide by id with Unhide for a stale id.
- **D-9840:** not used.

## 6. Rollback reading

Additive only: every new wire field is optional, and an older peer reads as before. With the two ports unwired (an older
`server.ts`), the Flows doors check no needs and the Kit reads answer no flow layer, which is the behaviour before this
wave. No stored data changes shape, so rolling back leaves any `requires` in a flow's document unread, but kept.

## 7. Follow-ups

- **The coordinator's flow layer (D-9836).** A coordinator's kit, a console create, the Overlord and a hand run get no
  flow layer. A coordinator that runs a flow's skill steps itself would need one.
- **Package template source (wave 25).** The `packageTemplateFiles` port gets its adapter where the test box first reads a
  package's contents. Three things ride with it:
  - the port needs a failure arm, because an unreadable package tree must not read as "no packages";
  - `GET /api/flows` should join the answer hook's masked routes, since template text and skip reasons become
    package-written;
  - the catalogue should be built only where a template is named.
- **One programme at the mint, all at the drift.** A dispatch mints the run's own programme's flow layer, while the drift
  unions every programme the session has an open run in. A session with two programmes can therefore show drift that is
  not a fault.
- **Wave 18's open items stay open:** review 6117 F6 (hide answers ordered by send order), review 6133 F5 (the handle's
  toggle and `connectTarget` in L4) and F7 (the generator's 0.005 step-down), and the minors listed in `flows-w5b.md`.

PLACEHOLDER: the task reviews' minors the final review left.

## 8. Process notes

- Five implementer slips against the file-tools rule (every tree edit through Edit or Write):
  - task 1 appended a test block to `flows-model.test.ts` with a shell heredoc;
  - task 3 appended to `kit-route.test.ts` the same way;
  - task 4 wrote its `flows/routes.ts` change with a script, and appended its report with a heredoc;
  - task 7 ran `sed -i` once on `flows-screen.test.tsx`;
  - task 8 ran one empty heredoc append, which wrote nothing.
  Each task's reviewer checked the result for stray bytes (carriage returns, trailing space, tabs, mode, final newline)
  and found none.
- Tasks 7 and 9 ran beside server tasks in one worktree, as did tasks 5 and 6, and tasks 8 and 11. Each implementer
  committed by explicit path only.
- The box was heavily loaded throughout, at load 16 to 38. Tree-scanning guards timed out at their 20 s limit in the slice
  and passed alone with a longer timeout.
