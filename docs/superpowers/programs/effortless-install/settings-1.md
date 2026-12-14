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
| The revision taken over stops | revision |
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
  `shared/settingsCatalogue.ts` as a holder. It is a read-only view, and each pin's no-write arm still holds it.
  A later wave that names a new marker in the catalogue must extend that marker's holder pin the same way.

- The first full server run was red on `secret-mask.test.ts`'s egress inventory: every GET route must be masked by the
  one answer hook, masked inline, or exempt with a reason, and `GET /api/settings` was none of them. The plan does not
  mention masking. The route is now in `MASKED_GET_ROUTES` (`server/src/server.ts`): the document carries values an
  operator wrote, and a secret key exports only whether it is set, so the hook should change nothing.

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
- `gatherReadings` and the `BoxSettingsSource` port in `readings.ts`; S2 and S6 add readers in its sections as they add
  writers (D-9665).

## Residuals

- The readers D-9665 lists are owed; until each lands its keys export `{"unreadable":true}`, so a live export does not
  pass `checkDocumentText` as a paste until the paste drops or replaces those keys.
- `fleet.workersCap` exports the stored cap, never `"auto"`: the store holds no derived cap.
- A box key a box's build does not report exports unreadable ("this box's build does not report it"), so an older
  fleet box shows more unreadable keys than a current one.
