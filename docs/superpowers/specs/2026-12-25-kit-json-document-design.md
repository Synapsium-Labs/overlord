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

The reader should check §3's refusal order, §6's two confirms, §7's staging, and the slices in §10.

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
    { "name": "github:owner/repo", "kind": "github", "location": "owner/repo", "trusted": false }
  ],
  "packages": [
    { "name": "review-tools", "source": "claude-plugins-official", "version": "1.4.0" },
    { "name": "ui-design", "install": { "kind": "repo", "repo": "owner/repo", "path": ".claude/skills/ui-design", "ref": "3f2a9c1" } }
  ],
  "layers": {
    "role": { "worker": ["review-tools", "ui-design"], "reviewer": ["review-tools"], "coordinator": [] },
    "project": { "project-a": ["review-tools"] }
  }
}
```
*Example 1. Version 1 of the kit document. The second package line is an install (§6).*

| Field | What it holds | What an apply may change |
|---|---|---|
| `version` | `1`. Any other value is refused `document-version` | Nothing |
| `storeDigest` | sha-256 over the canonical form of the other three sections, as read | Nothing: it is the stale-edit guard (§4) |
| `sources[]` | Every stored source: name, kind, location, trusted | `trusted` only. Kind and location must match the store (`source-differs`) |
| `packages[]`, a stored line | Every stored package: name, source, version | Nothing. Every field must match the store (`package-differs`) |
| `packages[]`, an install line | A name and an `install` object in wave 25's install source grammar | Starts an install of that source (§6) |
| `layers.role` | Role key to package names; the key is a fleet role | The whole list, adding or removing names |
| `layers.project` | Project key to package names; the key is a workspace project name | The whole list, adding or removing names |

*Table 2. The fields of version 1.*

The rules of the shape:
- **Names and versions only.** No command, path on a box, credential or hook body is ever in the document, as no kit read
  carries one today.
- **One reader.** `readKitDocument` in `shared/` reads the document for both the console's local check and the server. It
  refuses an unknown key at any level (`unknown-field`, naming its path) and a missing section (`missing-field`), so a
  document written for a newer server is refused rather than partly applied. The install object is read by wave 25's
  `readKitInstallSource`, its one reader, never a copy.
- **Layers are replaced, the store is not.** A stored layer missing from the document is emptied (stored as an empty list,
  as the layer door stores one), and the preview shows each removed name. A stored package or source missing from the
  document is refused by name (`package-missing`, `source-missing`): the store keeps every package and source, because a
  running session's pin (K8) may name it and no door deletes one. A source line the store lacks is refused
  (`unknown-source`): a source enters the store only through an install. Ruled by the coordinator on its structured ask
  (D-10022).
- **The built-in `ccrc` package is in no layer.** Every kit holds it (K12), so a layer naming it is refused as the layer
  door refuses it.
- **Size.** A document over 256 KiB is refused `too-large` before it is parsed.

## 3. One writer

`PUT /api/kit/document` is the only door that applies the document (open-install §4). It is session-gated and joins the
kit door census. It decides nothing itself: an L1 planner, `planKitDocument`, asks the kit's existing deciders about every
change, and one new store writer, `applyKitDocument` in `kitStore.ts`, writes the result.

```mermaid
flowchart TD
  A["PUT /api/kit/document<br/>body: document, planHash"] --> G["Account gate, no step-up<br/>auth-off dark, unauthenticated"]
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

**The same deciders as the buttons.** For every layer the planner asks `layerSeedRefusalOf` (no role layer before the seed),
`layerRefusalOf` (an unknown package, a version that is not concrete, or a package that may carry a hook in the Overlord's
role layer: the Overlord's hook refusal), and `layerWidens`. For each added name in a layer a Live Kit launch row composes, it
asks `layerStoreCheckNeededOf` and `layerStoreRefusalOf`, reading the package store census once per apply, outside any hold,
only when one is needed. For each source whose `trusted` moves to true it records a widening, as the source door's step-up
does. For an install line it asks wave 25's `installStartRefusalOf`. No rule is written a second time: a refusal set lives
where the button's door already reads it.

**The step-up.** The door asks the account gate first with no step-up, so the caller is known before the body or the store is
read, exactly as the layer door does. When the plan widens (a layer gains a name, or a source becomes trusted) it asks the
gate again with the step-up, once for the whole document. A narrowing document (names only removed, sources only
distrusted) takes no step-up.

**All or nothing.** `applyKitDocument` writes every change in one transaction: each layer through the layer writer's inner
function, each trust through the trust writer's, an install's row through `startInstall`'s guard (§6), and one `document`
event with the counts. It re-reads the store and re-checks the digest inside the transaction, so a write that raced the
door's read is refused `store-moved`, never applied over. The settings apply answers per line instead, because its lines go
to many owners; every kit fact lives in one database, so one transaction is possible and is the honest answer.

**Refusal order.** The order is the order the operator can act on: the gate's words, the shape (`too-large`,
`document-version`, `unknown-field`, `missing-field`), `seed-first` on an unseeded store, `store-moved`, then the plan's refusals
all together (each line named with its word: `package-missing`, `source-missing`, `unknown-source`, `package-differs`,
`source-differs`, `unknown-package`, `version-not-concrete`, `overlord-hook`, `kit-store`, `install-busy`, `one-install`), then
`plan-moved`, then the step-up.

**What the door never does.** It consults no box token, has no EXEMPT row, writes no file, and logs or journals no document
text (the settings apply's rule: the paste never leaves the request). A session holds no console session, so no session can
call it.

## 4. Stale edits

The document carries `storeDigest`, the sha-256 hex over the canonical JSON (`canon`, the settings document's canonical form)
of its `sources`, `packages` and `layers` as composed from the store. Layer lists are sorted and unique in the canonical form,
so the order an operator types names in never moves it.

| Event | Moves the digest? |
|---|---|
| A layer, trust or document write | Yes |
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
| Added | `worker role: adds ui-design` |
| Removed | `project-a: removes review-tools`; `coordinator role: emptied (had 2 packages)` |
| Newly trusted | `source github:owner/repo: newly trusted` |
| No longer trusted | `source github:owner/repo: no longer trusted` |
| A hook | `review-tools carries a hook (PreToolUse) and joins the worker role`; `x may carry a hook (its parts were not measured)` |
| Installed | `installs ui-design from owner/repo at 3f2a9c1: what it brings is shown on its confirm screen` |
| Refused | each refused line with its word and one sentence |

*Table 4. The preview's groups.*

The hook line follows the Kit design's rule that a hook gets a warning line: it is shown for every name added to any layer
whose package `mayCarryHook`, the one predicate the Overlord's refusal also asks. The words are composed in L1 and are the
same text in the console and the terminal. The preview names whether the apply will ask the step-up, then the console shows
one **Confirm** (open-install §4: "sees each change in plain words … and confirms once").

The preview answers while sign-in is dark, as the settings Check does, because it changes nothing. It takes a console session,
or the box token for the terminal (§7).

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
- **The joins.** The document's apply starts the install and records which layers name the new package (its joins) on the
  install row, a new additive column. The layer itself is not written yet: a layer naming a package the store does not hold is
  refused by `layerRefusalOf`, and that rule stays.
- **The install's confirm.** Its screen lists the joins. Wave 25's `installActOf` gains a fourth step-up arm: an install with
  joins widens those layers. `recordInstall`, in its one transaction, adds each checked package whose name equals the line's
  name to each joined layer through the layer writer's inner function, after asking `layerRefusalOf` again. A join that rule
  refuses (a package that may carry a hook, joining the Overlord's role layer) is dropped and named on the screen. So is a join
  whose name no checked package has.
- **An update.** An install line whose name the store already holds is an update: the catalogue row moves to the new version
  when it is recorded, as in wave 25, whose second step-up arm already covers a package a layer names.
- **One at a time.** The lane holds one install at a time. A document with two install lines is refused `one-install`, and a
  document applied while another install is fetching or placing is refused `install-busy`, before any write. The install row is
  written inside the document's transaction by `startInstall`'s own guard, so the busy check cannot race. The fetch leaves only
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
  document. It only reads, so it is open to every session (D-10024).
- **`overlord kit apply <file>`** is the operator's. Like `overlord auth on` it refuses inside a Claude Code session, without a
  terminal and inside a `cc-*` pane (`_ccrc_operator_only`): speed bumps, not walls. The classifier's forbidden row, the
  session hook and the child deny file name it under both names. It reads the file once, asks for the preview, prints it, asks
  `[y/N]`, and on yes stages the document and prints the console link. It writes nothing on the box.
- **The stage door** holds one staged document in the server's memory, never a file or a table: a new stage replaces the old
  one, and a staged document expires after 15 minutes or at a restart. It accepts only a document that reads and plans
  (refusals are answered, not staged). Its `ccrc-api kit stage` row is refused by the session hook to every session, as the
  quiz record row is.
- **The console** shows a staged document on the Kit screen as "from a terminal on this fleet, not proven to be yours: read
  every line", opens it in Edit as JSON with its live preview, and applies it only through `PUT /api/kit/document`, with the
  step-up when it widens. A stage is attribution, not authentication: a session that ran past the speed bumps could stage a
  document, and that document still changes nothing until the operator confirms it.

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
| A box-token stage confirmed in the console | The quiz record and confirm pair | `overlord kit apply` | A terminal cannot hold the step-up |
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
| 2 | `kit-document-apply` | The planner, the preview door, the one writer, the stale and plan refusals, Preview and Confirm in Edit as JSON | TBD-narrow, TBD-widen, TBD-stale, TBD-refusals |
| 3 | `kit-document-install` | Install lines, the joins column, the install confirm's fourth step-up arm and its joins | TBD-install, TBD-install-busy, TBD-join-refused |
| 4 | `kit-document-terminal` | The stage door, the staged read, the Kit screen's staged card, `overlord kit apply`, the hook, classifier and child deny rows | TBD-stage, TBD-operator-only, TBD-expire |

*Table 7. The slices.*

Slices 1 and 4 touch `ccd/ccrc`, which another run holds today; the plan orders them around it.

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
  transaction, each planner refusal, the step-up on a widening, the `planHash` check, the one-install rule, the joins' second
  `layerRefusalOf`, the stage door's refusal to stage a refused document, and every operator-only speed bump.
- **The same deciders.** A table test drives the layer door and the document door with the same changes and asserts the
  same refusal words, so a rule cannot drift between them.
- **Fixture homes only.** The `ccd/ccrc` tests run against a fixture `HOME`; nothing writes under the kit store's
  directories on a real box.
- **Census.** The new doors join a hand-kept `KIT_DOCUMENT_DOORS`, checked against their file in both directions, and the
  census's sentence that only `routes.ts` consults the box token names the document file's box-token doors.
- **Console.** Preview and Confirm are exercised with a widening, a narrowing, a stale document and a staged one; the staged
  card's warning is asserted.

## Where things stand

### Agreed

- Open-install §4 is settled: one writer, `PUT /api/kit/document`, session-gated, in the kit door census (the coordinator's
  brief).
- The terminal stages and the console confirms through the one writer (the coordinator, call 7128, D-10020).
- An install line starts wave 25's install, and the package joins its layers on the install's own confirm, with the step-up;
  one install line per apply (the coordinator, call 7129, D-10021).
- The document replaces layers and trust, never deletes a package or source, and a source enters only through an install (the
  coordinator, on its structured ask, D-10022).

### Waiting on you

- The plan's approval (the plan-approved gate), after the review run reads this PR.

### Later

- The Overlord's kit acts (wave 27).
- A writer that deletes an unpinned, unlayered package or source, if the operator asks for one.
- More than one install per apply, if the install lane ever takes more than one at a time.
- A pointer from the settings document to the kit document.

---

*Written by Claude for the kit programme's coordinator. Diagrams are Mermaid text; they were checked by reading, not rendered.*
