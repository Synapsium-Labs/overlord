// The settings document (settings plan 2026-12-13, wave S1; spec 2026-12-08 §2): its shapes, the one check the browser and
// the server both run, the changes a paste asks for, and the resolver that turns `null` into a default. L0, context K: it
// imports nothing outside `shared/` and no `node:*` module. The check never echoes a value: a problem names a path and a
// word, and its line and column in the text, never what the text held there.
import { BOX_SETTING_VALUE_SHAPE, credentialMaskSource, isReleaseTag } from './api.js';
import { redactCount } from './redact.js';
import { POOL_NAME_RE } from './roster.js';
import {
  SETTING_SECTIONS, UNREADABLE, entryFor, isEntryPrefix, wordsOf, type SettingClass, type SettingEntry,
  type SettingSection,
} from './settingsCatalogue.js';
import { SWITCHES, type SettingSwitchName } from './switches.js';

export const SETTINGS_DOC_VERSION = 1;
/** An export: every section present. `null` means the key holds its default (spec Table 3); `"auto"` means an `auto`
 *  entry holds its derived value, with no override standing (review 5935's F2). A value Export could not read is
 *  `{"unreadable":true}` (`UNREADABLE`), and its path is also listed under `measured.unreadable`. */
export type SettingsDocument = { version: 1; revision: string } & Record<SettingSection, unknown>;
/** A paste: any subset of sections, and the revision of the export it came from, which is required (G23). `null` returns
 *  a key to its default; `{"unreadable":true}` is refused `bad-value`. */
export type SettingsPaste = { version: 1; revision: string } & Partial<Record<SettingSection, unknown>>;
/** A changes file (S8's item, S9's console-side lines): no revision; each change guarded by its own `from`. */
export type SettingsChanges = { version: 1; changes: readonly Change[] };
export type DocProblemWord = 'not-json' | 'version' | 'revision-missing' | 'unknown-key' | 'bad-value' | 'secret-value' | 'secret-shape';
const DOC_PROBLEM_WORD_MAP: Record<DocProblemWord, true> = {
  'not-json': true, version: true, 'revision-missing': true, 'unknown-key': true, 'bad-value': true, 'secret-value': true,
  'secret-shape': true,
};
export const DOC_PROBLEM_WORDS: readonly DocProblemWord[] = Object.keys(DOC_PROBLEM_WORD_MAP) as DocProblemWord[];
export interface DocProblem { readonly path: string; readonly word: DocProblemWord; readonly at?: { line: number; column: number } }
export interface Change { readonly path: string; readonly from: unknown; readonly to: unknown }   // `to` may be `null`: back to the default
/** The resolver's answer: a value to write, or `clear`, an `auto` entry's override removed. */
export type Resolved = { readonly value: unknown } | { readonly clear: true };
export interface ResolvedChange { readonly path: string; readonly from: unknown; readonly to: Resolved }
export type PlanVerdict = 'applies' | 'confirm' | 'restart' | 'do-it-there' | 'refused' | 'moved';
const PLAN_VERDICT_MAP: Record<PlanVerdict, true> = { applies: true, confirm: true, restart: true, 'do-it-there': true, refused: true, moved: true };
export const PLAN_VERDICTS: readonly PlanVerdict[] = Object.keys(PLAN_VERDICT_MAP) as PlanVerdict[];
export interface PlanLine { readonly path: string; readonly from: unknown; readonly to: Resolved; readonly verdict: PlanVerdict; readonly cls: SettingClass; readonly yoursAlone: boolean; readonly stepUp: boolean; readonly why: string | null; readonly warning: string | null; readonly place: string | null }
/** `stale.moved` is `null` when the list is unknown: the revision's snapshot has left the held map, or the server restarted (D-9659). */
export interface SettingsPlan { readonly revision: string; readonly stale: { readonly moved: readonly string[] | null } | null; readonly lines: readonly PlanLine[]; readonly stepUp: boolean }
export type ApplyOutcome = 'applied' | 'unchanged' | 'refused' | 'moved' | 'unmeasured' | 'skipped';
const APPLY_OUTCOME_MAP: Record<ApplyOutcome, true> = { applied: true, unchanged: true, refused: true, moved: true, unmeasured: true, skipped: true };
export const APPLY_OUTCOMES: readonly ApplyOutcome[] = Object.keys(APPLY_OUTCOME_MAP) as ApplyOutcome[];
export interface ApplyLine { readonly path: string; readonly outcome: ApplyOutcome; readonly detail: string | null }
export interface SettingsApplyAnswer { readonly lines: readonly ApplyLine[]; readonly live: SettingsDocument }

/** The pointer Export writes at an `elsewhere` entry (G17). */
export const doItThere = (place: string): { readonly doItThere: string } => ({ doItThere: place });

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const sameJson = (a: unknown, b: unknown): boolean => canon(a) === canon(b);
/** JSON with every object's keys in order: equal values spell equal text. */
export function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}
const isUnreadableMark = (v: unknown): boolean => sameJson(v, UNREADABLE);

// ── Where each key sits in the text ─────────────────────────────────────────────────────────────────────────────────

interface At { line: number; column: number }
/** The line and column of every member key (and array element) of a valid JSON text, keyed by its dotted path. Only ever
 *  run on a text `JSON.parse` accepted. */
function locate(text: string): Map<string, At> {
  const out = new Map<string, At>();
  let i = 0;
  const lineStarts: number[] = [0];
  for (let k = 0; k < text.length; k++) if (text[k] === '\n') lineStarts.push(k + 1);
  const atOf = (pos: number): At => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid]! <= pos) lo = mid; else hi = mid - 1; }
    return { line: lo + 1, column: pos - lineStarts[lo]! + 1 };
  };
  const ws = (): void => { while (i < text.length && ' \t\r\n'.includes(text[i]!)) i++; };
  const str = (): string => {
    const start = i;
    i++;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i)) as string;
  };
  const value = (path: string): void => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; ws();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws();
        const keyAt = i;
        const key = str();
        const p = path === '' ? key : `${path}.${key}`;
        if (!out.has(p)) out.set(p, atOf(keyAt));
        ws(); i++; // ':'
        value(p);
        ws();
        if (text[i] === ',') { i++; continue; }
        i++; return; // '}'
      }
    }
    if (c === '[') {
      i++; ws();
      if (text[i] === ']') { i++; return; }
      for (let n = 0; ; n++) {
        ws();
        const p = `${path}.${n}`;
        if (!out.has(p)) out.set(p, atOf(i));
        value(p);
        ws();
        if (text[i] === ',') { i++; continue; }
        i++; return; // ']'
      }
    }
    if (c === '"') { str(); return; }
    while (i < text.length && !',}] \t\r\n'.includes(text[i]!)) i++;
  };
  value('');
  return out;
}

/** The line and column `JSON.parse` names in its message, or the end of the text. */
function parseErrorAt(text: string, message: string): At {
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) };
  const pos = /position (\d+)/.exec(message);
  const p = pos ? Math.min(Number(pos[1]), text.length) : text.length;
  const before = text.slice(0, p).split('\n');
  return { line: before.length, column: before[before.length - 1]!.length + 1 };
}

// ── Values ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const VALUE_ENVELOPE = new RegExp(BOX_SETTING_VALUE_SHAPE);
const ZONE_SHAPE = /^[A-Za-z0-9_+\-/]{1,64}$/;
const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Whether `v` fits an entry's value kind (never `null`, `"auto"` or the unreadable mark: the caller decides those). */
function fits(entry: SettingEntry, v: unknown): boolean {
  const k = entry.value;
  switch (k.kind) {
    case 'choice': case 'box-choice': case 'switch-choice': {
      const words = wordsOf(entry);
      return typeof v === 'string' && words !== null && words.includes(v);
    }
    case 'int': return isInt(v, k.min, k.max);
    case 'size': return typeof v === 'string' && VALUE_ENVELOPE.test(v);
    case 'bool': return typeof v === 'boolean';
    case 'pool': return typeof v === 'string' && POOL_NAME_RE.test(v);
    case 'pools': return Array.isArray(v) && v.every((p) => typeof p === 'string' && POOL_NAME_RE.test(p))
      && new Set(v).size === v.length;
    case 'release-tag': return isReleaseTag(v);
    case 'text': return typeof v === 'string' && v.length <= k.max;
    case 'status': return isObj(v) && Object.keys(v).length === 1 && typeof v['set'] === 'boolean';
    case 'backstop': return isObj(v) && Object.keys(v).length === 2 && isInt(v['hour'], 0, 23)
      && typeof v['zone'] === 'string' && ZONE_SHAPE.test(v['zone']);
    case 'elsewhere': return true;
  }
}

/** Whether a value fits an entry's value kind: the export's own check (`compose.ts`) of what a reader answered. */
export const valueFits = (entry: SettingEntry, v: unknown): boolean => fits(entry, v);

/** The two credential shapes `linear-egress` reads, from their one home (`CREDENTIAL_MASKS`). */
const SHAPES = { genericSk: credentialMaskSource('genericSk'), jwt: credentialMaskSource('jwt') };
/** Whether the shared masker counts `s` as holding a secret, under the two profiles the check runs (review 5952's F4):
 *  `docs` (URL userinfo, query tokens, GitHub and Linear keys, Authorization headers) and `linear-egress` (PEM private-key
 *  blocks, JWTs, the known and generic `sk-` tokens, header and bearer values, secret assignments). */
const holdsSecret = (s: string): boolean => redactCount('docs', s).masked > 0 || redactCount('linear-egress', s, SHAPES).masked > 0;
/** A path with whatever either profile counts as a secret masked out, before a problem names it: a key the check refuses
 *  is the person's own text, and a problem never echoes a secret. */
const maskedPath = (p: string): string => redactCount('docs', redactCount('linear-egress', p, SHAPES).text).text;
/** Whether a key the paste descends into holds a secret: the key itself, or the path it ends, which holds a JWT spread
 *  over nested keys with its dots (review 5959's F1). A project name, an account id or a node is only ever a key. */
const keyHoldsSecret = (key: string, path: string): boolean => holdsSecret(key) || holdsSecret(path);
/** Whether a change's path holds a secret, whole or in one segment (review 5959's F1). */
const pathHoldsSecret = (p: string): boolean => holdsSecret(p) || p.split('.').some(holdsSecret);

/** The first string under `v` (itself included) that the shared masker counts as a secret, as a path suffix; or null. */
function secretUnder(v: unknown, at: string): string | null {
  if (typeof v === 'string') return holdsSecret(v) ? at : null;
  if (Array.isArray(v)) {
    for (let n = 0; n < v.length; n++) { const hit = secretUnder(v[n], `${at}.${n}`); if (hit !== null) return hit; }
    return null;
  }
  if (isObj(v)) {
    for (const key of Object.keys(v)) {
      if (holdsSecret(key)) return at;
      const hit = secretUnder(v[key], `${at}.${key}`);
      if (hit !== null) return hit;
    }
  }
  return null;
}

/** The problem one value of one entry has, or null. */
function valueProblem(entry: SettingEntry, path: string, v: unknown): { path: string; word: DocProblemWord } | null {
  const secret = secretUnder(v, path);
  if (secret !== null) return { path: secret, word: 'secret-shape' };
  // An export's pointer, a stop and a measured value are ignored by Apply, so whatever they hold is accepted.
  if (entry.write === 'read-only' || entry.value.kind === 'elsewhere') return null;
  // The unreadable mark first, so it is `bad-value` under `secrets` as in every other section (review 5959's F11).
  if (isUnreadableMark(v)) return { path, word: 'bad-value' };
  if (entry.section === 'secrets') return fits(entry, v) ? null : { path, word: 'secret-value' };
  if (v === null) return null;
  if (v === 'auto' && entry.default.kind === 'auto') return null;
  return fits(entry, v) ? null : { path, word: 'bad-value' };
}

/** Walks one subtree of a paste, collecting each leaf's problem. A leaf is the first path the catalogue names. */
function walk(path: string, v: unknown, problems: { path: string; word: DocProblemWord }[]): void {
  const entry = entryFor(path);
  if (entry !== null) {
    const p = valueProblem(entry, path, v);
    if (p !== null) problems.push(p);
    return;
  }
  if (isUnreadableMark(v)) { problems.push({ path, word: 'bad-value' }); return; }
  // An object at a path with no entries beneath it is an unknown key even when it is empty (review 5952's F12).
  if (!isObj(v) || (Object.keys(v).length === 0 && !isEntryPrefix(path))) {
    const secret = secretUnder(v, path);
    problems.push({ path: secret ?? path, word: secret !== null ? 'secret-shape' : 'unknown-key' });
    return;
  }
  for (const key of Object.keys(v)) {
    // Each key is scanned before the check descends into it: one holding a secret is refused whole, and the problem names
    // its path with the secret masked out, never the key (review 5959's F1).
    if (keyHoldsSecret(key, `${path}.${key}`)) { problems.push({ path: `${path}.${key}`, word: 'secret-shape' }); continue; }
    walk(`${path}.${key}`, v[key], problems);
  }
}

/**
 * The browser's check and the server's first check: JSON, `version`, a paste's `revision` (`revision-missing`), every key
 * known to the catalogue, each value's shape, `{"unreadable":true}` refused in a paste, `secrets.*` status only, and no
 * key or string the shared masker (`redactCount`, its `docs` and `linear-egress` profiles) counts as a secret: every key
 * before the check descends into it, a change's path (whole and by segment) and its `from`, and the paste's `revision`
 * (review 5959's F1, F2). Each problem carries its line and column, and its path with any secret masked out. It never
 * echoes a value.
 */
export function checkDocumentText(text: string):
  { ok: true; paste: SettingsPaste } | { ok: true; changes: SettingsChanges } | { ok: false; problems: DocProblem[] } {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { ok: false, problems: [{ path: '', word: 'not-json', at: parseErrorAt(text, e instanceof Error ? e.message : '') }] };
  }
  const found: { path: string; word: DocProblemWord }[] = [];
  if (!isObj(doc)) return { ok: false, problems: [{ path: '', word: 'not-json', at: { line: 1, column: 1 } }] };
  if (doc['version'] !== SETTINGS_DOC_VERSION) found.push({ path: 'version', word: 'version' });
  if (Object.hasOwn(doc, 'changes')) {
    const changes = doc['changes'];
    if (!Array.isArray(changes)) found.push({ path: 'changes', word: 'bad-value' });
    else {
      changes.forEach((c, n) => {
        if (!isObj(c) || typeof c['path'] !== 'string' || !Object.hasOwn(c, 'from') || !Object.hasOwn(c, 'to')
          || Object.keys(c).length !== 3) {
          found.push({ path: `changes.${n}`, word: 'bad-value' });
          return;
        }
        // A change's path is the person's text as much as its values, scanned before the catalogue is asked (review 5959's F1).
        if (pathHoldsSecret(c['path'])) { found.push({ path: c['path'], word: 'secret-shape' }); return; }
        const entry = entryFor(c['path']);
        if (entry === null) { found.push({ path: c['path'], word: 'unknown-key' }); return; }
        // A change's `from` is the person's text as much as its `to` (review 5952's F4).
        const fromSecret = secretUnder(c['from'], c['path']);
        if (fromSecret !== null) { found.push({ path: fromSecret, word: 'secret-shape' }); return; }
        const p = valueProblem(entry, c['path'], c['to']);
        if (p !== null) found.push(p);
      });
    }
    for (const key of Object.keys(doc)) if (key !== 'version' && key !== 'changes') found.push({ path: key, word: 'unknown-key' });
  } else {
    if (typeof doc['revision'] !== 'string' || doc['revision'] === '') found.push({ path: 'revision', word: 'revision-missing' });
    // The revision is scanned as any other string; its shape is S2's to check (review 5959's F2).
    else if (secretUnder(doc['revision'], 'revision') !== null) found.push({ path: 'revision', word: 'secret-shape' });
    for (const key of Object.keys(doc)) {
      if (key === 'version' || key === 'revision') continue;
      if (!(SETTING_SECTIONS as readonly string[]).includes(key)) { found.push({ path: key, word: 'unknown-key' }); continue; }
      walk(key, doc[key], found);
    }
  }
  if (found.length > 0) {
    const where = locate(text);
    // A change's problem sits at its element of `changes`; any other at its own key.
    const changePaths = Array.isArray(doc['changes'])
      ? new Map((doc['changes'] as unknown[]).map((c, n) => [isObj(c) && typeof c['path'] === 'string' ? c['path'] : `changes.${n}`, `changes.${n}`]))
      : new Map<string, string>();
    const problems: DocProblem[] = found.map((p) => {
      const at = where.get(changePaths.get(p.path) ?? p.path) ?? where.get(p.path.split('.')[0]!);
      const path = maskedPath(p.path);
      return at === undefined ? { path, word: p.word } : { path, word: p.word, at };
    });
    problems.sort((a, b) => (a.at?.line ?? 0) - (b.at?.line ?? 0) || (a.at?.column ?? 0) - (b.at?.column ?? 0));
    return { ok: false, problems };
  }
  if (Object.hasOwn(doc, 'changes')) return { ok: true, changes: doc as unknown as SettingsChanges };
  return { ok: true, paste: doc as unknown as SettingsPaste };
}

// ── Changes and the resolver ───────────────────────────────────────────────────────────────────────────────────────

const valueAt = (root: unknown, keys: readonly string[]): unknown => {
  let v: unknown = root;
  for (const k of keys) { if (!isObj(v) || !Object.hasOwn(v, k)) return undefined; v = v[k]; }
  return v;
};

/**
 * The changes a paste asks for: each leaf present in the paste and different from the live document, in the paste's own
 * order. Stops, measured values and read-only rows are skipped, and so is an `elsewhere` pointer pasted back unchanged; a
 * test box key pasted anywhere is a change at its own path, which the catalogue answers with the Test box pointer (F3 (v)).
 * `from` is the live document's value at that path, `null` where it holds none.
 */
export function changesOf(live: SettingsDocument, paste: SettingsPaste): Change[] {
  const out: Change[] = [];
  const visit = (keys: string[], v: unknown): void => {
    const path = keys.join('.');
    const entry = keys.length > 1 ? entryFor(path) : null;
    if (entry !== null) {
      if (entry.write === 'read-only') return;
      const from = valueAt(live, keys);
      if (!sameJson(v, from)) out.push({ path, from: from === undefined ? null : from, to: v });
      return;
    }
    // A key holding a secret, which the check refuses (`secret-shape`), is never descended into: no path this returns
    // carries a secret whole (review 5959's F1).
    if (isObj(v)) for (const k of Object.keys(v)) if (!keyHoldsSecret(k, `${path}.${k}`)) visit([...keys, k], v[k]);
  };
  for (const section of SETTING_SECTIONS) {
    if (!Object.hasOwn(paste, section)) continue;
    visit([section], paste[section]);
  }
  return out;
}

/**
 * The resolver, pure: `null` becomes the entry's default before any writer's `check` and `stepUp` run. A `value` entry
 * gives its literal, a `switch` entry its row's default from `SWITCHES`, and an `auto` entry, for `null` and for `"auto"`
 * alike, `{clear: true}`, which its writer turns into its own act (for a box key, the line is removed from `ccrc.env`, so
 * the sized layer or the built-in default answers again). Review 5935's F4: no box default is read, so nothing here is
 * unmeasured. L4 calls it first; no writer re-derives a default.
 */
export function resolveChange(change: Change, entry: SettingEntry): ResolvedChange {
  const back = change.to === null || (change.to === 'auto' && entry.default.kind === 'auto');
  if (!back) return { path: change.path, from: change.from, to: { value: change.to } };
  const d = entry.default;
  if (d.kind === 'auto') return { path: change.path, from: change.from, to: { clear: true } };
  if (d.kind === 'switch') {
    const row = SWITCHES[entry.switch as SettingSwitchName];
    return { path: change.path, from: change.from, to: { value: row.default } };
  }
  return { path: change.path, from: change.from, to: { value: d.value } };
}
