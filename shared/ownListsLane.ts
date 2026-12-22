// The own-lists capture lane, DECIDED (Overlord own lists W2; spec `docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md`
// section 4.3). Ring L1 policy, context C3 (Session Conversation): pure deciders, imports only `shared/` siblings and nothing
// from `node:*`, because the front end bundles these files. The server computes `launchDigestOf` (which needs `node:crypto`)
// and passes the digests in; `server/src/buildCaptureLane.ts` acts on these answers and decides nothing of its own:
// - `nextOwnListsJob`: which (build) to send next, for the one role the lane captures;
// - `ownListsTryOutcome`: what a sent try counts toward on its row (a fault, an unread or neither);
// - `ownListsToStore`: what a result its one reader accepted becomes in `claude_build_own_lists`, or why nothing is stored;
// - `ownListsViewsOf`: each build's standing for the builds read, with no names;
// - `ownListsServedOf`: the Overlord's captured lists for one digest, the one rule the sandbox check's expected surface reads.
//
// IT NEVER TOUCHES BUILD TRUST. An own-lists row lives in its own table, and the trust predicate has ONE owner,
// `deliveryLane.ts#trustedBuildsNewestFirst`.
import { compareClaudeVersions, isClaudeVersion } from './claudeVersion.js';
import { BUILD_CAPTURE_FAIL_CEILING, captureRetryAfterMs, type ClaudeBuildRecord } from './claudeBuildTrust.js';
import { trustedBuildsNewestFirst } from './deliveryLane.js';
import type { DeliveryNotSent } from './deliveryResult.js';
import { FLEET_ROLES, type FleetRole } from './fleetRoles.js';
import type { ClaudeCodeOwnLists } from './overlord-sandbox.js';
import { everyOwnListsCheckClean, type OwnListsCaptureResult, type OwnListsEvidence, type OwnListsWord } from './ownListsResult.js';

/** The one role the lane captures (spec 4.3, "Only the Overlord's row"). */
export const OWN_LISTS_LANE_ROLE: FleetRole = 'overlord';

/** One row of `claude_build_own_lists`, as the store reads it. A row that holds only attempts has every result field null. */
export interface OwnListsRow {
  readonly build: string;
  /** The profile digest the row is keyed by. */
  readonly digest: string;
  readonly role: FleetRole;
  /** The recipe version of the stored result. */
  readonly version: string | null;
  readonly word: OwnListsWord | null;
  /** Listed only, the profile's names already subtracted. */
  readonly skills: readonly string[] | null;
  /** Listed only, the profile's names already subtracted. */
  readonly agents: readonly string[] | null;
  /** Listed only. */
  readonly builtInTypes: readonly string[] | null;
  readonly evidence: readonly OwnListsEvidence[] | null;
  readonly at: number | null;
  /** Own-lists jobs that went out; a try that sent nothing is not counted. */
  readonly attempts: number;
  readonly lastAttemptAt: number | null;
  readonly notSent: DeliveryNotSent | null;
  /** Sent tries the box gave no answer to ({@link ownListsTryIsFault}: no result, a deadline, a lost link or an op error) since
   *  the last stored result, under recipe version {@link OwnListsRow.faultVersion}: the retry bound's count. An answer whose
   *  result this side's reader refuses (`unread`) is no fault and is not counted. */
  readonly faults: number;
  readonly faultVersion: string | null;
  /** Sent tries whose answer this side's reader refused (`unread`, {@link ownListsTryOutcome}) since the last stored result, under
   *  recipe version {@link OwnListsRow.unreadVersion}: the unread bound's count (review 6176 F2). It never gives a build up and
   *  counts no fault; at the bound {@link nextOwnListsJob} passes over the build while it waits its spacing. */
  readonly unreads: number;
  readonly unreadVersion: string | null;
}

/** What the lane passes in: the server's current profile digest per role and the current recipe version. */
export interface OwnListsCurrent {
  readonly digests: Readonly<Partial<Record<FleetRole, string>>>;
  readonly version: string;
}

/** A row holds a CURRENT capture: the current recipe version, word `listed`, both name lists and a time. */
export function isCurrentOwnLists(r: Pick<OwnListsRow, 'version' | 'word' | 'skills' | 'agents' | 'at'>, version: string): boolean {
  return r.version === version && r.word === 'listed' && r.skills !== null && r.agents !== null && r.at !== null;
}

/** THE ONE READ of the Overlord's captured own lists for one launch digest (spec 4.3, section 8; the reader switch): each build
 *  with a row of role {@link OWN_LISTS_LANE_ROLE}, this `digest`, a CURRENT capture ({@link isCurrentOwnLists}: the current recipe
 *  `version`, word `listed`, both lists, a time) AND evidence that is stored, non-empty and clean on every check
 *  ({@link everyOwnListsCheckClean}, the re-check a stored row gets because the table's writer is not its reader, M3), maps to its
 *  `{ agents, skills }`. A row that fails any of these is left out, so its build reads `unmeasured` (fail closed): the sandbox
 *  check's `ownLists` for the Overlord is this and nothing else. */
export function ownListsServedOf(rows: readonly OwnListsRow[], digest: string, version: string): ClaudeCodeOwnLists {
  const out: Record<string, { readonly agents: readonly string[]; readonly skills: readonly string[] }> = {};
  for (const r of rows) {
    if (r.role !== OWN_LISTS_LANE_ROLE || r.digest !== digest || !isCurrentOwnLists(r, version)) continue;
    // Stored, and every check named and clean: an empty list names none, so it fails the same rule (M3).
    if (r.evidence === null || !everyOwnListsCheckClean(r.evidence)) continue;
    if (r.agents === null || r.skills === null) continue;
    out[r.build] = { agents: r.agents, skills: r.skills };
  }
  return out;
}

/** The faults a row counts under `version`: its `faults` while its `faultVersion` is `version`, else none. With no current
 *  version (a server that binds none) no fault counts, since a stored `faultVersion` is a string or null and never equals
 *  `undefined`: the one place that rule is written. */
function countedFaults(row: OwnListsRow | undefined, version: string | undefined): number {
  return row !== undefined && row.faultVersion === version ? row.faults : 0;
}

/** The unreads a row counts under `version`: its `unreads` while its `unreadVersion` is `version`, else none. A row with no stamp
 *  (null: no unread sent since the column came, or none ever) and a row stamped under another version are treated ALIKE, as none
 *  counted: both mean no unread under the current recipe, and the bound only ever asks that. With no current version none counts,
 *  as for {@link countedFaults}. */
function countedUnreads(row: OwnListsRow | undefined, version: string | undefined): number {
  return row !== undefined && row.unreadVersion === version ? row.unreads : 0;
}

/** THE ONE GIVE-UP RULE (the trust lane's `captureStandingOf` reading of `BUILD_CAPTURE_FAIL_CEILING`): the row's counted faults
 *  under `version` have reached the ceiling; with no current version nothing is given up. {@link nextOwnListsJob} skips such a
 *  build, the lane tells once when a try moves a row from false to true, the builds read says it, and the Capture again door
 *  resets it; none re-derives it. */
export function ownListsGivenUp(row: OwnListsRow | undefined, version: string | undefined): boolean {
  return countedFaults(row, version) >= BUILD_CAPTURE_FAIL_CEILING;
}

/** Whether a sent try's answer is a BOX FAULT, the only thing the retry bound counts: the box gave no answer to a job that went
 *  out (it ended with no result, the request hit its deadline, the link was lost after the send, the id was already used, or an
 *  agent op failed), or the transport threw (the lane maps all of these to the one `unanswered` answer). An answer whose result
 *  this side's reader refuses (`unread`: most likely another release's shape, though a box-side fault in the same release
 *  meets the same test, `shared/ownListsResult.ts#ownListsResultUnread`; it is asked again at its spacing and leaves the row's
 *  earlier faults standing, so a later fault can still give the row up, but it never gives a build up by itself), a result
 *  that is skipped for another version or digest (release skew), one that is not an own-lists result, and one that is stored
 *  are no fault. The shape is structural because `shared/` cannot import the server's answer type. */
export function ownListsTryIsFault(answer: { readonly kind: string; readonly why?: string }): boolean {
  return answer.kind === 'unavailable' && answer.why === 'unanswered';
}

/** What a sent try counts toward on its row: a box `fault` (the retry bound's count), an `unread` (the unread bound's count) or
 *  `none` (a stored result, release skew, an answer that is not an own-lists result). The lane passes the word to the store's
 *  writer and decides nothing; the store applies it to a sent try only. */
export type OwnListsTryOutcome = 'fault' | 'unread' | 'none';
const OWN_LISTS_TRY_OUTCOME_MAP: Record<OwnListsTryOutcome, true> = { fault: true, unread: true, none: true };
/** D-6048 (ARCH-12): the runtime list, derived from the type (`SESSION_ROLE_MAP`'s idiom). */
export const OWN_LISTS_TRY_OUTCOMES: readonly OwnListsTryOutcome[] = Object.keys(OWN_LISTS_TRY_OUTCOME_MAP) as OwnListsTryOutcome[];

/** THE ONE WORD for a sent try (review 6176 F2): `fault` exactly when {@link ownListsTryIsFault} says so (the fault test is written
 *  there once), `unread` for an answer whose result this side's reader refused (the transport's `unread` answer), and `none` for
 *  every other answer. */
export function ownListsTryOutcome(answer: { readonly kind: string; readonly why?: string }): OwnListsTryOutcome {
  if (ownListsTryIsFault(answer)) return 'fault';
  return answer.kind === 'unread' ? 'unread' : 'none';
}

/** The own-lists job to send next, or null. Bounded to the builds a session runs (ruling K1, no back-fill of older trusted
 *  builds): the candidates are the trusted builds that are the newest trusted build (so a new profile is listed before any
 *  session moves) or one of `sessionBuilds`, the versions the live sessions run (null entries add nothing; a null, empty or
 *  all-null snapshot leaves the newest trusted build alone). An untrusted session build is never a candidate. Walks the
 *  candidates newest first: a build with a current row for the role's current digest is done; a build GIVEN UP (the retry
 *  bound, below) is skipped for the next candidate; a build whose last try is within `captureRetryAfterMs(faults)` of it makes
 *  the lane WAIT (null), unless it is AT THE UNREAD BOUND (below), when it is skipped for the next candidate instead; any other
 *  build is the job. A row of another digest or another role is not this role's row.
 *
 *  THE UNREAD BOUND (review 6176 F2): an `unread` answer (the box answered in a shape this side's reader refuses) is no fault
 *  and never gives a build up, so before this bound a head build that kept answering `unread` made the lane wait its spacing
 *  on every pass and no older candidate was ever asked. A row's `unreads` count the unread sent tries since its last stored
 *  result under one recipe version ({@link countedUnreads}); at `BUILD_CAPTURE_FAIL_CEILING` or more, a build inside its spacing
 *  window is passed over for the next candidate, and outside its window it is still the job. It counts no fault, is never given
 *  up, and is never asked before its spacing. The count is reset by a stored result (`recordOwnLists` zeroes it) and by a new
 *  recipe version (the stored `unreadVersion` no longer matches); the operator's Capture again leaves it.
 *
 *  KNOWN LIMIT: a head build that keeps answering `unread` is never given up by the unread bound itself. Below the bound (its
 *  first two unreads under a version) it still makes the lane wait its spacing, so an older candidate waits that long. At the
 *  bound the older candidates are asked while it waits, and it is asked again at each spacing. It stays `unmeasured` (fail
 *  closed) until a stored result that is current ({@link isCurrentOwnLists}: the current recipe version, word `listed`, both
 *  lists, a time) and whose evidence is clean ({@link ownListsServedOf}) reads it. A stored result of any other kind (another
 *  word, an unclean one) zeroes the count (`recordOwnLists`) but leaves the build `unmeasured`: it is retried at its spacing, and with
 *  the count back at 0 it holds the older candidates again until it has answered `unread` up to the bound once more. The
 *  other ways out do not end `unmeasured`: they only stop the head being asked, or holding older candidates. A later
 *  box fault reaches the retry bound and gives it up. A newer trusted build takes the head (it is then a candidate only while
 *  a session runs it). The recipe version moving resets its count but not its retry clock, so the lane waits out the spacing
 *  and asks it again, and it holds the older candidates again until it has answered `unread` up to the bound under the new
 *  version. A given-up, displaced or version-moved head stays `unmeasured` (`ownListsServedOf` needs a current `listed` row).
 *
 *  THE RETRY BOUND (review 6098 F1; the build-trust lane's own `BUILD_CAPTURE_FAIL_CEILING` and `captureRetryAfterMs`, no
 *  second mechanism): a build the test box keeps giving no answer to (a box fault, {@link ownListsTryIsFault}: only that
 *  counts, never an `unread` answer, release skew or an answer that is not an own-lists result) is sent at most three times, one hour and then
 *  two hours apart, under one recipe version ({@link ownListsGivenUp}). A row's `faults` count only while its `faultVersion` is the
 *  current recipe version. The count is RESET by a stored result of any word (`recordOwnLists` zeroes it, so a refused
 *  `unclean` row is retried at the hour as ever, F11), by a new recipe version (a new runner release: the stored
 *  `faultVersion` no longer matches) and per digest (a new profile is a new row). */
export function nextOwnListsJob(
  records: readonly ClaudeBuildRecord[], rows: readonly OwnListsRow[], at: number, current: OwnListsCurrent,
  sessionBuilds: readonly (string | null)[] | null,
): { readonly build: string; readonly role: FleetRole; readonly digest: string } | null {
  const digest = current.digests[OWN_LISTS_LANE_ROLE];
  if (digest === undefined) return null;
  const trusted = trustedBuildsNewestFirst(records);
  const run = new Set(sessionBuilds ?? []);
  for (const build of trusted.filter((b, i) => i === 0 || run.has(b))) {
    const row = rows.find((r) => r.build === build && r.digest === digest && r.role === OWN_LISTS_LANE_ROLE);
    if (row !== undefined && isCurrentOwnLists(row, current.version)) continue;
    if (ownListsGivenUp(row, current.version)) continue;
    const faults = countedFaults(row, current.version);
    if (row !== undefined && row.lastAttemptAt !== null && at - row.lastAttemptAt < captureRetryAfterMs(faults)) {
      if (countedUnreads(row, current.version) >= BUILD_CAPTURE_FAIL_CEILING) continue; // the unread bound: pass over, never wait
      return null;
    }
    return { build, role: OWN_LISTS_LANE_ROLE, digest };
  }
  return null;
}

/** What the lane stores for a result its one reader accepted. `store`: the row to write. `skip`: nothing is stored, and why. */
export type OwnListsStoreDecision =
  | { readonly kind: 'store'; readonly row: OwnListsToStore }
  | { readonly kind: 'skip'; readonly why: 'another-version' | 'another-digest' };
export interface OwnListsToStore {
  readonly build: string;
  readonly digest: string;
  readonly role: FleetRole;
  readonly version: string;
  readonly word: OwnListsWord;
  readonly skills: readonly string[] | null;
  readonly agents: readonly string[] | null;
  readonly builtInTypes: readonly string[] | null;
  readonly evidence: readonly OwnListsEvidence[];
}

/** Decide a result's storing, in order: another recipe version, another digest (or a role with no surface to compare) are
 *  skipped. A `listed` result is stored with the profile's own skills and reader types subtracted; any other word is stored
 *  with no names. */
export function ownListsToStore(result: OwnListsCaptureResult, current: OwnListsCurrent): OwnListsStoreDecision {
  if (result.version !== current.version) return { kind: 'skip', why: 'another-version' };
  const digest = current.digests[result.role];
  if (digest === undefined || digest !== result.digest) return { kind: 'skip', why: 'another-digest' };
  const surface = FLEET_ROLES[result.role].launchProfile.surface;
  if (surface === null) return { kind: 'skip', why: 'another-digest' };
  const base = { build: result.build, digest: result.digest, role: result.role, version: result.version, word: result.word, evidence: result.evidence };
  if (result.word !== 'listed') return { kind: 'store', row: { ...base, skills: null, agents: null, builtInTypes: null } };
  const readerTypes = Object.keys(surface.readerTypes);
  return {
    kind: 'store',
    row: {
      ...base,
      skills: result.skills === null ? null : result.skills.filter((s) => !surface.skills.includes(s)),
      agents: result.agents === null ? null : result.agents.filter((a) => !readerTypes.includes(a)),
      builtInTypes: result.builtInTypes,
    },
  };
}

/** One build's own-lists standing for the builds read: the stored word of the Overlord's row for the current digest, no names. */
export interface OwnListsView {
  readonly build: string;
  readonly word: OwnListsWord | null;
  readonly version: string | null;
  readonly at: number | null;
  readonly attempts: number;
  readonly lastAttemptAt: number | null;
  readonly notSent: DeliveryNotSent | null;
  /** The faults the row counts under the current recipe version (0 for another `faultVersion`, and with no current version). */
  readonly faults: number;
  /** The retry bound's verdict ({@link ownListsGivenUp}): the lane no longer asks the test box for this build under the current
   *  recipe version. The console words it and offers the operator's reset. */
  readonly givenUp: boolean;
}

/** The views of the rows with role {@link OWN_LISTS_LANE_ROLE} and this digest, newest build first, builds off the version grammar
 *  left out. `version` is the current recipe version: `faults` and `givenUp` are read under it (with `undefined`, as on a server
 *  that binds none, no fault counts and nothing is given up). */
export function ownListsViewsOf(rows: readonly OwnListsRow[], digest: string, version: string | undefined): OwnListsView[] {
  return rows.filter((r) => r.role === OWN_LISTS_LANE_ROLE && r.digest === digest && isClaudeVersion(r.build))
    .sort((a, b) => compareClaudeVersions(b.build, a.build))
    .map((r) => ({
      build: r.build, word: r.word, version: r.version, at: r.at, attempts: r.attempts, lastAttemptAt: r.lastAttemptAt, notSent: r.notSent,
      faults: countedFaults(r, version), givenUp: ownListsGivenUp(r, version),
    }));
}

/** What the operator's Capture again does for one build: refuse (`not-found` when the build has no trust row and no own-lists
 *  row, `conflict` when neither capture can be asked again) or act on `requeueTrust` (a failed trust row goes back to the queue)
 *  and `resetOwnLists` (a given-up own-lists row is reset), with the one sentence that says which. The caller reads the two rows
 *  and acts in the same synchronous turn, so the plan is what the writes find. */
export type CaptureAgainPlan =
  | { readonly kind: 'refuse'; readonly error: 'not-found' | 'conflict'; readonly detail: string }
  | { readonly kind: 'act'; readonly requeueTrust: boolean; readonly resetOwnLists: boolean; readonly words: string };

/** THE CAPTURE AGAIN DECISION (decided here, acted on by `server/src/coord/routes.ts`): `trust` is the build's trust row (absent
 *  when none is recorded), `ownRow` its own-lists row for the Overlord's current digest, `version` the current recipe version.
 *  Only a `fail` trust row is requeued and only a row {@link ownListsGivenUp} names is reset; no other row moves. */
export function captureAgainPlan(
  build: string, trust: Pick<ClaudeBuildRecord, 'capture'> | undefined, ownRow: OwnListsRow | undefined, version: string | undefined,
): CaptureAgainPlan {
  const requeueTrust = trust?.capture === 'fail';
  const resetOwnLists = ownListsGivenUp(ownRow, version);
  if (!requeueTrust && !resetOwnLists) {
    return trust === undefined && ownRow === undefined
      ? { kind: 'refuse', error: 'not-found', detail: `no build ${build} is recorded` }
      : { kind: 'refuse', error: 'conflict', detail: `build ${build} has not failed its capture and its own-lists capture is not given up` };
  }
  // The queue sends only a build a session runs (slug capture-queue-sends-run-builds-only), so the words say when it goes, never
  // that it goes on the next pass whatever runs; the own-lists capture also goes for the newest trusted build (`nextOwnListsJob`).
  const trustWords = `build ${build} is queued for its capture again: the test box gets it on the next pass while a session runs this build`;
  const ownWords = `build ${build} is queued for its own-lists capture again: the test box gets it on the next pass while a session runs this build or it is the newest trusted build`;
  return { kind: 'act', requeueTrust, resetOwnLists, words: !resetOwnLists ? trustWords : !requeueTrust ? ownWords : `${trustWords}; its own-lists capture is queued again with it` };
}

/** Where one build stands for the test box's build list, for the stop item of an Overlord start whose check was not measured.
 *  `entry`: `unlisted` when no trust row records the build (the list draws those rows and no other), `recapture` when the
 *  operator's Capture again would act on it ({@link captureAgainPlan}, the door's own decision), else `listed`, with no step
 *  offered. `builtInLists`: whether the sandbox check is served this build's lists: `served` is what it is served now, for this
 *  digest and version ({@link ownListsServedOf}, read by the caller as the check reads it). */
export interface TestBoxBuildStanding { readonly entry: 'unlisted' | 'recapture' | 'listed'; readonly builtInLists: 'measured' | 'unmeasured' }
export function testBoxStandingOf(build: string, records: readonly ClaudeBuildRecord[], rows: readonly OwnListsRow[],
  served: ClaudeCodeOwnLists, digest: string, version: string): TestBoxBuildStanding {
  const trust = records.find((r) => r.build === build);
  const own = rows.find((r) => r.build === build && r.digest === digest && r.role === OWN_LISTS_LANE_ROLE);
  return {
    entry: trust === undefined ? 'unlisted' : captureAgainPlan(build, trust, own, version).kind === 'act' ? 'recapture' : 'listed',
    builtInLists: Object.hasOwn(served, build) ? 'measured' : 'unmeasured',
  };
}
