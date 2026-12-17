// The launch-profile doors' acts and their settings writers (settings plan 2026-12-13, wave S3, Tasks 2 and 3): auto memory for
// plain sessions (`POST /api/coord/plain-auto-memory`) and the coordinator advisor (`POST /api/coord/coordinator-advisor`). L4,
// context C3, beside the deciders it calls (`plainAutoMemoryDecide.ts`, `coordinatorAdvisorDecide.ts`): each act is lifted out of
// its route in `routes.ts`, store write and feed row as they were (title, body and degraded text unchanged), so the door and
// Apply write with one sequence. This file decides nothing a decider can: a route sends an act's answer as a reply, a writer
// maps it to a `WriteResult`.
//
// THE WRITERS (the settings writer contract, `settings/ports.ts`), one per catalogue entry: the plain auto memory choice, the
// advisor's choice word and the advisor's daily cap. Each `check` is its door's decider over the resolved value (the door's
// refusal word and detail, unchanged); each asks no step-up, as neither door asks one; each `write` re-reads the stored row,
// asks the decider's `decide<Door>Write`, then runs the act, and answers `applied`, `unchanged`, `refused`, `moved` or
// `unmeasured`, and never throws. The advisor's door writes the whole `{choice, cap, scope}`, so each of its two writers writes
// the stored setting whole with only its own field changed, the scope as stored; a stored setting that cannot be read is
// `unmeasured`. The actor in the feed row is `actor.subject`. Neither door gates on sign-in.
import type { PlainAutoMemoryChoice } from '../../../shared/plainAutoMemory.js';
import type { CoordinatorAdvisorSetting } from '../../../shared/coordinatorAdvisor.js';
import { coordinatorAdvisorOf } from '../continuity/advisorPolicy.js';
import { plainAutoMemoryOf } from '../continuity/profileFor.js';
import type { SettingWriter } from '../settings/ports.js';
import { safeCheck, safeWrite, valueOf, type CoordSettingActDeps } from './coordSettingActs.js';
import {
  ADVISOR_CAP_ENTRY, ADVISOR_CHOICE_ENTRY, coordinatorAdvisorFeedLine, decideAdvisorCapWrite, decideAdvisorChoiceWrite,
  decideAdvisorFieldBody,
} from './coordinatorAdvisorDecide.js';
import { PLAIN_AUTO_MEMORY_ENTRY, decidePlainAutoMemory, decidePlainAutoMemoryWrite, plainAutoMemoryFeedLine } from './plainAutoMemoryDecide.js';

/** What the two acts read and write: the store, the feed's sink and the clock. */
export type LaunchSettingActDeps = Pick<CoordSettingActDeps, 'coord' | 'notice' | 'now'>;

/** `POST /api/coord/plain-auto-memory`'s write: the one row is written (`CoordStore.setPlainAutoMemory`, the one writer) and a
 *  change, from what it read before the write, is a record-only feed row naming the actor. */
export function applyPlainAutoMemory(deps: LaunchSettingActDeps, next: PlainAutoMemoryChoice, actor: string): void {
  const before = plainAutoMemoryOf(deps.coord.setPlainAutoMemory(next, deps.now()).before);
  const line = plainAutoMemoryFeedLine(before, next, actor);
  if (line !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'plain auto memory changed', body: line, runId: null },
      'record-only', { degraded: 'plain auto memory written, feed archive degraded' });
  }
}

/** `POST /api/coord/coordinator-advisor`'s write: the whole setting is written (`CoordStore.setCoordinatorAdvisor`, the one
 *  writer) and a change is a record-only feed row naming the actor, both sides in the row. */
export function applyCoordinatorAdvisor(deps: LaunchSettingActDeps, next: CoordinatorAdvisorSetting, actor: string): void {
  const before: CoordinatorAdvisorSetting | null = coordinatorAdvisorOf(deps.coord.setCoordinatorAdvisor(next, deps.now()).before);
  const line = coordinatorAdvisorFeedLine(before, next, actor);
  if (line !== null) {
    deps.notice({ kind: 'coord', sessionId: '', title: 'coordinator advisor changed', body: line, runId: null },
      'record-only', { degraded: 'coordinator advisor written, feed archive degraded' });
  }
}

/** The plain auto memory writer. */
function plainAutoMemoryWriter(deps: LaunchSettingActDeps): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decidePlainAutoMemory({ choice: valueOf(c.to) });
      return d.ok ? null : { word: d.word, detail: d.detail };
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const d = decidePlainAutoMemoryWrite(c.from, valueOf(c.to), deps.coord.plainAutoMemorySettings());
      if (d.kind !== 'write') return d;
      applyPlainAutoMemory(deps, d.next, actor.subject);
      return { kind: 'applied' };
    }),
  };
}

/** One of the advisor's two writers: `decide` is its field's write decision over the stored setting. Its check asks the door's
 *  own narrowing of the one field; the other field and the scope are the stored ones. */
function advisorWriter(deps: LaunchSettingActDeps, decide: typeof decideAdvisorChoiceWrite, field: 'choice' | 'cap'): SettingWriter {
  return {
    check: (c) => safeCheck(async () => {
      const d = decideAdvisorFieldBody(field, valueOf(c.to));
      return d.ok ? null : { word: d.word, detail: d.detail };
    }),
    stepUp: () => false,
    write: (c, actor) => safeWrite(async () => {
      const d = decide(c.from, valueOf(c.to), deps.coord.coordinatorAdvisorSettings());
      if (d.kind !== 'write') return d;
      applyCoordinatorAdvisor(deps, d.next, actor.subject);
      return { kind: 'applied' };
    }),
  };
}

/** Every writer of the two doors, by its catalogue entry's own path. */
export function launchSettingWriters(deps: LaunchSettingActDeps): ReadonlyMap<string, SettingWriter> {
  return new Map<string, SettingWriter>([
    [PLAIN_AUTO_MEMORY_ENTRY.path, plainAutoMemoryWriter(deps)],
    [ADVISOR_CHOICE_ENTRY.path, advisorWriter(deps, decideAdvisorChoiceWrite, 'choice')],
    [ADVISOR_CAP_ENTRY.path, advisorWriter(deps, decideAdvisorCapWrite, 'cap')],
  ]);
}
