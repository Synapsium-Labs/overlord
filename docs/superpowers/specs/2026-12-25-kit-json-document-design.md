# The kit as one JSON document

**Spec** · 2026-12-25 · Status: Draft · Owner: the kit programme's coordinator · Tracks [#5211](https://github.com/Synapsium-Labs/overlord/issues/5211) under [#5573](https://github.com/Synapsium-Labs/overlord/issues/5573) · Vision rule PD-EXPERIENCE-KIT · [Delivery plan](../plans/2026-12-25-kit-json-document.md) · Related: [open-install design §4](2026-12-08-kit-open-install-design.md), [Kit design](2026-11-27-kit-design.md), [settings file design](2026-12-08-settings-file-design.md)

## In short

Kit wave 26 builds the open-install design's §4 and its done-condition 2: the operator can read and replace the whole kit
as one JSON document, by pasting it into the console's **Edit as JSON** or by applying a file with `overlord kit apply`.
This serves the Vision rule PD-EXPERIENCE-KIT (operators can read and replace the kit as one JSON document in the console
or from a file).

This spec decides:
- **The document (§2).** Version 1 holds the sources, the packages and the role and project layers, plus the digest of
  the store it was read from. It is composed from the kit store on every read and is never kept as a file.
- **One writer (§3).** `PUT /api/kit/document` is the only door that applies it. It runs the deciders the buttons run,
  takes the passkey step-up once when the change widens, and writes everything in one transaction or nothing.
- **Stale edits (§4).** A document read from a store that has moved since is refused with the current digest.
- **The preview (§5).** Each change in plain words (added, removed, newly trusted, a hook), then one confirm.
- **Installs (§6).** A package line not yet in the store starts wave 25's install. The package joins its layers when the
  operator confirms that install on its own screen, with the step-up.
- **The terminal (§7).** `overlord kit show` prints the document. `overlord kit apply <file>` previews, asks, and stages the
  file for the console, where the operator confirms it once through the one writer.

The reader should check §3's refusal order, §6's install names and two confirms, §7's staging, the slices in §10 and the
acceptance examples in §13.

## 1. Context

The open-install design settled what this wave builds (§4 there). This spec settles how. It was measured against `main`
on 2026-12-25 by reading the source.

| What stands | Where | Footing |
|---|---|---|
| The kit store: packages, sources, role and project layers, events, installs | `server/src/kit/kitStore.ts`, the one writer of every kit table | Sourced |
| Six operator doors and one box-token read | `server/src/kit/routes.ts`; the census's `KIT_DOOR_KEYS` | Sourced |
| A layer write's deciders | `layerSeedRefusalOf`, `layerRefusalOf`, `layerWidens` (`decideKit.ts`); the package store check `layerStoreCheckNeededOf` and `layerStoreRefusalOf` (`kitArm.ts`) | Sourced |
| A source's trust | `PUT /api/kit/sources/:name`; trusting is the widening and takes the step-up | Sourced |
| Install a package | Wave 25: `POST /api/kit/installs` starts one, async and one at a time; Confirm releases and records it | Sourced: `installRoutes.ts`, `installDecide.ts` |
| A document door, Edit as JSON, a terminal verb | None | Measured: no `/api/kit/document` route, no `kit` verb in `ccd/ccrc` |
| A terminal holding a console session or a passkey | None | Measured: no command-line sign-in exists |

*Table 1. What this wave builds on, and what it adds.*

The settings document already offers export, check and apply over many owners ([settings file design](2026-12-08-settings-file-design.md)).
This wave reuses its mechanisms where they fit (§8) but not its planner, whose lines are keyed by the settings catalogue.

## 2. The document

The document is a view over the one store, not a second store. Each read composes it from the kit tables. Each apply is
checked against the store as it stands when it is applied.

```json
{
  "version": 1,
  "storeDigest": "9b1c…64 hex",
  "sources": [
    { "name": "claude-plugins-official", "kind": "github", "location": "anthropics/claude-plugins-official", "trusted": true },
    { "name": "owner-tools", "kind": "github", "location": "owner/tools", "trusted": false }
  ],
  "packages": [
    { "name": "review-tools@claude-plugins-official", "source": "claude-plugins-official", "version": "1.4.0" },
    { "name": "lint-rules@owner-tools", "source": "owner-tools", "version": "5d41402abc4b" },
    { "name": "ui-design@owner-ui-kit",
      "install": { "kind": "repo", "repo": "owner/ui-kit", "path": "skills/ui-design", "ref": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b" } }
  ],
  "layers": {
    "role": {
      "worker": ["review-tools@claude-plugins-official", "ui-design@owner-ui-kit"],
      "reviewer": ["review-tools@claude-plugins-official"],
      "coordinator": []
    },
    "project": { "project-a": ["lint-rules@owner-tools"] }
  }
}
```
*Example 1. Version 1 of the kit document. The third package line is an install (§6): a skill in the repository
`owner/ui-kit`, whose source the store will name `owner-ui-kit`, so its package is `ui-design@owner-ui-kit`.*

| Field | What it holds | What an apply may change |
|---|---|---|
| `version` | `1`. Any other value is refused `document-version` | Nothing |
| `storeDigest` | sha-256 over the canonical form of the other three sections, as read | Nothing: it is the stale-edit guard (§4) |
| `sources[]` | Every stored source: name, kind, location, trusted | `trusted` only. Kind and location must match the store (`source-differs`) |
| `packages[]`, a stored line | Every stored package: its stored name, source, version | Nothing. Every field must match the store (`package-differs`) |
| `packages[]`, an install line | A stored name the install will record, and an `install` object in wave 25's install source grammar | Starts an install of that source (§6) |
| `layers.role` | Role key to stored package names; the key is a fleet role (`bad-role` otherwise) | The whole list, adding or removing names |
| `layers.project` | Project key to stored package names; the key is a workspace project name (`bad-project` otherwise) | The whole list, adding or removing names |

*Table 2. The fields of version 1.*

The rules of the shape:
- **Names and versions only.** No command, path on a box, credential or hook body is ever in the document, as no kit read
  carries one today.
- **Every package is named by its stored name.** The name the store holds is the name `GET` prints, a stored line carries and
  a layer lists, so a document copied from `GET` and pasted back round-trips unchanged, and a name is never matched by its
  plugin part alone. The `<plugin>@<source>` grammar (wave 25's checked package rule) binds install lines only: an install
  records a package under that name, so an install line carries it (§6). A seeded row keeps the key the seed read, which may
  have no `@` and an empty source (`seedOf.ts` stores such a key whole), and its stored line and layers name it as stored.
- **One reader.** `readKitDocument` in `shared/` reads the document for both the console's local check and the server. It
  refuses text that is not JSON or a field of the wrong type (`bad-document`, naming its path), an unknown key at any level
  (`unknown-field`, naming its path), a missing section (`missing-field`), and two package lines or two source lines with one
  name (`duplicate-name`; a name holding the mask is the planner's, below), so a document written for a newer server is refused rather than partly applied. The install
  object is read by wave 25's `readKitInstallSource`, its one reader, never a copy; an object it does not accept is refused
  `bad-source`, wave 25's word for the same body at its own door.
- **Layers are replaced, the store is not.** A stored layer missing from the document is emptied (stored as an empty list,
  as the layer door stores one), and the preview shows each removed name. A stored package or source missing from the
  document is refused by name (`package-missing`, `source-missing`): the store keeps every package and source, because a
  running session's pin (K8) may name it and no door deletes one. A source line the store lacks is refused
  (`unknown-source`): a source enters the store only through an install. Ruled by the coordinator on its structured ask
  (D-10022).
- **The built-in `ccrc` package is in no layer.** Every kit holds it (K12), so a layer naming it is refused `unknown-package`,
  as the layer door refuses it. A gateway service's built-in package may stand in a layer, as the layer door allows.
- **Size.** The preview and the writer carry the document as text, as the settings apply carries its paste, so a document over
  256 KiB is refused `too-large` before it is parsed.
- **Masked like every kit read.** `GET /api/kit/document` and `GET /api/kit/document/staged` join `MASKED_GET_ROUTES`, beside
  `/api/kit`, `/api/kit/drift`, `/api/kit/seed` and `/api/kit/installs`, and the preview's answer passes the write-answer
  mask. A name is text a home, an operator or a third party's marketplace wrote, and a staged document is whatever a
  terminal sent. The mask stays (the coordinator, calls 7500 and 7502). A masker hit is unlikely but possible: any string
  with `sk-` and eight characters after a `-` or `/`, in a name or a location alike (a source named `data-tools` at
  `acme/sk-learn-marketplace` reads back as `acme/‹secret masked›` beside its whole name). So the masked-line reading works on
  every field, not on names only:
  - **What is masked.** Both reads answer the document as a JSON value, and the mask walks its string values, never its
    object keys, so a role or project layer key is never masked. A field *holds the mask* when its string contains the mask
    marker (`SECRET_MASK`).
  - **The reader passes it through.** `readKitDocument` refuses no field for holding the mask: such a field is never
    `bad-source`, `bad-role`, `bad-project` or, for two lines whose names hold it, `duplicate-name`. The planner reads it.
  - **Whole lines, every field.** The planner matches each package or source line against the stored rows as a whole line:
    a field that holds the mask compares by its masked form (the same masker over the stored value), whether or not the
    line's name holds it, and every other field compares exactly. A line that matches exactly one stored row reads as that
    row unchanged.
  - **Twins.** Stored rows that one masked form makes indistinguishable (`sk-learn-helpers@owner-ds` and
    `sk-learn-plotting@owner-ds` at one version, say) match the document's lines of the same form in `GET`'s canonical order,
    and read as unchanged. Where their unmasked fields differ, each line simply matches its one row.
  - **Layer names.** A masked name in a layer list reads as the stored package it matches: the one package with that masked
    form, or, among twins, the stored layer's names of that form in canonical order when the document lists as many.
  - **A change spells it in full.** A document that changes a line holding the mask, or adds a name, a layer entry or an
    install value holding it, must spell the value in full. A line holding the mask that matches no stored row is refused by
    name with its step-5 word (`package-differs`, `source-differs`, `unknown-package` in a layer, and for an install line
    `install-unavailable` before slice 3 and `install-name` after it), with a detail that a masked value must be spelled in
    full. No masked value is ever written.

  So a document copied from `GET` applies unchanged whatever the mask hid, and an edit elsewhere in it is not blocked. The
  same reading applies to the staged document (§7), and the stage door plans a document as the console will read it, so it
  never stages a document the console must refuse for its mask. The Kit screen has the same limit today (it sends back the
  masked list it read, so an edit of a layer that names a masked package is refused), a known limit outside this wave.

## 3. One writer

`PUT /api/kit/document` is the only door that applies the document (open-install §4). It is session-gated and joins the
kit door census. It decides nothing itself: an L1 planner, `planKitDocument`, asks the kit's existing deciders about every
change, and one new store writer, `applyKitDocument` in `kitStore.ts`, writes the result.

```mermaid
flowchart TD
  A["PUT /api/kit/document<br/>body: document text, planHash"] --> G["Account gate, no step-up<br/>auth-off dark, unauthenticated"]
  G --> R["readKitDocument<br/>shape and version"]
  R --> D{"storeDigest equals<br/>the live store's?"}
  D -- "no" --> S["store-moved<br/>with the current digest"]
  D -- "yes" --> P["planKitDocument<br/>the buttons' own deciders"]
  P --> X{"any refusal?"}
  X -- "yes" --> F["refused whole<br/>each line named"]
  X -- "no" --> H{"planHash equals<br/>the preview's?"}
  H -- "no" --> M["plan-moved<br/>with the new preview"]
  H -- "yes" --> W{"widens?"}
  W -- "yes" --> U["Account gate again<br/>with the step-up"]
  W -- "no" --> T["applyKitDocument<br/>one transaction"]
  U --> T
  T --> E["Answer: what changed,<br/>the new digest"]
```
*Figure 1. The one writer. Every arrow that ends in a refusal writes nothing.*

**The same deciders as the buttons.** The planner first compares each layer in the document with the stored one. A layer
whose sorted, unique list equals the store's is kept, and no rule blocks it, exactly as the layer door asks nothing of a layer
nobody writes. So an unedited document from `GET` plans as no change and applies as no change, and an unrelated edit (say,
distrusting one source) is never blocked by a layer it leaves alone. For every changed layer (a new list, or a stored layer
the document empties) the planner asks, in the layer door's order:
- `layerSeedRefusalOf`: `seed-first` for a role layer before the seed. A project layer is never refused by it, as at the
  layer door.
- `layerRefusalOf`: `unknown-package`, `version-not-concrete`, or, in the Overlord's role layer, `overlord-hook` for a package
  that may carry a hook.
- `layerStoreCheckNeededOf` and `layerStoreRefusalOf`, for each name added to a layer that a Live Kit launch row composes:
  `kit-store`, or `store-unmeasured` and `store-unreadable` when the fleet box's package store cannot be listed
  (`layerStoreWordOf`'s three words). The package store census is read once per apply, outside any hold, and only when one
  is needed.
- `layerWidens`, for the step-up.

For the preview only, the planner also asks `layerRefusalOf` of each kept layer, and a kept layer it would refuse today is
shown in the preview's **Kept as is** group with that decider's own word (`version-not-concrete` for a package recorded
before Kit W24 at a version that names no tree, say), never a block: it was stored before and nothing writes it now, as at
the layer door. What a launch does with it is unchanged by this wave. For each source whose `trusted`
moves to true the planner records a widening, as the source door's step-up does. For an install line it asks §6's name
check and wave 25's `installStartRefusalOf`. No rule is written a second time: a refusal set lives where the button's door
already reads it, and the document door answers with the button door's own words.

**Install lines before slice 3.** Slices 1 and 2 ship a reader that accepts an install line and a live writer, and each merge
releases. Until slice 3 the planner refuses every install line `install-unavailable`, with a detail that this server does not
yet apply install lines, and writes nothing. No scenario pins it: slice 2's implementation PR carries an unpinned test for
it, and slice 3 replaces both the refusal and that test with §6.

**The step-up.** The door asks the account gate first with no step-up, so the caller is known before the body or the store is
read, exactly as the layer door does. When the plan widens (a layer gains a name, or a source becomes trusted) it asks the
gate again with the step-up, once for the whole document. A narrowing document (names only removed, sources only
distrusted) takes no step-up.

**All or nothing.** `applyKitDocument` writes every change in one transaction: each changed layer through the layer writer's
inner function, each trust that moves through the trust writer's (`trustIn`, which exists), and, from slice 3, an install's
row through `startInstall`'s inner function (§6). `layerIn` appends one `layer` event and `trustIn` one `trust` event, as the
buttons' writes do; `startInstallIn` appends none, as `startInstall` appends none today (the install row is its own record).
So the apply is recorded as those events and no new event is written: `kit_events` admits only `seed`,
`layer` and `trust` (the coordinator, call 7499), and no migration is needed. Today only the trust writer has an inner
function, and `tx` does not nest: `setLayer` and `startInstall` each open their own `BEGIN IMMEDIATE`. So slice 2's
implementation first extracts `setLayer`'s body into an inner function (`layerIn`, the `trustIn` shape) that writes inside the
caller's transaction, and `setLayer` becomes the transaction around it; slice 3 does the same for `startInstall`
(`startInstallIn`, its busy check included). The doors' behaviour does not change, and `applyKitDocument` and, in slice 3,
`recordInstall` call the inner functions. It re-reads the store and re-checks the digest inside the transaction, so a write that raced the
door's read is refused `store-moved`, never applied over. The settings apply answers per line instead, because its lines go
to many owners; every kit fact lives in one database, so one transaction is possible and is the honest answer.

**Refusal order.** The order is the order the operator can act on. Each step answers before the next is asked, and every
refusal writes nothing:

| Step | Words | Answered how |
|---|---|---|
| 1. The gate | `auth-off` while sign-in is dark, `unauthenticated` without a session | Before the body is read |
| 2. The shape (`readKitDocument`) | `too-large`, `bad-document`, `document-version`, `unknown-field`, `missing-field`, `duplicate-name`, `bad-source`, `bad-role`, `bad-project` | Each with its path |
| 3. The kit store | `store-unavailable` (no coordination store on this server), `store-unreadable` (a stored row no longer parses) | As every kit door answers them |
| 4. Staleness | `store-moved`, with the current digest | §4 |
| 5. The plan, all together | `package-missing`, `source-missing`, `unknown-source`, `package-differs`, `source-differs`, `seed-first`, `unknown-package`, `version-not-concrete`, `overlord-hook`, `kit-store`, `store-unmeasured`, `store-unreadable`, `install-unavailable` (slices 1 and 2 only), then from slice 3 `install-name`, `one-install`, `busy` and `installStartRefusalOf`'s own words | Each line named with its word |
| 6. The preview moved | `plan-moved`, with the new preview | §4 |
| 7. The step-up | The account gate's step-up words | Only when the plan widens |

*Table 2a. The writer's refusals, in order.*

`store-unreadable` answers at two steps with two details, as it does at the layer door: at step 3 the kit store's own rows,
at step 5 the fleet box's package store. `busy` is the install door's own word for a lane that is fetching or placing, so
the document door answers the same word. As at every kit write door, a body that is not the door's shape answers
`bad-request` and a store write that fails answers `write-failed`, logged as a server line.

**What the door never does.** It consults no box token, has no EXEMPT row, writes no file, and logs or journals no document
text (the settings apply's rule: the paste never leaves the request). A session holds no console session, so no session can
call it.

## 4. Stale edits

The document carries `storeDigest`, the sha-256 hex over the canonical JSON (`canon`, the settings document's canonical form)
of its `sources`, `packages` and `layers` as composed from the store. Layer lists are sorted and unique in the canonical form,
so the order an operator types names in never moves it.

| Event | Moves the digest? |
|---|---|
| A layer or trust write, the document's own included | Yes |
| An install recorded (a package added or moved to a new version) | Yes |
| The seed | Yes |
| An install started, checked or declined | No: an install is not a store fact until it is recorded |
| A kit event, a pin, a drift reading | No |

*Table 3. What makes a document stale.*

A document whose digest differs from the live store's is refused `store-moved`, with the current digest. The console then
offers **Load the current kit** beside the operator's own text, so an edit is redone against what is there now and two edits
never silently overwrite each other (open-install §4).

The preview carries a `planHash` over its lines. The apply re-plans and refuses `plan-moved`, with the new preview, when the
hash differs. The digest alone does not cover facts outside the store that a plan reads (whether a Kit launch row is Live, the
package store census, whether the install lane is busy), so the operator confirms exactly what was shown.

## 5. The preview

`POST /api/kit/document/plan` answers the preview and writes nothing. Each change is one line in plain words, grouped:

| Group | Example line |
|---|---|
| Added | `worker role: adds review-tools@claude-plugins-official` |
| Removed | `project-a: removes lint-rules@owner-tools`; `coordinator role: emptied (had 2 packages)` |
| Newly trusted | `source owner-tools: newly trusted` |
| No longer trusted | `source owner-tools: no longer trusted` |
| A hook | `review-tools@claude-plugins-official carries a hook (PreToolUse) and joins the worker role`; `lint-rules@owner-tools may carry a hook (its parts were not measured)` |
| Installed | `installs ui-design@owner-ui-kit from owner/ui-kit at 9f86d081884c, and it joins the worker role on its own confirm: what it brings is shown on its confirm screen` |
| Kept as is | a kept layer a rule would refuse today, with its word: `reviewer role keeps old-tool@owner-tools: version-not-concrete (stored before, not written now)` |
| Refused | each refused line with its word and one sentence |

*Table 4. The preview's groups.*

The hook line follows the Kit design's rule that a hook gets a warning line: it is shown for every name added to any layer
whose package `mayCarryHook`, the one predicate the Overlord's refusal also asks. The words are composed in L1 and are the
same text in the console and the terminal. The preview names whether the apply will ask the step-up, then the console shows
one **Confirm** (open-install §4: "sees each change in plain words … and confirms once").

The preview answers while sign-in is dark, as the settings Check does, because it changes nothing. It takes a console session,
or the box token for the terminal (§7). With sign-in armed, the session gate refuses a cookieless call that has no row in
`auth/gate.ts`'s EXEMPT table, so the preview door gets one, the dual-credential shape of `GET /api/settings`: it checks the
box token in its own `onRequest` when no session is present, and a caller holding neither is refused before the body is
read. Without that row, `overlord kit apply` would be refused at its first step on an armed box.

## 6. A package line that is an install

A line with an `install` object is an install, as in open-install §3, and goes through wave 25's lane, never a side door. The
coordinator ruled the shape on its structured ask (call 7129, D-10021).

```mermaid
sequenceDiagram
  participant O as Operator
  participant C as Console
  participant S as Server
  participant T as Test box
  O->>C: Confirm the document
  C->>S: PUT /api/kit/document
  S->>S: one transaction: layers, trust,<br/>install row with its joins
  S->>T: fetch and check (wave 25)
  T-->>S: checked: what it brings
  O->>C: Confirm the install (its screen)
  C->>S: POST /api/kit/installs/:id/confirm<br/>with the step-up
  S->>S: one transaction: package recorded,<br/>joins added to their layers
```
*Figure 2. A document that names a new package. Read top to bottom: one document confirm, then the install's own confirm.*

- **Why two confirms.** What a package brings, hooks included, is known only after the test box has fetched and checked it.
  The document's confirm covers everything that is known when it is pressed. The install's own screen then shows what it
  brings, as §3 requires.
- **The line's name.** An install line's `name` is the stored name, `<plugin>@<source>`, of the package the operator expects
  the install to record. Before anything applies, the planner refuses `install-name` for a name no install of that source can
  make:
  - a name that is not one plugin name (`KIT_PLUGIN_NAME_RE`), one `@` and one source name, or that the store's name rules
    (`KIT_STORE_NAME_RE`) refuse;
  - for a `repo` install, a source part other than the one wave 25 derives from the repository (`owner/ui-kit` becomes
    `owner-ui-kit`). That derivation is written inline in `shared/kitCheck.ts` today; slice 3 extracts it into one exported
    function that the check and this rule both ask, so the rule is never written twice;
  - for a `marketplace-plugin` install, a plugin part other than the line's `plugin`;
  - a line any of whose values holds the mask: there is no stored row to read it back to, so it is spelled in full (§2).

  A part that is known only once the test box has read the tree (a marketplace's own name, or the plugin name inside a
  repository's plugin manifest) cannot be checked before the fetch. A wrong guess there is a join no checked package matches,
  dropped and named on the install's screen (below).
- **The joins.** A layer may name a package the store does not hold yet only as a join of the document's install line:
  - for a `repo` or `marketplace-plugin` install, which records one package, the join is the line's own name;
  - for a whole `marketplace` install, which records every package of the marketplace, the line's name is the stored name of
    one of them, and each other package joins a layer by its own full stored name with the same source part as the line's
    name. A layer naming `a@market` and `b@market` beside the line `a@market` joins both.

  Any other name the store lacks is refused `unknown-package`, as today. The document's apply starts the install and records
  the joins (each layer and the stored name it adds) on the install row, a new additive column. The new names are not written
  to their layers yet: a layer naming a package the store does not hold is refused by `layerRefusalOf`, and that rule stays.
  So the planner takes each join out of its layer's list before it compares and asks the layer rules (§3): a layer that
  differs from the store only by its joins is kept, and its joins are shown under Installed. The store check and the step-up
  for a joined package are asked on the install's own confirm, when the package exists.
- **The install's confirm.** Its screen lists the joins. Wave 25's `installActOf` gains a fourth step-up arm: an install with
  joins widens those layers. `recordInstall`, in its one transaction, adds each checked package whose stored name equals a
  join's name to that join's layer, through the layer writer's inner function (§3), after asking `layerRefusalOf` again. A join
  that rule refuses (a package that may carry a hook, joining the Overlord's role layer) is dropped and named on the screen. So
  is a join whose name no checked package has.
- **An update.** An install line whose name the store already holds is an update: it stands in place of that package's stored
  line (so the two are not `duplicate-name`, and the package is not `package-missing`), and the catalogue row moves to the new
  version when it is recorded, as in wave 25, whose second step-up arm already covers a package a layer names.
- **One at a time.** The lane holds one install at a time. A document with two install lines is refused `one-install`, and a
  document applied while another install is fetching or placing is refused `busy`, the install door's own word, before any
  write. The install row is written inside the document's transaction by `startInstall`'s inner function (§3), its busy check
  included, so the check cannot race. The fetch leaves only
  after the transaction commits; a fetch that fails afterwards is wave 25's refused install, and the document's other changes
  stand.
- **Decline or expiry.** A declined or expired install joins nothing. The preview of the next read shows the layers as they
  are.

## 7. The terminal

`overlord kit show` prints the document. `overlord kit apply <file>` previews, asks, and stages the file for the console. Both
exist under both names (`ccrc kit …` too).

A terminal holds no console session and no passkey, and any door the box token opens is open to every fleet session, since
sessions use the same token for mail. A terminal write would let a session widen its own kit, which the Kit design's §9 forbids.
So the terminal stages and the console confirms, through the one writer. The coordinator ruled this on its structured ask
(call 7128, D-10020); the quiz record and confirm pair is the precedent (a box-token record of a pending run, confirmed in the
console behind the step-up).

```mermaid
sequenceDiagram
  participant O as Operator's terminal
  participant S as Server
  participant C as Console
  O->>S: POST /api/kit/document/plan (box token)
  S-->>O: the preview in plain words
  O->>O: "Send to the console? [y/N]"
  O->>S: POST /api/kit/document/stage (box token)
  S-->>O: staged, with the console link
  C->>S: GET /api/kit/document/staged
  C->>C: Kit: "A document from a terminal waits"
  C->>S: PUT /api/kit/document (session, step-up if it widens)
```
*Figure 3. `overlord kit apply <file>`. The terminal writes no kit fact; only the operator's confirm in the console does.*

- **`overlord kit show`** reads `GET /api/kit/document` through `ccrc-api kit show`, as `overlord settings export` reads its
  document, and prints it. It only reads, so it is open to every session (D-10024, the coordinator's call 7496, which the
  operator may overturn). The read is new in this wave: the only box-token kit read today is `GET /api/kit/route`, one
  project's plain-role kit. What the wider read holds, and why none of it is secret:
  - source names, kinds and trust flags, and source locations, which ccd cleaned when it recorded them (userinfo stripped,
    query and fragment dropped, local paths blanked) or which are the public `owner/repo` an install named;
  - stored package names and versions: plugin and source names, and a version number or a commit's first 12 hex;
  - every role and project layer's key and package names; project names are what every session already reads through the
    registry;
  - the store digest, a hash of the above.

  No credential, command, hook body or path on a box is in it. A session that reads it learns which packages each role and
  project gets, and gains no way to change any of it.
- **`overlord kit apply <file>`** is the operator's. Like `overlord auth on` it refuses inside a Claude Code session, without a
  terminal and inside a `cc-*` pane (`_ccrc_operator_only`): speed bumps, not walls. Under both names (`ccrc kit apply` and
  `overlord kit apply`), as `settings apply` is, the classifier's forbidden row (`approvalguard.ts`), the session hook's child
  deny arm, the child deny file (`childDenyRules`, `shared/api.ts`) and its bash twin (`ccd/install-session-hooks.sh`) name it.
  It reads the file once, asks for the preview, prints it, asks `[y/N]`, and on yes stages the document and prints the console
  link and the staged document's short digest (its first 12 hex of the sha-256 over the document text as staged). It writes
  nothing on the box.
- **The stage door** holds one staged document in the server's memory, never a file or a table: a new stage replaces the old
  one, and a staged document expires after 15 minutes or at a restart. It accepts only a document that reads and plans
  (refusals are answered, not staged), and answers the short digest. It plans the document as the console will read it: it
  parses the text, passes the value through the staged read's mask, and plans that with the masked-line reading (§2), so a
  document it stages plans the same way in the console, and one the console would refuse for its mask is refused here with
  the same word. `GET /api/kit/document/staged` answers `{ document, digest, at }` or none: the staged text parsed to a JSON
  value and masked like `GET /api/kit/document` (string values only, never object keys, so project layer keys stay whole),
  its short digest over the text as staged, and when it was staged. The console reads `document` with `readKitDocument`, and
  the planner applies the same masked-line reading to it. Its `ccrc-api kit stage` row (`overlord-api kit stage`
  too) is the operator's shell's alone: the session hook refuses it to every session, child or not, as its quiz arm refuses the
  quiz record row, and it is in no classifier row, as the quiz rows are not.
- **The console** shows a staged document on the Kit screen as "from a terminal on this fleet, not proven to be yours: read
  every line", with its short digest, opens it in Edit as JSON with its live preview, and applies it only through
  `PUT /api/kit/document`, with the step-up when it widens. The operator compares the digest with the one their terminal
  printed, so a document another stage swapped in between the terminal's stage and the console's read shows as a different
  digest. A stage is attribution, not authentication: a session that ran past the speed bumps could stage a document, and that
  document still changes nothing until the operator confirms it.

## 8. What is reused

The settings document solved the same problems for other owners. This wave reuses its mechanisms and keeps the kit's own
deciders as the only rules.

| Mechanism | From | How it is used here | Why |
|---|---|---|---|
| Canonical JSON | `canon`, `shared/settingsDoc.ts` | The store digest's input | One canonical form; a second would let two digests of one store differ |
| Plan, then apply | `POST /api/settings/plan` and `/apply` | The preview door and the writer | The same operator flow, Preview then one Confirm |
| Gate first, re-plan, step-up once | `settings/applyRoutes.ts` | The writer's order | The caller is known before the body is read; one passkey per document |
| The paste never leaves the request | Settings apply's rule | No log or journal holds document text | Same reason |
| Problem shape: a path and a word, never a value | `checkDocumentText` | `readKitDocument`'s refusals | The console marks the line |
| A terminal read through `ccrc-api` | `overlord settings export` | `overlord kit show` | One client holds the box token |
| A box-token stage confirmed in the console | The quiz record and confirm pair | `overlord kit apply`, with the staged digest on the terminal and the card, as the quiz report's sha is | A terminal cannot hold the step-up, and the operator can tell their document from a swapped one |
| Every kit rule | `decideKit.ts`, `kitArm.ts`, `installDecide.ts` | Asked by `planKitDocument` | One writer of each rule |

*Table 5. Reused, and why.*

Not reused, legitimately different: the settings planner and its catalogue (its lines are catalogue keys sent to many
owners; the kit's lines are layer, trust and install rows of one owner), its per-line apply (one database allows one
transaction), and its held snapshots by revision (the kit's refusal answers the current digest and the console holds what it
read).

## 9. Who can widen a kit, and mixed versions

**A session never widens its own kit.** The document lives in the store and is composed on read. It is never written to a
repository, under `~/.ccrc` or anywhere a session can edit it. The only writer is a session-gated door that no fleet session can
reach, a widening takes the operator's passkey, and the terminal's stage changes nothing by itself. The Overlord's kit acts
are wave 27's, through the same door.

**Mixed versions.** No agent frame or ccd verb changes, so `FLEET_PROTO` is unchanged.

| Peer | What happens |
|---|---|
| An older server, a newer console | `GET /api/kit/document` answers 404; the console hides Edit as JSON and says the server is older |
| A newer server, an older console | The old console never asks the new doors |
| An older ccd or agent on the fleet box | The store check uses the existing census read; a box without its verb refuses as the layer door refuses today. An install's confirm refuses `fleet-not-ready` as in wave 25 |
| A version 2 document on a version 1 server | Refused `document-version`, never partly applied |
| A document with an install line on a server with slice 2 but not slice 3 | Refused `install-unavailable`, never partly applied |
| A rollback below this wave with an install holding joins | The older server reads the install row without the new column; its confirm records the package and joins nothing. The preview of the next read shows the layers as they are |
| An older `ccrc-api` without the `kit` rows | `overlord kit show` and `apply` say so and change nothing; both ship in one tree |

*Table 6. Mixed versions.*

Each new field has one reader: `readKitDocument` for the document, `readKitInstallSource` for an install object, the store's
row reader for the joins column, and the console's single reader for each answer field it shows.

## 10. Slices

Each slice is delivered by its own tests PR, then its implementation PR, in this order.

| # | Slice | Ships | Scenarios |
|---|---|---|---|
| 1 | `kit-document-read` | The shape and its reader, the composer and digest, `GET /api/kit/document`, Edit as JSON read only with Copy, `overlord kit show` | TBD-read, TBD-show, TBD-unreadable |
| 2 | `kit-document-apply` | The planner (install lines refused `install-unavailable`), the preview door and its EXEMPT row, `layerIn`, the one writer, the stale and plan refusals, the masked-line reading, Preview and Confirm in Edit as JSON | TBD-narrow, TBD-widen, TBD-stale, TBD-refusals, TBD-masked, TBD-masked-twins |
| 3 | `kit-document-install` | Install lines and their name check, the joins column, the install confirm's fourth step-up arm and its joins | TBD-install, TBD-install-busy, TBD-join-refused |
| 4 | `kit-document-terminal` | The stage door and its digest, the staged read, the Kit screen's staged card, `overlord kit apply`, the hook, classifier, child deny file and bash twin rows | TBD-stage, TBD-operator-only, TBD-expire |

*Table 7. The slices.*

Slices 1 and 4 touch `ccd/ccrc`, which another run held when this spec was written. A slice is one tests PR and one
implementation PR, never two pairs. If `ccd/ccrc` cannot be claimed when slice 1 starts, `overlord kit show` and its
`ccrc-api` row move to slice 4, and TBD-show moves with them; the plan says how.

## 11. Promise delta

```promise-delta
item: none
cause: delivery
per-slice
capabilities: kit-document

capability: kit-document
title: Read and replace the kit as one document
id prefix: KDOC
workspaces: server, pwa, shared, ccd
purpose: The operator reads the whole kit as one JSON document and replaces it in the console or from a file, through one writer that keeps every kit rule.
out of scope:
 - The Overlord's kit acts, which are wave 27.
 - Deleting a stored package or source.
 - More than one install per apply.
```

## 12. Testing and proof

- **Each guard ships with a test that goes red without it**, measured by mutating the guard: the digest check inside the
  transaction, each planner refusal, the kept-layer rule, the step-up on a widening, the `planHash` check, the preview door's
  EXEMPT row, `install-unavailable`, each arm of the masked-line reading, `install-name`, the one-install rule, the joins' second `layerRefusalOf`, the stage
  door's refusal to stage a refused document, the staged digest, and every operator-only speed bump.
- **The same deciders.** A table test drives the layer door and the document door with the same changes and asserts the
  same refusal words, so a rule cannot drift between them.
- **An unedited document is no change.** A document read from `GET` and applied back unchanged plans as no change and writes
  nothing, also when a kept layer holds a package a rule would refuse today; that layer shows in **Kept as is**.
- **Fixture homes only.** The `ccd/ccrc` tests run against a fixture `HOME`; nothing writes under the kit store's
  directories on a real box.
- **Census.** The new doors join a hand-kept `KIT_DOCUMENT_DOORS`, checked against their file in both directions, and the
  census's sentence that only `routes.ts` consults the box token names the document file's box-token doors.
- **Console.** Preview and Confirm are exercised with a widening, a narrowing, a stale document and a staged one; the staged
  card's warning and digest are asserted.

## 13. Acceptance examples

Each scenario is one row; the slice that delivers it is in Table 7.

| Scenario | Given | When | Then |
| --- | --- | --- | --- |
| TBD-read | A seeded kit store with sources, packages and role and project layers | The console or a box-token caller reads `GET /api/kit/document` | The answer is version 1 with every source, package and layer, names and versions only, every package by its stored name, and a digest that ignores layer order |
| TBD-show | The same store, and a session in a fixture home | It runs `overlord kit show` | The same document is printed and nothing is written; the verb is open inside a session |
| TBD-unreadable | A stored kit row that no longer parses | The document is read | The read answers `store-unreadable` and never a smaller document |
| TBD-narrow | A document from `GET` that removes a name from a layer and distrusts a source | The operator previews and confirms it | The preview shows the removal and the distrust, the apply asks no step-up, writes both in one transaction with one `layer` event and one `trust` event and no other event, and answers the new digest |
| TBD-widen | A document that adds a stored package to a layer and trusts a source | The operator confirms it | The account gate asks the step-up once for the whole document before anything is written |
| TBD-stale | A document whose digest is from a store that has moved since, or whose preview's live facts have moved | The operator confirms it | It is refused `store-moved` with the current digest, or `plan-moved` with the new preview, and nothing is written, also when the store moves inside the writer's transaction |
| TBD-refusals | Documents each breaking one rule of Table 2a's steps 2 to 6, other than `install-unavailable` and slice 3's install words (`install-name`, `one-install`, `busy` and `installStartRefusalOf`'s), and an unedited document over a kept refusable layer | Each is previewed and applied | Each is refused whole with its Table 2a word (the layer rules with the layer door's own word), every line-level refusal naming its line (`store-moved` and `plan-moved` name none and answer the current digest or the new preview), and nothing is written; the unedited one plans as no change with the layer under Kept as is |
| TBD-masked | A store holding a package whose stored name the masker masks, and a source whose location the masker masks beside a whole name, and a document read from `GET` | It is applied unchanged, applied with an unrelated source distrusted, and applied with the masked package line's version changed or its masked name matching no stored row | The unchanged one plans as no change; the distrust applies and both masked lines read as their stored rows; the other two are refused by name and nothing is written |
| TBD-masked-twins | A store holding two packages of one source whose names one masked form makes alike, and a document read from `GET` | It is applied unchanged, applied with an unrelated source distrusted, and applied with one of the two lines changed while it still holds the mask | The reader refuses no `duplicate-name`; the unchanged one plans as no change and the distrust applies, the two lines matching their rows in `GET`'s order; the changed one is refused by name with a detail to spell it in full, and nothing is written |
| TBD-install | A document whose install line names `ui-design@owner-ui-kit` and whose worker layer names it | The operator confirms the document, then the install on its own screen | The document starts the install and records the join; the install's confirm asks the step-up and adds the package to the worker layer in its one transaction |
| TBD-install-busy | Another install fetching, or a document with two install lines, or a line whose name the install cannot make | The document is applied | It is refused `busy` (the install door's word), `one-install` or `install-name` before any write |
| TBD-join-refused | An install whose join puts a package that may carry a hook into the Overlord's role layer, or names a package no checked package matches | The operator confirms the install | That join is dropped and named on the screen, and the other joins are added |
| TBD-stage | The operator's terminal with a document file | They run `overlord kit apply <file>` and answer yes | The terminal prints the preview, stages the document and prints its short digest; the console's Kit screen shows the staged card with the same digest, and confirming applies it only through `PUT /api/kit/document` |
| TBD-operator-only | `overlord kit apply` and `ccrc kit apply`, run inside a Claude Code session, without a terminal, inside a `cc-*` pane, and as a session's and a child's tool call; and the `ccrc-api kit stage` row (`overlord-api kit stage` too) as a top-level session's and a child's tool call | Each is run | `kit apply`: `_ccrc_operator_only` refuses it in every case (a session's or a child's tool call runs inside a Claude Code session); the classifier marks it forbidden, so no approval can allow it; the hook's child deny arm, the child deny file and its bash twin also refuse a child's before it runs. The `kit stage` row: the session hook refuses it to every session, child or not. A plain shell outside any session is not refused the `kit stage` row: it is the operator's shell's |
| TBD-expire | A staged document | 15 minutes pass, the server restarts, or a second stage arrives | The staged read answers none, or the newer document with its own digest |

*Table 8. Acceptance examples.*

## Where things stand

### Agreed

- Open-install §4 is settled: one writer, `PUT /api/kit/document`, session-gated, in the kit door census (the coordinator's
  brief).
- The terminal stages and the console confirms through the one writer (the coordinator, call 7128, D-10020).
- An install line starts wave 25's install, and the package joins its layers on the install's own confirm, with the step-up;
  one install line per apply (the coordinator, call 7129, D-10021).
- The document replaces layers and trust, never deletes a package or source, and a source enters only through an install (the
  coordinator, on its structured ask, D-10022).
- Every package is named by its stored name; an install line carries the `<plugin>@<source>` name its install will record, a
  seeded row keeps its stored key, and a name no install can make is refused `install-name` before anything applies (the
  coordinator, call 7494).
- The apply records the `layer` and `trust` events its inner writers append, and no new event: `kit_events` admits only
  `seed`, `layer` and `trust` (the coordinator, call 7499).
- The mask stays on both reads: a masked line that matches exactly one stored row, with its other fields equal, reads as
  that row unchanged; a changed line spells its name in full (the coordinator, call 7500). Every field holding the mask
  compares by its masked form; the reader passes masked names through, and lines the mask makes alike match their rows in
  `GET`'s canonical order (the coordinator, call 7502).
- The planner asks the layer rules of changed layers only, as the layer door does; an unedited document is no change, and a
  kept layer a rule would refuse is shown, not blocked (the coordinator, call 7495).
- `overlord kit show` is open to every session and only reads; only `overlord kit apply` is operator-only (the coordinator,
  call 7496, D-10024; a big call the operator may overturn).

### Waiting on you

- The plan's approval (the plan-approved gate), after the review run reads this PR.
- Whether `overlord kit show` stays open to every session (call 7496). Making it operator-only too changes §7's first bullet,
  D-10024 and TBD-show, and nothing else.

### Later

- The Overlord's kit acts (wave 27).
- A writer that deletes an unpinned, unlayered package or source, if the operator asks for one.
- More than one install per apply, if the install lane ever takes more than one at a time.
- A pointer from the settings document to the kit document.

---

*Written by Claude for the kit programme's coordinator. Diagrams are Mermaid text; they were checked by reading, not rendered.*
