// The settings planner (settings plan 2026-12-13, wave S2, section 3; spec 2026-12-08 §4, Tables 7 and 8). L1, context K:
// pure, no I/O. L4 hands it the live document, the body, the changes resolved (`resolveChange`), which keys have a writer,
// and each writer's owner check and step-up, gathered by calling the writers on the resolved changes; it decides each line
// on those verdicts and makes no call of its own.
//
// A line is decided in this order: a read-only key is skipped (S1's F13: a changes body may name one); an `elsewhere` pointer
// plans "Do it there"; a key set twice is refused (D-9691); a key whose live value the export could not read is refused
// `unmeasured` (review 5989's F4), unless the key's writer answers first (settings S6, D-9990: its check's `place` plans
// "Do it there" and its refusal is the line in the writer's words, and an unread section above still wins); a changes
// body's line whose `from` is not the live value is `moved`; a value holding the
// console's mask word is `refused` unless it is the masked live value, which is no change (S1's F17); a change that resolves
// to the live value plans nothing. Then the class, from the catalogue and the direction, and only then the writer: a key
// with no writer plans "Do it there" with its class and step-up still shown. A `null` on either side is read by the one
// reader of "null means the default" (`documentValue`, call 5594).
//
// No line Apply does not write echoes a value: a "Do it there", `refused` or `moved` line carries its path, verdict and why
// (and the catalogue's class, step-up and place), never `from` or `to`, so nothing pasted comes back in it (S1's F16,
// review 5989's F2). Only an `applies`, `confirm` or `restart` line carries them.
import { hasSecretMaskNotice } from '../../../shared/docsTracker.js';
import { SETTINGS_CATALOGUE, entryFor, restartOf, widestClassOf, type SettingClass, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import {
  AUTO_WORD, canon, documentValue, isUnreadableMark, liveValueAt, type PlanLine, type PlanVerdict, type ResolvedChange,
  type SettingsChanges, type SettingsDocument, type SettingsPaste, type SettingsPlan,
} from '../../../shared/settingsDoc.js';
import type { AuthorityView } from '../coord/overlordAuthority.js';
import { settingDirection, type DecisionRowsView } from './direction.js';
import { revisedLeaves } from './revision.js';

/** The owner's decider over one resolved change: a refusal, or none; and a warning, which is not a refusal. Declared here, by
 *  the planner that consumes it, and re-exported by the port (`ports.ts`). */
export interface OwnerCheck {
  readonly refusal: { readonly word: string; readonly detail: string } | null;
  readonly warning: string | null;
  /** Present, this owner cannot write the key from here and names where a person sets it instead: the line plans "Do it there"
   *  at that place. An older box agent that predates the settings-write op is the first case. Every other writer omits it. */
  readonly place?: string;
}

export interface PlanInput {
  readonly live: SettingsDocument;
  readonly body: SettingsPaste | SettingsChanges;
  /** The changes, resolved: `changesOf(live, paste)` for a paste, the body's own for a changes file. */
  readonly changes: readonly ResolvedChange[];
  /** The catalogue path patterns that have a registered writer. */
  readonly written: ReadonlySet<string>;
  /** Each writer's owner check and step-up, by change path. */
  readonly checks: ReadonlyMap<string, OwnerCheck>;
  readonly stepUps: ReadonlyMap<string, boolean>;
  /** The document an export answered, by revision, or undefined once it has left the held map (D-9659). */
  readonly held: (revision: string) => SettingsDocument | undefined;
  readonly authority: AuthorityView;
  readonly decisionRows: DecisionRowsView;
  /** The live document as the console was answered it, masked by the one answer hook (S1's F17): a pasted value equal to its
   *  masked live value is no change. Absent, a value holding the mask word is always refused. */
  readonly maskedLive?: SettingsDocument;
}

const isPaste = (body: SettingsPaste | SettingsChanges): body is SettingsPaste => !Object.hasOwn(body, 'changes');

/** Whether a value holds the mask word the answer hook writes over a secret, anywhere inside it. */
function holdsMask(v: unknown): boolean {
  if (typeof v === 'string') return hasSecretMaskNotice(v);
  if (Array.isArray(v)) return v.some(holdsMask);
  if (typeof v === 'object' && v !== null) return Object.values(v).some(holdsMask);
  return false;
}

/** Whether a resolved change leaves the live value as it is: it plans no line (plan section 3). */
function unchanged(entry: SettingEntry, liveV: unknown, change: ResolvedChange): boolean {
  if ('clear' in change.to) return liveV === AUTO_WORD;
  return canon(documentValue(entry, liveV)) === canon(change.to.value);
}

/** The keys whose revised value moved between the export a paste came from and the live document (D-9659). */
function movedPaths(held: SettingsDocument, live: SettingsDocument): string[] {
  const a = new Map(revisedLeaves(held).map(([k, v]) => [k, canon(v)]));
  const b = new Map(revisedLeaves(live).map(([k, v]) => [k, canon(v)]));
  const out = new Set<string>();
  for (const k of new Set([...a.keys(), ...b.keys()])) if (a.get(k) !== b.get(k)) out.add((JSON.parse(k) as string[]).join('.'));
  return [...out].sort();
}

const confirms = (cls: SettingClass): boolean => cls === 'widening' || cls === 'spend';

/** Whether the live document holds the unreadable mark at any ANCESTOR of `path` (a section, one account, one project, one
 *  box): nothing below it can be measured, so the line is refused `unmeasured`, never `moved` or `applies` (settings S4,
 *  review 6005's F2, D-9896). Every dot is a candidate boundary, since a key may hold a dot (`liveValueAt` reads such keys). */
function ancestorUnreadable(live: SettingsDocument, path: string): boolean {
  for (let i = path.indexOf('.'); i !== -1; i = path.indexOf('.', i + 1)) {
    if (isUnreadableMark(liveValueAt(live, path.slice(0, i)))) return true;
  }
  return false;
}

/** The sections whose instances are added on a page of their own, never by the file: an account or a project the live
 *  document does not hold plans "Do it there" with these words and place (settings S4, Task 2; D-9896). */
const ADD_INSTANCE: Readonly<Partial<Record<SettingEntry['section'], { readonly why: string; readonly place: string }>>> = {
  accounts: { why: 'not in the live document: add it in Accounts', place: 'the Accounts screen' },
  projects: { why: 'not in the live document: Add project', place: 'Add project' },
};

/** The add words when `path` names an account or a project the live document does not hold, else null. */
function missingInstance(live: SettingsDocument, entry: SettingEntry, path: string): { readonly why: string; readonly place: string } | null {
  const add = ADD_INSTANCE[entry.section];
  const m = /<(?:id|name)>/.exec(entry.path);
  if (add === undefined || m === null) return null;
  const suffix = entry.path.slice(m.index + m[0].length);
  if (!path.endsWith(suffix)) return null;
  return liveValueAt(live, path.slice(0, path.length - suffix.length)) === undefined ? add : null;
}

/** A line. Only a verdict Apply writes carries the change's `from` and `to` (F2). */
function line(change: ResolvedChange, entry: SettingEntry, verdict: PlanVerdict, cls: SettingClass, stepUp: boolean,
  why: string | null, warning: string | null = null): PlanLine {
  const head = { path: change.path, verdict, cls, yoursAlone: entry.yoursAlone, stepUp, why, warning, place: entry.place };
  return WRITTEN_VERDICTS.has(verdict) ? { ...head, from: change.from, to: change.to } : head;
}

/** "Do it there" for a key its writer says cannot be written from the console, at the place the writer names. */
function atPlace(change: ResolvedChange, entry: SettingEntry, cls: SettingClass, stepUp: boolean, place: string): PlanLine {
  return { ...line(change, entry, 'do-it-there', cls, stepUp, `not written from here; set it on ${place}`), place };
}

/** One change's line, or null when it plans nothing. `repeated` says the body sets this change's path more than once. */
function planLine(input: PlanInput, change: ResolvedChange, repeated: boolean): PlanLine | null {
  const entry = entryFor(change.path);
  if (entry === null) {
    return { path: change.path, verdict: 'refused', cls: 'ordinary', yoursAlone: false, stepUp: false,
      why: 'unknown-key: the catalogue has no such key', warning: null, place: null };
  }
  if (entry.write === 'read-only') return null;
  const fixedCls = widestClassOf(entry);
  if (entry.value.kind === 'elsewhere') {
    return line(change, entry, 'do-it-there', fixedCls, false, `not set from the file; set it on ${entry.place}`);
  }
  // A key set twice (two changes lines, or a nested key and a dotted one in a paste) is refused at every line for it, so no
  // line is planned against one value and written with another (D-9691).
  if (repeated) {
    return line(change, entry, 'refused', fixedCls, false, 'repeated-key: this key is set more than once; keep one');
  }
  // A mark on an ancestor first (review 6005's F2): an unread section is not an absent account or project.
  if (ancestorUnreadable(input.live, change.path)) {
    return line(change, entry, 'refused', fixedCls, false, 'unmeasured: a section above this key could not be read');
  }
  // An account or a project the live document does not hold is added on its own page, never by the file, and never removed.
  const missing = missingInstance(input.live, entry, change.path);
  if (missing !== null) return { ...line(change, entry, 'do-it-there', fixedCls, false, missing.why), place: missing.place };
  const liveV = liveValueAt(input.live, change.path);
  // A live value the export could not read is not a value anything can be measured against: never `moved`, `applies` or
  // `confirm` (review 5989's F4; the port's failure contract keeps `unmeasured` apart from `refused` at the writer).
  // The writer's own answer comes first (settings S6, D-9990): a box key's check reads the box afresh, and tells a value the
  // box's own check refuses (a hand repair, call 6658) and an agent that predates the op (Do it there) from an unread one.
  if (isUnreadableMark(liveV)) {
    const check = input.checks.get(change.path);
    if (check?.place !== undefined) return atPlace(change, entry, fixedCls, false, check.place);
    if (check?.refusal) {
      return line(change, entry, 'refused', fixedCls, false, `${check.refusal.word}: ${check.refusal.detail}`, check.warning);
    }
    return line(change, entry, 'refused', fixedCls, false, 'unmeasured: the live value could not be read');
  }
  if (!isPaste(input.body) && canon(documentValue(entry, liveV)) !== canon(documentValue(entry, change.from))) {
    return line(change, entry, 'moved', fixedCls, false, 'moved: the live value is no longer this change\'s from');
  }
  if ('value' in change.to && holdsMask(change.to.value)) {
    const masked = input.maskedLive === undefined ? undefined : liveValueAt(input.maskedLive, change.path);
    if (masked !== undefined && canon(masked) === canon(change.to.value)) return null;
    return line(change, entry, 'refused', fixedCls, false, 'bad-value: a masked value; paste the real value or leave the key out');
  }
  if (unchanged(entry, liveV, change)) return null;

  const to = 'value' in change.to ? change.to.value : AUTO_WORD;
  const move = settingDirection(entry, change.path, change.from, to, input.authority, input.decisionRows);
  if (move === 'unmeasured') {
    return line(change, entry, 'refused', fixedCls, true, 'unmeasured: which way this change moves could not be read');
  }
  const cls: SettingClass = entry.direction.kind === 'fixed' ? entry.direction.cls : move === 'narrows' ? 'narrowing' : fixedCls;
  const stepUp = confirms(cls) || input.stepUps.get(change.path) === true;
  if (entry.write === 'never' || cls === 'secret') {
    return line(change, entry, 'do-it-there', cls, stepUp, `not set from the file; set it on ${entry.place}`);
  }
  if (!input.written.has(entry.path)) {
    return line(change, entry, 'do-it-there', cls, stepUp, `not written from the file in this build yet; set it on ${entry.place}`);
  }
  const check = input.checks.get(change.path);
  const warning = check?.warning ?? null;
  if (check?.place !== undefined) return atPlace(change, entry, cls, stepUp, check.place);
  if (check?.refusal) return line(change, entry, 'refused', cls, stepUp, `${check.refusal.word}: ${check.refusal.detail}`, warning);
  if (confirms(cls)) return line(change, entry, 'confirm', cls, stepUp, null, warning);
  const restart = restartOf(entry);
  if (restart !== null) return line(change, entry, 'restart', cls, stepUp, `takes effect at ${restart}`, warning);
  return line(change, entry, 'applies', cls, stepUp, null, warning);
}

/** The verdicts Apply writes. */
export const WRITTEN_VERDICTS: ReadonlySet<PlanVerdict> = new Set<PlanVerdict>(['applies', 'confirm', 'restart']);

/** The plan for one body against the live document. */
export function planSettings(input: PlanInput): SettingsPlan {
  const seen = new Map<string, number>();
  for (const c of input.changes) seen.set(c.path, (seen.get(c.path) ?? 0) + 1);
  const lines = input.changes.map((c) => planLine(input, c, seen.get(c.path)! > 1)).filter((l): l is PlanLine => l !== null);
  const body = input.body;
  const stale = isPaste(body) && body.revision !== input.live.revision
    ? { moved: ((held) => (held === undefined ? null : movedPaths(held, input.live)))(input.held(body.revision)) }
    : null;
  return { revision: input.live.revision, stale, lines, stepUp: lines.some((l) => l.stepUp && WRITTEN_VERDICTS.has(l.verdict)) };
}

/** What Apply refuses a whole body for, before any write (plan section 3, the two guards). Only the shared check's
 *  `revision-missing` alone is its own word; any other problem refuses `bad-document`. A paste is refused `stale` on a
 *  revision mismatch and `has-refused` while any line is refused; a changes body is never refused whole for a line. */
export type ApplyRefusal =
  | { readonly word: 'revision-missing' } | { readonly word: 'bad-document' }
  | { readonly word: 'stale'; readonly moved: readonly string[] | null } | { readonly word: 'has-refused' };

export function problemsRefusal(problems: readonly { readonly word: string }[]): ApplyRefusal {
  return problems.length > 0 && problems.every((p) => p.word === 'revision-missing') ? { word: 'revision-missing' } : { word: 'bad-document' };
}

export function applyRefusal(plan: SettingsPlan, paste: boolean): ApplyRefusal | null {
  if (!paste) return null;
  if (plan.stale !== null) return { word: 'stale', moved: plan.stale.moved };
  return plan.lines.some((l) => l.verdict === 'refused') ? { word: 'has-refused' } : null;
}

/** One Apply step: a line the writer writes, or one reported as it stands, `do-it-there` as `skipped` with its place. */
export type ApplyStep =
  | { readonly kind: 'write'; readonly line: PlanLine }
  | { readonly kind: 'report'; readonly path: string; readonly outcome: 'skipped' | 'refused' | 'moved'; readonly detail: string | null };

/** The steps in `applyOrder`. */
export function applySteps(plan: SettingsPlan): readonly ApplyStep[] {
  return applyOrder(plan).map((line): ApplyStep => {
    switch (line.verdict) {
      case 'do-it-there': return { kind: 'report', path: line.path, outcome: 'skipped', detail: line.place === null ? line.why : `set it on ${line.place}` };
      case 'refused': return { kind: 'report', path: line.path, outcome: 'refused', detail: line.why };
      case 'moved': return { kind: 'report', path: line.path, outcome: 'moved', detail: line.why };
      default: return { kind: 'write', line };
    }
  });
}

const catalogueIndex = (path: string): number => {
  const entry = entryFor(path);
  return entry === null ? SETTINGS_CATALOGUE.length : SETTINGS_CATALOGUE.indexOf(entry);
};

/** The order Apply writes in: narrowing lines first, then the rest, each group in catalogue order, ties in plan order. The
 *  catalogue lists `overlord.modelClass` and `overlord.accountPools` before `overlord.running`, so a paste that changes them
 *  and starts the Overlord writes them first (S7). */
export function applyOrder(plan: SettingsPlan): readonly PlanLine[] {
  return plan.lines
    .map((l, n) => ({ l, n, g: l.cls === 'narrowing' ? 0 : 1, c: catalogueIndex(l.path) }))
    .sort((a, b) => a.g - b.g || a.c - b.c || a.n - b.n)
    .map((x) => x.l);
}
