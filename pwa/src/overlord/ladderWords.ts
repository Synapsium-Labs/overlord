// The Overlord's authority ladder, in the console's words (Overlord W1 home B, Task 4; plan Global Constraints, "Authority" and
// "Failure contracts"): L1, pure, no store, no React, no DOM, no clock, no `lib/api.ts`. The cause sentences keyed by the cause
// key, the condition readings' words, the "taking effect" sentences, and the deciders the ladder part and its doors call:
// whether a rung move is a raise, what one rung's control is, and the "taking effect" line.
//
// EVERY CONTROL COMES FROM A ROW OF THE READ (H9). Nothing here lists the rungs, the latches or the conditions: the part
// draws `LadderWire.rungs`, `latches` and `conditions` as the server sent them, and a cause this build does not know
// (`known: false`, or no row below) is drawn by its key.
import {
  RUNG_WORDS_NOT_YET_SHIPPED, isRung, rungRank,
  type ConditionReading, type LadderCause, type LadderEffect, type LadderWire, type NarrowingState, type NarrowingWhy,
} from '../../../shared/overlord-ladder';
import type { SessionGenerationView } from '../../../shared/sessionGeneration';
import type { ReadState } from './readState';

/** One sentence per cause of Table 7.5a (`LADDER_CAUSE_MAP`), in the operator's words. */
export const ladderCauseWords: Readonly<Record<LadderCause, string>> = {
  // The cause stands for three states (#5670): a renewal that stopped, a session not verified yet, and a renewal under way, whose
  // call may still be refused. Its words are true of each and name none.
  'generation-degraded': 'The Overlord\'s renewal or live check is not complete',
  'off-model': 'A generation ran on a model other than the designated one',
  'rung-word-missing': 'Your rung is above what this server advertises',
  'shared-user': 'The server shares its user with other work',
  'load-past-95': 'The Overlord\'s accounts are past the 95% load line',
  'unwitnessed-third': 'A third unwitnessed write in a day',
  'probes-failed-twice': 'Its probes failed twice after a renewal',
  'launch-profile-unengaged': 'Its launch profile is not engaged',
  'restore-detected': 'A restore was detected',
  'invariant-violation': 'The invariant monitor found a violation',
  'act-ceiling-hit': 'An act kind reached its ceiling',
  'no-witness-since-boot': 'No witness off the server\'s volume has answered since boot',
};

/** What each condition reading says. */
export const conditionReadingWords: Readonly<Record<ConditionReading, string>> = {
  standing: 'Standing',
  lifted: 'Lifted',
  unmeasured: 'Unmeasured: its effect applies',
};

/** The line kept while a narrowing door's change has not yet been held by a witness off the server's volume (§7.6). */
export const takingEffectWords: Readonly<Record<NarrowingWhy, string>> = {
  'no-witness-yet': 'Taking effect: no witness has held it yet',
  'witness-unmeasured': 'Taking effect: the witness could not be measured',
  'not-journalled': 'Taking effect: not recorded in the journal yet',
};

/** The ladder read could not be taken (a 503, a timeout, an older server): never an empty ladder. */
export const LADDER_UNREADABLE = 'The ladder could not be read';
export const LADDER_LOADING = 'Loading…';

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** A cause drawn in words, or by its key when this build has no row for it. */
export function causeWords(cause: string): { readonly text: string; readonly known: boolean } {
  return has(ladderCauseWords, cause) ? { text: ladderCauseWords[cause as LadderCause], known: true } : { text: cause, known: false };
}

/** What the session's frame says of the renewal behind `generation-degraded` (#5670): it stopped (`renewal-stopped`: the
 *  renewal's state, never the session's), it is under way, or the session runs: `unverified` where the frame carries the reason
 *  (`marked`), else `running`, which is a session never checked or a verified one whose level on the page is an old answer; a
 *  rehearsal sends no phase, so it reads as the running session it is. `unknown`: no frame says, or a live renewal has not ended
 *  yet after renewal was switched off (`renewing` with the lane in shadow); the cause's own sentence is drawn then. */
export type RenewalHold = 'renewal-stopped' | 'renewing' | 'unverified' | 'running' | 'unknown';
export function renewalHoldOf(g: SessionGenerationView | null, marked: boolean): RenewalHold {
  if (g === null || g.kind !== 'live') return 'unknown';
  if (g.phase === 'degraded') return 'renewal-stopped';
  if (g.phase === 'renewing') return g.lane === 'shadow' ? 'unknown' : 'renewing';
  return marked ? 'unverified' : 'running';
}

/** The cause in the recovery panel, by that state. None says when Chat ends: another limit may stay after the check passes or the
 *  renewal ends. `renewing` is true whether the call is refused, and the session goes on as it was, or a new conversation waits
 *  for its check: it claims neither, and no outcome. */
export const renewalHoldWords: Readonly<Record<RenewalHold, string>> = {
  'renewal-stopped': 'The last renewal stopped before the session was ready.',
  renewing: 'A renewal is in progress. The session has Chat only.',
  unverified: 'This session still needs a live check.',
  running: 'The session has Chat only.',
  unknown: ladderCauseWords['generation-degraded'],
};

/** The two-failures safeguard (`probes-failed-twice`) in the recovery panel: a line of its own, whatever the renewal does, since
 *  only the operator's Clear removes it. */
export const PROBES_SAFEGUARD_WORDS = 'Two renewal checks failed. A safeguard limits this session to chat. Neither a renewal nor a live check '
  + 'clears it. Check the renewal result and review the safeguard under Authority before clearing it.';

/** What a condition's effect does, in words. An effect kind this build does not know is drawn by its kind. */
export function effectWords(effect: LadderEffect): string {
  switch (effect.kind) {
    case 'cap': return `caps the rung at ${effect.cap}`;
    case 'one-under-operator': return `holds the rung one under yours, never below ${effect.floor}`;
    case 'read-by': return `read by the ${effect.reader} check`;
    case 'server-words': return 'limits the rung to what the server advertises';
    default: return String((effect as { kind?: unknown }).kind);
  }
}

const RUNG_LABEL: Readonly<Record<string, string>> = { off: 'Off', chat: 'Chat', advise: 'Advise', full: 'Full' };
/** A rung's label: the known ones capitalised, one this build does not know raw. */
export const rungLabel = (rung: string): string => (has(RUNG_LABEL, rung) ? RUNG_LABEL[rung]! : rung);

/** Each latch that holds the rung, for the Throne Room's readiness line (Overlord wave 299): a `binding` row of kind `latch`, by
 *  its cause, in the read's order, with its sentence. A condition that binds is not a latch and has no Clear, so it is not here;
 *  a read that is not an answer holds none (the place says nothing it cannot read, and Pause stays). */
export function latchHoldsOf(ladder: ReadState<LadderWire>): readonly { readonly cause: string; readonly text: string }[] {
  if (ladder.state !== 'answered' && ladder.state !== 'stale') return [];
  return ladder.value.binding
    .filter((b) => b.kind === 'latch')
    .map((b) => ({ cause: b.cause, text: `${causeWords(b.cause).text}: it holds the rung at ${rungLabel(b.cap)}.` }));
}

/** Is moving from `current` to `to` a raise? A raise goes through the step-up and a lowering does not (plan "Authority"). A rung
 *  either side of which this build does not know is a raise: the safe direction, since the step-up door asks the server's gate
 *  and a lowering sent through it still runs. The server's gate stays the authority. An UNREAD ladder (`current` null: no
 *  answer yet, so no rung to compare) is a raise for the same reason (review 3998 M6, slug `rung-direction-is-l1`). */
export function rungMovesUp(current: string | null, to: string): boolean {
  if (current === null || !isRung(current) || !isRung(to)) return true;
  return rungRank(to) > rungRank(current);
}

/** One rung's control, from its row of the read. */
export interface RungControl {
  readonly rung: string;
  readonly label: string;
  readonly current: boolean;
  readonly disabled: boolean;
  /** "Needs <word>" while the server does not advertise the word this rung needs; null otherwise. */
  readonly needs: string | null;
  /** The wave that ships the word (`RUNG_WORDS_NOT_YET_SHIPPED`), where this build knows it. */
  readonly arrives: string | null;
}

export function rungControlOf(
  row: { readonly rung: string; readonly available: boolean; readonly needs: string | null }, operatorRung: string,
): RungControl {
  const current = row.rung === operatorRung;
  const missing = !row.available && row.needs !== null;
  return {
    rung: row.rung,
    label: rungLabel(row.rung),
    current,
    disabled: current || !row.available,
    needs: missing ? `Needs ${row.needs}` : null,
    arrives: missing && row.needs !== null && has(RUNG_WORDS_NOT_YET_SHIPPED, row.needs)
      ? RUNG_WORDS_NOT_YET_SHIPPED[row.needs as keyof typeof RUNG_WORDS_NOT_YET_SHIPPED] : null,
  };
}

/** The "taking effect" line (F1, F14; review 3998 F5). Null unless a narrowing door (Pause or a rung lowered) answered a
 *  `narrowing`, present and not null: keyed on that, never on `changed`.
 *
 *  THE RULE (home C's carried 4d, in place of review 3998 F5's two device-clock stamps): a ladder read speaks of the door's
 *  change only if its call was ISSUED AFTER the door answered. The store numbers its ladder calls as it issues them
 *  (`readSeq`, the number of the call whose answer the read holds; a stale read keeps its last answer's number), and the door
 *  keeps the number of the newest call issued when its answer arrived (`doorSeq`). A read numbered at or below it was in flight
 *  or done before the answer, whatever millisecond it landed in, so it says nothing about this change: the door's own narrowing
 *  holds the line. Once a later read has a last change, its `lastChange.narrowing` rules: its sentence while `taking-effect`,
 *  null once `done`, and null when it is null (another device changed the rung after this one: this tab's old narrowing must
 *  not revive a line). A later read with no last change recorded has no reading of the change, so the door's narrowing holds.
 *  A door number that is unknown (null or missing) trusts no read. */
export function takingEffectLine(
  doorNarrowing: NarrowingState | null | undefined, ladder: ReadState<LadderWire>, readSeq: number, doorSeq: number | null | undefined,
): string | null {
  if (doorNarrowing === null || doorNarrowing === undefined) return null;
  const postdates = (ladder.state === 'answered' || ladder.state === 'stale')
    && typeof doorSeq === 'number' && readSeq > doorSeq;
  const change = postdates ? ladder.value.lastChange : null;
  const reading = change ? change.narrowing : doorNarrowing;
  if (reading === null || reading.state !== 'taking-effect') return null;
  return has(takingEffectWords, reading.why) ? takingEffectWords[reading.why] : `Taking effect: ${reading.why}`;
}
