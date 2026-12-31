// L1 policy (pure, no I/O), context Coordination: Resume brings a programme back to work. Two decisions of the coordinator start
// (`coordinatorStart.ts`, L4): who coordinates the programme (`coordinatorStartDecision`), and what that session is told
// (`coordinatorStartBrief`). The programme's own state rules stay `edgeDecision`'s.
import { ledgerPath } from '../../../shared/api.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import type { ProgrammeDoorRefusal } from '../../../shared/programmeLifecycle.js';

/** What is known of a session that may coordinate the programme. An archived one is `gone` whatever its pane says: the
 *  operator put it away. */
export type HolderState = 'alive' | 'gone' | 'unmeasured';
export interface Holder { readonly session: string; readonly state: HolderState }

export interface CoordinatorStartFacts {
  readonly stored: string;
  readonly placeholder: string | null;
  /** The bound coordinator, and whether its conversation is the one the binding names (a renewal moves it on). */
  readonly bound: (Holder & { readonly current: boolean }) | null;
  /** The other sessions that claim an open run of the programme (a migration conflict, spec 2026-11-24 §13). */
  readonly claimants: readonly Holder[];
}

export type CoordinatorStartDecision =
  /** The bound session is alive: it stays, and its binding takes its current conversation. */
  | { readonly ok: true; readonly kind: 'keep'; readonly session: string }
  | { readonly ok: true; readonly kind: 'start' }
  | { readonly ok: false; readonly detail: string; readonly by?: string;
      readonly why: Extract<ProgrammeDoorRefusal, 'programme-provisional' | 'programme-unknown' | 'programme-has-coordinator'>
        | 'programme-ended' | 'coordinator-unmeasured' };

/** Doubt never starts a second coordinator: a session that could not be measured refuses, as a live one does. */
export function coordinatorStartDecision(f: CoordinatorStartFacts): CoordinatorStartDecision {
  if (f.placeholder !== null) return { ok: false, why: 'programme-provisional', detail: 'a placeholder is filed or withdrawn, never resumed' };
  if (isEnded(f.stored)) return { ok: false, why: 'programme-ended', detail: 'the programme has ended: reopen it first' };
  if (f.stored !== 'active' && f.stored !== 'paused') {
    return { ok: false, why: 'programme-unknown', detail: `the stored state ${JSON.stringify(f.stored)} is unreadable: repair it` };
  }
  const has = (by: string): CoordinatorStartDecision =>
    ({ ok: false, why: 'programme-has-coordinator', by, detail: `${by} is running and holds this programme` });
  const doubt = (by: string): CoordinatorStartDecision =>
    ({ ok: false, why: 'coordinator-unmeasured', by, detail: `could not tell whether ${by} is still running` });
  if (f.bound?.state === 'unmeasured') return doubt(f.bound.session);
  if (f.bound?.state === 'alive') {
    return f.stored === 'active' && f.bound.current ? has(f.bound.session) : { ok: true, kind: 'keep', session: f.bound.session };
  }
  const unread = f.claimants.find((c) => c.state === 'unmeasured');
  if (unread !== undefined) return doubt(unread.session);
  const live = f.claimants.find((c) => c.state === 'alive');
  if (live !== undefined) return has(live.session);
  return { ok: true, kind: 'start' };
}

/** How many workspace names a start tries before it gives up: `<slug>`, then `<slug>-2` and on. */
export const COORDINATOR_NAME_TRIES = 9;
export const coordinatorWorkspaceNames = (slug: string): string[] =>
  Array.from({ length: COORDINATOR_NAME_TRIES }, (_, i) => (i === 0 ? slug : `${slug}-${i + 1}`));

/** Where the programme stands, from the store. */
export interface CoordinatorBriefFacts {
  readonly slug: string;
  readonly title: string;
  readonly why: string;
  readonly openRuns: readonly number[];
  /** The highest wave any run of it had, or null when it never had a run. */
  readonly lastWave: number | null;
  readonly plan: { readonly epics: number; readonly tickets: number; readonly ticketsDone: number };
}

/** The brief carries at most this many characters of the operator's why, so it always fits the mail's 8 KiB cap; the whole why
 *  is on the programme's event. */
export const BRIEF_WHY_MAX = 1200;
const RUNS_NAMED_MAX = 20;

/** The standing brief of a coordinator started, or kept, by Resume: the kickoff's facts (slug, ledger, skill), then the
 *  operator's reason, where the runs stand and what the plan holds. It never says to open wave 1 of a programme that ran. */
export function coordinatorStartBrief(f: CoordinatorBriefFacts): string {
  const why = [...f.why];
  const lines = [
    `You are the coordinator for program \`${f.slug}\` (${f.title}).`,
    `Its ledger is \`${ledgerPath(f.slug)}\`. If that file does not exist, create it.`,
    'Run the ccrc-coordinator skill.',
    '',
    `The operator resumed this programme. Their reason: ${why.length <= BRIEF_WHY_MAX ? f.why : `${why.slice(0, BRIEF_WHY_MAX - 1).join('')}…`}`,
    '',
  ];
  if (f.openRuns.length > 0) {
    const named = f.openRuns.slice(0, RUNS_NAMED_MAX).map((id) => `#${id}`).join(', ');
    const more = f.openRuns.length > RUNS_NAMED_MAX ? ` and ${f.openRuns.length - RUNS_NAMED_MAX} more` : '';
    lines.push(`Its open runs are ${named}${more}. They are yours: pick them up, and do not open them again.`);
  } else if (f.lastWave !== null) {
    lines.push(`It has no open run. Its last wave was ${f.lastWave}, so the next one is wave ${f.lastWave + 1}.`);
  } else {
    lines.push('It has never had a run, so its first is wave 1.');
  }
  lines.push(f.plan.tickets + f.plan.epics > 0
    ? `Its plan on the console has ${f.plan.epics} epics and ${f.plan.tickets} tickets, ${f.plan.ticketsDone} of them done. `
      + 'Read it against the operator\'s reason before you open a run. If the reason changes the plan, change the plan first.'
    : 'It has no plan on the console yet. Write one that serves the operator\'s reason before you open a run.');
  return lines.join('\n');
}
