// L1 policy, context C12 (Kit): the kit store composed into one JSON document, the digest that names the store it was read from (Kit
// W26, slice kit-document-read; spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md §2 and §4), and what an edited
// document would change (slice kit-document-apply; §3 and §5). Pure: the store's reading, the launch rows and the package store's
// census arrive as arguments. The shape and its reader are `shared/kitDocument.ts`.
//
// NAMES AND VERSIONS ONLY. A package's kind and parts, and every time and actor of a row, stay out: no command, path, credential or
// hook body is in a document.
//
// THE PLAN ADDS NO RULE. A changed layer is asked of the layer door's own deciders in that door's order (`decideKit.ts`, `kitArm.ts`),
// and its refusal is their word. What is decided here is the document's own: which stored row a line stands for, what a line may not
// change, and the plain words of the preview.
//
// A MASKED VALUE IS READ, NEVER WRITTEN. The read a document was copied from is masked, so a field that holds the mask is compared with
// the same field of the stored row as that read shows it (`shown`), and what is written is the row's own stored name. A name that is
// new where it stands has no row to be read from, so it is refused until it is spelled in full.
import { createHash } from 'node:crypto';
import { hasSecretMaskNotice } from '../../../shared/docsTracker.js';
import { isGatewayServicePackage } from '../../../shared/gateway.js';
import { KIT_LAYER_SCOPES, type KitLayer, type KitLayerScope, type KitPackage, type KitSource, type PackageStoreState } from '../../../shared/kit.js';
import {
  KIT_DOCUMENT_VERSION,
  type KitDocument, type KitDocumentInstall, type KitDocumentLayers, type KitDocumentLine, type KitDocumentLineWord, type KitDocumentPackage,
  type KitDocumentPlan,
} from '../../../shared/kitDocument.js';
import { canon } from '../../../shared/settingsDoc.js';
import { layerRefusalOf, layerSeedRefusalOf, layerWidens, mayCarryHook, type KitStoreSeedView } from './decideKit.js';
import { gapWords, layerStoreCheckNeededOf,layerStoreRefusalOf, layerStoreWordOf, type KitArmVerdict, type KitRowStates } from './kitArm.js';

/** The facts of the store a document is composed from (`kitStoreView`'s, by shape). */
export interface KitDocumentFacts {
  readonly sources: ReadonlyMap<string, KitSource>;
  readonly packages: ReadonlyMap<string, KitPackage>;
  readonly layers: readonly KitLayer[];
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byName = (a: { readonly name: string }, b: { readonly name: string }): number => compare(a.name, b.name);

/** The document's digest: the SHA-256 hex of the canonical text of its three sections, each layer list sorted and free of repeats,
 *  so a layer's order never moves it. It is taken over the store's own values, before the read's mask, so two stores that
 *  differ only in a masked value still differ here. */
export function kitStoreDigestOf(sections: Pick<KitDocument, 'sources' | 'packages' | 'layers'>): string {
  const { sources, packages, layers } = sections;
  const lists = (scope: KitLayerScope) => Object.fromEntries(Object.entries(layers[scope]).map(([k, names]) => [k, [...new Set(names)].sort(compare)]));
  return createHash('sha256').update(canon({ sources, packages, layers: { role: lists('role'), project: lists('project') } })).digest('hex');
}

/** The whole store as one document: every source and package by name, and every stored layer, the empty ones included. */
export function composeKitDocument(facts: KitDocumentFacts): KitDocument {
  const sources = [...facts.sources.values()].sort(byName).map(({ name, kind, location, trusted }) => ({ name, kind, location, trusted }));
  const packages = [...facts.packages.values()].sort(byName).map(({ name, source, version }) => ({ name, source, version }));
  // `fromEntries` defines each key, so a project named as an object's own member is a key like any other.
  const layers = Object.fromEntries(KIT_LAYER_SCOPES.map((scope) => [
    scope, Object.fromEntries(facts.layers.filter((l) => l.scope === scope).map((l) => [l.key, [...new Set(l.packages)].sort(compare)])),
  ])) as unknown as KitDocumentLayers;
  return { version: KIT_DOCUMENT_VERSION, storeDigest: kitStoreDigestOf({ sources, packages, layers }), sources, packages, layers };
}

// ─── What an edited document would change ─────────────────────────────────────────────────────────────────────────────

/** The fleet box's package store as one census read found it: what it holds, or the verdict a census that could not be read is. */
export type KitDocumentStoreRead =
  | { readonly kind: 'read'; readonly hold: PackageStoreState | { state: 'unmeasured' } }
  | { readonly kind: 'unread'; readonly verdict: Extract<KitArmVerdict, { kind: 'store-unmeasured' | 'store-unreadable' }> };

export interface KitDocumentPlanInput {
  readonly document: KitDocument;
  /** The store as it stands, and the two documents composed from it: the stored values, and the same as the masked read shows them,
   *  line for line. */
  readonly view: KitDocumentFacts & KitStoreSeedView;
  readonly stored: KitDocument;
  readonly shown: KitDocument;
  readonly rows: KitRowStates;
  /** Null until the census was read. */
  readonly store: KitDocumentStoreRead | null;
}

/** What an apply writes: every trust that moves and every layer that changes, by stored name. */
export interface KitDocumentWrites {
  readonly trust: readonly { readonly name: string; readonly trusted: boolean }[];
  readonly layers: readonly KitLayer[];
}

export interface KitDocumentPlanned {
  readonly plan: KitDocumentPlan;
  /** True when a name is added to a layer a launch row composes and the census was not given: the caller reads it once and plans again.
   *  Until then those layers are refused `store-unmeasured`, so a caller that does not ask never applies one. */
  readonly asksStore: boolean;
  /** Empty whenever the plan refuses a line: a document is applied whole or not at all. */
  readonly writes: KitDocumentWrites;
}

/** The plan's refused lines, which the door refuses the whole document for. */
export const refusedLinesOf = (plan: KitDocumentPlan): readonly KitDocumentLine[] => plan.lines.filter((l) => l.group === 'refused');

const SPELL_IN_FULL = 'A masked value stands for a stored one only where the document still reads as the store does: spell it in full.';
const STORED_LINE_SENTENCE = 'A stored line must read as the store holds it; the document changes no package, and only the trust of a source.';

/** Whether a field of the document reads as the stored one: the stored value itself, or the mask the read shows in its place. */
const reads = (given: string, stored: string | undefined, shown: string | undefined): boolean =>
  given === stored || (hasSecretMaskNotice(given) && given === shown);

interface LineMatch { readonly row: number | null; readonly same: boolean }

/** Which stored row each line of a section stands for, and whether its compared fields read as that row's. A whole name takes its row
 *  first. Then the lines whose name holds the mask, in the document's order, each take the first row left that reads as the whole line,
 *  so rows one masked form makes alike match in the read's own order. A masked line left over takes a row of its masked name that is
 *  left, as a changed line, so the row is not called missing too; with none left it stands for no row. */
function matchLines<T extends { readonly name: string }>(
  given: readonly (T | null)[], stored: readonly T[], shown: readonly T[], fields: readonly (keyof T & string)[],
): { readonly lines: readonly (LineMatch | null)[]; readonly left: readonly T[] } {
  const taken = new Set<number>();
  const lines: (LineMatch | null)[] = given.map(() => null);
  const byStored = new Map(stored.map((s, i) => [s.name, i]));
  const byShown = new Map<string, number[]>();
  shown.forEach((s, i) => { byShown.set(s.name, [...(byShown.get(s.name) ?? []), i]); });
  const sameRow = (line: T, row: number): boolean =>
    fields.every((f) => reads(String(line[f]), String(stored[row]?.[f]), String(shown[row]?.[f])));
  const take = (at: number, row: number, same: boolean): void => { taken.add(row); lines[at] = { row, same }; };

  const masked: { readonly line: T; readonly at: number }[] = [];
  given.forEach((line, at) => {
    if (line === null) return;
    if (hasSecretMaskNotice(line.name)) { masked.push({ line, at }); return; }
    const row = byStored.get(line.name);
    if (row === undefined) lines[at] = { row: null, same: false };
    else take(at, row, sameRow(line, row));
  });
  const free = (name: string): readonly number[] => (byShown.get(name) ?? []).filter((row) => !taken.has(row));
  for (const { line, at } of masked) {
    const row = free(line.name).find((r) => sameRow(line, r));
    if (row !== undefined) take(at, row, true);
  }
  for (const { line, at } of masked) {
    if (lines[at] !== null) continue;
    const row = free(line.name)[0];
    if (row === undefined) lines[at] = { row: null, same: false };
    else take(at, row, false);
  }
  return { lines, left: stored.filter((_, i) => !taken.has(i)) };
}

const isInstallLine = (p: KitDocumentPackage | KitDocumentInstall): p is KitDocumentInstall => 'install' in p;
const holdsMask = (...values: readonly unknown[]): boolean => hasSecretMaskNotice(JSON.stringify(values));

const refusedLine = (path: string, subject: string, names: readonly string[], word: KitDocumentLineWord, sentence: string, masked: boolean): KitDocumentLine =>
  ({ group: 'refused', path, names, word, text: `${subject}: ${word}. ${sentence}${masked ? ` ${SPELL_IN_FULL}` : ''}` });

function planSources(i: KitDocumentPlanInput): { lines: KitDocumentLine[]; trust: { name: string; trusted: boolean }[] } {
  const lines: KitDocumentLine[] = [];
  const trust: { name: string; trusted: boolean }[] = [];
  const match = matchLines(i.document.sources, i.stored.sources, i.shown.sources, ['kind', 'location']);
  i.document.sources.forEach((line, at) => {
    const path = `sources.${at}`;
    const { row, same } = match.lines[at]!;
    if (!same) {
      const masked = holdsMask(line.name, line.kind, line.location);
      const absent = row === null && !masked;
      lines.push(refusedLine(path, `source ${line.name}`, [line.name], absent ? 'unknown-source' : 'source-differs',
        absent ? 'The store holds no such source; a source enters it only through an install.' : STORED_LINE_SENTENCE, masked));
      return;
    }
    const held = i.stored.sources[row!]!;
    if (line.trusted === held.trusted) return;
    trust.push({ name: held.name, trusted: line.trusted });
    lines.push({
      group: line.trusted ? 'trusted' : 'distrusted', path, names: [held.name], word: null,
      text: `source ${held.name}: ${line.trusted ? 'newly trusted' : 'no longer trusted'}`,
    });
  });
  for (const s of match.left) {
    lines.push(refusedLine('sources', `source ${s.name}`, [s.name], 'source-missing', 'The store keeps every source, so its line must stay in the document.', false));
  }
  return { lines, trust };
}

function planPackages(i: KitDocumentPlanInput): KitDocumentLine[] {
  const lines: KitDocumentLine[] = [];
  // A stored row is always a stored line (`composeKitDocument`); the filter only says so to the type.
  const stored = i.stored.packages.filter((p): p is KitDocumentPackage => !isInstallLine(p));
  const shown = i.shown.packages.filter((p): p is KitDocumentPackage => !isInstallLine(p));
  const match = matchLines(i.document.packages.map((p) => (isInstallLine(p) ? null : p)), stored, shown, ['source', 'version']);
  // An install line whose name the store holds stands in place of that package's stored line (§6), so the package is not missing.
  const installs = new Set<string>();
  i.document.packages.forEach((line, at) => {
    const path = `packages.${at}`;
    if (isInstallLine(line)) {
      installs.add(line.name);
      lines.push(refusedLine(path, `package ${line.name}`, [line.name], 'install-unavailable', 'This server does not apply install lines yet: install the package from the Kit page.', holdsMask(line)));
      return;
    }
    if (match.lines[at]!.same) return;
    lines.push(refusedLine(path, `package ${line.name}`, [line.name], 'package-differs', STORED_LINE_SENTENCE, holdsMask(line.name, line.source, line.version)));
  });
  for (const p of match.left.filter((x) => !installs.has(x.name))) {
    lines.push(refusedLine('packages', `package ${p.name}`, [p.name], 'package-missing', 'The store keeps every package, so its line must stay in the document.', false));
  }
  return lines;
}

/** A layer's list read against the stored one: the stored names it holds, and the masked names that stand for none. A masked name reads
 *  as the stored layer's names of that form, and only when the list holds as many of them as the stored layer does; any other count has
 *  added a name, or has not said which it keeps. */
function layerNamesOf(given: readonly string[], stored: readonly string[], shown: readonly string[]): { names: string[]; masked: string[] } {
  const names = new Set<string>();
  const forms = new Map<string, number>();
  for (const n of given) {
    if (hasSecretMaskNotice(n)) forms.set(n, (forms.get(n) ?? 0) + 1);
    else names.add(n);
  }
  const masked: string[] = [];
  for (const [form, count] of forms) {
    const held = stored.filter((_, at) => shown[at] === form);
    if (held.length === count) for (const n of held) names.add(n);
    else masked.push(form);
  }
  return { names: [...names].sort(compare), masked: masked.sort(compare) };
}

const LAYER_SENTENCES: Readonly<Record<Extract<KitDocumentLineWord, 'seed-first' | 'unknown-package' | 'version-not-concrete' | 'overlord-hook'>, string>> = {
  'seed-first': 'Role layers come from the seed: apply the seed first, then change a role layer.',
  'unknown-package': 'The store holds no package of that name for a layer to add.',
  'version-not-concrete': 'The package is recorded at a version that names no staged copy, so a changed layer may not hold it.',
  'overlord-hook': "The Overlord's layer may not hold a package that carries, or may carry, a hook.",
};

/** What a layer refused by the package store is told. The layer door's detail for a gap speaks of a launch row's launches, which a
 *  preview does not show, so the gap is said of the layer here; any other verdict's own detail reads as it stands. */
function storeSentenceOf(v: Exclude<KitArmVerdict, { kind: 'ok' }>): string {
  if (v.kind !== 'gaps') return `${v.detail.charAt(0).toUpperCase()}${v.detail.slice(1)}.`;
  const lead = v.storeAbsent ? 'The fleet box has no kit package store, so it does not hold' : "The fleet box's kit package store does not hold";
  return `${lead} what this layer adds: ${v.gaps.map(gapWords).join('; ')}.`;
}

interface LayerPlan { readonly lines: readonly KitDocumentLine[]; readonly write: KitLayer | null; readonly widens: boolean; readonly asksStore: boolean }

/** One layer, in the layer door's order: the seed, the names, the package store, the step-up. A layer whose list the document leaves as
 *  it is stored is asked only what a rule would say of it today, to show it, and is never refused. */
function planLayer(i: KitDocumentPlanInput, scope: KitLayerScope, key: string): LayerPlan {
  const path = `layers.${scope}.${key}`;
  const subject = scope === 'role' ? `${key} role` : key;
  const listOf = (d: KitDocument): readonly string[] => (Object.hasOwn(d.layers[scope], key) ? d.layers[scope][key]! : []);
  const stored = listOf(i.stored);
  const read = layerNamesOf(listOf(i.document), stored, listOf(i.shown));
  const before = i.view.layers.find((l) => l.scope === scope && l.key === key) ?? null;
  const had = new Set(stored);
  const has = new Set(read.names);
  const added = read.names.filter((n) => !had.has(n));
  const removed = stored.filter((n) => !has.has(n));
  const line = (l: Omit<KitDocumentLine, 'path'>): KitDocumentLine => ({ ...l, path });

  if (read.masked.length === 0 && added.length === 0 && removed.length === 0) {
    const today = layerRefusalOf({ scope, key, packages: stored }, i.view);
    const kept = today === null ? [] : [line({
      group: 'kept', names: today.packages, word: today.word,
      text: `${subject} keeps ${today.packages.join(', ')}: ${today.word} (stored before, not written now)`,
    })];
    return { lines: kept, write: null, widens: false, asksStore: false };
  }

  const refused = (word: KitDocumentLineWord, names: readonly string[], sentence: string, masked = false): LayerPlan =>
    ({ lines: [refusedLine(path, `${subject}, ${names.join(', ')}`, names, word, sentence, masked)], write: null, widens: false, asksStore: false });
  const after: KitLayer = { scope, key, packages: read.names };
  if (layerSeedRefusalOf(after, i.view) !== null) {
    return refused('seed-first', [...added, ...removed, ...read.masked].sort(compare), LAYER_SENTENCES['seed-first']);
  }
  const rule = layerRefusalOf(after, i.view);
  if (read.masked.length > 0) {
    const unknown = rule?.word === 'unknown-package' ? rule.packages : [];
    return refused('unknown-package', [...unknown, ...read.masked].sort(compare), LAYER_SENTENCES['unknown-package'], true);
  }
  if (rule !== null) return refused(rule.word, rule.packages, LAYER_SENTENCES[rule.word]);

  const asked = { ...i.rows, before, after };
  if (layerStoreCheckNeededOf(asked)) {
    if (i.store === null) return { ...refused('store-unmeasured', added, 'The package store was not asked.'), asksStore: true };
    const verdict = i.store.kind === 'unread' ? i.store.verdict : layerStoreRefusalOf({ ...asked, store: i.view, hold: i.store.hold });
    if (verdict.kind !== 'ok') {
      const { word, gaps } = layerStoreWordOf(verdict);
      return refused(word, gaps.length > 0 ? gaps.map((g) => g.name).sort(compare) : added, storeSentenceOf(verdict));
    }
  }

  const lines: KitDocumentLine[] = [];
  if (added.length > 0) lines.push(line({ group: 'added', names: added, word: null, text: `${subject}: adds ${added.join(', ')}` }));
  for (const name of added) {
    const p = i.view.packages.get(name);
    // A gateway service's package is built in: it has no row, and no hook.
    if (p === undefined || isGatewayServicePackage(name) || !mayCarryHook(p)) continue;
    const carries = p.parts === 'unmeasured' ? 'may carry a hook (its parts were not measured)' : `carries a hook (${p.parts.hookEvents.join(', ')})`;
    lines.push(line({ group: 'hook', names: [name], word: null, text: `${name} ${carries} and joins ${scope === 'role' ? `the ${subject}` : subject}` }));
  }
  if (removed.length > 0) {
    lines.push(line({
      group: 'removed', names: removed, word: null,
      text: read.names.length === 0
        ? `${subject}: emptied (had ${removed.length} ${removed.length === 1 ? 'package' : 'packages'}: ${removed.join(', ')})`
        : `${subject}: removes ${removed.join(', ')}`,
    }));
  }
  return { lines, write: after, widens: layerWidens(before, after), asksStore: false };
}

/** What the document would change, line by line, and what applying it writes. The caller has already found its digest to be the
 *  store's. A layer the document leaves out is emptied; an empty list under a key the store lacks changes nothing. */
export function planKitDocument(i: KitDocumentPlanInput): KitDocumentPlanned {
  const sources = planSources(i);
  const layers = KIT_LAYER_SCOPES.flatMap((scope) =>
    [...new Set([...Object.keys(i.stored.layers[scope]), ...Object.keys(i.document.layers[scope])])].sort(compare).map((key) => planLayer(i, scope, key)));
  const lines = [...sources.lines, ...planPackages(i), ...layers.flatMap((l) => l.lines)];
  const stepUp = sources.trust.some((t) => t.trusted) || layers.some((l) => l.widens);
  const planHash = createHash('sha256').update(canon({ storeDigest: i.stored.storeDigest, stepUp, lines })).digest('hex');
  const plan: KitDocumentPlan = { planHash, stepUp, lines };
  const writes: KitDocumentWrites = refusedLinesOf(plan).length > 0
    ? { trust: [], layers: [] }
    : { trust: sources.trust, layers: layers.flatMap((l) => (l.write === null ? [] : [l.write])) };
  return { plan, asksStore: layers.some((l) => l.asksStore), writes };
}
