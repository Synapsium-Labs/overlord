# Kit wave 25: install a package

**Task note** · 2026-12-19 · Plan: `docs/superpowers/plans/2026-12-18-kit-w25-install.md` (Tasks 1 to 11) · Spec:
`docs/superpowers/specs/2026-12-08-kit-open-install-design.md` (§1, §3, §9) · Earlier note:
`docs/superpowers/programs/kit/kit-w24-package-store.md`

## In short

The Kit page can now install a package from a GitHub repository. You name a source. The test box fetches it and checks
it, and you see what it brings before anything is stored. When you press Install, the package is copied to the fleet
box's store, `~/.ccrc/kit`. Nothing runs from it until you add it to a role or project layer.

Four new doors carry this: `POST /api/kit/installs`, `GET /api/kit/installs`, `POST /api/kit/installs/:id/confirm` and
`POST /api/kit/installs/:id/decline`. All four are session-gated, behind the account gate. None takes the box token. The
fetch needs the test box; without it the page says so.

## 1. What changed, by D number

| D | What |
|---|---|
| D-9953 | Wave 24's review round 5 carries (F1 to F5, F9): the store summary's bytes and unmeasured count, the free-space reader's path, the darwin size arm, the doctor fix's stop line. The old report file is gone, so the work followed the brief's text. |
| D-9954 | Fetch and check are a new box job kind (`kit.submit`/`kit.state`, and `kit.act`/`kit.acted` for release and drop) and a new agent op, `testbox-kit`. They are not a capture recipe, because a capture names a Claude Code build. The coordinator approved this as a big call; the spec's "the existing capture delivery copies it" is amended on the coordinator's ledger PR. The check itself (`shared/kitCheck.ts`) is one decider over a tree listing. (Fix round 6, H.) The box carries the first 4 KiB of a `.md`, so when a carrier's file holds more bytes than its carried text, a frontmatter close on the last carried line counts as not closed (it may be the head of a longer line, `---xyz`) and the carrier is refused `manifest-unreadable` as never closed; a close a line break follows in the text still counts. The text is counted fail-closed (`carriedBytesAtLeast`): the raw text, byte-order mark included, in UTF-8, with a U+FFFD as one byte, and a lone surrogate (which no decoder writes) as one byte too. The box decodes with `Buffer#toString('utf8')`, which writes one U+FFFD per maximal subpart: one for each byte that starts no valid sequence, and one for the one to three bytes of a truncated prefix of a valid sequence (the cut makes one at its edge; a one-byte prefix, `E3` then ASCII, is counted exactly). So only a whole file holding a real U+FFFD or a truncated prefix, whose frontmatter closes on its last line with no line break after it, reads as cut and is refused; any other invalid byte is counted exactly (fix round 7, F4: the cost errs closed, so no code changed; fix round 8, review 6489's I2, measured: `C0 80` decodes to two U+FFFD, `ED A0 80` to three, `E3 80` then ASCII to one). The rule is in `frontmatterEvents`, the one reader of every carrier (skills, agents, commands, the paths the `skills`, `agents` and `commands` keys name, a root `SKILL.md`, all through `buildPlugin`, and `buildWrapped`'s skill), pinned in `server/test/kit-check.test.ts` by "manifest-unreadable: a 4096-character text ending in \n--- whose file is longer (the reviewer's shape)", its control, the eight "the same rule on …" cases (one per route, the wrapped skill among them) and "counts the carried text in UTF-8 bytes, the byte-order mark included, and a U+FFFD as one byte (fail closed)". With the bytes compare removed, 10 red, all in that file (the server's four kit files that reach the check and the agent's three: 10 of 672 and 0 of 72); counting a U+FFFD as three bytes, or counting after the mark is stripped, 1 red (the UTF-8 case); refusing every close when cut, 1 red (the control). At fix round 7's tip the bytes compare removed is 11 red of 516 in that file, the ten above and "counts a lone surrogate as one byte, so a text holding two is cut when the file is one byte longer than that count", which also pins the lone-surrogate arm alone (F3: that arm removed, 1 red, that case). (Fix round 7, F1.) The box decodes a carrier's head as UTF-8, so a carrier in UTF-16 or UTF-32 (with a byte-order mark or without, either byte order) reads as NUL-separated text whose `---` does not match, and was skipped as having no frontmatter: stored measured with no hook events, though a reader that decodes it could load its hooks. A carried text that holds a NUL is now refused `manifest-unreadable` ("holds a NUL, so it is not UTF-8 text this check reads"), in `frontmatterEvents` before any test of the text, so every carrier route has it; the existing word fits, so no new word. A UTF-8 carrier that starts with the mark still reads, and a clean one with no frontmatter is still skipped. UTF-32 needs no case of its own, because every UTF-32 code unit holds a zero byte, so every UTF-32 head holds a NUL; only UTF-16 is pinned. Pinned in `server/test/kit-check.test.ts` by the twelve "manifest-unreadable: … as the box decodes it" cases (UTF-16 LE with a mark, LE with none and BE with none, each on a skill, an agent, a command and a wrapped skill) and the two negatives in "still reads a UTF-8 carrier that starts with the byte-order mark, and skips a clean one with no frontmatter". With the NUL test removed, 12 red of 516, exactly those twelve (12 of 543 at the round's last tip). (Fix round 7, the scoped re-review's N1.) A `---` line that only whitespace, marks or blank lines come before was already refused as a frontmatter to a looser reader, but filler that runs past the 4 KiB cut left no frontmatter in the carried text for that rule to see, so the carrier was skipped and stored measured with no hook events. A cut text that holds nothing but that filler (or the head of a `---`, or the one U+FFFD of a character the cut split, with any whitespace after it trimmed as line 1's is) is now refused `manifest-unreadable` ("holds only blank text within the text carried, and the file may run on past it"); a cut text with words after its filler, and a whole file of blank text, are still skipped, except a whole blank file that ends in a real U+FFFD or a truncated prefix, which the count reads as cut and so refuses: that errs closed (fix round 8, M1). Pinned by the twenty-four "manifest-unreadable: … run past the cut" cases (six fillers on a skill, an agent, a command and a wrapped skill, the last a `--- ` whose next character the cut splits, which the second scoped re-review found) and "still skips a cut text that holds words after its filler, and a whole file of blank text (controls)". With the guard removed, 24 red of 543, exactly those twenty-four; with the bytes compare removed, 35 (the eleven above and these twenty-four). A UTF-16 file whose filler holds no NUL byte (a mark then U+2003s, say) still decodes to text that is not blank and is skipped: that needs a reader that decodes UTF-16 and strips filler too, which nothing here shows. The coordinator accepted it as a residual (call 6894), tracked as the follow-up `kit-check-utf16-filler-1`, which also covers filler that only a reader other than JavaScript's counts as blank (U+001C, U+200B). The looser-reader rule itself now judges the line after the filler as line 1 is judged, by `trimEnd`, so whitespace after its `---` (a no-break space, an em space) no longer lets it pass; with the old pattern (`---` then spaces and tabs only), 2 red of 543: "manifest-unreadable: a frontmatter with leading blank lines and a no-break space after the --- before it" and "… with a leading newline and an em space and a CR after the --- before it". Every count in this part measured of 543 at fix round 7's last tip is the same at fix round 8's tip, of 553. (Fix round 8, review 6489's I1, I1b, M-hostile3 and M10; call 6893.) `refuseUnreadYaml` measured indentation by `trimStart`, which takes any Unicode whitespace, so a `hooks:` led by a tab, a space then a tab, a no-break space, an ideographic space or a mark, after another key, was indented to this check and skipped (stored measured with no hook events), though a loader that reads that line as a top-level key would load its hooks; an event under `hooks:` led by a space then a tab was skipped the same way. Rule 1: a frontmatter line whose leading whitespace is anything but ASCII spaces is refused `manifest-unreadable` ("has a line indented with something other than spaces"). Rule 2: a closing `---` that `trimEnd`s to `---` but is not `---` then only spaces, tabs or a CR is refused ("closes on a --- line with whitespace after it this check does not read"), since a loader whose close allows only spaces and tabs reads on past it. The opener's `trimEnd` judgement stands. Pinned by the six "manifest-unreadable: a frontmatter with … " whitespace cases (each on a plugin skill, an agent and a wrapped skill), the three "manifest-unreadable: a closing --- followed by …" cases and "still reads a space-indented hooks block, a frontmatter with no indented lines, and a close with spaces, a tab or a CR after it". With rule 1 removed, 6 red of 553, exactly its six; with rule 2 removed, 3, exactly its three. The cost of rule 1, measured read-only with the check before and after the round: of the 7 carriers this repository ships, the 100 installed skill files in this box's homes (7 distinct) and the 3,749 carriers of the plugins installed there (301 distinct, 3,725 of them accepted before, 14 with hooks), none is newly refused. Its shape: rule 1 refuses some legal YAML that carries no key, a spaces-then-tab line inside a block scalar, a blank line holding a tab and a tab-led comment; none was found among them; it also refuses legal YAML that does carry meaning (review 6494, F3): a continuation line led by spaces and then a tab, a no-break space inside a block scalar, and a line led by a no-break space or an ideographic space; a planted tab-led `hooks:` was refused by the same run. |
| D-9955 | Delivery is a new admin lane sub, `kit-pull`, the reverse of `build-copy`. The store library gains `_kit_store_place`. The new capability token is `kit-install-v1`. No growth waiver was needed. |
| D-9956 | The install record (`kit_installs`, schema version 191), its lane and the four doors in `server/src/kit/installRoutes.ts`, with a hand-kept census list `KIT_INSTALL_DOORS`. `kit_packages` gains the origin `install`; an update moves the row's version. |
| D-9957 | The confirm screen: the fifth Kit part, "Install a package". Trust is a checkbox on Confirm, so trusting and installing are one step-up act. An update of a package a layer already names takes the step-up too. |
| D-9958 | Wave 19's three carries: the package template source with a failure arm, `GET /api/flows` masked, and the template catalogue built only where a template is named or listed. A flow copied from a package template is masked at the create door. |
| D-9959 | A pull of an install the operator did not confirm places nothing. The box side of `kit-pull` refuses without the release marker Confirm writes. Decline and expiry drop the box's tar. The sub refuses inside a session, and the classifier, the session hook and the child deny file each refuse `ccrc testbox-admin kit-pull` under every name. These are accident guards, not a credential wall: the release marker records the operator's Confirm where the bytes wait, but a session can read the test box token (`~/.ccrc/testbox.token`, the file its own `ccrc test` uses) and speak the box protocol on purpose, so it could send `kit.submit`, `kit.act drop` or `kit.act release` itself. Nothing it places reaches a session without a catalogue row. Follow-up: accept `kit.*` frames only under a credential the agent alone holds. |
| D-9960 | (Fix round 1, F1 and F3. The number was first reserved for a growth waiver nobody needed.) The check refuses a link at any path it reads or on the way to one (a default component directory, a nested skill folder, a manifest-named path, `.claude-plugin`), as `manifest-unreadable` naming the path, and the tree reader never follows a link. One link-target rule (`linkTargetRefusal`, `shared/kitCheck.ts`) is the pull's rule written once for the check, and one case table of link targets is run by both the check's suite and the pull's suite, so a target the pull refuses (`//`, an empty segment, `..` out of the package, an absolute target and the rest) fails at the check. |
| D-9970 | (F2.) The confirm screen shows the default locations the check reads in a plugin root (not a claim that these are every location Claude Code loads from one: D-9980 lists everything else): language servers (`.lsp.json`, `lspServers`), monitors (`monitors/monitors.json`, `monitors`) and every `bin/` file, each as a part that runs code, and the other locations (`output-styles/`, `workflows/`, `themes/`, a root `SKILL.md`) by name (an output style is more than a name since D-9996: a package with one is stored `unmeasured` and the screen warns on it; a workflow file is a script since D-9974; a root `SKILL.md` that is present is read for frontmatter hooks whatever a `skills` key or a `skills/` folder says, since D-9997). A key that replaces its default location (`commands`, `agents`, `outputStyles`, `workflows`, the themes and monitors keys) changes what is read, and content left in a replaced location is refused; a key that merges or adds (`hooks`, `mcpServers`, `lspServers`, `skills`) has its default read beside it. So no default that is present goes unread (D-9997). The check's parts and package gained fields; **no install row exists live yet, so no stored row needs a migration**, and the one reader (`readKitCheck`) stays strict, so a check from an older test box is refused and reaches the console as `box-unsupported`. A package with a language server, a monitor or any script the check lists (an executable file anywhere, a file under `scripts/` or `bin/`, or, since D-9974, a workflow file) is stored with `unmeasured` parts, like one with an unread key, so the Overlord's role layer refuses it as it refuses a hook; a skill with an executable script is refused for that role. |
| D-9971 | (F4.) An install needs a seeded store. The start door answers `seed-first` while the store is unseeded, `recordInstall` asks again inside its transaction, and the Install part says to apply the seed first. Without it an install made first would have shut the seed door for good. A seed of homes with no plugin records a seed event, so one Apply seed unlocks installs on any box. |
| D-9972 | (M5.) Confirm's step-up has a third arm, asked when a programme's flow already draws on one of the install's packages (failing closed on an unread flow). The first build added it without recording it. |
| D-9973 | (Fix round 2, F1.) A hooks file (`hooks/hooks.json`, or a file the manifest's `hooks` names) is refused when it carries any top-level key other than `hooks` and `description`, naming the key and the path. The manifest's inline hooks refuse a sibling key only beside a `hooks` wrapper: with no wrapper every key is an event, so an inline `{"modules":[...]}` reads as an event named `modules` and is shown as a hook (nothing is hidden; pinned in `server/test/kit-check.test.ts` by "the manifest's inline hooks with no wrapper: a modules list is read as a hook event named modules", measured in section 2). The hooks-file rule is unchanged. A `modules` key makes the plugin a mod, which runs JavaScript in every session and which the confirm screen cannot show, so it is refused (follow-up `kit-install-mods-1`). The unknown-key table is in section 6. |
| D-9974 | (Fix round 2, F7 second half.) A `workflows/` script, or a file under a path the manifest's `workflows` names, is a code part like a script, a language server and a monitor: it is listed in `parts.scripts`, so the package is stored unmeasured and the Overlord's role layer refuses it. A manifest `workflows` value that is not a path or a list of paths is refused `manifest-unreadable`, naming the key, rather than read as no workflows. The over-refusal goes to `kit-install-code-parts-1`. |
| D-9975 | (Fix round 2, CI.) The agent's request union gained `TestboxKitOpReq` (the `testbox-kit` op of D-9954), and the delegation wave 3 closed-scope census records it as its twenty-sixth member, with no delegation word. Its `op` is `typeof TESTBOX_KIT_OP`, so only the union scan meets it. |
| D-9980 | (Fix round 3, F1.) A plugin-root entry the check does not know is listed on the confirm screen and the package is stored `unmeasured`, so the Overlord's role layer refuses it as it refuses a hook. The new `KitCheckedParts.unknownEntries` is read as strictly as the other lists, so a check from an older box is refused and reaches the console as `box-unsupported`. The rule is `shared/kitCheck.ts#unknownRootEntries`, called by `buildPlugin` for a plugin root only (a wrapped skill folder never reaches it: nothing sits at a plugin root of a package packed under `skills/<skill>/`; a marketplace repository's root is a plugin root only for a `./` source; no `.git` entry reaches it). **Known, so not listed:** the default directories (`PLUGIN_DEFAULT_DIRS`, `.claude-plugin` included) and `flows/`, matched as folders; the default files (`PLUGIN_DEFAULT_FILES`), matched as files; the first segment of every path a manifest key names; and the inert list: names beginning `README`, `LICENSE`, `LICENCE`, `CHANGELOG` or `NOTICE`, `.gitignore` and `.gitattributes`. Everything else is listed. **A root `settings.json` and `CLAUDE.md` are always listed, whatever a manifest names** (`ALWAYS_LISTED_ROOT_NAMES`), compared through one fold (`rootNameFold`: NFKC, upper, lower), so a case or Unicode variant such as `ſettings.json` is listed too. Claude Code loads a plugin's own `settings.json`, which can make it run a command and choose an agent, so the screen says so when `settings.json` or a variant of it is listed, matched through the same fold, which `shared/kitCheck.ts` exports for the screen's words (fix round 6, F4: before it, only the exact name was matched and a variant had the general warning only; pinned in `pwa/test/kit-install-words.test.ts` by `Settings.json`, `SETTINGS.JSON` and `ſettings.json` in "D-9980: the may-run-code warning fires for unknown root entries as for unread keys, and a settings.json gets its own words", 1 red with the fold removed). A variant is listed under its own name. Kept as measured, not defects: a plugin with a `scripts/` folder lists `scripts` too (the row was unmeasured through its scripts already, so the store is unchanged and the screen names it twice); a `./` marketplace plugin lists its sibling plugins' folders as unknown and is stored unmeasured (an over-refusal for the Overlord's role only, pinned by "a whole marketplace's own root is a plugin root when a source is ./: …", measured in section 2). Follow-ups `kit-check-loader-census-1` and `kit-check-frontmatter-name-1`. |
| D-9996 | (Fix round 4, M15; the coordinator's call 6767.) An output style is not inert: it changes the instructions Claude Code gives Claude, and a plugin output style with `force-for-plugin: true` applies itself whenever the plugin is enabled, over the user's `outputStyle` setting. So a package with a non-empty output-styles part (the default `output-styles/` folder, or any path the manifest's `outputStyles` names) is stored `unmeasured` whatever its frontmatter says, and the Overlord's role layer refuses it as it refuses a hook; other roles can still be given it. `otherLocations` could not carry the decision, because it lists a path the `outputStyles` key names exactly as it lists a `workflows` or `themes` path, so the new `KitCheckedParts.outputStyles` names the output styles' places (`output-styles/`, each path the key names, or `outputStyles (in the manifest)`; each also stays in `otherLocations`). It is decided in the check alone (`buildPlugin` collects it beside `otherLocations`; `buildWrapped` sets it empty, a wrapped skill folder having no plugin root) and has one reader (`readKitCheck`, as strict as for the other lists, so a check from an older box is refused and reaches the console as `box-unsupported`), and `CATALOGUE_PARTS` (`server/src/kit/kitStore.ts`) stores `unmeasured` when it is not empty. The confirm screen's warning line names the output styles and says: "An output style can apply itself to every session that has the package and replace its instructions." No stored row needs a migration. |
| D-9997 | (Fix round 5, F2 of review 6469.) The box places a package's files as they are and writes no manifest for a marketplace entry, so a key that stands for a default location on the entry does not travel with the files: a default file that is present is live once placed. A root `SKILL.md` was read for frontmatter hooks only when no `skills/` folder and no `skills` key stood beside it; beside either (a `skills` path, an empty `skills` list, or a `skills/` folder with no key, on a marketplace entry or a plugin.json) its hooks were shown nowhere and the row was stored measured. Now a root `SKILL.md` that is present is always a frontmatter hook carrier (`shared/kitCheck.ts#buildPlugin`, its `rootSkill`): its hooks are counted, and one whose frontmatter the check cannot read, or whose text is not carried, is refused `manifest-unreadable`, as every carrier is. It is listed in `otherLocations` unless a `skills` key names it, which lists it under `skills` as the plugin's name. This over-reads on purpose: a package whose root `SKILL.md` has a frontmatter the check cannot read is now refused where it used to pass, though where a plugin.json's `skills` key or a `skills/` folder travels with it Claude Code does not load it as a skill. A root `skill.md` in another case is no default file (those are matched by exact case), so it is an entry the check does not know: listed in `unknownEntries`, its hooks not counted, and the row stored `unmeasured` (fails closed). Every other key that can stand for a default already read its default beside the key (`hooks`, `mcpServers`, `lspServers`, a `skills` path) or refused content left in it (`agents`, `commands`, `outputStyles`, `monitors`, `experimental.monitors`, `workflows`, `themes`, `experimental.themes`: D-9970's replace rule), so the root `SKILL.md` was the only hole in the class (the probe table is in section 2). No wire change: `KitCheckedParts` keeps its shape, only what `hookEvents` and `otherLocations` hold changed, and `CATALOGUE_PARTS` is unchanged (the hook now reaches `hookEvents`, so the stored row carries it and `mayCarryHook` reads true). |

D-9970 says "lists each package, its skills, agents and commands" for the direct children of `skills/`, `agents/` and
`commands/` and of the paths the manifest names. Nested agents, commands and skills are read for frontmatter hooks, and an
unreadable one is refused, but they are not listed by name (follow-up `kit-check-nested-names-1`).

D-9957 also covers fix round 1's M1 (the size and file bounds count the sum of the packed scopes), M9 (a marketplace plugin whose own manifest names it differently shows both names) and M10 (a part name with an invisible, joining, reversing or unassigned character, or no visible base character, is refused).

## 2. The guards, and what went red when each was removed

Each row is a mutation made on its own, the named test run, the exact original restored, and the test run green again.
Nothing here is a comment.

| Guard | What was removed or changed | What went red |
|---|---|---|
| Store summary bytes (T1) | the caller put back to a listing sum | a `blob -> x` case read `1 staged (64 bytes)` where `(3000064 bytes)` was expected |
| Unmeasured count (T1) | the fold put back to `|| bytes=0` | the unmeasured case read `(0 bytes)` and not `(0 bytes, 2 unmeasured)` |
| Free-space path (T1) | `_set_df "$_KS_STORE"` made bare | `disk-low` in the path df case |
| Darwin and linux size arms (T1) | an arm widened to count links | the floor case and the agreement case, on each arm |
| Doctor fix stop line (T1) | the rc 4 line put back | the "staging stopped" case |
| Name and version holdable (T2) | the name class widened to allow a leading `-` | the parity cases in `kit-concrete-version` |
| Frame fields exact (T2) | `exact(...)` dropped from `readKitSubmit` | the round-trip case that refuses an extra field |
| Check detail on an ended check (T2) | the old detail rule put back | the `kit.state` cross-field case |
| Package name equals `<plugin>@<source>` (T2) | a `startsWith` check instead | the other-source case |
| Template bounds in UTF-8 bytes, 16 per package (T2) | `.length` instead of bytes; limit 32 | the byte-measure case and the 17th-template case |
| Repository name `.` or `..` (T2) | the lookahead removed | three repo-name cases |
| Size and file caps (T3) | the caps removed | the 64 MiB, 2,000-file and cap-order cases |
| Hooks, MCP servers and unread keys are shown (T3) | each reader removed in turn, over four review rounds | the matching group each time: nested frontmatter, quoted keys, anchors, flow forms, carriage returns, links, custom paths |
| `ulimit -f` on every git process (T4) | the wrapper removed | a 300 KiB file under a 100 KiB cap was not `over-size` |
| `ls-tree` bound before checkout (T4) | both `over-size` throws disabled | a checkout call was recorded for 2,001 entries |
| Caller's HOME and git config kept out (T4) | `HOME` and `GIT_CONFIG_GLOBAL` passed through | a smudge-filter marker file was touched |
| `.git` kept out of the tar (T4) | the exclude broken | the tar held 13 `.git` names |
| Reaper keeps released and unreleased installs apart (T4) | each limit swapped | the 25 h and 24 h cases |
| `protocol.allow=never`, `unpackLimit`, `env -i`, no-redirect (T4) | each removed | its own case (a `file://` fetch, the pinned git config, the smudge marker) |
| The fleet agent has no `ready.ops` entry, so `no-op` (T5) | the check removed | `no-op` read as `transport` |
| Tar hash checked on the fleet side (T6) | the hash check replaced by `true` | "a changed byte is `kit-hash-mismatch`" |
| Listing hash checked (T6) | replaced by `true` | "a listing that differs" placed |
| `kit-pull` refuses inside a session (T6) | the `CLAUDECODE` check removed | "inside a Claude Code session it answers `in-session`" |
| Hostile tar members (T6) | the member check alone made to pass (`_tba_kit_members_ok` returning 0) | 7 of the 14 `HOSTILE` rows in `server/test/testbox-kit-pull.test.ts` go red: "a member named ../x", "a member named with a dot-dot segment inside", "an absolute member", "a hard link", "a member under a link", "a name with a backslash", "a top-level name the store would not hold" (16 tests in all go red in that file). The tree walk (`_tba_kit_tree_ok`) refuses the other 7 with the same `kit-member-refused` and keeps them green: "a link to /etc", "a link that climbs out of its package", "a link at the package root that climbs", "a link target that climbs after descending", "a FIFO", "a character device", "a top-level file". Each layer has its own red case (the S1 cases stub the member check and require the walk's refusal) |
| Box refuses an unreleased pull (T6) | the marker compare removed | the "released holds another hash" cases |
| Plain tar only, entry and size bounds at unpack (T6) | the `ustar` magic, the compression signatures, the checksum, the 2,000 and 64 MiB limits and the unpack `ulimit` each removed | one case group each; with both the signature and the checksum off, 11 cases, and the attack was placed |
| Numeric owner, link containment, UTF-8 names (T6) | each removed | its own case |
| Decline sends one drop and no release (T7) | a `runPlacing` call, or no drop | the Decline route case |
| Confirm's order: release, pull, record, drop (T7) | the final drop removed | three route cases |
| Step-up when trusting or when a layer names the package (T7) | each arm removed | the decide case and the route case for each |
| Step-up when a flow names the package (T7) | the flow arm removed | four cases |
| Source row at another location (T7) | the compare removed, in the lane and in `recordInstall` | the store and route cases |
| Place check: what the pull placed equals what was checked (T7) | the check returns true | "a pull that placed other packages" |
| Release answer keeps its distinctions (T7) | wrong frame folded into `mismatch` | four cases |
| One install at a time (T7) | the busy arm removed | the store and route cases |
| Account gate on each door (T7) | removed from the start, list, confirm and decline doors | "dark: each door refuses `auth-off`" |
| Compare-and-set on Confirm (T7) | removed | 14 cases, including two Confirms and Confirm racing Decline |
| Boot settle of in-flight rows (T7) | not called | the "row left by a restart" case |
| Hook line shown for a package with a hook (T8) | the test inverted | two cases |
| Unread-parts line (T8) | the test inverted | the words case and the screen case |
| Trust box for a first-time source (T8) | `=== false` for `!== true` | two cases |
| A failed poll keeps the list (T8) | newest derived from the latest read | the failed-poll case |
| Template catalogue is read lazily (T9) | made eager on create and on hide | "create without a template never asks the port" and "a hide asks, a show never does" |
| An unreadable template source refuses (T9) | read as an empty list | the 503 cases |
| `/api/flows` masked (T9) | removed from `MASKED_GET_ROUTES` | a credential leaked in the mask case, and the egress inventory |
| A flow copied from a package template is masked (T9) | the masking line removed | the raw string appeared in the detail read |
| `kit-pull` refused to sessions (T10) | the classifier row; the deny-file line; the hook arm | 11, 2 and 22 cases, each only its own layer. Before the work, 35 of 44 failed |
| No link on a read path; one link-target table, run by the check and the pull (fix round 1, F1/F3, D-9960) | the new check suite run against the old check (`4967db8c66`) in a scratch export | 60 failed of 330: every default location as a link, a nested skill link, a link on a manifest-named path, `.claude-plugin` as a link, and each table row the pull refuses (`a//x`, `a/b//`, an empty segment, `..` forms, control characters, ` -> `). The same 31-row table agrees with the pull on its first run |
| Default locations shown, replaced locations refused (F2, D-9970) | the new suite against the old check | 84 failed of 353: `.lsp.json`, monitors, `bin/`, the named locations, the root `SKILL.md`, the replacing keys, the unread-key list; 15 more for the replaced-default and wrapper rules |
| Part names are showable (M10, D-9957) | the suite against the old predicate; and again against the control-and-format-only predicate | the zero-width, bidi, separator and filler names; then 10 more (default-ignorable, unassigned, private-use, lone surrogate, no visible base) |
| Bounds count the packed scopes; both names shown (M1, M9) | the suite against the old check | the nested-plugin over-size case; the renamed-plugin case |
| Install needs a seeded store (F4, D-9971) | the start door, the `recordInstall` check and the lane word each removed (the old files restored in a scratch export) | the unseeded-start case, the lost-seed Confirm case, the unseeded `recordInstall` case |
| The pull's host-side stream cap (F5) | the `ulimit -S -f` line before the ssh stream deleted in a scratch copy | the new case answered ok; before it, the old size-cap case stayed green. Restored green |
| A present version with an unreadable source is not `store-differs` (M2) | the old arm in a scratch copy | the `copy-unreadable` case |
| A full disk is `kit-disk-full` (M3) | the mapping row deleted in a scratch copy | the failing-copy case read `kit-place-failed` |
| A source mismatch and an unreadable store have their own words; the drop is sent after a server-side refusal (M7, M8) | the old lane in a scratch export | the mismatch (two), unreadable-store, name-taken, older-box and bad-listing cases (6 of the 9 reds, with F4's three) |
| A language server, a monitor or a script is hook-capable (A's carry) | the old summary in a scratch export | the three cases |
| The start door's refusal is an L1 decider (`installStartRefusalOf`) | the decider removed | the decide cases |
| A record is not failed by an unrelated unreadable row (`seedFacts`) | the old whole-store read in a scratch export | the unreadable-row store case |
| The `runFetch` catch and a record-time `source-name-taken` send the drop | the old lane in a scratch export | the two catch cases and the name-taken drop |
| A submodule path in a detail passes the showable rule | the old `sayable` detail in a scratch copy | the bidi-submodule case |
| A wrapped skill counts its generated manifest in the 2,000-file bound | the old `decide` in a scratch export | the exact-2,000 case |
| A hooks file takes two keys only (D-9973; `shared/kitCheck.ts#namesInFile`) | the stray-key filter for a hooks file made empty (fix round 2 review, measured) | 5 red in `server/test/kit-check.test.ts`: a manifest-named hooks file with modules; `hooks/hooks.json` with any other key; modules and description with no hooks key; modules beside hooks; "an unknown key, file by file > hooks/hooks.json" |
| A workflows file is a code part (D-9974; `shared/kitCheck.ts#buildPlugin`, the `workflowFiles` list in `scripts`) | `...workflowFiles` removed from `scripts` | 2 red: `server/test/kit-check.test.ts` ("lists a workflows/ file … among the scripts") and `server/test/kit-install-store.test.ts` (D-9974 "only code is a workflows/ script … stored unmeasured") |
| A `workflows` value that is not a path or a list of paths is refused (D-9974; `shared/kitCheck.ts#customPaths`) | `customPaths` run over the filtered list again | 1 red in `server/test/kit-check.test.ts` ("refuses a manifest workflows value that is not a path or a list of paths, naming the key") |
| No link on a path a custom key names (D-9960, round 2 review F2; `shared/kitCheck.ts#customPaths`, its `refuseLinkOn` call) | the call removed | 8 red in `server/test/kit-check.test.ts`: commands, skills, themes, workflows, outputStyles and experimental-themes paths |
| The link refusal's loop bound (`shared/kitCheck.ts#refuseLinkOn`) | the bound off by one (`<=` to `<`) | 4 red in `server/test/kit-check.test.ts`: the skills, themes, workflows and outputStyles "path that is a link names the link" cases |
| Unknown plugin-root entries are listed and the package is stored unmeasured (D-9980; `shared/kitCheck.ts#unknownRootEntries`, `server/src/kit/kitStore.ts#CATALOGUE_PARTS`) | (A) `unknownEntries` always `[]` in `buildPlugin`; (B) `CATALOGUE_PARTS` ignoring `unknownEntries`; each in a scratch copy of the fixed tree (fixer A's probe, kit server and agent suites) | (A) 17 red from the rule, 10 in `kit-check.test.ts` (cases 1, 2, 3, 4, 6; a default directory name held as a root file; the first segment of a path a manifest key names; a manifest key naming a root settings.json or CLAUDE.md; an unshowable root name refused `unholdable`; a `./` marketplace's root) and 7 in `kit-install-store.test.ts` (cases 1, 2, 3 and the four "names a root file Claude Code loads by name" cases), plus one load timeout in `testbox-kit-pull.test.ts` that is not the mutation; agent suites 72 of 72 green. (B) 7 red, all in `kit-install-store.test.ts`, the same seven store cases. Control, unmutated: 828 server and 72 agent green |
| The NFKC step of the one fold (D-9980; `shared/kitCheck.ts#rootNameFold`; fix round 4, F1, call 6766) | `rootNameFold` without `normalize('NFKC')` (upper and lower case only), in a scratch copy of the fix round 4 tree; the six kit server files (kit-check, kit-install-store, testbox-kit-pull, kit-install-routes, kit-install-decide, kit-install-vocab) | KILLED, 2 red: `kit-check.test.ts` "a manifest key naming a root settings.json or CLAUDE.md never makes it known: both are always listed" (at the fullwidth `ｓettings.json` line, U+FF53, `expected [] to deeply equal [ 'ｓettings.json' ]`) and `kit-install-store.test.ts` "a manifest whose themes (an NFKC fold, U+FF53 fullwidth s) names a root file Claude Code loads by name: still stored unmeasured". 724 of 726 otherwise green. Before fix round 4 this mutation left every kit server file green (the review's 717 of 717): U+017F, the only Unicode case then, folds without NFKC |
| A package with an output style is stored unmeasured (D-9996; `server/src/kit/kitStore.ts#CATALOGUE_PARTS`, its `outputStyles` arm) | the arm (`|| c.outputStyles.length > 0`) removed, in a scratch copy of the fix round 4 tree; the same six files | 2 red, both in `kit-install-store.test.ts`: D-9996 "1. output-styles/x.md: stored unmeasured, which mayCarryHook fails closed on" and "2. an outputStyles key naming another folder, with a file in it: stored unmeasured". Case 3 (neither, stays measured) is the control and stays green |
| The always-listed names (D-9980; `shared/kitCheck.ts#ALWAYS_LISTED_ROOT_NAMES`, its line in `unknownRootEntries`; fix round 4, M7) | the line deleted, in a scratch copy of the fix round 4 tree; the same six files | 6 red: 2 in `kit-check.test.ts` ("a manifest key naming a root settings.json or CLAUDE.md never makes it known…", and the M7 case "claude.md and CLAUDE.MD, both named by a manifest key, are both listed…", which now names both files in a `themes` key and so pins this rule, `expected [] to deeply equal [ 'CLAUDE.MD', 'claude.md' ]`) and 4 in `kit-install-store.test.ts` (the `themes`, case variant, U+017F and U+FF53 cases), plus the `testbox-kit-pull` 64 MiB case timing out at 20 s, load and not the mutation. The store's `outputStyles` case no longer goes red here: since D-9996 that package is unmeasured through its output style too, so the four `themes` cases carry the store side of this rule |
| `refuseUnshowable` arm: `skills` (fix round 5, F1 as a class; `shared/kitCheck.ts#refuseUnshowable`) | that list skipped | 1 red: `kit-check.test.ts`, block "every list refuseUnshowable walks refuses a name the screen cannot show, naming the list", case "skills". Before this round no case went red for it |
| `refuseUnshowable` arm: `agents` | that list skipped | 1 red: the same block's "agents". No case before |
| `refuseUnshowable` arm: `commands` | that list skipped | 1 red: "commands". No case before |
| `refuseUnshowable` arm: `hookEvents` | that list skipped | 1 red: "hookEvents". No case before: the M10 case "unholdable: a hook event or server name that is invisible" puts the name in `.mcp.json` only |
| `refuseUnshowable` arm: `mcpServers` | that list skipped | 2 red: "mcpServers", and the M10 block's "unholdable: a hook event or server name that is invisible" |
| `refuseUnshowable` arm: `scripts` | that list skipped | 22 red: "scripts", "scripts, of a wrapped skill folder" (the wrapped arm, `buildWrapped`), the M10 block's 11 "unholdable: …" cases and the 9 of "names that only look like something (D-9957, security review)" |
| `refuseUnshowable` arm: `unreadKeys` (review 6469, F1) | that list skipped | 4 red, all in `kit-check.test.ts`: block "an unknown key, file by file", "plugin.json: an invisible key (a zero-width space inside it) is refused unholdable, naming the unread keys", "plugin.json: an empty key is refused …" and "plugin.json: a key of 257 UTF-16 code units is refused …", and the class block's "unreadKeys". At `f707dbcc20` the review measured 0 red of 545 |
| `refuseUnshowable` arm: `lspServers` | that list skipped | 1 red: "lspServers". No case before |
| `refuseUnshowable` arm: `monitors` | that list skipped | 1 red: "monitors". No case before |
| `refuseUnshowable` arm: `otherLocations` | that list skipped | 1 red: "otherLocations" (a `themes` path that is invisible). No case before. The class block's `outputStyles` case stays green here: the `outputStyles` arm refuses it instead |
| `refuseUnshowable` arm: `unknownEntries` | that list skipped | 2 red: "unknownEntries", and the D-9980 block's "a root entry whose name the screen cannot show is refused unholdable, as any other part name is" |
| `refuseUnshowable` arm: `outputStyles` | that list skipped | **0 red, and none can be**: every place in `outputStyles` is also in `otherLocations` (`buildPlugin` pushes the same `locs` to both), and `Object.entries` walks `otherLocations` first, so the arm never answers alone. With both arms skipped, 2 red: "otherLocations" and "outputStyles: refused, through otherLocations, which holds every output style's place too". The arm is redundant, not a gap: nothing in `outputStyles` passes unwalked |
| `refuseUnshowable` arm: the manifest name | that list skipped | 1 red: "manifest name: a marketplace plugin whose own manifest names it with a name the screen cannot show". No case before |
| Row 1 of the unknown-key table, pointer: a showable key is listed (`buildPlugin`'s `unreadKeys`) | `unreadKeys` always `[]` | 11 red, among them "plugin.json: a key the screen can show is listed in unreadKeys, not refused" (row 1's own case), the three refusal cases above and "marketplace.json: a key of its own is ignored, …" |
| Row 1, pointer: a name longer than 256 UTF-16 code units (`refuseUnshowable`, `n.length > KIT_CHECK_LIMITS.partNameChars`) | that test dropped | 1 red: "plugin.json: a key of 257 UTF-16 code units is refused unholdable, naming the unread keys". The same case's control, a key of exactly 256, is listed |
| Row 1, pointer: an empty name (`refuseUnshowable`, `n.length === 0`) | that test dropped | **0 red of 502, and none can be** (re-measured in fix round 6): `n.length === 0` is evaluated first, but `isShowableName('')` is already false (`NO_BASE` matches the empty string: no visible base character), so for `''` the two tests cover each other and neither answers alone. Measured in `kit-check.test.ts` (502 cases): the showable test alone dropped (`\|\| !isShowableName(n)`), 37 red, and the empty-key case ("plugin.json: an empty key is refused unholdable, naming the unread keys") is **not** among them; both tests dropped together, 38 red, the empty-key case the 38th; the `unreadKeys` arm skipped, 4 red, the empty-key case among them. So the empty key is pinned as refused only by the `unreadKeys` arm skipped or by both tests dropped together. An equivalent mutant, as the `outputStyles` arm is (above): no input reaches the length-0 test alone |
| Row 1, pointer: a name `isShowableName` refuses (`refuseUnshowable`) | that test dropped | 37 red, among them "plugin.json: an invisible key (a zero-width space inside it) …", every case of the class block, the M10 and "names that only look like something" cases, and the D-9980 unshowable root entry |
| Row 1, pointer: more than 2,000 unknown keys (`shared/kitInstall.ts#readNames`, the bound of every part list in `readKitCheck`) | the `v.length > KIT_CHECK_LIMITS.partNames` test dropped | 1 red: `kit-install-vocab.test.ts`, "refuses more unread keys than a part list may hold" |
| Row 2, pointer: the manifest's inline hooks beside a wrapper (`inlineHookNames`) | the stray filter made empty | 2 red: "the manifest's inline hooks: refused beside a wrapper, and an unknown name is an event that must be a list" (row 2's case) and "manifest-unreadable: a hooks wrapper with an event beside it" |
| Row 2, pointer: with no wrapper every key is an event that must be a list (`mapNames`, its hooks arm) | the list test dropped | 3 red: row 2's case, "manifest-unreadable: a hooks object whose event is not a list" and "manifest-unreadable: a hooks.json and a .mcp.json the tree does not carry, …" |
| Row 3, pointer: a hooks file takes `hooks` and `description` only (`namesInFile`) | the hooks stray filter made empty | 5 red: "hooks/hooks.json: refused unless it is hooks or description" (row 3's case in its block) and, in the block "a manifest hooks or mcpServers named by path", the four "manifest-unreadable: … naming the key and the path" cases, "a manifest-named hooks file holding modules beside hooks" among them (row 3's pointer for a file the manifest names) |
| Row 4, pointer: a servers file beside its wrapper (`namesInFile`) | the servers stray filter made empty | 5 red: row 4's two cases (".mcp.json and .lsp.json: refused beside a wrapper, …" and "a servers file the manifest's mcpServers or lspServers names: …") and the D-9970 block's three wrapper-and-sibling cases for `.lsp.json`, `.mcp.json` and a named servers file |
| Row 4, pointer: a flat servers file's every key is a server object (`mapNames`, its servers arm) | the object test dropped | 6 red: row 4's two cases among them |
| Row 5, pointer: a monitors list beside its wrapper (`monitorNamesIn`, which `monitors/monitors.json`, `fromFile` and inline monitors all go through; fix round 5, F4) | the stray filter made empty | 5 red: row 5's three cases ("monitors/monitors.json: …", "inline monitors …" and the new "a monitors file the manifest's monitors names: as monitors/monitors.json") and two "manifest-unreadable: … holding a wrapper and a sibling" cases |
| Row 5, pointer: a flat monitors map's every key is a monitor object (`monitorNamesIn`) | the object test dropped | 3 red: row 5's three cases, the new named-file case among them |
| Row 6, pointer: a marketplace entry's unknown key is listed (`buildPlugin`'s `unreadKeys`, the entry's own list) | the entry's keys left out | 3 red: row 6's case "marketplace.json: a key of its own is ignored, and a key of an entry is listed in unreadKeys", and two entry cases of the block "skills, agents and commands a manifest names by path" |
| Row 6, pointer: a top-level key of `marketplace.json` is ignored (`readMarketplace`) | a refusal of any top-level key other than `name` and `plugins` added | 1 red: row 6's case |
| D-9973's pointer: an inline `{"modules":[...]}` with no wrapper is a hook event named `modules` (`inlineHookNames`; the note's D-9973 row and the plan's D-9973 entry, "pinned in" and "pinned by" `kit-check.test.ts`) | `modules` filtered out of the names | 1 red: "the manifest's inline hooks with no wrapper: a modules list is read as a hook event named modules" |
| The plan's Task 10 pointer: "a case pins `ccrc testbox-admin status` allowed in each layer" (`server/test/kit-pull-session-deny.test.ts`) | each layer widened to every `testbox-admin` sub, in turn: the classifier row (`kitPullRow`), the child deny file's rows (`childDenyRules`), the hook arm (`CCD_KITPULL_RE` and its payload filter) | 1, 3 and 5 red, each in its own layer's block only: the classifier's "leaves status, build-copy, a prefix word and a mention alone"; the deny file's "names no other testbox-admin sub and no ccd or ovd head" and both "names every command name and the script" cases; the hook's five "passes … for a top-level session and a child" cases for `status`, `status --json`, `build-copy`, `ccrc-testbox-admin status` and `kit-pulled`. Control 44 green |
| The plan's Task 1 pointer: "This pins the summary caller of `_kit_tree_bytes`" (`server/test/kit-store-stage.test.ts`) | the caller's `_kit_tree_bytes` replaced by `0` | 6 red, among them "a staging case with a regular file named `blob -> x` reports the summary's staged bytes, every regular file counted (wave 24 review, F1)" |
| The plan's Review Focus 1 pointer: "Task 7 pins it with pull and box ports that count calls" | Decline runs the placing (release, pull) instead of the drop (`installLane.ts`'s `decline`) | 2 red in `kit-install-routes.test.ts`: "declines and sends exactly one drop for its id, no release and no pull" and "a Decline racing a Confirm in the other order is the same: one winner". Control 48 green |
| The same, "Task 6 with the store's tree hash" | a directory written into the store before a `kit-hash-mismatch` refusal (`ccd/testbox-kit-pull`) | 1 red in `testbox-kit-pull.test.ts`: "a changed byte is kit-hash-mismatch, the store is untouched and nothing is left in the work area". Control 105 green |
| The same, "Task 6's box side refuses a pull of an unreleased install" | the released marker's compare with the hash dropped (`TBA_KIT_READ_SH`) | 2 red: "refuses not-released when released holds another hash, no newline, or more than the hash and one newline" and "refuses not-released for a hash that is not the released one, …" |
| D-9980's pointer: a `./` marketplace plugin lists its sibling plugins' folders ("an over-refusal for the Overlord's role only, pinned") | `unknownRootEntries` skips a folder holding `.claude-plugin/plugin.json` | 1 red: the D-9980 block's "a whole marketplace's own root is a plugin root when a source is ./: its other entries are listed, a nested plugin's folder among them" |
| A root `SKILL.md` that is present is always read and listed (D-9997; `shared/kitCheck.ts#buildPlugin`, its `rootSkill`) | `rootSkill` put back to the old rule (no `skills/` entry and no `skills` key) | 22 red, the same 22 fixer A measured over nine kit files: the D-9970 block's "a root SKILL.md is always listed and its hooks are always read, beside skills/ too"; the D-9997 block's 1a, 1b, 1c and "manifest-unreadable: a root SKILL.md beside a skills key, …", each through the three ways (12); and the store's D-9997 1a, 1b and 1c, each through the three ways (9). Control 628 green |
| D-9997's pointer: a root `skill.md` in another case is an unknown entry, so the row is stored unmeasured ("pinned by a store case") | the default files matched without regard to case in `unknownRootEntries` | 1 red: `kit-install-store.test.ts`, "a root skill.md in another case, beside a skills key: an entry the check does not know, so stored unmeasured" |
| The D-9997 probe's "already refused" rows: D-9970's replace rule for a folder (`refuseReplacedDir`) | the function made to return at once | 19 red in `kit-check.test.ts`: the probe's rows 2, 3, 6, 9, 10a and 10b, each through the three ways (18), and the D-9970 block's "the replacing keys name what they read, and a default location left holding content is refused (fail closed)" |
| The same, for the monitors file (`monitorNames`, its throw when the key leaves `monitors/monitors.json` unnamed) | the throw dropped | 10 red: the probe's rows 7a, 7b and 7c, each through the three ways (9), and the same D-9970 case |
| The D-9997 probe's "already read" rows: a merging key's default file is read (`declaredNames`) | the default file left unread | 36 red, among them the probe's rows 4a, 4b, 5 and 8, each through the three ways (12) |
| The same, for `skills/` beside a `skills` key (`frontmatterEvents`' `skills/` carrier) | `skills/` read only when no `skills` key stands | 4 red: the probe's row 1d through the three ways, and "reads skill.md, SKILL.MD and x.MD as carriers, at the default and the named places, and lists them" |
| The same, for a root `SKILL.md` a `skills` key names (listed under `skills`, not again in `otherLocations`) | `SKILL.md` always added to `otherLocations` | 1 red: "a root SKILL.md a skills key names is a skill, listed under skills and not again as another place" |
| A close on the last line of a text cut short of its file does not count (D-9954, fix round 6, H; `shared/kitCheck.ts#frontmatterEvents`, its `cut`) | the bytes compare removed (`cut` always false) | 11 red of 516 in `kit-check.test.ts` at fix round 7's tip: the reviewer's shape, the eight "the same rule on …" cases, the UTF-8 counting case and the lone-surrogate case (fix round 6 measured 10 of 502, before the lone-surrogate case); 35 of 543 at the round's last tip, those eleven and the twenty-four filler cases, whose guard reads the same `cut` |
| The cut's count errs closed (`shared/kitCheck.ts#carriedBytesAtLeast`) | a U+FFFD counted as three bytes; the count taken after the mark is stripped; every close refused when cut; a lone surrogate counted as three bytes | 1 red each: the UTF-8 counting case, the same case, the control ("still reads that text when the file is no longer than the text carried"), and "counts a lone surrogate as one byte, …" (fix round 7, F3; no case before). The first three are fix round 6's measures, which review 6484 reproduced; the fourth is fix round 7's |
| The settings words match through the check's own fold (D-9980, fix round 6, F4; `pwa/src/kit/kitInstallWords.ts`, `rootNameFold`) | the fold replaced by the exact-name match | 1 red of 48 in `pwa/test/kit-install-words.test.ts`: "D-9980: the may-run-code warning fires for unknown root entries as for unread keys, and a settings.json gets its own words" |
| A carrier whose text holds a NUL is refused, not skipped (D-9954, fix round 7, F1; `shared/kitCheck.ts#frontmatterEvents`) | the NUL test removed | 12 red of 516 in `kit-check.test.ts` (12 of 553 at fix round 8's tip): the twelve "manifest-unreadable: … as the box decodes it" cases (three UTF-16 encodings on a skill, an agent, a command and a wrapped skill); the two negatives stay green |
| A cut text that holds nothing but blank filler is refused, not skipped (D-9954, fix round 7, the scoped re-review's N1; `shared/kitCheck.ts#frontmatterEvents`) | the guard removed; the U+FFFD strip removed; the trim after it removed; an empty text alone in place of the head of a `---`; every cut text refused; a whole blank file refused | of 543 in `kit-check.test.ts` at fix round 7's last tip, and the same of 553 at fix round 8's: 24 red, the twenty-four "manifest-unreadable: … run past the cut" cases; 12, the three fillers the cut splits; 4, the `--- ` whose next character the cut splits; 8, the line breaks that leave the head of the `---` and that `--- `; 1, the control case; 2, the control case and "does not refuse a text that has no frontmatter, a thematic break later on, or a --- that is not a line" |
| The looser-reader rule judges the line after the filler by `trimEnd`, as line 1 is judged (D-9954, fix round 7; `shared/kitCheck.ts#frontmatterEvents`) | the old pattern (`---` then spaces and tabs only) | 2 red of 543 in `kit-check.test.ts` at fix round 7's last tip, and the same of 553 at fix round 8's: "manifest-unreadable: a frontmatter with leading blank lines and a no-break space after the --- before it" and "… with a leading newline and an em space and a CR after the --- before it" |
| A frontmatter line whose leading whitespace is not spaces is refused (D-9954, fix round 8, rule 1; `shared/kitCheck.ts#refuseUnreadYaml`) | the rule removed | 6 red of 553 in `kit-check.test.ts`: the six "manifest-unreadable: a frontmatter with …" whitespace cases (a tab, a space then a tab, a no-break space, an ideographic space and a mark before `hooks:`, and a space then a tab before an event) |
| A close that `trimEnd`s to `---` with other whitespace after it is refused (D-9954, fix round 8, rule 2; `shared/kitCheck.ts#frontmatterEvents`) | the rule removed | 3 red of 553 in `kit-check.test.ts`: the three "manifest-unreadable: a closing --- followed by …" cases |

Fix round 5's rows, from "`refuseUnshowable` arm: `skills`" on, were measured another way than the rows above: each mutation was
written once into a scratch copy exported from the branch (`git archive`, under the session's TMPDIR), behind an environment
switch, so that each run turned exactly one mutation on (or, for the arms, skipped exactly one list), and a control run with no
switch was green. The committed files were never changed. Unless a row names other files, each run was `kit-check.test.ts`,
`kit-install-store.test.ts` and `kit-install-vocab.test.ts` together, 628 cases, all green in the control; the probe's rows ran
`kit-check.test.ts` and `kit-install-store.test.ts`, 538 cases.

### The D-9997 probe: a default file beside a key that stands for it (fix round 5, F2)

Each key that can stand for a default location was probed through the real `checkKitTree`, declared three ways: on a
marketplace entry with no plugin.json, on an entry beside a plugin.json that lacks the key, and in a plugin.json. The default
held a hooked frontmatter, or a server, hook or monitor of its own. The answer was the same all three ways. The check cases
are in `server/test/kit-check.test.ts`, block "checkKitTree: a default file that is present is read or refused, whatever a
key declares (D-9997)", one case per way, each titled "<row>, through <way>: …"; the store cases are in
`server/test/kit-install-store.test.ts`, block "D-9997: a root SKILL.md beside a skills key or a skills/ folder, as the real
check lists it". "Already" means the case was green against `f707dbcc20`'s check, before the fix (fixer A's red-first run:
22 red, every "already" row green). Every pointer in this table goes red under a mutation of the rule it names: the D-9997
rule, D-9970's replace rule, the merge read, the `skills/` carrier and the case of the default files (the rows above).

| Key × default | Answer | Pinned by |
|---|---|---|
| `skills: "./sk"` × a hooked root `SKILL.md` (the review's case) | was a hole, now read and listed | check "1a. skills naming another folder, beside a hooked root SKILL.md (the review's case)"; store "1a. skills naming another folder (the review's case)" |
| `skills: []` × a hooked root `SKILL.md` | was a hole, now read and listed | check "1b. skills as an empty list, beside a hooked root SKILL.md"; store "1b. skills as an empty list" |
| no key, a `skills/` folder × a hooked root `SKILL.md` | was a hole, now read and listed | check "1c. no skills key, a skills/ folder beside a hooked root SKILL.md"; store "1c. no skills key, a skills/ folder"; and, through a plugin.json, the D-9970 block's "a root SKILL.md is always listed and its hooks are always read, beside skills/ too" (which had pinned the hole: it asserted no hook) |
| `skills: "./sk"` × a root `SKILL.md` whose frontmatter is not read (a flow form, a frontmatter that does not close) or whose text is not carried | was a hole (accepted), now refused `manifest-unreadable` | check "manifest-unreadable: a root SKILL.md beside a skills key, through <way>, whose frontmatter is not read or whose text is not carried" |
| `skills: "./SKILL.md"` | already read, a skill named as the plugin, not listed again | check "a root SKILL.md a skills key names is a skill, listed under skills and not again as another place" (all three ways in one case) |
| `skills: "./sk"` × a root `skill.md` (another case) | already unmeasured: an entry the check does not know, its hooks not counted | store "a root skill.md in another case, beside a skills key: an entry the check does not know, so stored unmeasured" (all three ways in one case) |
| `skills: "./sk"` × a hooked `skills/b/SKILL.md` | already read (`skills` adds) | check "1d. skills naming another folder, beside skills/ holding a hooked skill" |
| `agents: "./ag"` × a hooked `agents/x.md` | already refused, the default named | check "2. agents naming another folder, beside a hooked agents/x.md" |
| `commands: "./cm"` × a hooked `commands/x.md` | already refused | check "3. commands naming another folder, beside a hooked commands/x.md" |
| `hooks` inline, and `hooks: "./h.json"`, × `hooks/hooks.json` | already read (merge) | check "4a. hooks inline, beside hooks/hooks.json" and "4b. hooks naming another file, beside hooks/hooks.json" |
| `mcpServers` inline × `.mcp.json` | already read (merge) | check "5. mcpServers inline, beside .mcp.json" |
| `outputStyles: "./os"` × `output-styles/` | already refused | check "6. outputStyles naming another folder, beside output-styles/" |
| `monitors` by path, `monitors` inline, and `experimental.monitors` by path × `monitors/monitors.json` | already refused | check "7a. monitors naming another file, …", "7b. monitors inline, …" and "7c. experimental.monitors naming another file, beside monitors/monitors.json" |
| `lspServers: "./l.json"` × `.lsp.json` | already read (merge) | check "8. lspServers naming another file, beside .lsp.json" |
| `workflows: "./wf"` × `workflows/` | already refused | check "9. workflows naming another folder, beside workflows/" |
| `themes` and `experimental.themes` by path × `themes/` | already refused | check "10a. themes naming another folder, beside themes/" and "10b. experimental.themes naming another folder, beside themes/" |

The root `SKILL.md` was the only hole, in three shapes: a `skills` path, an empty `skills` list, and a `skills/` folder with
no key at all.

## 3. Mixed versions

Each row was read against the code in fix round 1 (the plan's table has the same rows). The start door first needs a seeded
store (`seed-first`, D-9971) whatever the boxes are.

| Server | Fleet box | Test box | What answers |
|---|---|---|---|
| this wave | agent older (its `ready.ops` lacks `testbox-kit`) | any | The server answers `no-op` without sending anything, so the fetch ends `refused` `fleet-not-ready` ("The fleet box is not ready to take packages yet."). Confirm is never reached |
| this wave | agent this wave, `ccd caps` without `kit-install-v1` (an older ccd) | this wave | Fetch and check work and the row reads `checked`. Confirm is refused `fleet-not-ready` before the step-up, any release or any pull |
| this wave | this wave | older (does not know `kit.submit`) | The box closes the connection with the policy code 1008 and the fetch ends `refused` `box-unsupported` ("The test box is too old to fetch packages."), after which the lane sends the drop to a box that kept nothing. That box does not know `kit.act` either, so it refuses the drop's frame with 1008 too, which the agent reads as `box-unsupported`: the drop is sent once, logged, never retried. Any other close with no `kit.state` is `transport`, and the fetch ends `refused` `fetch-failed` (the test box could not be reached) |
| this wave | this wave | older (its check lacks `lspServers`, `monitors`, `otherLocations`, `unknownEntries`, `outputStyles` (D-9996) or a package's `manifestName`) | The check is refused by the one strict reader, so the fetch ends `refused` `box-unsupported`, nothing is checked or stored, and the box's kept tar is dropped. No stored row needs a migration |
| older | this wave | any | Nothing sends `testbox-kit` or `kit-pull`. An older server ignores the cap line |
| this wave, local mode (`CCRC_FLEET` not `remote`: no agent link) | none | any | `localIO.testboxKit` answers `no-op` (`server/src/io.ts`), so every start's fetch ends `refused` `fleet-not-ready` ("The fleet box is not ready to take packages yet."), which on a server with no agent link reads as "update the fleet box". Nothing is sent and no package or check is stored (the install row is kept, `refused`); a package is installed only through a server in remote mode |
| this wave | this wave | older (knows `kit.submit`, not `kit.act`) | Cannot happen: the four frames ship together in one box build. Were it to, the release is closed on with 1008 and Confirm records `delivery-failed` `box-unsupported`, with no pull run and nothing placed. A release closed any other way is `delivery-failed` `box-unreachable`, its outcome unknown, and a second Confirm re-runs it |
| this wave | this wave | this wave | as designed |

Update the fleet box first, then the server, as `overlord rollout` does: it moves those two boxes only and names no test
box. The test box is moved by its own path: its tool sync (the console's button, or `ccrc-api testbox tools-sync`, which
`ccrc update` also sends) switches its installed tree to the fleet host's release, and `ccrc testbox-admin apply-release`
then re-runs that tree's installer. Do that before the first install, since a test box that has not taken this wave's
build answers `box-unsupported`.

## 4. Installing the first package, and giving it to workers and reviewers

You do this from the console. Have the repository as `owner/repo` and, for a skill, the folder's path inside it. The
examples below use `owner-a/repo-a`, a package called `pkg-a` and a marketplace called `market-a`.

1. Open the Kit page. Find the part titled **Install a package**.
2. Choose **What the source is**:
   - **A repository** holds a plugin, or a plain skill folder. Fill **Repository (owner/repo)**, for example
     `owner-a/repo-a`. For a skill that sits in a folder, fill **Path inside the repository (optional)**.
   - **A plugin in a marketplace** needs the **Repository (owner/repo)** and the **Plugin** name, for example `pkg-a` in
     `owner-a/repo-a`.
   - **A whole marketplace** needs the repository only, and installs every plugin it lists.
   - For a third-party skill, use **A repository** and give the skill folder's path. The package is then stored under the
     folder's name, packed as a package with one skill.
   - **Branch, tag or commit (optional)** pins a ref. Blank means the default branch. The version the store records is the
     first 12 hex of the commit that was fetched.
   If the store has not been seeded yet, the part says "Apply the seed first. Until the store is seeded from the account
   homes, a package cannot be installed." and **Check it** is held. Apply the seed in the Seed part of the same page once
   (a seed of homes with no plugin counts), then come back.
3. Press **Check it**. The page says "The test box is fetching and checking the package." This takes a short while.
4. Read the confirm screen. It lists each package, its skills, agents, commands, hooks, MCP servers and scripts, and its
   size. Skills, agents and commands are listed by name for the direct children of `skills/`, `agents/` and `commands/` (and
   of the paths the manifest names); nested ones (`agents/sub/x.md`, `skills/s/deep/SKILL.md`) are read for hooks, and an
   unreadable one is refused, but they are not listed by name (follow-up `kit-check-nested-names-1`). Read these lines with care:
   - "This package has a hook. A hook runs in every session that has the package."
   - "This package declares parts the check does not read: <names>. They may run code in every session that has the
     package."
   - "This skill folder was packed as a package with one skill."
   - "This package starts a language server or a monitor. Each runs a command in every session that has the package."
     The rows **Language servers**, **Monitors** and **Other places Claude Code loads** (output styles, workflows, themes,
     a root skill file) show what else Claude Code would load from the package. Scripts under `bin/` are listed too, and
     they are on the command path while the package is enabled.
   - "This package holds output styles: <places>. An output style can apply itself to every session that has the package
     and replace its instructions." appears when the package has an output style (D-9996).
   - "The marketplace lists this plugin as <name>; its own manifest calls it <name>, the name a session shows for its
     skills." appears when the two names differ.
   A package with a language server, a monitor, a script or an output style is stored with its parts as unmeasured, so it
   reaches no Overlord role layer (the same rule as a hook).
   If a refusal shows instead (for example "The package is larger than the store takes (64 MiB or 2,000 files)."), nothing
   was fetched past the check and nothing is stored.
5. If the source is new, the box **Trust <source>** is shown with "This source is not trusted yet. You can trust it now; you
   will not be asked again for it." Tick it to trust the source in the same act. A package from a source you do not trust
   may still be stored, but it reaches no session until the source is trusted.
6. Press **Install**. The page asks for your passkey when the act widens anything: trusting the source, an update of a
   package a layer already names (the page then says "This is an update. Sessions whose layers name <name> get this
   version at their next launch."), or a package a programme's flow already draws on. The flow case asks for the passkey and
   shows no reason line, because the screen cannot see a flow (`KitInstallPart`'s header). A first install of a package that nothing names takes no passkey beyond being
   signed in. If it asks, confirm with the passkey and press **Install** again.
7. The page says "The package is being placed in the store." and then "Stored. Add it to a role or project layer to give it
   to sessions." The package is in the store and in the catalogue. No session has it yet.
8. In the same Kit page, open the layers. Open the **worker** role layer. Press "Add a package…", choose the package, and
   save ("Saved."). Do the same for the **reviewer** role layer. Do not add it to the coordinator role layer: coordinators
   are not given the package. A project layer also works for one project only.
9. Sessions get the package at their next launch. A session already running keeps what it started with.

**Not now** declines: "Declined. Nothing was stored." and the box drops its copy at once. An install you leave alone
expires after 24 hours ("This install waited too long and expired. Start it again.").

## 5. When a lane already holds the same version with other files

A plugin with no manifest version is stored under the first 12 hex of its commit. Claude Code's lanes use the same form.
So a lane that already installed the package at that commit may have staged the same `name@version` in an earlier update.

On Confirm the fleet box compares the two copies, first the file listing, then the digests. The same files answer `kept`:
the catalogue records the version the store already holds. Other files refuse, and the store is not changed. The page says:
"The store already holds a different copy of that package version." (`kit-store-differs`). The cause is a file one side has
and the other has not: a `.git` or other untracked file in the lane's copy, or a line-ending conversion from that home's own
git config.

**Remedy (Decision 14):** install the package at another commit, a newer branch, tag or commit in **Branch, tag or
commit**. That is a new version and is stored beside the old one. The lane's copy stays, as every stored version does until
follow-up `kit-store-collect-1`. The store never rewrites a version.

**What was measured (Task 6), and its limit.** In a fixture home, a repository was cloned and the plugin directory at the
commit was copied to a lane's plugin cache path and staged. A tar of the same commit, built the way the box builds it, was
then pulled. The same files gave `kept` and left the store's tree hash unchanged. A lane copy with one extra untracked file
gave `kit-store-differs` and left the store unchanged. **The limit:** the lane copy was made by the test, a copy of a
clone's plugin directory, not by Claude Code. So this measures our side of the comparison, not whether Claude Code's own
copy matches byte for byte. That stays open until a real lane is compared.

## 6. Limits an operator can meet

- **A large repository refuses `over-size`.** The cap is on the whole fetched tree, not on one package: 64 MiB of regular
  files or 2,000 files. A marketplace repository with many plugins can refuse although one plugin in it is small. Nothing is
  checked out past the bound.
- **The pull runs under the agent's 60 second bound.** A package near 64 MiB needs about 1 MiB a second, so delivery may
  fail (`delivery-failed`). The box still holds the released tar, and a second **Install** (Confirm) retries within the
  day. A pull of a version already placed answers `kept`.
- **One unreadable stored template row refuses the whole Flows list.** `GET /api/flows` answers 503
  (`template-source-unreadable`) rather than show a list that silently leaves templates out. This was chosen: it fails
  closed.
- **Expiry relies on the test box's reaper.** An unreleased install is dropped 24 hours after its check, within about a
  minute, by the box service's reaper. A released one is kept 26 hours as a backstop for a drop that never arrived.
- A marketplace plugin whose files live in another repository is refused `external-plugin-source` (follow-up below).
- A package whose manifest shows a key the check cannot read is shown with the "parts the check does not read" line and is
  stored with its parts as `unmeasured`, so it reaches no Overlord role layer.
- The fleet box must be on this wave's build, and so must the test box. Section 3 shows what the page says if not.
- A marketplace repository's bound is the sum of what each package packs, so a plugin at the repository root beside nested
  plugins counts the nested files twice and can refuse `over-size` sooner than the tree's size suggests.
- A package whose files include a link on any path the check reads (a default folder, a skill folder, `.claude-plugin`) is
  refused `manifest-unreadable` naming the path; the check never follows a link. A link whose target the pull refuses (it
  leaves the package, or names a path the store cannot hold) is refused `unholdable` instead when it sits at a path the
  check reaches after `readManifest`: a default component directory, a path under one or a manifest-named path (`checkLinks`
  runs before `refuseDefaultLinks`, so the target rule answers first). A link at `.claude-plugin`, on the way to the manifest,
  or at `marketplace.json` answers `manifest-unreadable` whatever its target, because `readManifest` refuses it first
  (`refuseLinkOn`, before `buildPlugin` reaches `checkLinks`). Both words refuse before any byte moves, and the detail
  names the path.
- A part name that fails `isShowableName` (a bidi override, an invisible filler, an unassigned code point, a lone mark) is
  refused `unholdable`. The rule reads the Unicode tables of the Node build that runs it, so the test box's engine and the
  server's may differ on a code point assigned in a newer Unicode version: the box decides, and the server's reader
  re-applies the rule only through `readKitCheck`'s name bounds, so a name one engine shows and the other does not can be
  refused on one side only (follow-up `kit-install-unicode-1`).

### What an unknown key does, file by file (D-9973)

Each row's reading is pinned by a case in `server/test/kit-check.test.ts`, in its block "an unknown key, file by file",
unless the row's pointer below names another place. Every pointer here was measured in fix round 5 by a mutation of the guard
it names, which turned its case red (section 2, the rows marked "pointer"), except the empty-name pointer: dropping its
`n.length === 0` test alone turns nothing red, because the showable test already refuses an empty name, so its case goes red
only with the `unreadKeys` arm skipped or with both tests dropped together (re-measured in fix round 6). Row 1's refusal of a key the screen cannot show
is pinned in that same block by the three cases "plugin.json: … is refused unholdable, naming the unread keys" (an invisible
key, an empty key and a key of 257 UTF-16 code units, one case each), and its bound of 2,000 at the reader by
`server/test/kit-install-vocab.test.ts` ("refuses more unread keys than a part list may hold"). Row 3's hooks file that a
manifest names is pinned in that file's block "a manifest hooks or mcpServers named by path" ("manifest-unreadable: a
manifest-named hooks file holding modules beside hooks, naming the key and the path"). The test box's own refusal of a check
with more than 2,000 unknown keys (`agent/src/testbox/kitFetch.ts`, which answers `unholdable`) has no test of its own:
without it, the package would reach the console as `box-unsupported` instead, and nothing would be stored either way
(follow-up `kit-install-unread-bound-1`).

| File | An unknown key |
|---|---|
| `plugin.json` (the manifest) | listed in `parts.unreadKeys`: the package is stored unmeasured and the screen says it "may run code". Refused `unholdable` when a key's name is one the screen cannot show, by `refuseUnshowable` (`shared/kitCheck.ts`), which applies to `unreadKeys` as to every part list: an empty name, a name longer than 256 UTF-16 code units (`KIT_CHECK_LIMITS.partNameChars`), or a name `isShowableName` (`shared/kitInstall.ts`) refuses. That predicate refuses a name holding any character of `UNSHOWABLE`'s classes, a control character (Cc), a format character (Cf: zero-width characters, bidi overrides and isolates), a line or paragraph separator (Zl, Zp), a default-ignorable, unassigned (Cn), private-use (Co) or surrogate (Cs) code point, or one of the invisible fillers U+115F, U+1160, U+3164, U+FFA0 and U+2800 (U+FE0F directly after an emoji-class character excepted), and a name with no visible base character (only marks, spaces and separators). Also refused `unholdable`: more than 2,000 unknown keys (`KIT_CHECK_LIMITS.partNames`, the bound of every part list in `readKitCheck`), which the test box's fetch refuses when it reads its own check through that reader before the check leaves it (`agent/src/testbox/kitFetch.ts`) |
| the manifest's inline `hooks` | beside a `hooks` wrapper: refused (only `description` is allowed); with no wrapper every key is an event and must be a list, else refused |
| `hooks/hooks.json`, or a hooks file the manifest names | refused: only `hooks` and `description` are allowed; the detail names the key and the path |
| `.mcp.json`, `.lsp.json`, or a servers file the manifest's `mcpServers` or `lspServers` names | beside a wrapper: refused; flat, every key is a server and must be an object, else refused |
| `monitors/monitors.json`, a monitors file the manifest's `monitors` names by path (read by the same rule, `monitorNames`' `fromFile`), or inline monitors | beside a `monitors` wrapper: refused; flat, every key is a monitor object, else refused |
| `marketplace.json` | a top-level key is ignored; a key of a plugin entry the check does not know is listed in `unreadKeys` |

### The sentences fix round 1 added

| Where it shows | Word | What the operator reads, and what to do |
|---|---|---|
| start door, install part | `seed-first` | "Apply the seed first. Until the store is seeded from the account homes, a package cannot be installed." Apply the seed on the Kit page, then check the package again |
| failed delivery | `seed-first` | "The store has not been seeded yet. Apply the seed first, then confirm this install again." The package bytes were placed; apply the seed and press Install again, which answers `kept` and writes the row |
| refused fetch | `check-mismatch` | "The test box checked something other than what was asked for, so nothing was installed." Check the repository, plugin name and path you typed, and try again. The box's copy is dropped |
| refused fetch | `store-unreadable` | "The kit store could not be read to check the source name, so nothing was installed." Read the Kit page's store note; try again once it reads. The box's copy is dropped |
| refused fetch | `source-name-taken` | "That source name already stands for a different repository." The box's copy is now dropped too |
| refused fetch | `box-unsupported` | "The test box is too old to fetch packages." Also what a test box that predates this wave's check answers; its copy is dropped |
| failed delivery | `kit-disk-full` | "The fleet box ran out of disk space while copying the package." Free space on the fleet box and press Install again; a version already placed answers `kept` |
| failed delivery | `kit-place-failed` (the fleet host's `testbox-admin` log line says `copy-unreadable`) | "The package could not be placed in the store." A version already in the store could not be compared with the unpacked copy (its listing or digest could not be read), so nothing was changed; press Install again. It is no longer reported as "The store already holds a different copy" |

## 7. Follow-ups

| Slug | What |
|---|---|
| `kit-install-external-1` | A marketplace entry whose source is another repository or a URL is fetched as its own pinned source, not refused |
| `kit-store-collect-1` | (carried from wave 24) a version no pin and no layer names is removed; an update now leaves the old version behind by design |
| `kit-install-drop-1` | A fetch that ends on a lost link or a timeout sends no drop (the box may or may not hold a tar, and is perhaps unreachable); its reaper removes what remains at 24 h. Fix round 1 sends the drop where the box has kept the tar: after a check came back and any refusal or error on this side (the `runFetch` catch included), and after a record-time `source-name-taken`, where no later Confirm can succeed (no door changes a source row, so a later Confirm of that install answers `kit-tar-absent`). A record-time `seed-first` keeps the tar on purpose: apply the seed and Confirm again. The bytes a refused record leaves placed in the fleet box's store stay there. **A drop is also sent after every `box-unsupported`**, including a 1008 close on `kit.submit` where the box kept nothing (the lane cannot tell it from an older box's refused check): harmless, since that box refuses the drop's frame with 1008 too, which the agent reads as `box-unsupported`, and the drop is sent once, logged and never retried (fix round 3, F4: the code is kept, the text corrected; fix round 4, F2: no absent answer comes back, the frame is refused) |
| `kit-check-loader-census-1` | (D-9980, the round 3 review's whole-branch pass) The default and inert tables (`PLUGIN_DEFAULT_DIRS`, `PLUGIN_DEFAULT_FILES`, the inert list) are measured against Claude Code's documentation, and each review round has found another entry missing. Measure them against Claude Code's own loader, not only its documentation, and name every root file it loads by name. Fixer A's search for one other than `settings.json` and `CLAUDE.md` was narrow and inconclusive, not a measured "no" |
| `kit-check-frontmatter-name-1` | (F11) The confirm screen names a skill or agent by its folder or file name, while Claude Code names it by the frontmatter `name:`, which the check never compares (`frontmatterEvents` already reads the first 4 KiB). A display spoof inside the plugin's own namespace. Not covered by `kit-check-nested-names-1` or `kit-plugin-name-clash-1` |
| `kit-install-copy-unreadable-1` | A present version whose source cannot be read answers `kit-place-failed` at the console (the library's word `copy-unreadable` is in the fleet host's log only); a word of its own needs a new admin code through both vocabularies |
| `kit-install-code-parts-1` | A package with a language server, a monitor or any listed script (an executable file anywhere, a file under `scripts/` or `bin/`, or a workflow file) is stored `unmeasured`, so the Overlord's role layer refuses it as `overlord-hook`, which over-refuses a package whose only code is an executable helper in a skill. A finer store summary (carrying those lists) would let the rule refuse only what runs unasked |
| `kit-install-keycap-1` | M10's predicate keeps an emoji with U+FE0F but refuses a keycap or ZWJ emoji sequence in a part name; a sequence-aware reader would show them |
| `kit-install-unicode-1` | `isShowableName` reads the running engine's Unicode tables, so the test box (which decides) and the server (whose `readKitCheck` re-applies the rule) can disagree on a code point newer than one engine's tables. A pinned code-point table in `shared/` would make both sides agree. Also open: a refusal detail that names a package path (for example the path a link sits at) still echoes that path as the box read it, so an invisible or bidi character in it reaches the detail line; only part names and submodule paths go through the showable rule. Widened by the round 2 review (F19): a refusal detail also echoes a JSON key (a hooks, MCP, LSP or monitors file's, and the manifest's) and a frontmatter line as the package wrote it; the agent's `sayable` strips control characters only. The screen renders details as React text (no raw HTML, no log path), so this is a documentation point |
| `kit-install-mods-1` | (D-9973) A hooks file that carries a `modules` key is a mod: a plugin that runs JavaScript in every session. The check refuses it today, since the confirm screen cannot show it; a later wave lists and shows mods instead of refusing them |
| `kit-manifest-keys-1` | (F7, first half) Documented, harmless manifest keys that `MANIFEST_KEYS` does not name (`$schema`, `displayName`, `metadata`, `icon`, `defaultEnabled`, `engines`, `network`, the support and policy URLs) land in `unreadKeys`, so the screen says the package "may run code" and it is stored unmeasured, which trains the operator past the warning. Some keys that look like data, such as `dependencies`, `userConfig`, `channels` and `types`, can pull in code, so each needs its own reading before it joins the list |
| `kit-hooks-file-keys-1` | (D-9973) A hooks file's harmless keys other than `hooks` and `description`, such as `$schema`, are refused today (fails closed). Each needs its own reading before the hooks-file rule allows it |
| `kit-check-case-1` | The check reads its default locations by exact case. On a fleet box whose filesystem ignores case, Claude Code could load a `Hooks/hooks.json` the check never read. Measure whether any fleet box is such a box, and if one is, refuse a package holding a case variant of a default location |
| `kit-check-link-words-1` | A link whose target holds a backslash is refused with words that say its name holds one; the refusal is right, only its words are off |
| `kit-install-unread-bound-1` | (Fix round 4 re-review, m1) The test box refuses a check its own reader would refuse, such as one with more than 2,000 unknown keys, as `unholdable` (`agent/src/testbox/kitFetch.ts`), and no test reaches that refusal. Deleted, the package would reach the console as `box-unsupported` instead; nothing is stored either way. Add a fetch-side case |
| `kit-install-code-parts-1` (widened, D-9974) | Also: a `workflows/` script (or a file under a path the manifest's `workflows` names) is a code part like a script, an LSP server or a monitor, so a package that carries one is stored unmeasured and refused for the Overlord role. That over-refuses a package whose workflows are inert; a finer store summary would let the rule refuse only what runs unasked |
| `kit-check-nested-names-1` | (F5) Direct children of `skills/`, `agents/` and `commands/` are listed by name. Nested agents, commands and skills (`agents/sub/x.md`, `commands/db/migrate.md`, `skills/s/deep/SKILL.md`) are read for frontmatter hooks, and an unreadable one is refused, but their names are not listed. Listing them would show every part the session loads |
| `kit-store-copy-word-1` | (F15) Any `cp -a` failure in the store library sets the stop word `disk-full`, which the console says as "ran out of disk space"; a permission or I/O error gets the wrong sentence. It is still a refusal and places nothing. A word per cause needs a new admin code through both vocabularies |
| `kit-install-extra-folder-1` | (F16) An extra, empty top-level package folder in the tar adds no listing line, so the listing hash matches and `_kit_store_place` places it before the server's `placedMatchesCheck` refuses. Only a test box that lies would send it, and the orphan folder reaches no session (ccd composes one plugin directory per pinned name and version) |
| `kit-plugin-name-clash-1` | (F17) Nothing compares plugin names across store entries. A repository package whose manifest names itself like an installed one shares the session-visible name, and Claude Code registers the hooks of only one of two same-named plugins. It needs a layer edit and a trusted source, each behind a step-up |
| `kit-seed-measured-rule-1` | (Review 6469, F3; filed by the coordinator in the programme ledger, not this wave's work) The seed writes a package's catalogue parts measured from ccd's census of a plugin already enabled in an account home, a second writer of `kit_packages.parts` that does not apply the rule `CATALOGUE_PARTS` states for an install, so such a plugin with, for example, an output style, a monitor or frontmatter hooks can be seeded measured. The seed predates this wave, and this wave does not touch it. One writer of the measured or unmeasured rule is wanted |
| `kit-install-templates-shown-1` | (F18) A package's `flows/*.json` templates (at most 16, 64 KiB each) are stored at Confirm and listed in the Flows catalogue whatever the source's trust, but the confirm screen does not show them. Text becomes a prompt only after the operator copies it and publishes (a step-up, and the copy is masked) |

Observations from the round 2 review that need no work (F9, F10): several link guards overlap (removing one of them reds nothing, because another refusal catches the same link, and nothing gets through); and the pull's half of the shared link table asserts only `kit-member-refused`, since `_tba_kit_tree_ok` repeats the empty, absolute, control-character and climbing rules of `_tba_kit_members_ok`, so one bash arm's mutation is masked by the other for those rules. "Agree" for the link rules means a shared table, as D-9960 says.

Fix round 1 fixed M1 and M9 (D-9957) rather than listing them.

**The skipped tests.** Two files in the kit area skip a case, and neither is a kit install case that is switched off.
`server/test/secret-mask.test.ts` has one perf-only case, `it.runIf(process.env['CCRC_PERF'] === '1')`, which runs only
under `CCRC_PERF=1`; it is the one skip in the review's server group 2, the file is one this branch touches, and the same
case stands on `origin/main`. `server/test/kit-store-stage.test.ts` has two locale cases, `skipIf(EN_US_LOCALE === undefined)`,
which run wherever an `en_US` UTF-8 locale is installed. `testbox-kit-pull.test.ts`'s I1 locale case runs there too (105 cases,
none skipped, on the test box and locally). The `canRead000` cases skip only as root, and the testbox-admin suites'
`HAS_KEYGEN` groups only without `ssh-keygen`.

## 8. Left for the coordinator

- CLAUDE.md's box-token bullet names the four install doors and `KIT_INSTALL_DOORS`: that sentence and its census case
  landed in commit 60d7f33b (`CLAUDE.md`, and `server/test/box-token-census.test.ts`, where the kit-doors union includes the
  install doors and the install doors' own describe checks `kit/installRoutes.ts` against `KIT_INSTALL_DOORS` in both
  directions). The case runs; it is no longer skipped. Nothing is left here for it.
- The wave's ledger-PR amendment of the spec's "the existing capture delivery copies it" (D-9954).

Deferred minors a later wave should pick up:

- A source-name clash found only at record time (`recordInstall`'s re-check) comes after the bytes are placed; the lane's
  own check before Confirm already refuses a clash standing at that time (final review M3, ruled: left as it is).
- A `lost` pull can still place after a Decline, though no catalogue row is written, so no session gets it (final review M6,
  ruled: left as it is).
- Frames `kit.*` are accepted under the test box token, which sessions can read: only an agent-held credential would make the
  release marker a wall (final review M5).

- The reply reader ignores the agent envelope's `ok` (`readTestboxKitReply`).
- The 32-hex and 64-hex rules are written in parallel in `shared/kitInstall.ts`, `shared/testbox.ts` and
  `shared/agent-protocol.ts`.
- An unknown manifest key that is empty, longer than 256 UTF-16 code units or holds an invisible or bidi character is refused
  `unholdable` by the decider (`refuseUnshowable` walks `unreadKeys`; pinned since fix round 5, section 6's row 1), the same
  rule `readKitCheck` applies; the whole check fails closed, so a package with such a key is not installable (the Unicode-table caveat is `kit-install-unicode-1`).
- The names of the files the check reads by default (`hooks/hooks.json`, `.mcp.json`, `.lsp.json`) are matched
  case-sensitively, and so are the `skills/`, `agents/` and `commands/` folders when the check lists parts. The hook read's
  carrier regexes carry `/i` on the whole path, folder included (`SKILL.md`, a `.md` file under `agents/` or `commands/`), so
  `Agents/x.md` is read for frontmatter hooks, and refused when that frontmatter cannot be read, but is not listed as an agent.
  On a fleet box whose filesystem ignores case, Claude Code could load a `Hooks/hooks.json` the check never reads; whether any
  fleet box is such a box is unmeasured (follow-up `kit-check-case-1`).
- A failed `for-each-ref` folds to `not-found`; a very large history answers the `over-size` word for its ancestry check;
  the chmod-000 tests run non-root only.
- A lane copy whose link target does not resolve passes on the lexical check alone, with no test for that branch. Directory
  entries do not count toward the 2,000-entry limit (the 100 MiB tar cap bounds them). The tar helper reads the file four
  times. The tar header's stored checksum parse is slightly lenient.
- A `kit-pull` that places nothing should refuse `kit-place-failed` (unreachable behind the release gate).
- No `kit_events` row records a catalogue move at install (needs a migration).
- `GET /api/kit/installs` returns full checks, template texts included, for up to 20 rows: consider a lighter list view.
- The race tests accept three loser error words; a skill need with no source is matched by plugin name only.
- The pwa has no sentence for `template-source-unreadable` (the generic word shows), and the install part has a generic
  fallback for a refusal word in neither map. The role radiogroup is labelled twice.
- A hide of a built-in template refuses 503 on an unreadable package source.
- A secret-shaped id or key in a masked package copy fails only at Publish, not at create.
- A `whitelist-subset` layer 4c row for the separate-module `testbox-kit` op (its own source scan stands in for it).
- `shared/kitCheck.ts`'s class fields were made explicit for the pwa's `erasableSyntaxOnly` (carried, done in `b5c9219`).
- Run `typecheck-tests` and the full shellcheck ratchet on a quiet box: they could not finish in the test-box runs of
  Tasks 1, 5, 6 and 10 and were measured by hand or by plain `tsc`.
