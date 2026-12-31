# Kit wave 26: the kit as one JSON document

**Plan** · 2026-12-25 · Spec: [2026-12-25-kit-json-document-design.md](../specs/2026-12-25-kit-json-document-design.md) · Tracks [#5211](https://github.com/Synapsium-Labs/overlord/issues/5211) under [#5573](https://github.com/Synapsium-Labs/overlord/issues/5573)

**Goal:** The operator reads the whole kit as one JSON document and replaces it from the console's Edit as JSON or from a file,
through one writer, `PUT /api/kit/document`, that keeps every kit rule.

## Slices

Each slice is delivered by its own tests PR, then its implementation PR, from main, in the order below. Every scenario of the
spec is listed in exactly one slice.

```horkos-slices
slice: kit-document-read
  scenarios: TBD-read, TBD-show, TBD-unreadable
slice: kit-document-apply
  scenarios: TBD-narrow, TBD-widen, TBD-stale, TBD-refusals, TBD-masked, TBD-masked-twins
slice: kit-document-install
  scenarios: TBD-install, TBD-install-busy, TBD-join-refused
slice: kit-document-terminal
  scenarios: TBD-stage, TBD-operator-only, TBD-expire
```

## Order and claims

- PR 1 (this one): the spec and this plan. Docs only. It closes run 6522 when it merges. The wave's task note is not in it: it
  returns, updated, with slice 1's implementation PR (Task 1).
- Each slice then gets its own run on this workspace and branch: its tests PR (strict expected failures, the slice's delta file
  and `promise-ids.json`), then, after that merges, its implementation PR with `horkos promise sync` run against the updated main.
  A slice is exactly one tests PR and one implementation PR, never two pairs.
- `ccd/ccrc` was held by another run's claim when this plan was written. Slice 1's `overlord kit show` and slice 4's
  `overlord kit apply` touch it, and `ccd/ccrc-api` gains the `kit show`, `kit plan` and `kit stage` rows. Slice 1's tests PR
  claims `ccd/ccrc` and `ccd/ccrc-api` when it starts. If the claim is refused, `overlord kit show`, its `kit.show` row and the
  scenario TBD-show move to slice 4 (the `horkos-slices` block changes with them in slice 1's tests PR, whose head commit
  carries a `Ledger-Edit:` trailer for that plan edit; spec Table 7 is not edited, since spec §10 already states the move),
  and slice 1 ships the server and console read alone.
- Every test runs through `ccrc test --`, against fixture homes only.

## Tasks

### Task 1: Slice `kit-document-read`

**Files:** `shared/kitDocument.ts` (new, L0: the shape, `readKitDocument`, the refusal words), `server/src/kit/kitDocument.ts`
(new, L1: `composeKitDocument`, `kitStoreDigestOf` over `canon`), `server/src/kit/documentRoutes.ts` (new, L4:
`GET /api/kit/document`, session or box token), `server/src/server.ts` (registration), `server/src/auth/gate.ts` (the read's
EXEMPT row, the `GET /api/settings` shape), `pwa/src/kit/KitDocumentPanel.tsx` and `pwa/src/kit/kitDocumentWords.ts` (new),
`pwa/src/lib/api.ts`, `ccd/ccrc` (`kit show`), `ccd/ccrc-api` (`kit.show` row), `server/src/server.ts`'s `MASKED_GET_ROUTES`
(the read joins the four kit reads), `server/test/box-token-census.test.ts` (`KIT_DOCUMENT_DOORS`), tests beside each.

- [ ] Tests PR: the document composed from a fixture store equals the Kit screen's reading, names and versions only, every
      package by its stored name (a seeded key with no `@` and an empty source printed as stored); the digest ignores layer order and moves on every store fact of the spec's
      Table 3; a stored row that no longer parses answers `store-unreadable`, never a smaller document; the reader refuses text
      that is not JSON or a wrongly typed field (`bad-document`), an unknown key, a missing section, two lines with one name
      (`duplicate-name`), an install object `readKitInstallSource` refuses (`bad-source`), a bad role or project key (`bad-role`,
      `bad-project`), another version and an oversize document, each with its path and word, and refuses no field for holding
      the mask (two names holding it are not `duplicate-name`); the read is masked, on string values only, never object keys;
      `overlord kit show` prints the same document from a fixture `HOME` and is open inside a session; the census names the read
      in both directions. Each new guard's test is shown red against a mutant.
- [ ] Implementation PR: build to the tests; Edit as JSON opens read only with Copy; the manual's kit page and the usage page the
      slice delta lists; the CLAUDE.md box-token census sentence for the kit names the document file; the wave's task note returns
      under `docs/superpowers/programs/kit/`, updated with this PR's state and the D-numbers.

### Task 2: Slice `kit-document-apply`

**Files:** `server/src/kit/kitDocument.ts` (`planKitDocument`, the changed-layer comparison, the plan hash, the preview words,
`install-unavailable`, the masked-line reading), `server/src/kit/kitStore.ts` (`layerIn`, `setLayer`'s body extracted into an
inner function in the `trustIn` shape, `setLayer` keeping its transaction around it; `applyKitDocument`, one transaction, the
digest re-checked inside it, its events the `layer` and `trust` events `layerIn` and `trustIn` append; no new event act and no
migration, since `kit_events` admits only `seed`, `layer` and `trust`), `server/src/kit/documentRoutes.ts` (`POST /api/kit/document/plan`, session or box token, writes
nothing; `PUT /api/kit/document`, session-gated, the one writer), `server/src/auth/gate.ts` (the preview door's EXEMPT row, the
`GET /api/settings` dual-credential shape), `pwa/src/kit/KitDocumentPanel.tsx` (Preview, Confirm, Load the current kit),
`server/test/kit-store.test.ts` (the one-writer census), the census test.

- [ ] Tests PR: a narrowing applies with no step-up and records one `layer` event per changed layer and one `trust` event per
      moved trust, and no other event; a widening (a layer gains a name, a source becomes
      trusted) asks the step-up once; a moved store is refused `store-moved` with the current digest and writes nothing, also
      when the move races the door inside the transaction; a changed live fact is refused `plan-moved` with the new preview;
      every refusal of the spec's Table 2a except `install-unavailable` and slice 3's install words (`install-name`,
      `one-install`, `busy` and `installStartRefusalOf`'s words) is answered whole and writes nothing, `seed-first` only for a
      changed role layer, each answering its Table 2a word and naming its line where it has one (`store-moved` and
      `plan-moved` name none); with a stored package name the masker masks and a masked source location beside a whole source
      name (TBD-masked), a document from `GET` applies unchanged and with an unrelated distrust, every field holding the mask
      compared by its masked form whether or not the name holds it, a masked line whose other fields differ is refused
      `package-differs`, and a masked name that matches no stored row is refused by name; with two stored packages one masked
      form makes alike (TBD-masked-twins), the reader refuses no `duplicate-name`, the unchanged document plans as no change
      with the lines matched in `GET`'s canonical order, and a changed twin still holding the mask is refused by name; a kept layer's `version-not-concrete` word comes from `layerRefusalOf`; an unedited document from `GET` plans as no change and
      writes nothing, also over a kept layer holding a package recorded at a version that is not concrete, which the preview
      lists under Kept as is; one table drives the layer door and the document door with the same changes and asserts the same
      words; the layer door answers as before after `layerIn`'s extraction; the door logs no document text; it refuses
      `auth-off` dark and `unauthenticated` without a session; the preview answers dark, and with sign-in armed it answers a
      box-token call with no session and refuses a call holding neither. Each guard's test is shown red against a mutant.
- [ ] Implementation PR: build to the tests: first the `layerIn` extraction (a move commit, the layer door's tests unchanged),
      then the planner and writer, reusing `layerIn` and `trustIn` so `kitStore.ts` stays the one writer of every kit table;
      the console's Preview groups (spec Table 4, Kept as is included) and its single Confirm. An unpinned test (no scenario ID)
      shows an install line refused `install-unavailable`, writing nothing; slice 3 replaces that refusal and this test.

### Task 3: Slice `kit-document-install`

**Files:** `server/src/coord/schema.ts` (the additive `joins` column of `kit_installs`), `server/src/kit/kitStore.ts`
(`startInstall`'s body, its busy check included, extracted into an inner function, `startInstallIn`, in the `trustIn` shape, as
Task 2 extracts `setLayer`'s, with `startInstall` keeping its transaction around it, because `tx` does not nest; the inner
function takes the joins; `recordInstall` adds a joined package to its layers after asking `layerRefusalOf` again),
`server/src/kit/installDecide.ts` (`installActOf`'s fourth step-up arm), `server/src/kit/installLane.ts` (the fetch leaves after
the document's transaction commits), `shared/kitInstall.ts` (the view's joins), `shared/kitCheck.ts` (the `repo` install's
source name derivation, inline today, extracted into one exported function that the check and `install-name` both ask),
`server/src/kit/kitDocument.ts` (install lines in the plan, replacing slice 2's `install-unavailable` refusal and its unpinned
test; the `install-name` check; joins by full stored name, taken out of their layers before the layer rules are asked; an update
line standing in place of its stored line), the console's install confirm screen (the joins and any dropped join).

- [ ] Tests PR: an install line starts wave 25's install inside the document's transaction and records its joins, each a layer
      and a full stored name; a line whose name no install of its source can make (not `<plugin>@<source>`, a `repo` install's
      source part other than the derived `owner-repo`, a `marketplace-plugin` install's plugin part other than its `plugin`) is
      refused `install-name` before any write; a layer naming an unheld name that is not a join of the line is refused
      `unknown-package`; a whole-marketplace line joins each layer name with its source part; the install's confirm asks the
      step-up for its joins and adds each package whose stored name equals a join's to that layer in its one transaction, through
      `layerIn`; a join of a package that may carry a hook into the Overlord's role layer, or of a name no checked package has,
      is dropped and named; two install lines are refused `one-install`, and a busy lane `busy` (the install door's word), before
      any write; the install door answers as before after `startInstallIn`'s extraction; a
      declined or expired install joins nothing; an older server's confirm ignores the column. Each guard's test is shown red
      against a mutant.
- [ ] Implementation PR: build to the tests; the schema migration is additive and refuses to start rather than open empty, as
      every coord.db migration does.

### Task 4: Slice `kit-document-terminal`

**Files:** `server/src/kit/documentRoutes.ts` (`POST /api/kit/document/stage`, box token only, one staged document held on the
instance, 15 minutes, answering the short digest, planning the document through the staged read's mask so it stages only what
the console will plan; `GET /api/kit/document/staged`, session-gated, answering `{ document, digest, at }` or none, the document
a masked JSON value read by `readKitDocument` with the same masked-line reading),
`server/src/auth/gate.ts` (the stage door's EXEMPT row), `server/src/server.ts`'s `MASKED_GET_ROUTES` (the staged read),
`pwa/src/kit/` (the staged card, its warning and its digest), `ccd/ccrc` (`kit apply <file>`, `_ccrc_operator_only`, printing
the digest), `ccd/ccrc-api` (`kit.plan`, `kit.stage` rows), and the same refusals as the spec's §7, under both names:
`server/src/coord/approvalguard.ts` (the classifier's forbidden row for `kit apply`), `ccd/session-hook.sh` (the child deny
arm for `kit apply`, and the arm that refuses the `kit stage` row to every session, as the quiz arm does),
`shared/api.ts` (`childDenyRules`, `kit apply`) and its bash twin `ccd/install-session-hooks.sh`; CLAUDE.md (the operator-only
bullet and the census sentence), the census test. If slice 1 could not claim `ccd/ccrc`, this slice also carries
`overlord kit show`, its `kit.show` row and TBD-show, with Task 1's tests for them.

- [ ] Tests PR: `overlord kit apply` previews, asks, and stages only on yes, printing the staged digest and writing nothing on
      the fixture box; it refuses inside a session, without a terminal and inside a `cc-*` pane under both names; the
      classifier marks `kit apply` forbidden under both names, and the hook's child deny arm, the child deny file and its bash
      twin refuse it to a child; the hook refuses the `kit stage` row (both client names) to every session, a top-level one and
      a child, and a plain shell outside any session is not refused it (TBD-operator-only, case by case); the stage door refuses a document that does
      not plan, refuses with the console's word a document whose masked form the console would refuse (a masked install
      value, say), and stages one whose masked lines read back to stored rows, which the console then reads and plans the
      same way, project layer keys whole; it replaces an earlier stage and forgets one after 15 minutes or a restart; the console shows the staged card with
      the same digest the terminal printed and applies it only through `PUT /api/kit/document`, with the step-up when it
      widens. Each guard's test is shown red against a mutant.
- [ ] Implementation PR: build to the tests; run the growth check armed for `ccd/ccrc` and the session hook; the usage page names
      both terminal verbs.

## Deviations found

- **D-10020**: Open-install §4 says `overlord kit apply` previews, asks, then applies. A terminal holds no console session and no
  passkey, and a box-token write door is open to every fleet session, so the terminal previews, asks and stages the document, and
  the operator confirms it once in the console through `PUT /api/kit/document`. Ruled by the coordinator on its structured ask
  (call 7128). Spec §7.
- **D-10021**: Open-install §4 says the document is confirmed once, and that a package line not yet in the store is an install.
  What a package brings is known only after the test box checks it, so the document's confirm starts the install and records the
  layers it joins, and the package joins them on the install's own confirm, with a fourth step-up arm; one install line per apply.
  Ruled by the coordinator on its structured ask (call 7129). Spec §6.
- **D-10022**: Open-install §4 says the operator replaces the whole kit. The document replaces the layers and every source's
  trust, but never deletes a stored package or source (omitting one is refused by name), and a source enters only through an
  install. Ruled by the coordinator on its structured ask. Spec §2.
- **D-10023**: Open-install §4's Example 1 spells a new package's line with `from`, `path` and `commit`. Version 1 spells it as a
  name and an `install` object in wave 25's install source grammar, read by its one reader `readKitInstallSource`, so the
  document opens no second install grammar. A commit is that grammar's `ref`, and it must be the full 40-hex commit: the fetch
  takes only 40 hex as a commit and looks any shorter value up as a branch or tag. Every package is named by its stored name;
  an install line carries the `<plugin>@<source>` name its install will record, and a seeded row keeps the key the seed stored
  (call 7494). Spec §2 and §6.
- **D-10024**: The coordinator's brief names both terminal verbs as operator-only. `overlord kit show` only reads, as
  `overlord settings export` does, so it is open to every session, and only `overlord kit apply` is operator-only, which is what
  open-install §4 says. The read it uses is new in this wave: today's only box-token kit read is `GET /api/kit/route`, one
  project's plain-role kit. The document holds source names, kinds, cleaned locations and trust, stored package names and
  versions, every layer's key and names, and the store digest: no credential, command, hook body or path on a box, and project
  names every session already reads through the registry. Ruled by the coordinator (call 7496, a big call the operator may
  overturn). Spec §7.
