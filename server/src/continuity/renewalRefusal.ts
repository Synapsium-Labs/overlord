// L1, context C3 (Session Conversation): what ccd's refusal of a renewal says, and how long a refused renewal waits (#5670, spec
// 2026-12-26-renewal-checks-design.md section 3, slice restart-when-idle). Pure.
//
// THE CAUSE COMES FROM CCD'S OWN LINE, never from a marker read afterwards: a new turn can begin between the refusal and any later
// read, and would then explain a refusal it did not cause. ccd prints `ccd: session-busy: <word> — <detail>; nothing was touched`.
// NOTHING OF THE DETAIL IS KEPT: it can hold a path or a raw status, so only a code of the lists below passes, and anything else
// is the one word `unrecognised`.
//
// THE WAIT IS READ FROM THE STORED CALLS. Each call that ended in a refusal that waits keeps when it was refused and why
// (`continuityStore.ts#answerRenewCall`), so the first refusal, the limit and the next try are the same after a server restart.
import { STATE_DEADLINE_S } from '../../../shared/continuity.js';
import type { TurnMarkRead } from '../coord/stall.js';
import type { DrainRead } from './renewalDrain.js';

/** How long a refused renewal waits for its session to be idle, from the first refusal of the renewal: at this age it stops. */
export const BUSY_WAIT_LIMIT_MS = 600_000;

/** The words ccd refuses a hibernate with (`ccd/ccd`, `cmd_hibernate`'s `_hib_refuse` calls). */
const REFUSAL_WORD_MAP = {
  held: true, 'opted-out': true, 'recent-swap': true, marker: true, background: true, scheduled: true, busy: true, draft: true,
  attached: true, unplaced: true,
} as const;
export type RefusalWord = keyof typeof REFUSAL_WORD_MAP;
export const REFUSAL_WORDS = Object.keys(REFUSAL_WORD_MAP) as readonly RefusalWord[];

/** Why ccd found the pane busy (`ccd/ccd`'s `KS_WHY` words that a hibernate can print). */
const BUSY_CODE_MAP = {
  'pane-unreadable': true, 'pane-blank': true, 'auto-continue': true, 'pane-narrow': true, 'mid-turn': true, 'no-prompt': true,
  'no-pane-pid': true, 'status-unreadable': true, 'not-idle': true, 'quiet-unmeasured': true, 'not-quiet': true, 'no-box': true,
} as const;
export const BUSY_CODES = Object.keys(BUSY_CODE_MAP) as readonly (keyof typeof BUSY_CODE_MAP)[];

/** What ccd's turn marker read, by ccd's own words for it. A torn marker and one that is not there are one word in ccd's line. */
const MARKER_CAUSE_MAP = { working: 'working', failed: 'failed', 'nothing readable': 'nothing-readable' } as const;

/** What stands for anything ccd said that no list holds. */
export const UNRECOGNISED = 'unrecognised';

/** A refusal as the server keeps it: ccd's word, and for `busy` and `marker` the listed cause. */
export interface Refusal { readonly reason: string; readonly cause?: string }

const own = <T extends object>(map: T, key: string): key is Extract<keyof T, string> => Object.prototype.hasOwnProperty.call(map, key);

/** ccd's refusal, from what it wrote to stderr. */
export function refusalOf(stderr: string): Refusal {
  const said = /^ccd: session-busy: ?(\S+)(?: — (.*))?/m.exec(stderr);
  // The word alone may end in the line's own `; nothing was touched`.
  const word = said?.[1]?.replace(/;$/, '') ?? '';
  if (!own(REFUSAL_WORD_MAP, word)) return { reason: UNRECOGNISED };
  const detail = said?.[2] ?? '';
  if (word === 'busy') {
    const code = /^([a-z-]+)[:;]/.exec(detail)?.[1] ?? '';
    return { reason: word, cause: own(BUSY_CODE_MAP, code) ? code : UNRECOGNISED };
  }
  if (word === 'marker') {
    const read = /^the turn marker reads (.+?), not done/.exec(detail)?.[1] ?? '';
    return { reason: word, cause: own(MARKER_CAUSE_MAP, read) ? MARKER_CAUSE_MAP[read] : UNRECOGNISED };
  }
  return { reason: word };
}

/** Does a renewal refused so wait for its session to be idle? For ccd's `busy`, whatever its detail, and for a turn marker ccd
 *  itself read as `working`. Every other refusal lasts: the renewal is over at once and the session is as it was. */
export const refusalWaits = (r: Refusal): boolean => r.reason === 'busy' || (r.reason === 'marker' && r.cause === 'working');

/** The refusal's words for a log line and for its stored call. */
export const refusalText = (r: Refusal): string => (r.cause === undefined ? r.reason : `${r.reason}: ${r.cause}`);

/** One stored call of a renewal, in try order. `wait` stands on a call whose refusal waits: its words, and when it was answered. */
export interface StoredCall {
  readonly try: number; readonly at: number; readonly answer: string | null;
  readonly wait?: { readonly cause: string; readonly at: number };
}

/** A renewal's wait, or null when no call of it was refused so. It begins at the FIRST such refusal, when that was answered, and no
 *  later refusal begins it again, whatever word it carries; `cause` is the newest one's. At `until` the renewal stops. */
export function busyWaitOf(calls: readonly StoredCall[]): { readonly since: number; readonly cause: string; readonly until: number } | null {
  const waits = calls.flatMap((c) => (c.wait === undefined ? [] : [c.wait]));
  const first = waits[0]; const newest = waits.at(-1);
  return first === undefined || newest === undefined ? null : { since: first.at, cause: newest.cause, until: first.at + BUSY_WAIT_LIMIT_MS };
}

/** The deadline of `clearing` once a renewal has waited, or null to keep the one it was entered with. While the newest call was
 *  refused it is the wait's end. A call that got through, or whose answer is out or lost, has the state's own time from its claim,
 *  as a first call has, and a second lost answer does not begin that again. */
export function clearingDeadlineOf(calls: readonly StoredCall[]): number | null {
  const wait = busyWaitOf(calls);
  if (wait === null) return null;
  const open = calls[calls.map((c) => c.answer).lastIndexOf('refused') + 1];
  return open === undefined ? wait.until : open.at + STATE_DEADLINE_S.clearing * 1_000;
}

/** What the server sees of a session in the wait. `unread`: the drain was not read, which says nothing about a reply. */
export type SessionSeen = 'idle' | 'busy' | 'unread';
/** The hold table's drain, but for its marker: only a turn marker that reads `working` says a reply is running. A marker that
 *  failed, is not there or does not read holds a drain, and does not hold the next call: ccd's own refusal then ends the renewal. */
export function sessionSeen(drain: DrainRead | undefined, turn: TurnMarkRead | undefined): SessionSeen {
  if (drain === undefined) return 'unread';
  if (!drain.held) return 'idle';
  if (drain.reason === 'unmeasured') return 'unread';
  if (drain.reason === 'marker') return turn?.ok === true && turn.state === 'working' ? 'busy' : 'idle';
  return 'busy';
}

/** May the owed `renew` go out now? Always where nothing was refused: the first call is made whatever the session does, and a lost
 *  answer is asked again as before. After a refusal that waits, only before the limit and never while the server sees the session
 *  busy; and where that refusal is the newest answer, only once the session was read and is idle. */
export function renewMayGo(calls: readonly StoredCall[], seen: SessionSeen, now: number): boolean {
  const wait = busyWaitOf(calls);
  if (wait === null) return true;
  if (now >= wait.until || seen === 'busy') return false;
  return seen === 'idle' || calls.at(-1)?.answer !== 'refused';
}
