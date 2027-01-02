# Program: kit

Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`   Plan (wave 0): `docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md`
Flows spec (part of this programme since 2026-11-30): `docs/superpowers/specs/2026-11-19-flows-design.md` (lands with wave 7)
Workspace: `ccrc-pwa-flows-helper` (coordinator)

## Goals and definition of done

ccrc becomes the one owner of what a session is equipped with: plugins, skills, MCP servers, hooks and agents come from
ccrc's store by role, then project, then the programme's flow, pinned per session and composed at launch on every lane,
extending the launch profiles. Logins stay on the server, reached through one ccrc MCP gateway, each launch carrying its
own credential. The homes are never edited, so Claude Code run by hand beside ccrc keeps working. The operator's goal:
"for the user everything becomes ultra easy and centralised while remaining secure". Pinned 2026-11-29 from the spec
the operator approved that day.

**Definition of done** (the operator approved this draft as written on 2026-11-29; recorded on the goals pin):

1. Every lane launches every ccrc session with the kit its role, project and flow decide, and the console shows it.
2. A swap, a resume, a rescue or a supervisor restart relaunches a session on its pinned kit, measured on the fleet.
3. A session's kit no longer depends on which account home it runs in: the drift report reads zero differences that a
   home causes.
4. Claude Code run by hand in a home behaves as before Kit; `ccrc run` starts a hand session with the plain kit.
5. Linear and at least one remote OAuth service work through the gateway with no credential on the fleet box.
6. A pinned flow's required packages reach its sessions' kits.
7. The operator can create and refine a flow draft by chatting with a session, without rebuilding it in Settings,
   or edit it directly in the console. The operator publishes immutable versions; ccrc ships its own template, and a
   plugin can ship more.
8. Every programme follows one pinned flow version and moves only by the operator's Move to vN; the fleet protocol's
   blocks cannot be edited, removed or reordered.
9. The server enforces every gate it can measure, and the console shows where each programme is on its flow.
10. The operator can install any skill or plugin from a GitHub repository or a marketplace and give it to any role or
    project, and it reaches those sessions on every project.
11. The operator can read and replace the whole kit as one JSON, by pasting it in the console or applying a file.
12. The Overlord changes role and project layers within what the operator entrusts, and installs, trusts or adds a
    hook-bearing package from its chat once the operator confirms the exact act with their passkey; every change is
    journalled and can be overturned.

**Flows joins Kit (the operator's ruling, 2026-11-30).** The operator asked this coordinator to coordinate Flows too, and to
fold Flows' requirements and goals into this programme rather than start a second one (a coordinator owns one live
programme). The Flows design, with the operator's §13 rulings on Q1 to Q3, is part of Kit. Its built stack (#3082,
#3112 to #3116) lands as Kit waves 7 to 12, and its later waves follow. Conditions 7 to 9 come from that design's goals.
The operator approved them as written the same day (goals modification 135). The goals change itself is modification 132.
The operator added chat-based authoring on 2026-12-04 (goals modification 188; Flows design §14.5). This is authoring
work, separate from the live-engine integration and its gate reviews. The build plan will place it in the Kit sequence.

**A fix wave for Projects P2 (item 1292, the operator's choice (b), 2026-12-17; goals modification 237).** Kit takes one
small fix wave, wave 28, after wave 19 and before wave 20. It corrects what two checks that Projects P2 (#5108) added
read: the plan verbs' public-text check reads every team key that speaks for a ticket (the project's and the ticket's
own), and dispatch passes a run's project to the workspace only when that project holds the run's repository, with ccd's
pool reader checking the same. The definition of done is unchanged; waves left became 8 to 10. Item 1283 is settled by
this choice.

**The open install joins the definition of done (item 1217, the operator's choice (a), 2026-12-20; goals modification
259).** Conditions 10 to 12 are the open-install spec's §9, ratified as written. Waves 24 to 27 deliver them.

## Waves

| # | scope | PRs | state | epic |
|---|---|---|---|---|
| 1 | W0: measure what a launch can switch off and add, in the launch rig | #3805 | done (merged 2026-11-29) | launch-kit |
| 2 | W1, PR A: model, decider, store, doors, read-only census of the homes | #3823 | done (merged 2026-11-29) | launch-kit |
| 3 | W1, PR B: the console Kit place and its drift report | #3848 | done (merged 2026-11-30) | launch-kit |
| 4 | W2, PR A: the `ccrc` package, the route's `kit` field and the pin, in shadow | #3875 | done (merged 2026-11-30) | launch-kit |
| 5 | W2, PR B: the live arm for one lane (the reviewer role) | #3913 | done (merged 2026-12-01) | launch-kit |
| 6 | W3: all lanes live, `ccrc run`, doctor reads what a launch loads | #3975, #3980 | done (merged 2026-12-01, 2026-12-02) | launch-kit |
| 7 | Flows W1 and 1b: definitions, store, doors, editor and sharing (supersedes #3082) | #3904 | done (merged 2026-11-30) | flows-built |
| 8 | Flows W2: a programme pins a flow; the brief measured in shadow (supersedes #3112) | #3936 | done (merged 2026-12-01) | flows-built |
| 9 | Flows W3a: the programmes on a flow and where each one is (supersedes #3113) | #3947 | done (merged 2026-12-01) | flows-built |
| 10 | Flows W3b: the outcome door, recorded in shadow (supersedes #3114) | #3970 | done (merged 2026-12-01) | flows-built |
| 11 | Flows W4a: an attested gate reported with its evidence (supersedes #3115) | #3991 | done (merged 2026-12-01) | flows-built |
| 12 | Flows W5a: move a step on the diagram by pointer or keyboard (supersedes #3116) | #4011 | done (merged 2026-12-02) | flows-built |
| 13 | W4: the gateway and the launch credential, Linear first | #4021, #4046 | done (merged 2026-12-02) | gateway |
| 14 | W5: OAuth passthrough and the console sign-in | #4090, #4156 | done (merged 2026-12-03) | gateway |
| 15 | Flows: the engine live, after its shadow reading (PR A: the Flows writes ask the account gate) | #4198, #4232 | done (merged 2026-12-04, 2026-12-07) | flows-live |
| 16 | Flows W4b: the approval and PR-state gates | #5001 | done (merged 2026-12-15) | flows-live |
| 17 | Flows: Move a programme to a newer flow version (Q1) | #5055 | done (merged 2026-12-15) | flows-live |
| 18 | Flows W5b: the canvas finished, and Hide a template (Q2) | #5113 | done (merged 2026-12-16) | flows-live |
| 19 | W6 with Flows W6: a flow's requires joins the kit; plugin templates (K16) | #5156 | done (merged 2026-12-17) | flow-layer |
| 20 | Flows W7: harness support levels and the policy hook | — | waiting on the harness adapter seam (#274, item 1301 (a)); its first run, 6271, was abandoned as overtaken, and a new run opens when #274 lands | flows-reach |
| 21 | Flows W8: managed flows | — | planned (after wave 20: its copy rule reads wave 20's policy hook) | flows-reach |
| 22 | W5a.0: measure Atlassian's `twg` CLI for the gateway's CLI arm (the operator's steer of 2026-12-04) | #4252 | done (merged 2026-12-06) | gateway |
| 23 | W5a: the gateway's `twg` arm (K17, §5.1). PR A: the arm, refused until staging. PR B: the test box half, in slices | PR A #5330; PR B #5718 (spec and plan), #5754, #5763, #5767, #5753, #5771, #5775, #5755, #5791, #5768, #5827, #5906, #5921, #5960, #5976 | PR A done (merged 2026-12-23); PR B running: slices 1, 2, 3b, 3 and 4 landed (slice 4 on 2026-12-31), slice 5 planned, after the capture and the staging runs | gateway |
| 24 | The package store: install creates the store under the ccrc home and stages every package a live layer names; a layer naming a package the store cannot hold is refused at the seed or at arming | #5230 | done (merged 2026-12-18) | open-install |
| B | The binding fix (spec `2026-12-08-kit-open-install-design.md` §2): a renewed coordinator keeps its programme, a same-id hand-over takes the current conversation, and a Hand over button | #4554, #4636 | done (merged 2026-12-09; a plain PR built by the coordinator's subagent, the operator's go-ahead of 2026-12-08) | unblock |
| 25 | Install a package: the door, the test box fetch and check, the confirm screen (that spec §3) | #5318 | done (merged 2026-12-21) | open-install |
| 26 | The kit as JSON: the document door, Edit as JSON, `overlord kit show` and `apply` (§4) | #5780 (spec and plan), #5901, #5913 (rules), #5915; fixes of wave 25's package check: #5934, #5946, #5966 | running: slice 1 landed (tests 2026-12-28, implementation 2027-01-02), a rules pull request follows (run 6809), slices 2 to 4 planned | open-install |
| 27 | The Overlord's kit acts: the entrusted layer acts, and the command's kit rows built here to the Overlord design's H8, passkey-confirmed (§5) | — | planned (waits on 26) | open-install |
| 28 | Projects P2's checks: the plan verbs' text check reads every team key that speaks for a ticket; dispatch passes a run's project only when it holds the run's repository, and ccd's pool reader checks the same | #5190 | done (merged 2026-12-17) | projects-checks |

Waves 22 and 23 were added after the operator's steer of 2026-12-04 (Atlassian through its CLI). They run in
the gateway epic, so the plan has 23 waves. Wave 24 was added on 2026-12-07 after the Kit launch incident, so the plan has 24 waves. Waves 7 to 12 land PRs already built for Flows. Each is brought onto today's main in a new PR from its own workspace.
The stacked PR it supersedes is closed once it lands. Waves 1 to 6 and 7 onward run side by side, because they touch
different files.
Wave 28 was added on 2026-12-17 (item 1292 (b)) and runs after wave 19 and before wave 20, so the plan has 28 waves.
Wave 24 runs before wave 20 (call 6202): wave 20 waits for the harness adapter seam (#274), which the Flows design says
it does not build, and nothing of the seam is on main. Waves 24 to 27 are the plan's `open-install` epic since 2026-12-17.

## Decisions & deviations

- Rulings R1 to R7 are in the spec's §1 table; decisions K1 to K16 in its §3 (the operator approved the spec, with
  K6 to K16, on 2026-11-29).
- Wave 0 measures in the launch rig (fixture home, mock API, private tmux), not on the test box: the rig already
  measures ccd's launch without a real account, and the test box carries no account to launch with. The spec's §8 says so.
- Deviation numbers come from blocks the coordinator was issued on 2026-11-29 and names in each brief; tracked text names only numbers a plan defines (the allocator floor guard).
- Wave 2's plan (`docs/superpowers/plans/2026-11-29-kit-w1-store.md`, approved 2026-11-29) splits the spec's W1 into
  PR A (this run) and PR B (the console, a new run and the new wave 3), because a dispatched child carries one PR;
  the programme plan gained the wave and its ticket, so the later waves moved up by one (8 in all). Wave 0 used D-9187, D-9188 and D-9189 (defined in its plan).
- Wave 0's wave-done (2026-11-29): Route B on both measured builds (2.1.332, 2.1.330): a home's own skill, agent and
  hook stay on in every measured launch that keeps the `user` source, so a launch uses `--setting-sources project`.
  That source also drops the lane env, the status line and ccrc's own hook, so the later waves must move each into the
  launch's one `--settings` and measure that it arrives (not measured here). `--plugin-dir` loads a kit package's
  skill, agent and hook; `--strict-mcp-config` drops the home's server and keeps the one `--mcp-config` names (the
  package's own `.mcp.json`, so a `--plugin-dir` package's own server under strict mode is not shown). A plugin's own
  tool server is unmeasured (the rig loads none); under Route B it is inferred off. No home needed editing (R7 holds).
- Review 4337, round 2 (2026-11-29): every ruled fix holds. Landed with known limits (routine call): the settings-file
  guard misses a path reached through a symbolic link (no kit scenario has one); one bare "wave 3" in the note; one
  table for both builds.
- Review 4333 (2026-11-29): every one of the 180 table cells reproduces; fix round 1 for wording (F1 to F3, F5, A1 to
  A3) and one guard (F4). Big call, 2026-11-29: Route B is accepted although the plan's rule, as written, lands on
  Neither, because the one unmeasured row (a home plugin's own tool server) is inferred off and no launch changes
  before wave 3, which owes that measurement. Wave 0 also used D-9190.

- Review 4367 (2026-11-29, round 1 of wave 2): 0 critical, 4 important, 9 minor; one fix round. The census reads a
  wrong-shaped home file as malformed, never as empty; the seed apply binds to a digest of the plan the preview showed
  (big call, 2026-11-29); the Overlord's drift row reads `same` for an unread home, kept as D-9192.
- Review 4374 (2026-11-29, round 2 of wave 2): 0 critical, 0 important, 8 minor; every round-1 ruling holds but one,
  partly (a local path in a non-directory marketplace location). Accepted (routine call): the minors and advisories
  go to wave 3 as carried work, because none is a secret or a launch risk and the census verb's growth waiver has no
  headroom left in PR A. Big call, 2026-11-29: a package whose marketplace no read home lists is left out of the seeded
  layers and shown in the preview as not seeded, never seeded only to read refused.
- Wave 2 landing (2026-11-29): three landing merges of `main` (other programmes' migrations 141 and 142 and route
  count lines); Kit's migration landed as 143. The first merge had a review of its own (run 4378, no finding); the
  review cap of three rounds was then reached, and the last two merges landed without a fourth review (routine call:
  each differs from a plain merge of its parents only in its conflicted files, and the fast run on the exact head
  passed). Merged as #3823 through the merge queue.
- Wave 3 (2026-11-29 to 30, the spec's W1 PR B): five review rounds, the cap of three extended once (routine call: a
  secrets finding was still open and the rounds were converging). The coordinator's rulings:
  - During the build: the layer door refuses a role-scope write while the store is unseeded (`seed-first`, decided in
    L1). An empty stored role list stays a deliberate trim.
  - Round 1 (4 important): a marketplace location keeps a scheme URL only for a named list of schemes (https, http,
    ssh, git, git+https, git+ssh) and is blanked otherwise. A path field is blanked whatever the source kind. Every
    untrusted package is marked in the layer lists and the picker (W1 scope, routine call). A drift row draws its
    home-only items, so it never reads "Same" over them.
  - Round 2 (3 important): a kept scheme URL needs a real host. Every write row, Apply and every Trust toggle are held
    while a store read is in flight. Big call: ccrc's own skills leave the home-only list on the server, in `driftOf`,
    reported by the census from the trees the installer staged (no second list of names).
  - Round 3 (3 important): text after a `?` or `#` is never read as userinfo or host. The hold on the Trust toggle and
    Apply each gets a test. graphify is ccrc's own skill (spec section 2), but no rule can name it yet without a second
    list, so it stays home-only until wave 4's `ccrc` package names it (routine call).
  - Round 4 (2 important): one rule blanks any scheme URL whose text holds an `@` after the end of its authority
    (routine call: the census promises never to print userinfo, and the rule fails toward blank).
  - Round 5: no finding blocks the merge.
  Landed with known limits:
  - A URL with an `@` in its path is blank (its source is still listed by name).
  - An scp source with a user keeps its remote path, and the scp arm's greedy strip can show a later host.
  - Control characters pass the host class (jq escapes them).
  - Several censuses can run at once after rapid writes.
  - "Applying…" stays shown while reads settle after a refused Apply.
  - Two devices writing one layer at once (the door replaces the whole list).
  - `ccrc-overlord` is counted as ccrc's own.
  No deviation number was used. Merged as #3848 through the merge queue.
- Wave 4 (2026-11-30, the spec's W2 PR A): the plan (`docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md`) splits
  the spec's W2 into PR A (shadow) and PR B (the live arm, a new run and the new wave 5). So the later waves moved up
  by one (9 in all). The coordinator's rulings:
  - On the plan: big call, K11's carrier is the route field `kit` (spec amended). A lane's switch to live is the
    operator's. The pin write refusal is deferred to PR B as a gate (routine call). Migration 144 seeds `kit-launch`
    as shadow.
  - During the build: the pin stays off the fleet wire, because `shared/api.ts` sits at its code-line cap and only
    the Kit place reads the pin (routine call). The drift route reads it through its own port, which keeps
    unmeasured, no pin, unreadable and malformed apart.
  - Review 4421, round 1 (0 critical, 2 important): each of the route's two byte bounds gets a case that goes red
    without it. A pin read that failed is never cached as clean. The Kit lane's card line gets its test.
    `kitRouteFor` becomes the one owner of the lane and row gates, fed by lazy readers. The departures from the plan
    are defined as D-9195 (routine call).
  - Review 4427, round 2: no finding blocks the merge. Landed with known limits (routine call):
    - ccd's check of the kit value is not yet held equal to `parseKitRoute`'s grammar, and D-9195 does not name it
      (carried to PR B);
    - `kitRouteFor`'s lazy-reader signature, and its live mint when the row reads live, are recorded in the task note
      but not in a Deviations entry;
    - the Live confirm's shadow-log table does not name `kit-launch` (latent while the gate stands; carried to PR B);
    - two card assertions check the fixture's own order and the same text constant;
    - one plan line still calls `shared/kit.ts` type-only.
  Deviations D-9193 (the kit rides the route and the pin), D-9194 (the ccd/ccd growth waiver) and D-9195 are defined
  in the wave's plan. Task note: `docs/superpowers/programs/kit/w2-one-lane-pr-a.md`.
  Merged as #3875 through the merge queue.
- Wave 5 (2026-11-30, the spec's W2 PR B, building): the plan (`docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md`)
  was approved with its six open choices answered. Its Task 1 stopped as the plan said it would:
  - M4: the bare skill name resolves, so no second prefix is built.
  - M6: the dialog is answered by ccd's existing settle loop. A test pins it, and no settings key is added.
  - M5: `--setting-sources project,local` drops a lane home's own `CLAUDE.md` (user memory). Wave 0's Route B missed
    this file, because its rig placed no instructions file.
  - The coordinator ruled (big call 2417) to measure M7 first. M7: the ancestor `<home>/.claude/CLAUDE.md` still
    arrives as project instructions on both builds, loaded once. On a lane without its own file, the operator's
    instructions reach a kit-launched session the way they reach every session today.
  - So the live arm refuses with `home-instructions-dropped` only on a lane whose home holds its own different
    instructions file. It measures that at every live spawn. Carrying that file by value is owed to wave 6.
  - The wave's deviations are defined in its plan and named here once it lands.
- Flows joins Kit (2026-11-30, the operator's ruling; goals modifications 132 and 135):
  - The plan grew to 21 waves in six epics: launch-kit, flows-built, gateway, flows-live, flow-layer and flows-reach.
    Flows' own wave 6 merges into Kit's flow-layer wave (K16).
  - A deviation block is issued to the Flows waves. The built stack's plans keep the block the operator issued for
    them. Each number is named in this ledger once the plan that defines it is on main.
  - The separate-programme start item was withdrawn.
- Wave 7 (2026-11-30, Flows W1 and 1b): the worker merged `flows-w1` and main into a new draft PR, #3904. It
  resolved eleven conflicts as source and took migration 145.
  - The review judge's structural reasons (one spec per PR, rules files apart) are not acted on (routine call 2432):
    the census pins CLAUDE.md's Flows sentence against the doors in both directions, so they land together, and the
    judge is not a required check.
  - Review 4445, round 1 (0 critical, 5 important): every flow-validation check gets a case that goes red without
    it. Save keeps text typed during the request. The check rules follow the spec (only an approval gate is the
    operator's; a gate carries no prompt).
  - Flows stays off Refined's desk bar below 1200 px in both arms and is reached through the palette, so the five-tab
    bar is never crowded (routine call 2436). A block's diagram position is bounded to 0 to 10000. The wave's plan
    defines both as deviations.
  - Known limits:
    - Deleting a flow deletes its versions while nothing pins one; wave 8 adds the refusal.
    - The Flows writes do not ask the account gate yet; follow-up `flows-doors-account-gate` lands before the engine
      goes live.
    - The writes work while sign-in is dark, as CLAUDE.md now says.

- Wave 15 landed (2026-12-07). PR A (#4198) put the Flows writes behind the account gate. PR B (#4232) put the
  engine's live arm behind the `flows-engine` Shadow lanes row, merged at the head review 5215 accepted (b6147296). PR B
  needed six review rounds (4899, 4909, 4931, 4966, 5184, 5215). Main took migration slots 157, 159, 165 and 166 in turn
  while the PR was open, so Flows' slot moved each time, and the coordinator lifted the round cap once, from 3 to 6.
  Review 5184 A7, folded here: the first fast run on the 165 integration (76b80348) was red on typecheck, because a
  Research fixture from main did not pass `recorded`. Commit d68b1200 fixed the fixture, and the task note's "narrower
  typecheck passed" is about that fixed head.
- Operator note (reviews 5184 A1 and 5215 A1): migration slots are positional. A `coord.db` that an unmerged head of
  wave 15 PR B migrated (at 159 or 165) does not boot this build, and refuses loudly. No release can produce such a
  file. Recreate any kept dev or test `coord.db` that ran one of those heads.
- 2026-12-07: the programme's binding did not follow this coordinator's renewal (item 963). So `runs open` answers
  `claimed-by-another` naming this session, and the ownership-checked doors answer `not-your-programme`. Only the
  operator's hand-over moves a binding. Wave 16 opens, and run 4888 closes, once kit is handed to this session's
  current conversation. Dispatch also waits on items 958 and 959 (the Kit launch incident: a live kit names packages
  the fleet box does not hold, so launches are refused `package-absent`).
- 2026-12-07, the Kit launch incident's cause and wave 24. The rows for plain sessions and for reviewers were set back to
  Shadow at 05:14Z (items 958 and 959), and fresh reviewer launches start again: eight review runs across three
  programmes were measured running under fresh child names. The row for workers was not covered and still read Live: a
  worker dispatched at 05:27Z under a fresh name (work run 5252) was refused `package-absent` on the live path. A name that was refused before the switch stays refused, because its pin records the refusal. The cause
  is a gap in Kit itself: ccd's live compose reads every non-ccrc package from the package store under the ccrc home,
  and nothing on main creates or fills that store. Install stages only the ccrc package. The seed also recorded five
  packages into the reviewer layer from the lanes' installed plugins, one of them at version `unknown`, which no store
  directory can hold. A fleet admin session reported this, another coordinator passed it on, and this coordinator
  measured the store absent on the fleet box. Wave 24 makes install or update create the store and stage each package a
  live layer names. A layer naming a package the store cannot hold is refused at the seed or at arming, never at every
  spawn. The operator's ruling, relayed with the report (2026-12-07): every setting ccrc reads is created by install
  with defaults; nothing depends on a hand-made file. Until wave 24 lands, every Kit launch row stays at Shadow, the workers' row included, and item 842
  (switch reviewers to their composed kit) waits on it. That switch is now in Settings › Debug › Shadow lanes, Kit for
  reviewers.
- 2026-12-07, workers back on Shadow. The operator set the workers' row to Shadow at 09:26Z (item 979, raised by
  another programme's coordinator). Measured at 09:32Z in the fleet box's launch journal: the two held work runs, 5274
  and 5252, were dispatched again under child names never used before. Each route was minted Shadow, each wrote the
  expected `kit-shadow-refused` line, and each session reads running. Three more workers from other programmes launched
  the same way, and no `kit-live-refused` line has been written since 09:26Z. All three Kit launch rows now read Shadow
  until wave 24 lands.
- 2026-12-07, run 4888 closed by the operator. Wave 15's work had landed: PR #4232 reads MERGED at its handoff commit.
  At 19:27:49Z the operator closed the run, and it reads `failed`, with `closedBy` set to operator and no reason given.
  Its worker workspace was then reclaimed, with nothing uncommitted left. The table still reads wave 15 as done, because
  the run's state records how the run was closed, not what landed. The coordinator binding was still wedged after the
  close. At about 19:30Z the server still answered that this session is not kit's coordinator, so no run is open and
  wave 16 waits for the hand-over.
- 2026-12-14, the binding holds again and wave 16 runs. Wave B landed as #4554 (merged 2026-12-09) with its review
  follow-up #4636, and the fleet runs a build that carries both. The ownership-checked doors answer this session again:
  item 842 was returned (re-measured: the fleet box still has no package store, so it waits on wave 24), and item 963
  was confirmed. Goals modifications 227 (the open-install steer), 228 (the Overlord's kit acts on the passkey-confirmed
  command) and 229 (table 3, K21, wave 27 built here, fix B) record the 2026-12-08 rulings. Items 1216 (table 4 and K18
  to K20) and 1217 (the three new done-conditions) carry the spec's open points to the operator. Run 5990 opened wave 16
  and was dispatched to a fresh child; waves left after it: 10 to 12. Carry 5184 A4 touches
  `server/src/coord/overlordStartPass.ts`, which another programme's live worker holds a claim on, so the brief defers
  it while that claim stands.

- 2026-12-15, wave 16 landed. PR #5001 merged as 043630c7ff through the merge queue, bound to the reviewed head
  4e895357ab. It needed two review rounds. Review 6019 found three findings and eleven minors; the coordinator ruled F1 (a
  gate whose outcome arrow leads back to itself was left with no open item: fix the decide order in code and keep loops
  legal, no publish rule; routine call 5636), F2 (a no-exec test through the real server) and F3 (deviation D-9740 for
  the PR-state read's fourth answer `standing` and its 503-to-409 moves), and accepted A4 and A8 unchanged. Review 6027
  found no critical or important finding and ten minors, all text or coverage. The coordinator landed without a third
  round (routine call 5654) and carries M1 to M8 into wave 17 (routine call 5655, which corrects 5654: that call assumed
  the `flows-engine` row is Shadow, and this session has no read of the row). M9 is ruled: the tick door keeps 503 for
  an unreadable pinned version, as the plan pins it. Migration slot 175 is on main; the desktop-polish pilot takes 176
  (call 5598). Wave 16's deviations are D-9709 to D-9714, D-9735 and D-9740. Owed by the wave and carried into wave 17:
  the `CLAUDE.md` clause on the outcome door's gates, the tick-raised item's push (R9) and a held-report repeat test
  (the note's sections 7 and 8), and 5184 A4, whose file claim has since gone. Process slips: the worker edited three
  files before it claimed them (claim 10929 came after), and edited by script and heredoc where the edit tools fit.
- 2026-12-15, routing. Wave 16's worker ran Opus at high effort and was raised to xhigh mid-wave after shallow work; its
  review needed two rounds. Wave 17's worker starts at Opus xhigh, with Sonnet subagents at high effort.

- 2026-12-15, wave 17 landed. PR #5055 merged as 17c12f4a22 through the merge queue, bound to the reviewed head
  3a7e0f6365. Its deviations are D-9751 to D-9756, defined in `docs/superpowers/plans/2026-12-15-kit-flows-move-vn.md`.
  The plan's rulings A to D are routine call 5662. It took three review rounds, the cap:
  - Review 6058 (round 1) found that an apply bound the step id alone, while the step has two sources. The coordinator
    ruled that an apply binds what the preview showed (routine call 5713).
  - Review 6069 (round 2) found that a run mapping's target had no test that goes red, and that two deviations
    understated the built behaviour. The coordinator ruled a literal pin of the target and amended D-9754 and D-9755 in
    place (routine call 5737).
  - Review 6085 (round 3) confirmed every earlier ruling and found one important defect. The move's page note can stay
    stale: after a step-up and a second Confirm, the second refusal and a Cancel leave "press Confirm the move again"
    on the page. Its A-1 is the same cause: Cancel can clear a note another act set. The coordinator landed without a
    fourth round and carries the fix into wave 18 (big call 5758). A fix would have moved the head past the review cap,
    and the defect touches no data and no authority. Its A-3, a second departure from the design's §13 Q1, is amended
    into D-9754 on this ledger PR.
  - Migration slot 179 went to the Overlord's #5052, which landed first, as the two coordinators agreed. Wave 17's
    `flow_pin_moves` is slot 180.
  - Process slips:
    - The coordinator copies each review report into its own clips folder before it closes the review run, because the
      reviewer's child is reclaimed later. It acks the review mail before the close: an ack after the close is
      answered `run closed`.
    - A fix-round commit message claimed a mutant measured red that could not go red at that commit; the next commit
      admitted it.
- 2026-12-15, routing. Wave 17's worker ran Opus at xhigh effort, and its review needed all three rounds. Each round
  found PWA state and test gaps, not design faults. Wave 18 is canvas and PWA work, so the routing stays: Opus xhigh,
  with Sonnet subagents at high effort.

- 2026-12-16, wave 18 landed. PR #5113 merged as e31d9f89eb through the merge queue, bound to the reviewed head
  577671f675. Its deviations are D-9800 to D-9805, defined in `docs/superpowers/plans/2026-12-15-kit-flows-w5b.md`; its
  task note is `docs/superpowers/programs/kit/flows-w5b.md`. It took three review rounds, the cap:
  - Review 6117 (round 1) found that a drop was measured away from the pointer, that kind colours equalled status
    colours in several palettes, and gaps in the failed reads. The coordinator took them in fix round 1, kept every kind
    at least 0.06 OKLab from its palette's status colours (calls 5833 and 5834; D-9805), and left F6 (a hide
    answer is ordered by send order, not the server's) and F7 (no client path to unhide a template no longer shipped) as
    follow-ups.
  - Review 6133 (round 2) found that an off-centre press could slide into its own step and write a loop, and that a
    pointer drag whose outcome left the draft was never cleared. The coordinator took F1, F2, F4 and F6 in fix round 2,
    kept F3's trade-off (a kind can sit near the ink colour; the swatch is `aria-hidden` and the kind word names it), and
    left F5 (two canvas decisions still in delivery code) and F7 (the step-down's 0.005 resolution) as follow-ups
    (call 5879).
  - Review 6155 (round 3) found the wave fit to land, with no critical finding. The coordinator landed without a fourth
    round (big call 5930) and carries into wave 19: F1, the off-centre slop tests never set the svg's box, so the press
    point's conversion is unguarded (a mutant storing the client point passed all 79 diagram tests); F2, a pointer drag
    that Escape cancelled and whose outcome then leaves the draft is never cleared and blocks pointer drags until the
    diagram remounts; and the text points F3 to F7. A fix would have moved the head past the review cap; F1 is a test
    gap, and F2 needs a held button, Escape and a removal from another input, touches no data and no authority, and
    leaves clicks and the keyboard working. The calls follow call 5758's precedent.
  - Migration slot: the hidden-template table moved 181, 182, 183, 184 and landed at 185 as other PRs took each slot
    first. Whoever lands second renumbers (call 5813); the coordinator held the slot provisional through review
    6133 (call 5865, which call 5879 superseded) and granted one final merge in fix round 2 (call 5879). The desktop-polish coordinator agreed that
    wave 18 lands first and their migration takes the next free slot (routine call 5924).
  - `typecheck-tests` ran to no result in all three reviews (the test box has no pwa typescript); the worker's local
    run passed 12 of 12. Process slips are in the task note's §8.
- 2026-12-16, the operator agreed item 1216: table 4 and K18 to K20 of the open-install spec stand as proposed, and
  the spec now says so (this ledger PR). Item 1217 (the three new done-conditions) still waits. Review 6133's reviewer
  also passed on two security notes about code already on main from another programme's PR; kit raised them as item
  1283 for the operator to route, and they are not kit's scope unless ruled so.
- 2026-12-16, wave 18's queue entry was removed once by a failed artifact upload in the queue's run (no test failed);
  the coordinator re-enqueued it at the same head, and it merged.
- 2026-12-16 to 2026-12-17, wave 19 (run 6158, task note `kit/kit-w6-flow.md`, D-9835 to D-9840, D-9840 spare) landed
  as #5156 at `fe8229c601`, through the merge queue.
  - Call 5958: an unmet flow need never refuses the kit. The mint composes the role, project and met flow packages and
    leaves each unmet need out, named in the drift's flow line and the dispatch journal (`kit-flow-needs:<n>`).
  - Review 6206 (round 1) found a move refused at its preview showing its raw code (F1, fixed) and the route cap (F2).
    Call 6059 recorded F2 as a known limit with follow-up `kit-flow-budget-1` (below), and no `kitRoute.ts` budget
    change this wave.
  - Review 6213 (round 2) found a store never seeded read as `absent`, so Publish, the default and Move named the wrong
    remedy for the shipped `ccrc@1` (F1). Fix round 2, the last under the cap, made `not-seeded` one rule
    (`flowLayerSeededOf`) for all three readers that tell the operator a need, and took F2 to F13. F14 (a) to (f) are
    carried below. The calls on reviews 6206 and 6213 and their fix rounds are 6059, 6060, 6071 and 6074.
  - Review 6218 (round 3 of 3) found no critical or important finding and eleven minor or advisory ones. Call 6087 landed
    the head as reviewed and carries F1 to F11 (below).
- 2026-12-17, the operator chose item 1292 (b): kit takes a small fix wave for two Projects P2 checks, after wave 19 and
  before wave 20 (goals modification 237). It is wave 28, run 6220, with a six-number deviation block issued at dispatch (named once its plan lands). Call 6097 routes it
  on the matrix's spec'd-plan worker row as written, not raised as waves 17 to 19 were: two bounded checks in known files.
- 2026-12-17, wave 28 (run 6220, task note `kit/projects-team-pool-fix.md`, D-9886 to D-9891, D-9891 spare) landed as
  #5190 at `316be2b342` (merge `ede88612f9`, release v0.0.1885), through the merge queue.
  - Calls on its plan: 6117 (big: ccd reads a project's repositories from a sibling file of the same pool-sync pull, no
    verb, token or file of its own; a live session whose project does not hold its repository is moved by the normal
    gated auto-pool swap, no hold built; item 1297 asks the operator to add missing repositories first) and 6122 (the
    growth waiver D-9889 for `ccd/lib/pool-set.sh`). Call 6155 agreed the order with the effortless-install peer on the
    shared pool door handlers.
  - Reviews 6252, 6258 and 6264 each corrected how the note and plan described the existing swap tick's movement, not
    the code. Calls 6165, 6173 and 6185 (big) accepted the movement each time and had the words corrected. Call 6185
    raised the review-round cap to 6 by the coordinator's lift, for one words-only round. Call 6186 (big) landed a
    known limit as D-9890 (below).
  - Review 6266 (round 4) found no important finding and six minor wording ones. Call 6196 landed the head as reviewed
    and corrected F1 to F6 in the note and plan on this ledger PR.
- 2026-12-17, wave 20 cannot open: the Flows design's wave 7 waits for the harness adapter seam (#274, open, nothing on
  main) and does not build it. Call 6202 (big) runs wave 24 next and keeps run 6271 planned for wave 20. Item 1301 asks
  the operator whether waves 20 and 21 stay in kit waiting on the seam (recommended) or leave it. Neither is in the
  definition of done.
- 2026-12-17, wave 24 (run 6272, ticket `kit-w24-package-store`, D-9903 to D-9910) was dispatched with
  `kit-flow-budget-1` in its scope, routed one step up (Opus xhigh): it spans install, ccd, the seed, the arming door
  and the Flows doors.
- The Overlord's session ruled items 1217, 842 and 1297 (a) on 2026-12-17 under the operator's delegation; each still
  needs the operator's own act in the console (ratify, the two Shadow lanes steps, adding repositories to projects).
- 2026-12-18, wave 24 (run 6272, task note `kit/kit-w24-package-store.md`, D-9903 to D-9910, D-9910 spare) landed as #5230 at
  `02b9037df5` (merge `f60bc82e56`), through the merge queue. It carries `kit-flow-budget-1` (D-9908).
  - Calls on its plan: 6209 (big: install stages every installed plugin version it can prove, not only those a layer
    names; the server measures the store through an optional field of the existing kit homes census, absent reading as
    unmeasured and refusing arming; the store stays out of update backups) and 6232 (the growth waiver D-9909 for the new
    store library, `ccd/lib/ccrc-kit-store.sh`). Call 6476 let the effortless-install programme's settings wave edit
    `ccd/ccrc` beside it, on agreed terms.
  - Review 6339 (round 1): call 6369 required one test for condition A; call 6370 recorded the bytecode limit as
    `kit-store-pycache-1`; call 6371 (big) left doctor's `--fix` arm for the store reachable by a session, since it stages
    only bytes every lane already holds. Review 6346 (round 2): call 6383 required a case for each half of the probe.
  - Review 6352 (round 3) found one important live-fleet defect: staging could fill a live box's disk. Call 6391 (big)
    raised the review-round cap from 3 to 6 by the coordinator's lift; call 6392 fixed it with both a stop at the first copy
    failure and a free-space floor; call 6393 required a C-locale case for the census.
  - Review 6355 (round 4): calls 6411 to 6413 required a type-aware size read, one free-space reader (`_set_df`), and the
    false note and plan sentences corrected.
  - Review 6367 (round 5) found no important finding and nine minor ones. Call 6494 landed the head as reviewed; the
    minors ride wave 25's first task (`kit-store-r5-carries-1`), and the note's wording was corrected on this ledger PR.
  - Approvals 18, 20 and 21 from the wave's children were denied: each was an escalate class, which a coordinator never
    allows.
- 2026-12-17, the Overlord ruled item 1301 (a) in the operator's delegation: waves 20 and 21 wait on #274; waves 24 to 27
  and 23 run first, and the question is raised again if #274 has not landed by then (call 6255).
- Asked of the operator and not yet answered: whether the plain kit row reading `live` is intended. Wave 24 has landed,
  so the store exists after the next install; items 958, 959 and 979 still come before arming any Kit launch row.
- 2026-12-19, each delivery follows the review judge's flow from here on, by the operator's ruling: one pull request with
  only the spec and the plan, then for each slice a tests pull request (strict expected failures) and an implementation
  pull request. The operator's choices on it: 1394 (a), 1399 (a), 1400 and 1401 (a). What the waves learned about it is
  under Carried constraints.
- 2026-12-21, wave 25 (run 6384, task note `kit/kit-w25-install.md`, plan `2026-12-18-kit-w25-install.md`, D-9953 to
  D-9960, D-9970 to D-9975, D-9980, D-9996, D-9997) landed as #5318 at `cc88de897e` (merge `f0ac9bc8fe`), through the
  merge queue. Four operator doors install a package: the test box fetches and checks it, the operator confirms, and only
  then is it stored.
  - The plan and its peers: calls 6523 and 6524 set the wave up; call 6526 shared the deny rows with the installation
    programme on call 6476's terms; call 6737 put #5318 before that programme's change; call 6712 landed the rules files
    and the code as one pull request, before the flow above applied.
  - Review 6417 (round 1): calls 6614 to 6616 (one of them big) required that no link stands on any path the check reads,
    that both suites read one case table, that an install refuses `seed-first` until the kit is seeded, and that the
    confirm screen shows every default location. Call 6613 kept Confirm's step-up when a flow names the package.
  - Later rounds: calls 6640 to 6642 and 6722 to 6726; call 6766 (review 6463); call 6767 (big: an output-styles part that
    is not empty is stored and named unmeasured, D-9996); calls 6779 and 6780 (review 6469; big: `kit-seed-measured-rule-1`
    below); call 6806 (review 6475: the review cap raised once, for a narrow fix); call 6852 (review 6484: a UTF-16
    carrier); calls 6893 and 6894 (review 6489, one of them big).
  - Review 6494: call 6907 (big) landed the head with one known gap as a follow-up, `kit-check-quoted-merge-key-1` below.
    Call 7120 dismissed two code-scanning alerts that stand only in test code.
- 2026-12-21, wave 20's planned run 6271 was abandoned as overtaken (call 6927, big). Item 1301 (a) stands: a new run opens
  once #274 lands, and wave 21's order is raised then.
- 2026-12-23, wave 23 PR A (run 6455, task note `kit/kit-w23-twg-arm.md`, plan `2026-12-19-kit-w23-twg-arm.md`, D-9982 to
  D-9989 and D-10045 to D-10047) landed as #5330 at `6abf021479` (merge `36349a1c3d`), through the merge queue. The
  gateway has its `twg` arm, and every call through it stays refused until the staging runs pass (item 1464).
  - Calls: 6727 (start it while wave 25 was in fix rounds); 6734 to 6736 (the plan, approved with ten amendments); 6740
    (the platform is measured at run time); 6743 (the release's address moves to PR B); 6744 (Live is gated by the link's
    own reading); 7263 (PR B re-checks the Live facts at each call).
  - Review 6539: call 7281 required four fixes. Review 6547: call 7290 let one minor (F2) ride PR B.
- 2026-12-24, wave 23 PR B's spec and plan (run 6552, plan `2026-12-23-kit-twg-test-box.md`, task note
  `kit/kit-w23b-twg-test-box.md`, D-10052 to D-10058, D-10060, D-10072, D-10073) landed as #5718 at `55d5229364` (merge
  `60920c4f4f`), after the operator approved the plan as written (item 1463 (a)).
  - Calls on it: 7313 (one step up in routing); 7314 (the task note leaves the spec-and-plan pull request); 7316 to 7318;
    7319 (big: the server signs each staging request, and the box checks it with the public key slice 3b places); 7339 and
    7340; 7429.
- 2026-12-24 to 2026-12-26, PR B's slices 1, 2 and 3b landed whole, and slice 3's tests landed, all through the merge queue:

  | PR | What | Head | Merge |
  |---|---|---|---|
  | #5754 | slice 1 (`twg-binary-policy`), tests | `b5b4df8209` | `c13549005a` |
  | #5763 | slice 1, implementation | `7981414f09` | `c25798c3a4` |
  | #5767 | the rules paragraph of the binary door (D-10060) | `9b6ee9b68f` | `a9082bd303` |
  | #5753 | slice 2 (`twg-sign-out`), tests | `8e748fc052` | `93195b4e0f` |
  | #5771 | the capture test file, with its imports | `633b4872a8` | `b746863b63` |
  | #5775 | slice 2, implementation (run 6614) | `5ce042c5d0` | `b30334ba23` |
  | #5755 | slice 3b (`twg-box-key`), tests (run 6594) | `523d667565` | `0c744f5535` |
  | #5791 | slice 3b, implementation (run 6631) | `aa6b71d0b7` | `8738a132ca` |
  | #5768 | slice 3 (`twg-capture`), tests (run 6607) | `db33c3976f` | `5a12771438` |
  | #5827 | slice 3, implementation (run 6647) | `0742431c74` | `d279e85c7c` |
  | #5906 | slice 4, preparation: the staging test files, their stand-ins and today's behaviour (run 6709) | `ddf6c02762` | `69e9e2f291` |
  | #5921 | slice 4, second preparation: six repairs of those two files (run 6719) | `108de8b5de` | `e3c96f97f1` |
  | #5960 | slice 4, tests (run 6705) | `0debad6d8c` | `6a3d5b89fc` |
  | #5976 | slice 4, implementation (run 6745) | `26cf3925ec` | `1ceb7b59b7` |

  - How the slices run: call 7432 (the note, the numbers and the census rows ride implementation pull requests); 7433 (one
    slice takes scenario ids at a time); 7437; 7457 and 7458 (a door's rules paragraph is a pull request of its own); 7480
    (#5771 as a preparation, so that the slice's tests need no new import); 7489, 7501, 7504 and 7529 (the order of ids
    with #274's tests).
  - What they build: 7474 (the policy read becomes a row of the lane schedule); 7476 (the distribution file's address and
    hash come from wave 22's measurement); 7477, 7479, 7481, 7491, 7492, 7508, 7510, 7552, 7575, 7580, 7582, 7584 and 7586
    (review rounds and small corrections).
  - Call 7506 (big): the ownership gaps found in slice 3's tests go to its implementation. Root writes the terminal
    module's bytes itself, then checks the owner and the mode.
  - Call 7520 (big): D-10072 stands. When ssh does not reach the box while the server's key is placed, the answer is
    `unreachable`; the spec's section 5.4 and KTWG-8 name only `pair-failed` and `install-failed`, and this line is the
    record of that exception.
  - Call 7550: the coordinator reads the judge's hosted verdict on the exact head before every landing. By the operator's
    ruling of 2026-12-25, a small tests-only pull request may land while its proof is the only thing still open, and it is
    recorded as pending, not green. #5768 landed that way: its proof is pending until slice 3's implementation.
  - Slice 3's implementation (run 6647, #5827) passed its second review round and landed on 2026-12-28; the entry of that
    date below says how.
- 2026-12-25, wave 26's spec and plan (run 6522, `2026-12-25-kit-json-document-design.md` and
  `2026-12-25-kit-json-document.md`, on #5780) passed review 6624 at `6db153fef4`. The operator approved the plan on
  2026-12-28 (item 1480), and the pull request landed that day as `45e32cbd09`.
  - Calls: 7127 (the run closes with the spec and plan, and each later pull request has a run of its own); 7128 (big: the
    terminal only stages a document, and the console confirms it); 7129 (big: a line for a package the store does not hold
    starts an install, and joins its layer on Confirm); 7312 (big: the document replaces the layers and the source trust,
    and is refused when it leaves out a stored package or source); 7490, 7494 to 7496, 7499, 7500 and 7502 (review rounds).
- 2026-12-28, the operator's answers, and what followed from them:
  - Item 1495: the operator is the approver for everything for now, the DevOps approval included.
  - Item 1520: the operator approved #5827 at `0742431c74` and its landing with the judge's verdict still pending. It
    landed as `d279e85c7c` and is in the prerelease v0.0.1975. The verdict is recorded as pending, not green: its one
    blocking reason at the landing was the DevOps approval. The operator's approval covers that commit only, so slice 4's
    implementation asks again (call 7774).
  - Item 1480: the operator approved wave 26's plan as written.
  - Slice 3's implementation defines D-10076 to D-10081; the task note says what each one is.
  - Run 6703 writes the tests of wave 26's slice 1 (`kit-document-read`, three scenarios). Two points that the approved
    spec contradicts or does not cover stay unpinned and go to the implementation (call 7775).
  - Run 6705 writes the tests of wave 23 PR B's slice 4 (`twg-staging`, 21 scenarios) at the same time. The two touch
    different files, and only the scenario ids are taken in turn: run 6703 first, then run 6705 (call 7777).
- 2026-12-28 and 2026-12-29, wave 26's slice 1 (`kit-document-read`):
  - The tests (run 6703, #5901) passed review 6707 with no important finding and landed as `9a7f7d393f`. They define KDOC-1,
    KDOC-2 and OVD-S229 to OVD-S231. The judge's verdict is recorded as pending, not green: the proof is the one thing
    still open, until the implementation lands (call 7798, under the ruling of 2026-12-25).
  - The client's route census is a rules file, so its change was a pull request of its own (run 6714, #5913, call 7800). It
    passed review 6717 and landed on 2026-12-31 as `950f97a826`, at the commit `430d8d14a7` that the operator approved (item
    1524). Its full run was green. The judge's result is recorded as pending, not green: the code owner's approval was the one
    blocking reason. The approval covers that commit only, so each later rules pull request asks for its own.
  - The implementation (run 6713, #5915) had two reviews. Review 6718 found two important points and nine minor ones; all
    were repaired but one, which is declined (M9). One push carried the repairs together with `main` (calls 7808 and 7813).
    Review 6780 read that push and passed it with one minor point: three focus cases that no test holds, which slice 2 adds
    (call 8040).
  - It landed on 2027-01-02 as `1ba00e33d2`, at the commit `cbc943b13d` that the operator approved (item 1536). Its full run
    was green. The judge's result is recorded as pending, not green: four proofs that nobody had confirmed.
  - What the reader answers: a required field that is absent, at any level, is `missing-field` at its path, and `source` or
    `version` on a line that has an install object is `unknown-field` (call 7799); any version but the number 1 is
    `document-version` (call 7800).
  - The 256 KiB limit is for text that somebody pastes or stages. The door, `overlord kit show` and the console show and
    copy the whole kit whatever its size (call 7813).
- 2026-12-28 to 2026-12-31, wave 23 PR B's slice 4 (`twg-staging`):
  - The slice may have a preparation, of test files only, with the product's future names declared in the fixture (call
    7779). It became two: #5906 (reviews 6712 and 6715) and #5921 (review 6720), because a tests pull request may not
    change a test file that has landed (call 7812).
  - The faults found in the fixtures were repaired by their author in those two (calls 7787, 7790, 7791, 7795, 7802, 7803
    and 7814). Review 6712's important finding was a case that ran the host's own `systemctl`; it now runs the stand-in.
  - The tests (run 6705, #5960): 30 cases for 21 scenarios and four requirements, which are KTWG-15 to KTWG-18 and
    OVD-S239 to OVD-S259. Review 6735 found faults in them, all repaired in one round (call 7842). Review 6737 passed
    them with eleven minor points, which go to the implementation (call 7857). They landed as `6a3d5b89fc`. The judge's
    verdict is recorded as pending, not green: the proof is the one thing still open, until the implementation lands
    (under the ruling of 2026-12-25).
  - The implementation (run 6745, #5976, call 7869) brings seven deviations, D-10082 to D-10088, defined in the plan. The
    service's user joins the command-line tool's own group so that it can read the run's files, and the
    tool's user joins no group of the service's (call 7870). The service opens each of those files as hostile, and
    only reads.
  - It had four reviews. Review 6754 found nine important and twelve minor points, among them a stop during the start that
    left a run nobody followed, and a loopback open to the tool's user, now closed by D-10086 (call 7904). Review 6759 found
    five important and six minor ones: a system manager that does not answer read as "no unit runs" (calls 7916 and 7925).
    Review 6761 found two important and three minor ones; one was a false sentence in public text that the coordinator's own
    ruling had ordered (call 7926). The review-round cap was lifted for it. Review 6762 passed with one minor point: a run
    that has just started can be missed by a settings edit's check, and the restart then ends that run too (call 7928).
  - It landed on 2026-12-31 as `1ceb7b59b7`, at the commit `26cf3925ec` that the operator approved (item 1531). Its full run
    was green. The judge's result is recorded as pending, not green: five proofs that nobody had confirmed and the DevOps
    approval. Release v0.0.1986 carries it.
  - The three staging doors are entered in the route census before their paragraph is in `CLAUDE.md`, as a named list of
    owed doors (`KIT_PARAGRAPH_OWED`, call 7875). An owed door may be in the paragraph already or not. Nothing goes red
    when the paragraph lands, so slice 5's implementation removes the list. The
    paragraph is in the one rules pull request after #5915, which carries every rules text owed by then (call 8024, run
    6809).
  - The trace's options are pinned: at most one `-q`, and none that hides a line, `--trace-fds` included (call 7796).
  - #5921 left the merge queue twice because `git fetch` stalled in a job's checkout until the job's time limit. The third
    entry landed it. #5926 describes the fault; it is not this programme's work.
- 2026-12-29, three fixes of wave 25's package check (`shared/kitCheck.ts`), each a run of its own in wave 26:
  - The check reads a package's frontmatter to find hooks that the package does not declare. Its reviews found forms that
    a published frontmatter reader takes for hooks and the check did not. This file does not describe them.
  - #5934 (run 6723, calls 7820 and 7822) closes `kit-check-quoted-merge-key-1`. It passed review 6725 and landed as
    `879520ba12` on its second queue entry. The first left the queue because of a browser case that has nothing to do with
    it (#5940). A failed download in its full run (#5939) passed on one re-run.
  - #5946 (run 6726) refuses values that the check cannot read to their end, and anchors, tags and aliases that could hold
    a key. Reviews 6728 and 6730 sent it back, 6734 passed it, and it landed as `19164a0ef9`. Calls 7825 to 7827, 7830,
    7833, 7838 and 7841 say which harmless forms stay accepted and which are refused as the price.
  - #5966 (run 6736) covers a file that carries no frontmatter the check accepts. Reviews 6738 and 6746 sent it back,
    6749 passed it, and it landed as `8a6fdcbb63` on its second queue entry (calls 7844, 7845, 7856, 7858 and 7883).
    The first left the queue because of the same browser case (#5940). A test runner that crashed as it closed, in its
    full run, passed on one re-run.
  - The bar (call 7873, big): for such a file, no published frontmatter library at its default settings returns a hook from
    the text the check carries. A whole application that joins a splitter and a language runner is outside the bar, and so
    is a reader that searches a whole document. A name past the first 4 KiB is a known limit.
  - One follow-up has a ticket of its own. It starts with a design and a measure of its cost.
- 2026-12-29, two items that were wrong and were withdrawn (call 7821):
  - Item 1431 asked to keep the install lane in Shadow. There is no Shadow switch for package installs, so there was
    nothing to keep.
  - Item 842 (switch the reviewers to their composed kit) is replaced by item 1525. Measured on the fleet box: the package
    store exists now, but a live reviewer kit would be refused. The kit names `linear` with no version and
    `security-guidance` at a version that the store does not hold. The seed cannot be applied twice, so the way to refresh
    a package is the package install, which needs the newer test box of item 1534 first.
- Asked of the operator and open on 2026-12-31: 909 (arm the Linear gateway and try it once), 1297 (missing repositories
  join their projects before sessions rely on them), 1464 (the staging runs), 1479 (archive a stray session), 1525 (which
  way the reviewers get their composed kit) and 1534 (update to v0.0.1986 or newer, then press Apply release on the test box
  card once; it replaces 1521). Items 1524 and 1531 are answered and confirmed.

## Carried constraints

- `projects-d9890` (wave 28's known limit, D-9890): a session row with a `.product` and no `.project` gives
  `_product_pool_source` an empty repository, which reads `untagged` where it should read unmeasured. The fix is a ccd
  change (an empty repository read as unmeasured) past `ccd/lib/pool-set.sh`'s growth waiver, owed in a later wave.
- `kit-check-quoted-merge-key-1` (call 6907): done in #5934 (2026-12-29).
- The package check's known limits are the ones #5966 names. Its follow-up measures the cost before it changes a rule.
- `kit-seed-measured-rule-1` (call 6780, review 6469 F3): the seed writes a package's parts as measured from ccd's census
  of the homes, which reads fewer parts than wave 25's check does. So a seeded package can read as measured while it
  carries a part nobody read. It is fixed before the Overlord's role layer is armed on seeded rows.
- `kit-check-utf16-filler-1`, and the other follow-ups of wave 25, which its task note lists by slug in §7. Wave 24's
  `kit-store-r5-carries-1` is done (D-9953).
- For every slice under the review judge's flow:
  - an implementation pull request only turns its slice's expected failures into ordinary tests. Any other edit of those
    landed test files is refused, so titles, Linux-only guards and comments are settled in the tests pull request;
  - a tests pull request holds the slice file, the ids file and the pinned tests, with no new helper import and no guard
    list edit. A pin comment stands over a plain test call, because a curried wrapper hides it. Titles stay within 120
    characters;
  - an implementation pull request adds no changed shell file under test, growth waiver or changed JSX test, because the
    judge cannot rule on those by itself;
  - a rules file never rides beside code, and a change under `deploy/` needs a DevOps approval on its final head;
  - a rules-only pull request reads pending until the code owner approves it, so each one is asked of the operator at its
    exact commit. So is an implementation pull request whose proof the judge cannot see as built;
  - a repair of a test file that has landed goes in a test-only pull request of its own.
- Wave 23 PR B's minors, for the slice that next touches the file:
  - review 6633: F2, Disconnect and Revoke run the installed tree's `--unpair`, so a tree older than slice 3b leaves the
    server's key file on the box; F3, the manual does not name that key in what Connect, Repair and Apply release place
    and Disconnect removes;
  - review 6628 F1: the release-time probe in `twg-routes.test.ts` looks at `config/` only, not at `cache/`;
  - review 6627: F4, ownership taken by `chown --reference` or by renaming a folder into place is not caught; F5, a
    reader that copies a named pipe hangs OVD-S206; and OVD-S204 passes a `usermod` line that names the user before the
    options. The named-pipe rule has no scenario line, and the stand-ins do not see a literal `/tmp` path;
  - review 6602: a two-hour step in the daily policy case;
  - OVD-S210's title is 121 characters, OVD-S212 has no Linux-only guard, the test box spec's section 2.0 table lacks the
    new firewall row, and `shared/spawn.mjs` can send its last kill late.
- Reviews 6651 and 6652 left minors on slice 3's implementation (#5827):
  - still owed, because slice 4's implementation did not take it: the capture unit is not stopped when the fetch passes its
    bound (6651 M6);
  - for the slice that next touches the file: `flagsOf` in `twgContract.ts` can record an option that the help text does
    not state (M1); `twgCapture.ts` can keep an old `reason` (M2); `kitInstallWords.ts` prints the version of the console's
    own pin (M5); in `installLane.ts` an older contract still counts after a failed write (M11);
  - tests: `agent/test/twg-release.test.ts` has a 300 ms deadline (6652 N1), it and `twg-desk-registry.test.ts` have tight
    wait bounds (N2), and three pinned cases depend on the umask (they fail at 002);
  - M4 is settled: the pinned release file was measured on 2026-12-26 and equals the pin (5696 bytes, SHA-256
    `22fdbf510ec6c114e52b42034ed5c501fe99916345071640dae98b1ec0ea2742`).
- Review 6624 left five minors on wave 26's plan, each owed to a slice:
  - slice 4, before anything else there: a value the mask hits cannot be changed from the terminal, even spelled in full.
    The stage refuses when the masked plan differs from the unmasked one, and points to Edit as JSON;
  - slice 2: no rule says that a stored row takes only one line, so a masked line written twice reads as unchanged;
  - slices 1 (implementation) and 2: `bad-role` and `bad-project` do not belong in the spec's pass-through list. Layer keys
    are never masked, so the reader refuses them;
  - slices 1 (implementation) and 2: use the existing `hasSecretMaskNotice` (`shared/docsTracker.ts`), which covers both
    mask words;
  - slice 3: the plan's `install-name` tests do not list the masked-value case that the spec has.
- Wave 26, from slice 1's reviews:
  - slice 2 decides what a key written twice in a pasted document means; today the last one wins (review 6718);
  - slice 2 says on the page when the shown kit is too large to be pasted back, and settles the spec's round trip for such
    a kit;
  - slice 2 bounds the list of problems a preview answers: 240 KB of empty package lines gives 240,000 of them. It also
    measures how the store treats two names that differ only in a lone surrogate;
  - slice 2 adds three focus cases to `pwa/test/kit-document-panel.test.ts` (review 6780 F1, call 8040). They click with
    `fireEvent.click` and no `focus()` before it, and the Close case also takes the focus away first. They hold
    `!open || holdsFocus()` and `ours.current = true` in `pwa/src/kit/KitDocumentPanel.tsx`. The same change corrects that
    file's comment "or its own button asked", which is not true of Read again with the focus outside the panel;
  - not measured for the panel: WebKit, a screen reader and a real phone;
  - run 6809 adds the check that no row key stands twice (review 6717 F1). Slice 4 needs one more rules-only change to
    `server/test/ccrc-api-closed.test.ts` before its implementation, for `kit.plan` and `kit.stage`;
  - review 6707 F4: the drift reading in `kit-document-read.test.ts` asserts nothing, and "a pin" has no case.
- Slice 4 of wave 23 PR B has run against stand-ins only. Not measured, and read from the first staging runs:
  - the unit, the firewall's reload, the polkit rule and `NFTSet=` on a real box, and the binary under the unit's sandbox;
  - whether the service holds its new group after Apply release restarts it, whether it may remove the last run's report,
    and what `StandardOutput=file:` leaves there (call 7789);
  - the real command-line tool: its page tokens, its profile list, how it says that a sign-in expired, how it resolves names
    (the resolver at 127.0.0.53), whether it opens a loopback listener, and whether a read after a sign-out renews;
  - how often a real system manager does not answer, a heavily loaded box, and macOS. Nothing has contacted Atlassian.
- Owed from slice 4's brief and not found in what landed: the staging unit gets the sign-in's group probe. Slice 5 takes it
  or says why it is not needed.
- Review 6720's minors, for the change that next opens the staging test files: the comment above the write check in the
  server file should say "a write" (F1); no landed case turns red if two of the repairs in the agent file are undone (F2);
  the server file reads an exit status without the error's code (F3).
- Not measured: `ccrc-testbox-install.service` pairs `truncate:` with `ExecStartPost=`, so its log may be empty after a good
  install.
- #5695: this repository's packed refs are larger than the agent link's limit, so an advance or a close can answer
  `tip-unmeasurable`. The worker then writes its branch's loose ref through git's own lock file, and the coordinator
  retries at once.
- The next wave that touches `pwa/src/flows/FlowsScreen.tsx` takes review 6218's carries:
  - F1: a successful move clears another act's needs block. Drop the editor's `onMoved` clear (the row already cleared
    its own), add the case (Publish refused, a move succeeds, the block stays), and reword note line 108 and the state
    comment, which say a move never wipes another act's block.
  - F2: a row that reaches the newest version or leaves the list while its reply is in flight leaves a block with no
    Close; F3: a late reply can redraw after an edit cleared, and the state comment should say so.
  - F4: one seeded-store case through `pinnedFlowLayersOf` asserting `absent`; F5: an unseeded Move and default case and a
    Kit-screen `not-seeded` case, or softer note words.
  - F6, F7, F8, F9: the spec's and the note's words (the `version-unreadable` line and the seed remedy; "the budget check
    does not change `kitRoute.ts` this wave"; the per-batch counts; the `needs-packages` comment).
  - F10: a console from before `not-seeded` shows the raw code; F11: the default flow's line names no per-need remedy, and
    some new words are written in the screen.
- Review 6213's F14, for the wave that next touches the flow layer: (a) context links the architecture spec's Kit entry
  does not list; (b) a second parser of the `<package>@<source>` key; (c) two definitions of a session's flow layer (the
  mint's run, the drift's union); (d) three wire shapes for "rows or unreadable"; (e) policy in the L3 reader
  `flowLayerRead.ts`; (f) one refusal-reading sequence written three times in the screen.
- Wave 18's open follow-ups stay open: review 6117 F6, review 6133 F5 and F7, and the minors in `flows-w5b.md`.

- R7: no wave edits a home. A finding that something cannot be switched off without editing a home stops at the
  coordinator and goes to the operator.
- Flows wave 6 merges into Kit's flow-layer wave (the spec's W6, now wave 19) (K16); the Flows spec owes an amendment
  saying so, once it is on main (wave 7).
- Wave 6 owes carrying a lane home's own instructions file by value (wave 5's M5 and M7). Until then a live launch on
  such a lane refuses `home-instructions-dropped`.
- Before the Flows engine acts live (wave 15), the Flows writes ask the account gate and Publish takes a step-up
  (follow-up `flows-doors-account-gate`). Wave 8 refuses deleting a flow that a programme pins.
- Closing a superseded stacked PR (#3082, then #3112 to #3116) is the coordinator's act, once the wave that carries
  it lands. Workers never touch those PRs or their branches.
- Before anything launches live, each of these is built or measured (wave 0's results note; measured in wave 4's
  Task 1, below):
  a home plugin's own tool server stays off under Route B, on a setup where a plugin's server loads at all (the rig
  loads none); a `--plugin-dir` package's own server stays on under `--strict-mcp-config`; and the lane env (by value),
  the status line and ccrc's own hook each arrive through the launch's one `--settings`. Waves 2 and 3 need no live launch.
- Wave 4's `ccrc` package names every skill ccrc installs, graphify included, and the census reads ccrc's own skills
  from it (wave 3's known limit). The staged-tree rule then has one owner, not two.
- A lane's switch from shadow to live is the operator's act from the console, never a session's.
- Wave 4 puts only the `ccrc` package's bytes on the fleet box. A kit naming any other package reads `package-absent`,
  and the live arm refuses it. So the reviewer lane goes live only after one of two steps: the operator trims the
  reviewer role layer to the `ccrc` package alone, or a later wave delivers package bytes through the test box's
  capture (K14).
- Wave 4's Task 1 measured on two builds (2.1.332 and 2.1.330):
  - A home plugin's own tool server reads off under `--setting-sources project,local`.
  - `--strict-mcp-config` drops a `--plugin-dir` package's own server, so the composition uses no strict flag; Route B
    alone switches the home's servers off.
  - The lane env, the status line and ccrc's hook arrive through the one `--settings`.
  - A package's skills are listed as `<package>:<skill>`, for example `ccrc:ccrc-reviewer`. PR B must measure that a
    brief's "Run the ccrc-reviewer skill" resolves to that name before any reviewer launches on its kit.
- PR B's live arm also gates on a deny rule refusing a session's or a child's writes under `~/.cc-sessions/kit/` and
  to a session's kit route file and pin. It ships as one deny-file change with its hook arm, the installer's copy and a
  test that goes red when the rule is deleted. It was deferred from PR A (routine call): in shadow a pin changes no
  launch, and a deny-file change leaves every running child's deny rules not in force until it respawns.
- PR B (wave 5) also owes, from wave 4's reviews (each in the task note's "What PR B owes"):
  - the gate on `kit-launch` lifts only in the same PR as ccd's live arm, because `kitRouteFor` mints `live` whenever
    the row reads live;
  - the drift row carries the `ccrc` package's state, so an unreadable or absent package is never read as "every
    ccrc skill is home-only";
  - ccd's check of the kit value and `parseKitRoute`'s grammar are held equal by a test, order and uniqueness
    included, or ccd's check uses the same grammar;
  - the Live confirm's shadow-log table names `kit-launch`, from the one table the card reads.
- Wave 0's PR stays one PR although the review judge reads its diff over its editorial bound (routine call,
  2026-11-29: the judge is not a required check, and the wave's parts only make sense together).

## Next-wave brief

One run is open: 6809 (the rules pull request). Waves left after wave 23: 26 and 27, and 20 and 21 once #274 lands.

**In order, wave 26**
1. The rules pull request (run 6809, call 8024) is built, gets a review, and lands on the operator's approval of its exact
   commit. It carries:
   - the `CLAUDE.md` sentence about `GET /api/kit/document`, and the correction of the same bullet's "the one kit door that
     does", which #5915 made wrong;
   - the `CLAUDE.md` paragraph of the Atlassian CLI's doors with the three staging doors, and the matching sentence in
     `agent/CLAUDE.md`. Wave 23's slice 5 needs this paragraph before it removes the list of owed doors;
   - review 6717's check that no row key stands twice.
2. Slice 2 (`kit-document-apply`, six scenarios): its tests, then its implementation. The tests wait for this programme's
   turn to take promise ids, because one pull request at a time takes them. It reads the plan's Task 2, the spec's
   sections 3 to 5, and the carried constraints above.

**Wave 23 PR B, slice 5 (`twg-after-staging`)**
- **Waits for, in order:** the operator's Apply release (item 1534), the capture, the staging preparation and the staging
  runs (item 1464). It needs the capture record and the full staging report.
- **Read first:** the plan `2026-12-23-kit-twg-test-box.md` (slice 5, "Rules for every slice"), the spec, the task note
  `kit/kit-w23b-twg-test-box.md`, and the carried constraints above.
- **Its implementation** also removes `KIT_PARAGRAPH_OWED` from the route census.
- **Approvals:** a change under `deploy/` or to a rules file asks the operator for the exact commit, after the review.

**All of them**
- **Guards:** SAFETY (fixture HOMEs only, no network in tests, no run against the live test box); the Atlassian CLI stays
  refused until the operator's staging runs (item 1464).
- **Routing:** Opus xhigh; Sonnet subagents at high effort; workflow mode off.
- **Overlap:** whoever lands second absorbs.
