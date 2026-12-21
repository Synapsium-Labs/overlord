# Settings S1 (`settings-1`): the catalogue, the document and Export

Programme effortless-install, wave 16, run 5942. Plan: `docs/superpowers/plans/2026-12-13-effortless-install-settings-file.md`,
section S1. Base `1f4c44aae8`. This note is what the programme ledger should learn from the wave.

## What landed

| Task | Files | State |
|---|---|---|
| 1. The catalogue and its census | `shared/settingsCatalogue.ts`, `server/test/settings-catalogue-census.test.ts` | Done |
| 2. The document's check | `shared/settingsDoc.ts`, `server/test/settings-doc-check.test.ts` | Done |
| 3. Composition and revision | `server/src/settings/compose.ts`, `revision.ts`, `readings.ts`, `server/test/settings-compose.test.ts`, `server/test/settingsFixture.ts` | Done |
| 4. `GET /api/settings` | `server/src/settings/routes.ts`, `server.ts`, `auth/gate.ts`, the auth-gate and box-token censuses, `fastify-l4.data.ts`, `CLAUDE.md`, the manual, the architecture spec's K row, `server/test/settings-route.test.ts` | Done |
| 5. Edit as JSON, read only | `pwa/src/screens/settings/EditAsJsonSection.tsx`, `editAsJsonWords.ts`, `SettingsIndex.tsx`, `pwa/src/lib/routes.ts`, `pwa/src/lib/api.ts`, `pwa/test/edit-as-json.test.tsx` and the three settings tests; the section id also touched `settingsText.ts`, `SettingsFrame.tsx`, `sectionStatus.ts` and `settings.css` | Done |

The carried fixes of review 5935 are applied in the plan: F2 (`"auto"` is Export's spelling of a derived value; `null`
and `"auto"` both resolve to `{clear:true}`), F3 (v) (a test box key in a paste routes to the one `integrations.testBox`
entry, named in D-9654 and tested), F4 (no `{kind:'box'}` default, no `boxDefault`; every box key's default is `auto`; the
port answers a value and its `from` word; a census arm holds every `SIZED_KEYS` key auto), F13 (b) (`retiring.testBox.remote`
under D-9654's reason), A1 (`settings-write` in two places), A2 (the base the pins were measured at), A3 (this note's
neighbour `settings-plan.md`: twelve Table 2 rows under ten deviations, S3's architecture rows; Table 1's server words), A4
(Table 4's `settings/routes.ts` row) and A5 ("no test-box round trip" in three places).

## Deviations

D-9664, D-9665 and D-9666 are issued to this wave and all three are defined in the plan's "Deviations found":

- **D-9664:** CLAUDE.md's sentence for `GET /api/settings` stands beside the Kit doors' sentence, not among the
  dual-credential reads, because the census reads every route in that list as a counted lane.
- **D-9665:** the readings read part of the owners in S1; every other key exports `{"unreadable":true}` with the reason
  "no reader for it in this build (settings S1)". The list is in the deviation.
- **D-9666:** the catalogue's value kinds as built: `pool`, `release-tag`, `status` for is-set box keys, and a `null`
  literal.

Fix round 1 was issued **D-9676** and defines it in the plan: `projects.<name>.treatAsPublic` is `fixed('widening')` both
ways, against the spec's Table 8, which lists marking a project public as a narrowing. The direction type cannot say that
`true` narrows while `false` widens, so the catalogue errs to widening, and S7 owns a reversed form. The fix round also
amended D-9654 (F24), D-9665 (F3, F9, F1, F2) and D-9666 (F10, F18) in place. Fix round 2 was issued no number; it
amended D-9665 (review 5959's F7, F12) and D-9666 (review 5959's F18) in place.

## Pins measured

| Pin | At `764d9f1eab` (the plan) | At `1f4c44aae8` (S1's base) | After S1 |
|---|---|---|---|
| `auth-gate.test.ts` `ROUTES.length` | 422 | 422 | 423 |
| HTTP half / gated / exempt-HTTP | 419 / 272 / 147 | 419 / 272 / 147 | 420 / 272 / 148 |
| `ccrc-api` rows (`ccrc-api-closed.test.ts`) | 131 | 131 | 131 |
| Box-token lane total (the census's words) | 135 | 135 | 135 |
| Door tools (`DOOR_TOOLS`) | 29 | 29 | 29 |

## Mutations shown red

Run in a scratch linked worktree, one mutant at a time, each against the test file that holds its arm.

| Mutant | Killed by |
|---|---|
| A CCRC key dropped from the catalogue | census arm (b) |
| A setting-column switch entry given a literal default | arm (d) |
| An `origin` key made writable | arm (f) |
| One switch row's entry dropped | arm (g) |
| `yoursAlone` cleared on a box entry | arm (h) |
| `yoursAlone` cleared on the workers cap | arm (i) |
| The workers cap's direction made `ordinary` | arm (i) |
| One test box key dropped from the named exclusions | arms (b) and (f) |
| A sized key given a literal default | arm (d, F4) |
| The secret-shape scan removed | the doc check |
| `{"unreadable":true}` accepted | the doc check |
| The revision made optional | the doc check |
| `"auto"` accepted on any entry | the doc check (F2) |
| `"auto"` not resolved to `{clear:true}` | the doc check (F2) |
| A secret accepted in any shape | the doc check |
| Read-only rows planned as changes | the doc check (a first version guarded this twice, so one mutant survived; the duplicate was removed and the one guard shown red) |
| A default not exported as `null` | compose |
| A derived value not exported as `"auto"` | compose |
| A value outside its check passed through | compose |
| A literal entry with no reader exported as `null` | compose |
| The revision taken over stops | compose's "moving a stop or a measured value leaves it unchanged", through the read-only entry skip in `revisedLeaves`. The first build also skipped the `stops` section by name, a second guard that let a mutant of the entry skip survive; review 5952's F7 removed it, and the entry skip's mutant is red |
| The revision's leaves unsorted | revision |
| The route's credential check removed | the route test (two cases) |
| The snapshot not held | the route test |
| The held map unbounded | the snapshot test |

## Honest notes

- The catalogue census was written beside the catalogue, not wholly before it: its arms were run red against a
  partial catalogue, and every named mutation was then shown red against the finished one.
- One edit to `shared/settingsCatalogue.ts` (the stall watch's words gaining `follow`) was made with a script, not the
  file tools the plan requires. The content was checked by the census afterwards; every later edit used the file tools.
- The PWA page was built by a subagent, which twice used `sed -i` on test files (the 8 to 9 count pins and three lines
  of `settings-frame.test.tsx`) instead of the file tools. Its diff was reviewed line by line before commit.
- The wire-totality ring found five literal unions without their `Record<X, true>` maps; each now has its map and
  derived list.
- `single-definition` holds each marker name to one spelling, in `shared/switches.ts`, and pins exactly which files name
  each marker's constant. The catalogue now names every switch by the switchboard's constant, never a literal, and
  seventeen holder pins in four area files (`switches-history`, `late-census`, `child-reclaim`, `ask-digest`) admit
  `shared/settingsCatalogue.ts` as a holder. The catalogue is data and writes nothing. Fifteen of those pins' no-write
  arms check every holder, the catalogue included. Two check one named file only: the pane-scope stop's
  (`switches-history`, its definer) and the collector switch's wave 10 pin (`child-reclaim`, its executor). There the pin
  holds who names the constant, not that the catalogue writes nothing; the collector's wave 9 pin covers its no-write,
  and the pane-scope stop's has none. Each of the two now says so in a comment (review 5952's F19; no write-check arm was
  added, as ruled). A later wave that names a new marker in the catalogue must extend that marker's holder pin the same way.

- The first full server run was red on `secret-mask.test.ts`'s egress inventory: every GET route must be masked by the
  one answer hook, masked inline, or exempt with a reason, and `GET /api/settings` was none of them. The plan does not
  mention masking. The route is now in `MASKED_GET_ROUTES` (`server/src/server.ts`): the document carries values an
  operator wrote, and a secret key exports only whether it is set, so the hook should change nothing.

- The PR's first fast run (on f4e9b6f9fa) was red on thirteen tests this wave's local runs had not reached. One was a real
  defect: Export read the workers cap's stored number, but since D-8920 the cap has a mode and is derived from the host.
  Export now asks the cap's one reader, `capNow`, through a port `server.ts` fills, as the caps view does:
  `fleet.workersCap` is `"auto"` in automatic mode and the operator's number under an override, and `measured.workersCap`
  is the cap in force (`run-cap-derived.test.ts` holds the one reader; `settings-route.test.ts` holds the three cases).
  The rest were censuses and pins that now saw the new files:
  - The literal census found the catalogue spelling seven switch doors that each switch row already holds as its
    `writer`. The catalogue now reads a switch entry's door from its row (`switchDoor`; a verb-backed row's writer reads
    `ccd <verb>, through <door>`, and the entry keeps the route). That also removed the catalogue's one spelling of the
    delegation-adopt word, which `delegation-wave3`'s scope census allows only in its listed files. The linking door,
    which no switch row holds, is registered in the census beside the Overlord's compensator table.
  - Holder pins admit the new files as read-only describers: `landing-words` (the catalogue names both landing markers
    by constant), `testbox-pins` (the two settings tests name test-box box keys) and `plain-auto-memory-route` (the
    catalogue reads the switch row's owner and writer, and the readings answer that setting unreadable).
  - The console: the ROUTES probe list, the Settings index row count (7 to 8), the palette's Go-to count (10 to 11) and
    Integrations' place (now before Edit as JSON and Debug); the control census registers the document box, which gains
    the three-floor minimum its sibling text boxes carry; and the markup census's duplicated status line is now one
    `StatusLine` component.
  - `ccrc-install-role` exited -1 on CI with every doctor line passing; it passed alone here (40 of 40).

## What S2 relies on

- **Masking:** `GET /api/settings` passes the one answer hook. If the hook ever changes a value, the pasted-back value
  differs from the live one and plans as a change. S2's planner should treat a value the masker would change as
  `bad-value`, as the browser check already does for secrets.

- `checkDocumentText`, `changesOf`, `resolveChange(change, entry)` (no defaults argument), `canon`, `valueFits` and the
  `PlanVerdict`, `PlanLine`, `SettingsPlan`, `ApplyOutcome`, `ApplyLine` and `SettingsApplyAnswer` shapes in
  `shared/settingsDoc.ts`.
- `entryFor`, `wordsOf`, `widestClassOf`, `ownerOf`, `restartOf` and `SWITCH_CHOICE_WORDS` in the catalogue.
- `SettingsSnapshots#held(revision)` in `server/src/settings/routes.ts`; the instance is `server.ts`'s
  `settingsSnapshots`, which S2's plan route reads.
- `gatherReadings` and the `BoxSettingsSource` port in `readings.ts`, filled by `boxSourceOf(store, held)`; S2, S3 and S4
  add readers in its sections as they add writers, and S6 adds its fresh box read (D-9665). Its `capNow` port is the
  workers cap's one reader; S2's cap writer goes through `POST /api/coord/caps`, where `{ mode: 'automatic' }` is how a
  paste of `"auto"` clears an override.
- `switchDoor(name)` in the catalogue: a switch entry's door, read from its switch row's `writer`.

## Fix round 1 (review 5952 at `14f13656ea`)

Each code finding was reproduced red on `14f13656ea`, with the fix's test applied to the tip's code, before it was fixed.
"Guard" marks a case that was green on the tip because the tip was right there; it stays to hold the fix's other side.

| Finding | What changed | On the tip |
|---|---|---|
| F1 | `fleet.workersCap` under an override exports the cap's ceiling, `ceilingOf(now)`, which is the operator's number; `measured.workersCap` stays the cap in force, `now.cap`. `capNow` is still the one reader | Red: an override of 12 with the adaptive lane Live, a recent pass and a block at 6 exported 6. The automatic case with the same block, `"auto"` and 6, is a guard |
| F2 | An is-set box key's `set` is its `from` word: `file` or `environment` is set, every other word is not. `boxSourceOf` has its own test over real version-2 is-set rows | Red: `file` and `environment` exported `{"set":false}`. `default`, `empty` and `sized` are guards (the tip answered them right) |
| F3 | `overlord.rung` reads `CoordStore.ladderRungRead()`; the unread list in D-9665 no longer names it, and the deviation states no false reason | Red: a rung moved through `setRung` on a real store left the export unreadable and the revision unchanged |
| F4 | Every string value, and every key inside a value, is scanned with `linear-egress` (its shapes from `credentialMaskSource`) as well as `docs`; a change's `from` is scanned; an unknown key or path is masked before it is echoed. A key that fills a placeholder, a change's `path` and the revision were not scanned until fix round 2 (review 5959's F1, F2). Neither profile was widened, `shared/redact.mjs` is untouched, and no redactor was added to `settingsDoc.ts` | Red: an Anthropic-shaped key, a JWT and a PEM block each passed at a box's public name, at `integrations.testBox.sshHost` and in a change's `from` (9 cases), and an unknown key holding one was echoed whole (1 case) |
| F7 | `revisedLeaves` no longer skips the `stops` section by name; the read-only entry skip is the one guard | The mutation row above |
| F8 | `overlord.accountPools` exports the named pools whenever the set holds any, and `"auto"` only for an untagged set with none | Red: `{pools:["pool-a"], untagged:true}` exported `"auto"`. The untagged empty set is a guard |
| F10 | `settings-doc-check.test.ts` accepts `v1.2.3` and refuses `latest` at `fleet.update.pinnedTag` | Guards: the check was right; the test was missing |
| F11 | A collection with no reader is marked unreadable whole: the Shadow lanes rows and the Linear secret slots. An unmeasured box's `sessionSliceMemoryMax` is unreadable under `measured`. A collection the store measures as empty stays `{}` | Red: both collections were absent from the export, and the measured row was absent. The empty boxes collection is a guard |
| F12 | An unknown key whose value is `{}` is refused `unknown-key` | Red: it was accepted. Empty known sections and placeholder prefixes (`privacy`, `accounts.lane-a`, `decisionModel.gates`) are guards |
| F14 | A revised leaf is keyed by its keys as a JSON array, never their dotted join | Red: `accounts:{"a.b":{pool}}` and `accounts:{a:{"b.pool":…}}` had one revision |
| F15 | A lost run-close row exports unreadable (the store's read answers `updatedAt: null` for it, while the migration's seeded row carries a write time) | Red: the lost row exported `null` three times. The seeded row is a guard |
| F16 | `valueFits`, text maxima included, runs on read-only readings too; a reading outside its check exports unreadable | Red: a 65-character launchd class was exported. 64 characters is a guard |

- **The fixture's stand-in (F16).** `restAtDefault` in `server/test/settingsFixture.ts` gave every `auto` entry the
  stand-in `1`, which the five hand files' text entries now fail. The stand-in fits its kind (`"derived"` for text). The
  three compose tests that read those entries are unedited and green, and no live export changes: the hand files' readers
  answer "no reader for it in this build (settings S1)" today.
- **The F4 probes.** No text entry is `writable` in S1: each is `never` or `read-only`. The probes therefore sit at
  `boxes.<node>.publicName`, a text entry a paste may carry, and at `integrations.testBox`. `docs` and `linear-egress`
  together refused all three shapes, so neither the `egress` profile nor a new `settings` profile was needed. The one
  F4 sub-claim the refuter found false (that read-only and elsewhere entries skip the scan) was left unchanged: the scan
  runs before the read-only skip.
- **The F8 rule** is the plan's G25, and S7's writer section repeats it: the named pools whenever the set holds any,
  `"auto"` only for an untagged set with none, and a pasted list leaves `untagged` as stored.
- **F15's other half.** The store's run-close read still folds an unknown stored token into `shadow`, and nothing in the
  read tells it from a chosen shadow. That half is a residual (below), for S3, which owns run close's writer.
- **Text only:** F5 (section 3 and S2 Task 3 state the built `resolveChange(change, entry)`, with no defaults and nothing
  unmeasured, and `held` answers `undefined`); F6 (D-9676, the catalogue comment, and S7); F9 (D-9665 names an owner wave for
  each owed reader, and S2, S3 and S4 claim `readings.ts`); F19 (above); F20 (CLAUDE.md's joined line restored, and the
  census comment says where the sentence stands); F21 (the settings CLI reads through `ccrc-api` from S6: CLAUDE.md, the
  manual, `gate.ts`'s reason, the route's header and its refusal detail); F22 (`settings-frame.test.tsx` counts seven since
  Debug and eight since Edit as JSON); F23 (S1's claim list names the seventeen files it also changed: four console source
  files, six console tests and seven server pins); F24 (D-9654's sentence on `changesOf`).
- **Carried, unchanged:** F13 and F17 to S2, F18 to S4, and F15's unknown-token half to S3 (below).
- **Pins re-measured** after the round: `ROUTES.length` 423, the `ccrc-api` rows 131, the lane total 135 and the door
  tools 29, as before. No count pin moved. One holder pin moved: `late-census.test.ts`'s credential-shape pin now lists
  `shared/settingsDoc.ts` beside `server/src/coord/redact.ts` as a reader of `credentialMaskSource('genericSk')` and
  `('jwt')` (F4). The collector switch's wave 10 pin changed its failure message only ("a fifth holder").

## Fix round 2 (review 5959 at `a68b962693`)

Each code finding's new test was run on `a68b962693`'s code before the fix. Sixteen paste-check cases and the box
source's case were red. Five is-set cases were red too, only because their store stub changed shape with F8. With the fix,
all are green. No new D-number: the round amends D-9665, D-9666, G25, Table 4's caption, S7's section and the S2, S3 and
S4 tasks.

| Finding | What changed | On the tip |
|---|---|---|
| F1 | The paste check scans every key before it descends into it, and the path that key ends, so a JWT spread over nested keys is found. A change's `path` is scanned whole and by segment before the catalogue is asked. `changesOf` never descends into such a key, so no path it returns carries a secret whole. Each hit is refused `secret-shape`, naming the path with the secret masked, never the key | Red: the plan's own case (a `ghp_` token as a project name); each of three shapes as an account id, a node, a decision row, a retiring node, a lane row and a Linear slot name, and in a change's path; the nested JWT; and `changesOf` returning `accounts.<key>.pool` with the key whole |
| F2 | The paste's `revision` is scanned as any other string; its 8-hex shape stays S2's to check | Red: each of three shapes was accepted as the revision |
| F5 | A census arm pins `treatAsPublic`'s direction as `{kind: 'fixed', cls: 'widening'}` (D-9676) | Guard: the tip was right. Its mutant M8 is red (below) |
| F8 | `boxSourceOf` takes the coordination store; with none it answers `{ok: false, why}`, so `boxes` exports unreadable and is listed under `measured.unreadable`, never `{}`. `server.ts` passes `deps.coord` and decides nothing | Red: the tip's adapter took a list function, which `server.ts` answered with `[]` when there was no store; called with no store, it answered a type error's words, not the reason |
| F11 | The unreadable mark is tested before the secrets check, so it is `bad-value` under `secrets`, as in every other section | Red: `secrets.consolePassphrase` and `secrets.linear:<name>` answered `secret-value` |
| F15 | The late-census pin's reason now says the console imports `settingsDoc.ts` as a type only today, and bundles the check from S2 | Text |

Each new guard's mutant, applied to a scratch export of the committed tree (never the work tree) and run against its
test file:

| Mutant | Result |
|---|---|
| M1: the key scan in `walk` removed | Red: 9 cases |
| M2: the key scan's path arm removed | Red: the nested JWT |
| M2b: the key scan's key arm removed, its path arm kept | Survived |
| M3: the change-path scan removed | Red: 4 cases |
| M3b: the change-path scan's whole-path arm removed | Red: the JWT in a change's path |
| M3c: the change-path scan's segment arm removed | Survived |
| M4: `changesOf`'s key filter removed | Red: 2 cases |
| M5: the revision scan removed | Red: 3 cases |
| M6: the unreadable mark's check before the secrets check removed | Red: 1 case |
| M7: the box source's no-store arm removed | Red: 1 case |
| M8 (F5): `treatAsPublic`'s direction set to `fixed('ordinary')` | Red: the census arm |

- **The two survivors.** They survived because no test held the one shape the arms are live for, not because the arms
  are dead (corrected after review 5961's F7). `url-userinfo`'s lookbehind refuses a dot before a URL, so a userinfo that
  starts with `@` (`https://@…@host`) is counted in a key or a segment alone and not in the dotted path. Over about six
  thousand generated key shapes the reviewer found no other divergence. Both arms stay; S2 adds that shape's three inputs
  (a key, a change's path and a dotted key) as tests, which red with the arms removed.
- **Round 1's unknown-key case.** A secret-holding unknown key and change path now answer `secret-shape`, not
  `unknown-key`, as F1 rules; the path is masked as before.
- **F8's signature.** Two existing `boxSourceOf` calls in `settings-route.test.ts` pass a store stub; their assertions are
  unedited.
- **Text only:**
  - F6: eleven departures in the plan and in `settings-plan.md`, G1 to G25, the owner waves under "What S2 relies on",
    seventeen files, the moved holder pin, F11's collections absent, and the PR body's carried line;
  - F7: the four `never` box keys move to D-9665's no-owner list, its reason is narrowed to keys a wave of this plan
    writes, and S2 Task 2, S3 Task 4 and S4 Task 3 each add that wave's reader with a test that reds before it;
  - F12: D-9665 names the Linear slots' stand-in key, which the wave adding a real slot reader removes;
  - F18: D-9666 states that `sized` exports `{"set": false}` while the box CLI prints "set".
- **Ruled as plan text:**
  - F3 (its "Do it there" half struck by the coordinator after review 5961's F5, call 5496: a pasted `null` returns the
    set to its derived value, and a widening confirms): G25 and S7's writer: a pasted `null` or `"auto"` over a set other than `{pools: [], untagged: true}` plans "Do it
    there", and the revision cannot see `untagged`;
  - F4: S7 claims the catalogue and S2's `direction.ts`, and Table 4's caption names S7's one edit.
- **No action:** F20.
- **Pins re-measured:** `ROUTES.length` 423, the `ccrc-api` rows 131, the lane total 135 and the door tools 29. No pin
  moved in this round.

## The full run's red (`test (pwa)`, at `5c9c752952`)

The coordinator's full run on `5c9c752952` failed browser shard 3/5, in the run and in its retry, on one file:
`pwa/browser/settings-diagnostics.browser.test.ts`. Its index case counted seven section rows before the Kit door, and
the index now draws eight, with Edit as JSON just before Debug. The fixture advertises no `overlord-v1`, so the Overlord's
row is not drawn. Its four views (two skins at 390 and 1280) failed, and the file's other four cases passed.

- **The miss.** A pull request's run skips the browser tests, so neither fast run measured this file. The jsdom
  pins of the same order (`settings-frame`, `command-registry`) were updated in the wave; this engine pin was not.
- **The fix.** The case counts eight section rows, checks that Edit as JSON sits just before Debug, and keeps Debug the
  last. Its title and comments say why the count is eight.
- **Measured here.** The file passes 8 of 8 in Chromium. The browser-folder guards (`browser-dist`, `browser-leg`,
  `browser-theme-ids`, `review-built`) and the settings, section-status and command-registry tests pass, and so does the
  console's type check. `command-registry`'s first case parses every console source file and timed out at vitest's 5 s
  default at load 7 to 8.5, alone too. It passes 30 of 30 with a longer timeout, and CI passed it on this tip in both
  runs.
- The full run's other browser shards (1, 2, 4 and 5) passed, so no other browser file pins what this wave changed.

## Residuals

- The readers D-9665 lists are owed; until each lands its keys export `{"unreadable":true}`, so a live export does not
  pass `checkDocumentText` as a paste until the paste drops or replaces those keys. Each has an owner wave in D-9665;
  these have none in this plan: the secrets' slot metadata (the Linear slots under their stand-in key), each box's
  address, public name, ports and proxy bind, the hand files, approvals on a single box and the test box's remote switch.
- F13 (S2): a `SettingsChanges` body may name a read-only key (`stops.coordinationPaused`); a paste skips read-only keys,
  the changes form does not, so S2's planner adds the skip.
- F17 (S2): a masked value under a `never` text entry passes the text check, so an unchanged paste of a masked export
  plans a spurious "Do it there" line. S2's planner treats a value the masker would change as `bad-value`, or as no
  change when it equals the masked current value (above, Masking).
- F18 (S4): an account centrally tagged into several pools exports `{"unreadable":true}`, because the `pool` kind holds one
  name.
- F15 (S3): run close's read folds an unknown stored token into `shadow`; a lost row is now told apart, an unknown token is
  not.
- F12, widened by review 5959's F9: a placeholder segment matches a name holding a dot, so any unknown key holding `{}`
  under `retiring`, `boxes`, `measured`, `accounts` or `projects` passes the check (`{"accounts":{"a":{"bogus":{}}}}`,
  `{"retiring":{"automation":{"bogus":{}}}}`, `{"measured":{"x":{"y":{}}}}`). It plans nothing.
- F11: when the box listing itself fails, `boxes` is unreadable whole, and the per-box rows under `measured` are not marked
  one by one.
- A box key a box's build does not report exports unreadable ("this box's build does not report it"), so an older
  fleet box shows more unreadable keys than a current one.
- From review 5959:
  - F3 (S7): a test from `{pools: [a], untagged: false}` to `"auto"`, and making the revision see `untagged`, which S1's
    cannot (G25);
  - F10 (S2): the paste side still joins keys with dots. With account `a.b` live, `{accounts:{a:{"b.pool":"pool-b"}}}` is
    accepted and planned as `{path:"accounts.a.b.pool", from:null}`, where the true `from` is that account's pool;
  - F13 (the wave that adds the origins reader): a read-only text holding a secret shape, such as an origin URL with
    userinfo, reaches the document guarded only by the answer hook;
  - F14 (the masker's owner): shapes neither `docs` nor `linear-egress` refuses, among them a PGP private key block, a
    lowercase PEM header, a scheme-less `user:pw@host`, `password: …`, an AWS secret key, an upper-cased `SK-ANT-` or
    `GHP_`, and a token with a zero-width character inside. `docs` is not widened. The reviewer's suggestion, for the wave
    that adds the box address readers (D-9665 names no wave of this plan for them; corrected after review 5961's F11): give
    `boxes.<node>.address`, `publicName` and `proxyBind` a host-name kind in place of free text, which refuses userinfo
    with no redactor;
  - F15's mechanical arm (S2): a single-definition arm that `holdsSecret` and `maskedPath` call only `redactCount`, and
    that `settingsDoc.ts` holds no secret-shape RegExp. The gap predates this branch;
  - F16 (S2): the scan runs after `JSON.parse`, so a secret under a duplicate key whose later copy wins is never seen.
    S2 never journals or logs the raw paste, only the parsed document;
  - F17 (S6): the revision and the held snapshot come from the unmasked document, while the wire answer is masked. Safe
    today, as no covered leaf can be masked. S6, whose fresh box read brings the box values in, shape-checks host values,
    or the revision is computed over masked leaves.
