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
- **One exception: the route cap.** Otherwise the role and project layers always compose. A flow whose met packages push
  the encoded route past `KIT_ROUTE_MAX_BYTES` makes the mint answer `too-large`. The whole kit is then omitted and
  journalled `kit-omitted:too-large`, and `kit-flow-needs` is not journalled on that path. This is a known limit, and
  §7's follow-up `kit-flow-budget-1` is owed before any Kit launch row goes Live.
- **A flow the store cannot serve can still be edited.** Publish, naming it the default for new programmes, and Move to vN
  refuse with `needs-packages` (409). A move is refused at its preview, before anything is shown to confirm, and again at
  its apply if the store changed in between. The editor says "Needs N plugins", names each package's remedy and offers Open Kit.
  The Publish button stays off while needs stand. Installing a package is wave 25, so no install button or verb exists.
  On a box whose kit store was never seeded, each need reads `not-seeded`, and its remedy is the seed (review 6213 F1).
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
- Publish rule 8: package and source match Kit's name grammar (`KIT_ROUTE_NAME_RE`, up to 96 characters) with no `@`,
  because the store name is composed `<package>@<source>` and an `@` inside either half would make two entries spell one
  name. A version matches `KIT_ROUTE_VERSION_RE`. No pair twice, at most 20 entries, and never the built-in `ccrc`. Like
  rules 1 to 7, it runs at publish only.
- `flowPackageNamesOf(doc)` (`shared/flows.ts`) is the one reader of how a flow names packages: its `requires` entries,
  and the plugin of each `plugin:skill` step. The server's flow layer and the Flows screen's Plugins section both use it.

### The flow layer (D-9836)

- `server/src/kit/decideKit.ts`: the store rule is extracted as `storeGapsOf(names, store)`, and `decideKit` asks it. One
  observable change: the refusal's package lists are now sorted and unique, where they were in insertion order.
- `server/src/kit/flowLayer.ts`: `flowLayerOf(doc, store)` answers `{ packages, needs }`. `packages` are met store names
  only. A need is `absent`, `ambiguous` (two or more store packages share the plugin name, with its candidates),
  `untrusted-source` or `other-version`. A `requires` entry settles which source a skill step's plugin comes from. A flow
  naming `ccrc` or a gateway service's package adds nothing and needs nothing, as the plan says. `ccrc` is in every kit
  already. A gateway service's package is not, and `decideKit` adds one only for a name a layer passes, so a flow cannot
  bring one into a kit (review 6213 F8 corrected the comment that said it was "in every kit already").
- `flowLayerSeededOf(layer, seeded)` (`flowLayer.ts`) is the one rule for a store never seeded (review 6213 F1). On a
  store that was never seeded (`seededOf`, the one reading of "seeded"), a missing package is `not-seeded`, whose remedy
  is the seed, and never `absent`. Every reader that says needs to the operator asks it: `flowNeedsOf` (the Flows doors),
  `pinnedFlowLayersOf` (the Kit page's rows) and `sessionFlowView` (a drift row's flow view). The last two were added at the
  coordinator's yes (mail 65435). A fresh box answers Publish, the default and Move with 409 `needs-packages` carrying
  `not-seeded`, and the editor says "<package> is not in the kit store, which is not seeded yet: apply the seed on the Kit
  page." with Open Kit. On the Kit page the sentence ends at "not seeded yet.", because the seed is on that page. The mint
  only counts its needs, never refuses on them, and is unchanged.
- `server/src/kit/flowLayerRead.ts`: `flowLayerOfProgramme`, `pinnedFlowLayersOf`, `sessionFlowView` and `flowNeedsOf`
  read a programme's pin, the pinned version and the store. No second reader of a programme's pinned flow exists. An
  ended programme is skipped.
- `server/src/kit/kitRoute.ts` and `kitDispatch.ts`: `kitRouteForDispatch` passes the run's programme, so the dispatch
  mints that programme's flow layer into the kit. `server/src/coord/dispatch.ts` journals `kit-flow-needs:<n>` for the
  mint's decision: whenever it decides a route with unmet needs, including when the route is then omitted for a missing
  cap (`kit-omitted:no-…`). It records the decision, not a kit that was sent (review 6213 F12). A coordinator, a console
  create, the Overlord and a hand run get no flow layer.
- `kitStoreRead(db)` in `kitDispatch.ts` is the one store read behind the mint and the Flows doors' needs port
  (`flowNeedsPortOf(db)`): no database, a throw and an unreadable store each answer `unreadable` with a reason.
  `kitStoreOrNull` is the same read with the reason dropped, for the mint, which refuses `store-unreadable` for all three.

### The three refusals (D-9837)

- `needsRefusalOf(view)` (`server/src/flows/doors.ts`) is the one rule. Needs answer `needs-packages` (409) with the needs
  and the detail "needs 1 plugin" or "needs N plugins". A store that cannot be read answers `store-unreadable` (503). A
  flow that names no package is never checked against the store.
- Publish asks it for the shown draft, `PUT /api/flows/default` for the newest version, and `decideMove` for the `to`
  version only (a programme may leave a version whose needs stand).
- The default door refuses a newest version it cannot read: `conflict` (409) for a stored document that does not parse,
  and `unavailable` (503) for a version row it cannot find. Both go through `versionDocOf`, the move door's reader, now
  shared (fix round 1 of task 4).
- `GET /api/flows/:id` and `PUT /api/flows/:id/draft` answer `needs` for the draft.
- A programme's first pin still follows the default inside its row's insert, unchecked. Versions published before this
  wave are not re-checked: rules run at publish only (spec §7). At a mint, their unmet needs are left out of the kit.
- So that a default the store later fails is seen (the plan's reason the first pin may stay unchecked),
  `GET /api/flows/:id` also answers `defaultNeeds` for the default flow: its newest version's needs; `unreadable` with why
  when the store cannot be read; or `version-unreadable` with why when that version cannot be had (a failed read, a
  missing row, a stored document that does not parse). The editor draws one line under "New programmes pin this flow's
  newest version.": the store's answers with Open Kit, and a version failure as "What vN needs is not known: <why>",
  without the store's words and without Open Kit (review 6213 F2). Absent on an older server, or with the needs port
  unwired.
- `kitStoreRead(db)` keeps the store's reason, so a 503 `store-unreadable` and the console's line say why the store could
  not be read.

### The Flows screen (D-9838)

- The needs block names each package's remedy and offers Open Kit, a link to `/kit`. A refusal is labelled with the
  version it refused ("v3 needs 2 plugins.") and shown beside the control that was refused, never as the draft's needs.
  A move's apply is labelled with the version its preview showed (`preview.to`), even when a newer version was published
  while the preview was open (review 6213 F3). Publish and the default each clear an earlier refusal when they act, and
  any act's success clears it, so a refusal never outlives a later success. A move row clears only its own block, at its
  apply and on Close or Cancel (`clearNeedsOf`), and never another act's: opening a row's preview clears nothing (review
  6213 F4, F5). A Publish that saves first and stops on the save's needs says "Draft saved. Not published: …" in the
  status line.
- A move is refused for needs at its **preview** (`decideMove` checks the target's needs before the preview and apply
  split). The row reads that refusal through `flowRefusalNeeds`, as it reads an apply's. It draws the version's needs block
  in the row ("v3 needs 2 plugins.", the remedies, Open Kit) and says "Not previewed: the kit store cannot serve this
  flow", or, for `store-unreadable`, "Not previewed: the kit store could not be read", whose reason the needs block says
  ("The kit store could not be read: <why>"). An apply refused the same way is still read: the store can change between
  the preview and the apply. (Review 6206 F1: the first build read only the apply, so a real refusal showed its raw code.)
- No Close or Cancel is drawn while a preview loads, so a reply never arrives after the row's own clear. A reply that
  arrives after an edit or a Publish cleared the block draws that row's refusal again, headed with the version it asked
  for: it is the newest word on that move.
- `FlowNeed` has one reader on the wire, `reviveFlowNeedsView` (`shared/kit.ts`). The console reads a refusal's needs and
  the needs on `GET /api/flows/:id` and `PUT …/draft` through it; a value that does not revive renders as an older server's
  answer.
- The Publish gate is a pure function, `flowPublishGated` (`pwa/src/flows/flowWords.ts`). Publish is off while the saved
  draft has needs or its needs read was unreadable. A dirty draft saves first and does not publish if the save answers
  needs.
- The Plugins section edits `requires` entries and lists, under From steps, the plugins the steps name, read through
  `flowPackageNamesOf`.
- Template rows name their package. A skipped-templates line counts the files that could not be offered; their reasons
  are on the wire (`skippedTemplates`), not drawn. Show hidden lists a hidden id no template carries any more as "no longer
  offered", with Unhide (review 6117 F7).
- `flowNeedWords(n, at)` takes a place, `flows` by default or `kit`. Only the pointer clause changes ("trust it on the Kit
  page" in Flows, nothing on the Kit page; "name one in Flows, under Plugins" on the Kit page). An untrusted source is
  named, a version mismatch points at Plugins, and an absent package says installing is not available yet. A `not-seeded`
  need says the store is not seeded yet, with "apply the seed on the Kit page" in Flows (review 6213 F1).
- `FlowAnswer.defaultNeeds` has its own reader on the wire, `reviveFlowDefaultNeedsView`: `version-unreadable`, else
  `reviveFlowNeedsView`'s answer. The two refusal tables in `flowWords.ts` pick their keys from `FlowDoorRefusal` and
  `KitDoorRefusal` (review 6213 F13).
- The Plugins form hints that a package is the name before `@`, and a duplicate Add says "Already listed.". Unhiding a
  stale id moves focus to Show hidden while any id stays hidden, a hidden template included. Once none is left, focus
  moves to the first template's Use template. It reaches the body only for a catalogue with no template at all, which
  never ships, since ccrc@1 is always in it.

### Package templates (D-9839)

- `server/src/flows/templates.ts`: `packageTemplatesOf(files)` reads each `flows/<stem>.json` (stem `[a-z0-9-]{1,40}`)
  through `readFlowFile`, then its optional `template` key (`version`, default 1, and `note`, up to 200 characters), then
  `validateFlow`. Every reject is a skipped entry with its reason, and so is a second file with the same id.
- `templateCatalogueOf(files)` is ccrc's own templates followed by the packages'. `findTemplate(catalogue, id, version?)`
  is the one finder. With no version it now picks the highest version; it used to pick the last in list order. Today a
  catalogue carries one file per id, so this cannot happen yet. A case pins it anyway, with a list out of order (review 6206
  A3).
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
  and drops one that does not revive. `driftFlowLinesOf` returns each line with its tone (the flow line a note, each need
  and an unreadable detail a warning), so the screen only maps tone to class.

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
confirm screen are wave 25. §9 gains the slop arm. Review 6213's F10 adds to that paragraph the route cap's exception,
with its `kit-flow-budget-1` pointer, `store-unreadable` (503) among the refusals, the move's refusal at its preview, and
`not-seeded` among the needs.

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
| The drift draws its flow lines | `driftFlowLinesOf` replaced by `[]` | 3 (`kit-screen`), as review 6206 measured at the tip. The first measure, 2, came before `e659412e7f` added the third case |
| Need lines key by position | the old `key={line}` and `key={n}` | 1 of 3 (`kit-screen`) |
| The Kit page's need sentences | the place argument | 2 of 3 (`kit-words`, `flow-words`) |
| F1's off-centre slide | the press without the box | 2 (`flow-diagram`) |
| F2's dead link clears | the old `!link.off` | 1 (`flow-diagram`) |
| F7's pointer id on cancel | the handle and step checks | 1 each (`flow-diagram`) |
| One `FlowNeed` reviver on the wire | before `reviveFlowNeedsView` existed | 4 (`kit-vocabulary`) |
| The store's reason reaches the needs | before `kitStoreRead` | 4 (`kit-flow-needs-port` 3, `kit-flow-layer-read` 1) |
| Rule 8 refuses `@` | the `@` check | 1 per case (`flows-model`) |
| The default's needs on the flow read | before `defaultNeeds` | 2 (`flows-routes`) |
| A refusal never outlives a success, is labelled by version, and save-then-stop says so | before the screen fixes | 12 (`flows-screen`) |
| A move refused at its preview draws the version's needs (review 6206 F1) | the preview's refusal read through `flowRefusalNeeds`, as at `f65851f27b` | 2 (`flows-screen`: `needs-packages` and `store-unreadable`) |
| `findTemplate` picks the highest version (A3) | the old `all.at(-1)` | 1 (`flows-package-templates`) |
| Unhiding the last stale id with every template hidden leaves focus on Show hidden (A4) | the fall-back to Show hidden | 1 (`flows-screen`) |
| A store never seeded is `not-seeded`, never `absent` (review 6213 F1) | the seed reading, as at `ffab53881f` | 4 server (`kit-flow-needs-port` 1, `kit-flow-layer` 1, `flows-needs-composed` 2), 2 PWA (`flow-words` 1, `flows-screen` 1: Publish draws the seed's remedy) |
| The default's version failure is its own state (review 6213 F2) | `version-unreadable`, as at `ffab53881f` | 1 server (`flows-routes`), 2 PWA (`flow-words` 1, `flows-screen` 1: the sentence, and no Open Kit) |
| A refused apply is headed with the preview's version (F3) | `p.newest` as the label, as at `ffab53881f` | 1 (`flows-screen`) |
| Close and Cancel take the row's needs block with them (F4, F6) | the clear in Close and Cancel (`closeRow`) | 2 (`flows-screen`: Close then a second, answered preview; Cancel) |
| A row clears only its own block (F5) | `open`'s unconditional clear, as at `ffab53881f`; then the owner check in `clearNeedsOf` | 1 each (`flows-screen`: open, then Cancel, keep Publish's block) |
| The Kit page's rows read `not-seeded` (F1, mail 65435) | `flowLayerSeededOf` in `pinnedFlowLayersOf` | 1 (`kit-flow-layer-read`) |
| A drift row's flow view reads `not-seeded` (F1, mail 65435) | `flowLayerSeededOf` in `sessionFlowView` | 1 (`kit-flow-layer-read`) |

Not measured red:
- review 6213 F13's typed refusal tables: a renamed code in `shared/refusal.ts` fails to compile by the type rule
  (`Pick` of a key its union lacks), not measured;
- the `kit-vocabulary` cases of this round: the vocabulary pin gains `not-seeded`, and `reviveFlowDefaultNeedsView`'s cases
  were written with it;
- the `kit-flow-needs-port` case for a seed that found no plugin (`seededOf`'s recorded-seed reading): it was green before
  and after, and is characterization;
- review 6206 A2's cases. They pin the shipped `ccrc@1` template through `flowLayerOf` and `flowNeedsOf` (one package,
  `superpowers`, from its three skill blocks; met, and absent), and are characterization: they hold what the code already
  did, so they were green at once (`kit-flow-layer`);
- task 7's `flow-words` and `flow-edits` pure cases, written after their code (the screen cases that use them were
  measured);
- the final fix wave's word, tone and api cases (`flow-words`, `kit-words`, `api`, `kit-screen`), written before the
  code, but first run after it;
- the extraction of `kitStoreOrNull`, a characterization move whose existing cases stayed green unchanged.

## 4. Before the push

Measured on the final tree, after the final review's fix wave, through `ccrc test`, while the box's load was between 8
and 19. The guard runs before the fix wave were green too: 84 files and 2910 tests.

| What | Result |
|---|---|
| Server: every touched test file, plus every `kit-*`, `flows-*`, `coord-dispatch*` and `refusal*` suite | 50 files, 1491 passed, 1 skipped |
| PWA: every touched test file, plus every `flow*` and `kit*` suite | 12 files, 687 passed |
| `deviation-refs` (after `git fetch`), `anchors`, `citations`, `box-token-census`, `auth-gate`, `refusal-status`, `ownership`, `growth-caps` | 8 files, 761 passed |
| `single-definition` and `rings` | 75 of 76 files, 2140 passed, 9 skipped. `rings/watcher-store-port`'s census hook timed out at 60 s under load, and the file alone passed 23 of 23 |
| `growth-check`, armed (`GROWTH_CHECK=1`, run locally) | 104 passed, none skipped |
| `topology-clean`, run locally | The tree walk timed out at its 60 s under load. Alone, with the load time scale, it passed 65 of 65 |
| `typecheck-tests` | The whole file was killed three times by the shared test slice's 12 GiB memory cap, with other runs holding about 7 GiB. Its three typechecks, run one at a time, were clean: server tests, agent tests and the PWA |
| `tsc --noEmit` | server, and the PWA (which typechecks `ui` source) |
| `git merge-tree` against `origin/HEAD` (main 14 ahead) | clean |
| Private-name scan of the diff and the commit messages, by each entry's match mode | no hit |

The PR's first fast run, on the first pushed head, was **red**. It ran two whole-tree censuses that the list above did
not:
- `pwa/test/refusal-literal-ratchet.test.ts` counted a 33rd literal refusal branch against its pin of 32:
  `flowRefusalNeeds` compared `refusalText`'s answer with `'store-unreadable'`. Each of the two codes now has a table of its
  own, so `refusalText` alone tells them apart.
- `server/test/census-w4/bindings.test.ts` (ARCH-42) counted `sessionFlowView`'s `openRunsForSession` call as a second
  bound-by site against its pin of 1. `FlowLayerReads` now takes `bindingsOf`, and the view asks
  `bindingsOf(id).worker()`.

Both suites are green on the fixed tree, beside the suites they touch: the census and flow-layer suites (8 files, 243
passed), and the ratchet, `flow-words` and `flows-screen` (3 files, 156 passed). The server tests typecheck and `pwa`'s
`tsc` are clean.

The same run also timed out `server/test/ccrc-update-flip-backups.test.ts` at 20 s, on one end-to-end `ccrc update`
case. A pull request's run does not retry. This wave touches nothing that test runs, and alone, at load 16, the file
passed.

**Fix round 1 (review run 6206).** On the fixed tree, through `ccrc test`:

| What | Result |
|---|---|
| PWA: `flows-screen`, `flow-words`, `kit-screen`, `kit-words`, `refusal-literal-ratchet`, `control-census`, `markup-census` | 7 files, 332 passed |
| Server: `kit-flow-layer`, `flows-package-templates`, `kit-drift`, `kit-routes`, `kit-flow-layer-read`, `census-w4/bindings`, `kit-vocabulary`, `flows-move-route`, `flows-routes` | 9 files, 309 passed |
| `citations`, `anchors`, `deviation-refs` (after `git fetch`) | 3 files, 48 passed |
| `tsc --noEmit` | the PWA, and the server's tests project |

§3 holds this round's three red-then-green rows.

**Fix round 2 (review run 6213).** On the fixed tree, through `ccrc test`:

| What | Result |
|---|---|
| Server: `kit-flow-layer-read`, `kit-flow-layer`, `kit-flow-needs-port`, `flows-routes`, `flows-needs-composed`, `flows-move-route`, `kit-vocabulary`, `kit-drift`, `kit-routes`, `flows-move`, `citations`, `anchors`, `deviation-refs` (after `git fetch`) | 13 files, 399 passed |
| PWA: `flows-screen`, `flow-words`, `kit-screen`, `kit-words`, `refusal-literal-ratchet`, `control-census`, `markup-census`, `api` | 8 files, 498 passed |
| `tsc --noEmit` | clean: the PWA, and the server's tests project |

The new cases were first run against `ffab53881f`'s code: 5 server cases and 8 PWA cases failed, each for the reason §3
names, and all passed on the fixed tree.

## 5. Deviations

- **D-9835:** the requirement's shape and publish rule 8.
- **D-9836:** the flow layer is resolved at every read, never stored. Only met names join the kit, an unmet need never
  refuses it, and the dispatch journals the unmet count. An unreadable pin or version refuses `flow-unreadable`.
- **D-9837:** Publish, the default and Move to vN refuse `needs-packages`. The first pin is unchecked, and older versions
  are not re-checked.
- **D-9838:** until wave 25, the needs line names each remedy and offers Open Kit, and nothing installs.
- **D-9839:** the package template format, the catalogue, the unwired port, and Hide by id with Unhide for a stale id.
- **D-9840:** not used. It stays spare (the coordinator's ruling on review 6206).

As built, where the code departs from the plan's text. These are recorded here, not as D-numbers (the coordinator's
ruling on review 6206):
- A session's runs are read through `bindingsOf(id).worker()` where the plan names `openRunsForSession`
  (`census-w4/bindings`, ARCH-42).
- `flowPackageNamesOf` lives in `shared/flows.ts`, so the server's flow layer and the PWA's Plugins section use one
  reader.
- `FlowAnswer.defaultNeeds` is a new optional field: the newest version's needs for the default flow, the plan's
  promised signal for a default the store later fails.
- Rule 8 also refuses `@` in a requirement's package and source.
- `flowNeedsOf`'s store read answers `{ unreadable }` with the store's reason, so a `store-unreadable` refusal says why.

The coordinator's ruling on review 6213 (F11, F9) adds these. They are as-built lines, again with no D-number, and D-9840
stays spare:
- The needs port is not inline in `server.ts`. It lives in `server/src/kit/kitDispatch.ts`, as `flowNeedsPortOf`, beside
  `kitStoreRead` and `kitStoreOrNull`.
- The wire has two more L0 readers than the plan's `reviveDriftFlowView`: `reviveFlowNeed` and `reviveFlowNeedsView`.
  Review 6213's F2 adds a third, `reviveFlowDefaultNeedsView`, for `FlowAnswer.defaultNeeds` alone.
- `flowNeedWords(n, at)` takes a place, and its sentences differ from the plan's text (§1, the Flows screen).
- `storeGapsOf` sorts and de-duplicates its lists (§1, the flow layer).
- A move's apply reads the store's needs before it asks for the step-up, where the plan's Task 4 asks for the step-up
  first. So an apply without a fresh step-up, to a version with needs, answers 409 `needs-packages` and not
  `step-up-required`. The order is kept: the preview shows the same needs without any step-up.
- Review 6213's F1 makes `not-seeded` a fifth `FlowNeedWhy`. It is decided once, by `flowLayerSeededOf`
  (`server/src/kit/flowLayer.ts`), from `seededOf`'s answer, over a store view that keeps its recorded seed
  (`KitStoreSeedView`). Three readers ask it: `flowNeedsOf`, and, at the coordinator's yes (mail 65435), the two extra
  readers `pinnedFlowLayersOf` (the Kit page's rows) and `sessionFlowView` (a drift row's flow view).

## 6. Rollback reading

Additive only: every new wire field is optional, and an older peer reads as before. With the two ports unwired (an older
`server.ts`), the Flows doors check no needs and the Kit reads answer no flow layer, which is the behaviour before this
wave. No table changes shape. A flow document that holds `requires` is a different case: an older build's `parseFlowDoc`
drops the field, so the next draft save there removes it. Until that save, the older Publish compares the stored draft
text (still holding `requires`) with its canonical text (without it) and answers `superseded`. Saving the draft once on
the older build clears it, at the cost of the requirement, which a roll forward does not bring back.

## 7. Follow-ups

- **The coordinator's flow layer (D-9836).** A coordinator's kit, a console create, the Overlord and a hand run get no
  flow layer. A coordinator that runs a flow's skill steps itself would need one.
- **Package template source (wave 25).** The `packageTemplateFiles` port gets its adapter where the test box first reads a
  package's contents. Three things ride with it:
  - the port needs a failure arm, because an unreadable package tree must not read as "no packages";
  - `GET /api/flows` should join the answer hook's masked routes, since template text and skip reasons become
    package-written;
  - the catalogue should be built only where a template is named.
- **`kit-flow-budget-1`: a flow's layer must fit the route (the coordinator's ruling on review 6206 F2). It rides wave
  24, and it is owed before any Kit launch row goes Live.** The cap is `KIT_ROUTE_MAX_BYTES`, 1024 bytes. A flow layer's
  met packages join the same `decideKit` entries as the role and project layers. Past the cap, `encodeKitRoute` answers
  null and `kitRouteFor` answers `too-large`, and the mint omits the WHOLE kit. The dispatch journals
  `kit-omitted:too-large`, but not `kit-flow-needs`, which is decided after `too-large`.
  - The budget, as review 6206 measured it: the fixed header plus `ccrc=builtin` takes about 94-96 bytes. That leaves room
    for about:
    - 37 entries at fixture lengths (`package-a@source-a=1.0.0`);
    - 22 at typical marketplace lengths;
    - 13 with 40-character commit versions;
    - 5 at the name and version maximums.
  - Rule 8 allows 20 `requires` entries, and every distinct skill plugin adds one more.
  - Nothing warns earlier: the drift composes through `decideKit` without encoding, so the Kit page can show a kit the mint
    never sends.
  - Reachable only through an operator-published flow that names many trusted packages the store holds. While the
    `kit-launch` row is shadow, the dispatch proceeds and journals the omission.
  - The follow-up: Publish, the default door and a move refuse a version whose flow layer alone cannot fit the budget,
    computed from its met entries plus the fixed header, without the role and project layers. `kitRoute.ts` is unchanged
    this wave.
- **One programme at the mint, all at the drift.** A dispatch mints the run's own programme's flow layer, while the drift
  unions every programme the session has an open run in. A session with two programmes can therefore show drift that is
  not a fault.
- **Wave 18's open items stay open:** review 6117 F6 (hide answers ordered by send order), review 6133 F5 (the handle's
  toggle and `connectTarget` in L4) and F7 (the generator's 0.005 step-down), and the minors listed in `flows-w5b.md`.

- **Minors the task reviews and the final review left as follow-ups:**
  - `flowLayer.ts`'s `pluginOf` parses the `<plugin>@<source>` key a third time, beside `server/src/kit/seedOf.ts#sourceOfKey` and its
    own composition. The candidates could be picked from each store row's `source` instead.
  - The `requires` branch asks the store twice, and `flowLayer.ts` re-declares `compare`.
  - Untested: one plugin from two sources, one of them untrusted, is `ambiguous`; two `requires` entries for one package
    give two needs.
  - The mint's `flow-unreadable` refusal journals no flow id and no reason.
  - The "asked after the store is read" case would not go red if the flow layer were asked before the lane read.
  - The eight `findTemplate` wrappers in tests are copies, some placed between import statements; a test helper would
    hold one.
  - Package templates:
    - their names and versions are not checked;
    - the skipped list is unbounded;
    - the `template` key is parsed again outside `readFlowFile`.
    All are reachable only once wave 25 wires a source.
  - The drift reads `sessionFlowView` for every live row, including one already unmeasured for another reason (an
    indexed query; a comment would say so).
  - Rule 8 refuses `@` for newly published versions only; a version published earlier is not re-checked, like every rule.
  - The composed-server suite proves `flowLayers` with an empty list, not a pinned row, and has no `store-unreadable` case
    of its own (the route suites carry both).
  - The canvas: `end(ev)`'s skip for another pointer's cancel is untested, and the neighbouring "slides 11 px" cases use
    no box.
  - The NeedsBlock has no live region of its own; the status line carries each outcome.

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
- Task 4 needed one fix round: the default door let a newest version it could not read become the default unchecked.
  Task 8 needed one: need lines keyed by their text, and need sentences that pointed at the Kit page from the Kit page.
- The final whole-branch review ran as two reviewers, one for the server and shared code and one for the PWA and the
  documents. It found no critical issue, 6 important ones (all in the PWA and the documents) and 20 minor ones. One of the
  important items was the plan's promised Flows-page line for a default the store later fails, which had not been built.
  One fixer took one list of 18 items in one pass: the 6 important items and 12 items of minors (4 server, 8 PWA and
  documents). The rest are recorded in section 7 or in this note's text. A scoped re-review found all 18 addressed.
- Review run 6206 read the head after the first fix round, `f65851f27b`. It found 2 confirmed findings and 5
  advisories:
  - F1: a move refused at its preview showed its raw code. Fixed.
  - F2: the route cap. Recorded as a known limit by the coordinator's ruling, with follow-up `kit-flow-budget-1`.
  - A1: comments that said "the session's project". Corrected.
  - A2: Review Focus 1 was unpinned. Now pinned.
  - A3: `findTemplate`'s order was unpinned. Now pinned.
  - A4: the focus claim was wrong. Now true, and tested.
  - A5: a stale count in §3. Corrected.
  Fix round 1 changed these and nothing else.
- Review run 6213 read the head after fix round 1, `ffab53881f`. Round 1's fixes held: its mutants for F1, A3 and A4
  went red. It found 1 important finding and 13 minor ones. Fix round 2, the last the cap allows, changed only these:
  - F1: a store never seeded read as `absent`. It is now `not-seeded`, for every reader that says needs to the operator,
    the last two at the coordinator's yes in mail 65435.
  - F2: the default's version failure has its own state and sentence.
  - F3 to F6: the move row's label and its clearing.
  - F7 to F12: the note's and the spec's words.
  - F13: the typed refusal tables.
  F14 (a) to (f) are out of scope; the coordinator carries them in the ledger as a follow-up.
- The box was heavily loaded throughout, at load 16 to 38. Tree-scanning guards timed out at their 20 s limit in the slice
  and passed alone with a longer timeout.
