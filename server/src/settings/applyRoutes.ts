// `POST /api/settings/plan` and `POST /api/settings/apply` (settings plan 2026-12-13, wave S2, Task 4; spec 2026-12-08 §4).
// L4, context K: they read the live document (`readings.ts`, L3; `compose.ts`, L1), run the shared check
// (`checkDocumentText`, L0), ask each registered writer its owner check and step-up, and hand every verdict to the planner
// (`planner.ts`, L1), which decides. They decide nothing.
//
// PLAN ANSWERS WHILE SIGN-IN IS DARK (D-9656): it changes nothing. It is session-gated by the server's session gate when
// sign-in is armed (it is not EXEMPT), and asks no account gate. APPLY asks the account gate first, so it refuses `auth-off`
// while sign-in is dark, and the gate's step-up once, after the re-plan, when the plan asks it.
//
// THE SERIALISER CONTRACT: Apply takes its fresh box read (`deps.freshBox`, one `show` per box, S6) BEFORE the hold, holds the
// coordination serialiser for the re-plan only and releases it before the first write; the answer's live document comes from a
// new fresh read after the last write. No box round trip ever runs inside the hold. Each writer's act takes the serialiser
// itself where its door does, so no hold is ever nested (`CoordMutex.run` is not re-entrant). A failed line never undoes an earlier one; each line answers its own outcome beside the live document,
// read again after the last write.
//
// THE PASTE NEVER LEAVES THE REQUEST: neither door logs, journals or records the text or any value of it. A refusal carries
// the check's problems (masked paths and positions, never a value) or the plan, whose refused, moved and "Do it there" lines
// carry no `from` and no `to` (review 5989's F2), so the 409 `has-refused` body echoes nothing pasted.
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  SETTINGS_DOC_MAX_CHARS, changesOf, checkDocumentText, resolveChange, type ApplyLine, type DocProblem, type ResolvedChange,
  type SettingsChanges, type SettingsPaste, type SettingsPlan,
} from '../../../shared/settingsDoc.js';
import { entryFor } from '../../../shared/settingsCatalogue.js';
import type { AccountGate } from '../accounts/gate.js';
import type { AccountActor } from '../accounts/audit.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import type { AuthorityView } from '../coord/overlordAuthority.js';
import { refuseRoute } from '../refuse.js';
import { composeDocument, type SettingsReadings } from './compose.js';
import type { DecisionRowsView } from './direction.js';
import { applyRefusal, applySteps, planSettings, problemsRefusal, type OwnerCheck } from './planner.js';
import type { SettingWriter, SettingWriters, WriteResult } from './ports.js';
import type { BoxSettingsSource } from './readings.js';
import type { SettingsSnapshots } from './routes.js';

/** The JSON a body wraps its text in, `{"text":""}`, and room for a text a little past the cap, which then reaches the check
 *  and gets its `too-large`. */
const BODY_ENVELOPE_BYTES = 4096;
/** The most bytes one UTF-16 unit of the text takes in the body: three in UTF-8 (a BMP character), and six where
 *  `JSON.stringify` writes it as a `\u` escape (a control character, a lone surrogate). */
const BODY_BYTES_PER_UNIT = 6;
/** The longest body either door reads, derived from the check's own character cap, so a text under that cap always reaches
 *  the shared check, and one over it gets its `too-large`, never Fastify's bare 413 (review 5989's A3). */
export const SETTINGS_BODY_MAX = SETTINGS_DOC_MAX_CHARS * BODY_BYTES_PER_UNIT + BODY_ENVELOPE_BYTES;

export interface SettingsApplyDeps {
  /** One fresh read of every box's settings (`update/boxSettingsFresh.ts`), as the port the readings take. Never rejects; a box
   *  that could not be read answers its keys unmeasured. A box round trip, so it never runs inside the serialiser's hold. */
  readonly freshBox: () => Promise<BoxSettingsSource>;
  /** Every reading Export composes (`readings.ts#gatherReadings`), over the box source a fresh read filled. Never rejects. */
  readonly read: (box: BoxSettingsSource) => Promise<SettingsReadings>;
  readonly snapshots: SettingsSnapshots;
  readonly writers: SettingWriters;
  readonly gate: AccountGate;
  /** `CallerIdentity.operator`: the account gate's actor at operator strength. */
  readonly operator: (actor: AccountActor) => RecordedActor;
  /** The coordination serialiser (`registerCoordRoutes`' `serial`). */
  readonly serial: <T>(fn: () => Promise<T>) => Promise<T>;
  /** The authority journal's fold; a journal that cannot be read folds as no record. The owners' doors re-check it. */
  readonly authority: () => AuthorityView;
  readonly decisionRows: DecisionRowsView;
  /** The answer hook's masker, for the masked live document a pasted mask word is held against (S1's F17). */
  readonly masker: { maskDeep<T>(value: T): T };
}

type Planned =
  | { readonly kind: 'problems'; readonly problems: readonly DocProblem[]; readonly more?: number }
  | { readonly kind: 'plan'; readonly plan: SettingsPlan; readonly paste: boolean; readonly byPath: ReadonlyMap<string, ResolvedChange> };

/** The body's text, or null when the body is not `{ text: string }`. */
const textOf = (body: unknown): string | null =>
  typeof body === 'object' && body !== null && !Array.isArray(body) && typeof (body as { text?: unknown }).text === 'string'
    && Object.keys(body).length === 1 ? (body as { text: string }).text : null;

/** The writer of a path, by its catalogue entry's pattern. */
const writerOf = (writers: SettingWriters, path: string): SettingWriter | undefined => {
  const entry = entryFor(path);
  return entry === null ? undefined : writers.get(entry.path);
};

/** Plans the text over the box source one fresh read filled. The other readings are read here, and so is each writer's `check`,
 *  which reads the box writer's newest fresh read and takes no round trip of its own. */
async function planText(deps: SettingsApplyDeps, text: string, box: BoxSettingsSource): Promise<Planned> {
  const live = composeDocument(await deps.read(box));
  const checked = checkDocumentText(text, live);
  if (!checked.ok) return { kind: 'problems', problems: checked.problems, ...(checked.more === undefined ? {} : { more: checked.more }) };
  const body: SettingsPaste | SettingsChanges = 'paste' in checked ? checked.paste : checked.changes;
  const raw = 'paste' in checked ? changesOf(live, checked.paste) : checked.changes.changes;
  const changes = raw.map((c): ResolvedChange => {
    const entry = entryFor(c.path);
    return entry === null ? { path: c.path, from: c.from, to: { clear: true } } : resolveChange(c, entry);
  });
  const checks = new Map<string, OwnerCheck>();
  const stepUps = new Map<string, boolean>();
  for (const c of changes) {
    const w = writerOf(deps.writers, c.path);
    if (w === undefined) continue;
    checks.set(c.path, await w.check(c));
    stepUps.set(c.path, w.stepUp(c));
  }
  const plan = planSettings({
    live, body, changes, written: new Set(deps.writers.keys()), checks, stepUps, held: (r) => deps.snapshots.held(r),
    authority: deps.authority(), decisionRows: deps.decisionRows, maskedLive: deps.masker.maskDeep(live),
  });
  return { kind: 'plan', plan, paste: 'paste' in checked, byPath: new Map(changes.map((c) => [c.path, c])) };
}

/** One written line's outcome, in the port's words. */
function outcomeOf(path: string, r: WriteResult): ApplyLine {
  switch (r.kind) {
    case 'applied': return { path, outcome: 'applied', detail: null };
    case 'unchanged': return { path, outcome: 'unchanged', detail: null };
    case 'refused': return { path, outcome: 'refused', detail: `${r.word}: ${r.detail}` };
    case 'moved': return { path, outcome: 'moved', detail: r.detail };
    case 'unmeasured': return { path, outcome: 'unmeasured', detail: r.why };
  }
}

/** The check's problems, and how many more it found past the ones it names (review 5989's F3). */
const answerProblems = (reply: FastifyReply, planned: { readonly problems: readonly DocProblem[]; readonly more?: number }): FastifyReply =>
  refuseRoute(reply, 'bad-document', planned.more === undefined ? { problems: planned.problems } : { problems: planned.problems, more: planned.more });

export function registerSettingsApplyRoutes(app: FastifyInstance, deps: SettingsApplyDeps): void {
  const opts = { bodyLimit: SETTINGS_BODY_MAX };

  app.post('/api/settings/plan', opts, async (req, reply) => {
    reply.header('cache-control', 'no-store');
    const text = textOf(req.body);
    if (text === null) return refuseRoute(reply, 'bad-request', { detail: 'the body is { text }, the document as text' });
    // The fresh box read, taken first and outside any hold: Check reads each box's file layer as it is now (spec §4).
    const planned = await planText(deps, text, await deps.freshBox());
    if (planned.kind === 'problems') return answerProblems(reply, planned);
    return reply.code(200).send({ ok: true, plan: planned.plan });
  });

  app.post('/api/settings/apply', opts, async (req, reply) => {
    const pass = deps.gate(req, reply, { cap: null });
    if (!pass.pass) return reply;
    const text = textOf(req.body);
    if (text === null) return refuseRoute(reply, 'bad-request', { detail: 'the body is { text }, the document as text' });
    // The fresh box read comes BEFORE the hold, so no box round trip runs inside it (plan section 3's serialiser contract); the
    // re-plan then runs under the coordination serialiser, released before any write. The box writer's `check` reads that
    // fresh read, or a newer one.
    const box = await deps.freshBox();
    const planned = await deps.serial(() => planText(deps, text, box));
    if (planned.kind === 'problems') {
      const r = problemsRefusal(planned.problems);
      return r.word === 'revision-missing'
        ? refuseRoute(reply, 'revision-missing', { detail: 'a pasted document carries the revision of the export it came from' })
        : answerProblems(reply, planned);
    }
    const { plan } = planned;
    const refusal = applyRefusal(plan, planned.paste);
    if (refusal?.word === 'stale') return refuseRoute(reply, 'stale', { moved: refusal.moved, revision: plan.revision });
    if (refusal?.word === 'has-refused') return refuseRoute(reply, 'has-refused', { plan });
    if (plan.stepUp && !deps.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    const actor = deps.operator(pass.actor);
    const lines: ApplyLine[] = [];
    for (const step of applySteps(plan)) {
      if (step.kind === 'report') { lines.push({ path: step.path, outcome: step.outcome, detail: step.detail }); continue; }
      const { line } = step;
      // A written line always has its writer and its change: the planner plans `do-it-there` for a key with no writer.
      const writer = writerOf(deps.writers, line.path)!;
      lines.push(outcomeOf(line.path, await writer.write(planned.byPath.get(line.path)!, actor)));
    }
    // The answer's live document comes from a NEW fresh read, after the last write (the spec's "reads them again after each
    // write"), so a box key just written shows its new value and the document's revision is the one a paste of it carries.
    const live = composeDocument(await deps.read(await deps.freshBox()));
    deps.snapshots.hold(live);
    return reply.code(200).header('cache-control', 'no-store').send({ ok: true, lines, live });
  });
}
