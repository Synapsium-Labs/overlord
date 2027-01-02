// L3 adapter, context C12 (Kit): the kit store in coord.db (migration in schema.ts; Kit W1, Task A5). Functions over the `DatabaseSync`
// that `CoordStore.db` carries, synchronous, one `tx()` per write, as `continuity/quizStore.ts` is. THE ONE WRITER of every
// kit table but `kit_service_sign_ins`, whose one writer is `oauthStore.ts`, and `kit-store.test.ts` scans `server/src` for any other statement that writes one:
// - `kit_packages`: `applySeed` (the seed's packages, origin 'seed') and `recordInstall` (an install's, origin 'install');
// - `kit_sources`: `applySeed` (the seed's marketplaces, origin 'seed'), `setSourceTrust` (the operator's trust, origin 'operator') and
//   `recordInstall` (a missing source row, untrusted, origin 'install', and trust through the same inner function `setSourceTrust` calls),
//   and `applyKitDocument` (Kit W26: a trust the document moves, through that function too);
// - `kit_installs` and `kit_package_templates` (Kit W25): `startInstall`, `recordCheck`, `markInstall`, `recordInstall` and
//   `settleInterruptedInstalls`; read by `installsView` and `installViewOf`;
// - `kit_layers`: `applySeed` (the seed's role layers), `setLayer` (the operator's row; an empty list is stored, never deleted) and
//   `applyKitDocument` (each layer the document changes, through `setLayer`'s inner function);
// - `kit_events`: the writers above, each appending its own row in the transaction that wrote the fact it records. The document has no
//   event of its own: its changes are `layer` and `trust` events, as the buttons' are.
// Reads: `kitStoreView` (the whole store, for the decider and the doors) and `kitEvents` (the newest events).
// Rules it keeps:
// - A STORED ROW THAT NO LONGER PARSES IS ITS OWN ANSWER. `kitStoreView` answers `unreadable`, naming the table and the row,
//   for bad JSON, an unknown kind, a trusted value outside 0 and 1, a layer scope outside the two words, and a `packages`
//   value that is not an array of strings; a query that throws (a table missing on a file too old to have it) is `unreadable`
//   too. It never answers a store without the row, and it never throws: the decider turns `unreadable` into `store-unreadable`.
// - A PACKAGE'S `parts` IS EITHER THE FOUR NAME LISTS OR THE JSON TEXT `"unmeasured"` (a selected-version sighting was unreadable);
//   unreadable parts never become empty lists, since the Overlord's no-hook rule fails closed on them (`mayCarryHook`).
// - THE MAPS ARE KEYED BY THE ROW'S OWN `name`, so a key always equals the value's `name`.
// - THE SEED RUNS ONCE: `applySeed` refuses `already-seeded`, writing nothing, when any `kit_packages` row exists or a 'seed' event
//   was recorded (the two readings `seededOf` counts, so a seed of homes with no plugin is not seeded twice). It then refuses
//   `role-layers-exist`, writing nothing, when an operator stored any role layer before it ran (a project layer does not block
//   it). It never overwrites a source an operator wrote before it ran (`ON CONFLICT DO NOTHING`).
// - `setLayer` never overwrites a row it cannot read: the event's `before` would be a lie, and a null `before` means "no row".
// - Census rows hold names, versions and sanitized source locations, not credentials, and no local path (ccd keeps a location only as an https/http/ssh/git/git+https/git+ssh URL, an scp source written with a user, or an owner/repo from a bare string source or a repo field; a path field's value and every other form is blank).
import type { DatabaseSync } from 'node:sqlite';
import { tx } from '../coord/tx.js';
import { seededOf, type KitStoreView } from './decideKit.js';
import { sourceNameTakenOf, sourceRowOf } from './installDecide.js';
import { composeKitDocument, type KitDocumentWrites } from './kitDocument.js';
import type { SeedPlan } from './seedOf.js';
import {
  KIT_INSTALL_STATES, KIT_INSTALL_TTL_MS, isKitDeliveryRefusal, isKitFetchRefusal, readKitCheck, readKitInstallSource,
  type KitCheck, type KitCheckedParts, type KitDeliveryRefusal, type KitFetchRefusal, type KitInstallSource, type KitInstallState, type KitInstallView,
} from '../../../shared/kitInstall.js';
import {
  KIT_LAYER_SCOPES, KIT_PACKAGE_KINDS, KIT_SOURCE_KINDS,
  type KitLayer, type KitLayerScope, type KitPackage, type KitPackageKind, type KitPackageParts, type KitSource, type KitSourceKind,
} from '../../../shared/kit.js';

/** A read that tells a failed read apart from an answer: `unreadable` names the table and row (or the query) that failed. */
export type KitRead<T> = { kind: 'read'; value: T } | { kind: 'unreadable'; detail: string };

/** One recorded event, as `kitEvents` reads it; `detail` is the parsed JSON of the row. */
export interface KitEventRow { at: number; actor: string; act: string; detail: unknown }

// ─── Parsing a stored row ─────────────────────────────────────────────────────────────────────────────────────────────

class RowUnreadable extends Error {}
const bad = (table: string, row: string, why: string): never => { throw new RowUnreadable(`${table} row '${row}': ${why}`); };

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function jsonOf(table: string, row: string, field: string, raw: unknown): unknown {
  if (typeof raw !== 'string') return bad(table, row, `${field} is not text`);
  try { return JSON.parse(raw) as unknown; } catch { return bad(table, row, `${field} is not JSON`); }
}

function partsOf(table: string, row: string, raw: unknown): KitPackageParts | 'unmeasured' {
  const v = jsonOf(table, row, 'parts', raw);
  if (v === 'unmeasured') return 'unmeasured';
  const o = (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : bad(table, row, 'parts is not an object')) as Record<string, unknown>;
  const field = (k: keyof KitPackageParts): string[] => {
    const x = o[k];
    return isStrings(x) ? x : bad(table, row, `parts.${k} is not an array of strings`);
  };
  return { skills: field('skills'), agents: field('agents'), mcpServers: field('mcpServers'), hookEvents: field('hookEvents') };
}

function namesOf(table: string, row: string, raw: unknown): string[] {
  const v = jsonOf(table, row, 'packages', raw);
  return isStrings(v) ? v : bad(table, row, 'packages is not an array of strings');
}

const text = (table: string, row: string, field: string, v: unknown): string =>
  (typeof v === 'string' ? v : bad(table, row, `${field} is not text`));

function packageOf(r: Record<string, unknown>): KitPackage {
  const name = text('kit_packages', String(r['name']), 'name', r['name']);
  const kind = r['kind'];
  if (!(KIT_PACKAGE_KINDS as readonly unknown[]).includes(kind)) bad('kit_packages', name, `kind '${String(kind)}' is unknown`);
  return {
    name, version: text('kit_packages', name, 'version', r['version']), source: text('kit_packages', name, 'source', r['source']),
    kind: kind as KitPackageKind, parts: partsOf('kit_packages', name, r['parts']),
  };
}

function sourceOf(r: Record<string, unknown>): KitSource {
  const name = text('kit_sources', String(r['name']), 'name', r['name']);
  const kind = r['kind'];
  if (!(KIT_SOURCE_KINDS as readonly unknown[]).includes(kind)) bad('kit_sources', name, `kind '${String(kind)}' is unknown`);
  const trusted = r['trusted'];
  if (trusted !== 0 && trusted !== 1) bad('kit_sources', name, `trusted ${String(trusted)} is not 0 or 1`);
  return { name, kind: kind as KitSourceKind, location: text('kit_sources', name, 'location', r['location']), trusted: trusted === 1 };
}

function layerOf(r: Record<string, unknown>): KitLayer {
  const key = text('kit_layers', String(r['key']), 'key', r['key']);
  const scope = r['scope'];
  const row = `${String(scope)}/${key}`;
  if (!(KIT_LAYER_SCOPES as readonly unknown[]).includes(scope)) bad('kit_layers', row, `scope '${String(scope)}' is unknown`);
  return { scope: scope as KitLayerScope, key, packages: namesOf('kit_layers', row, r['packages']) };
}

// ─── Reads ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function kitStoreView(db: DatabaseSync): KitRead<KitStoreView & { layers: readonly KitLayer[]; seededAt: number | null }> {
  try {
    const packages = new Map<string, KitPackage>();
    for (const r of db.prepare('SELECT name, version, source, kind, parts FROM kit_packages ORDER BY name').all()) {
      const p = packageOf(r);
      packages.set(p.name, p);
    }
    const sources = new Map<string, KitSource>();
    for (const r of db.prepare('SELECT name, kind, location, trusted FROM kit_sources ORDER BY name').all()) {
      const s = sourceOf(r);
      sources.set(s.name, s);
    }
    const layers = db.prepare('SELECT scope, key, packages FROM kit_layers ORDER BY scope, key').all().map((r) => layerOf(r));
    const seed = db.prepare("SELECT max(at) AS at FROM kit_events WHERE act = 'seed'").get() as { at: number | null } | undefined;
    return { kind: 'read', value: { packages, sources, layers, seededAt: seed?.at ?? null } };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'unreadable', detail: err instanceof RowUnreadable ? message : `kit store query failed: ${message}` };
  }
}

/** The two facts `seededOf` reads, by count and time alone: no row is parsed, so an unrelated unreadable row never reaches it. */
function seedFacts(db: DatabaseSync): { packages: { size: number }; seededAt: number | null } {
  const n = db.prepare('SELECT count(*) AS n FROM kit_packages').get() as { n: number };
  const seed = db.prepare("SELECT max(at) AS at FROM kit_events WHERE act = 'seed'").get() as { at: number | null } | undefined;
  return { packages: { size: Number(n.n) }, seededAt: seed?.at ?? null };
}

export function kitEvents(db: DatabaseSync, limit: number): readonly KitEventRow[] {
  const n = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  return db.prepare('SELECT at, actor, act, detail FROM kit_events ORDER BY id DESC LIMIT ?').all(n).map((r) => {
    const raw = String(r['detail']);
    let detail: unknown = raw;
    try { detail = JSON.parse(raw) as unknown; } catch { /* kept as the stored text: the writers only ever write JSON */ }
    return { at: Number(r['at']), actor: String(r['actor']), act: String(r['act']), detail };
  });
}

// ─── Writes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const sortedUnique = (names: readonly string[]): string[] => [...new Set(names)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

function appendEvent(db: DatabaseSync, at: number, actor: string, act: 'seed' | 'layer' | 'trust', detail: unknown): void {
  db.prepare('INSERT INTO kit_events (at, actor, act, detail) VALUES (?, ?, ?, ?)').run(at, actor, act, JSON.stringify(detail));
}

/** THE ONE WRITER of `kit_packages` and the seed's `kit_sources` / `kit_layers` rows; refuses 'already-seeded' when any
 *  `kit_packages` row exists or a 'seed' event was recorded (the same two readings as `seededOf`), and then writes nothing. Then,
 *  after that, it refuses 'role-layers-exist' when any role layer is stored (the operator's, since the seed has not run), and
 *  writes nothing. Packages, sources, role layers and the 'seed' event are ONE transaction.
 *  A source an operator wrote before the seed stands (`ON CONFLICT DO NOTHING`); a project layer never blocks the seed. */
export function applySeed(db: DatabaseSync, plan: SeedPlan, actor: string, at: number): 'seeded' | 'already-seeded' | 'role-layers-exist' {
  return tx(db, () => {
    const held = db.prepare(
      "SELECT 1 AS held WHERE EXISTS (SELECT 1 FROM kit_packages) OR EXISTS (SELECT 1 FROM kit_events WHERE act = 'seed')",
    ).get();
    if (held !== undefined) return 'already-seeded';
    // Checked after already-seeded, in this transaction: a role layer the operator stored first would keep the seed's own out
    // (ON CONFLICT DO NOTHING) while the preview's digest covered it, so the seed refuses and writes nothing.
    if (db.prepare("SELECT 1 AS held FROM kit_layers WHERE scope = 'role' LIMIT 1").get() !== undefined) return 'role-layers-exist';
    const putPackage = db.prepare('INSERT INTO kit_packages (name, version, source, kind, parts, origin, addedAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const p of plan.packages) putPackage.run(p.name, p.version, p.source, p.kind, JSON.stringify(p.parts), 'seed', at);
    const putSource = db.prepare(
      'INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(name) DO NOTHING',
    );
    for (const s of plan.sources) putSource.run(s.name, s.kind, s.location, s.trusted ? 1 : 0, 'seed', at, actor);
    const putLayer = db.prepare(
      'INSERT INTO kit_layers (scope, key, packages, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?) ON CONFLICT(scope, key) DO NOTHING',
    );
    for (const l of plan.roleLayers) putLayer.run(l.scope, l.key, JSON.stringify(sortedUnique(l.packages)), at, actor);
    appendEvent(db, at, actor, 'seed', { homesRead: plan.homesRead, homesUnread: plan.homesUnread, packages: plan.packages.length });
    return 'seeded';
  });
}

/** THE ONE WRITER of an operator's `kit_layers` row (an empty list is stored, not deleted). Returns the row before, or null
 *  when there was none. The names are stored sorted and unique, as `KitLayer` says. A stored row that does not parse throws,
 *  naming it: the event's `before` would otherwise be null, and null means "no row". */
export function setLayer(db: DatabaseSync, layer: KitLayer, actor: string, at: number): { before: KitLayer | null } {
  return tx(db, () => layerIn(db, layer, actor, at));
}

/** The body of `setLayer`, run inside a transaction the caller holds, as `trustIn` is for `setSourceTrust`. */
function layerIn(db: DatabaseSync, layer: KitLayer, actor: string, at: number): { before: KitLayer | null } {
  const raw = db.prepare('SELECT scope, key, packages FROM kit_layers WHERE scope = ? AND key = ?').get(layer.scope, layer.key);
  const before = raw === undefined ? null : layerOf(raw);
  const after = sortedUnique(layer.packages);
  db.prepare(
    'INSERT INTO kit_layers (scope, key, packages, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?) '
    + 'ON CONFLICT(scope, key) DO UPDATE SET packages = excluded.packages, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy',
  ).run(layer.scope, layer.key, JSON.stringify(after), at, actor);
  appendEvent(db, at, actor, 'layer', { scope: layer.scope, key: layer.key, before: before === null ? null : before.packages, after });
  return { before };
}

/** THE ONE WRITER of an operator's trust change; 'absent' (and nothing written) for an unknown source. */
export function setSourceTrust(db: DatabaseSync, name: string, trusted: boolean, actor: string, at: number): 'set' | 'absent' {
  return tx(db, () => trustIn(db, name, trusted, actor, at));
}

/** The body of `setSourceTrust`, run inside a transaction the caller holds: `recordInstall` calls it for its one trust write,
 *  so there is one statement and one `trust` event however trust is set (plan Decision 13). */
function trustIn(db: DatabaseSync, name: string, trusted: boolean, actor: string, at: number): 'set' | 'absent' {
  const raw = db.prepare('SELECT name, kind, location, trusted FROM kit_sources WHERE name = ?').get(name);
  if (raw === undefined) return 'absent';
  const before = sourceOf(raw);
  db.prepare("UPDATE kit_sources SET trusted = ?, origin = 'operator', changedAt = ?, changedBy = ? WHERE name = ?")
    .run(trusted ? 1 : 0, at, actor, name);
  appendEvent(db, at, actor, 'trust', { name, before: before.trusted, after: trusted });
  return 'set';
}

export type KitDocumentWrite =
  | { kind: 'applied'; storeDigest: string }
  | { kind: 'store-moved'; storeDigest: string }
  | { kind: 'store-unreadable'; detail: string };

/** THE ONE WRITER of a whole kit document (Kit W26): every trust that moves and every layer that changes, in one transaction, each
 *  through its own writer's inner function, so the rows and the events are the buttons' own. The store is read again inside the
 *  transaction, and one that is no longer the store the document was read from (`storeDigest`) is `store-moved`, with nothing written.
 *  A source the store lacks throws, which rolls the whole document back. A layer's names are not checked here: a layer is written with the
 *  names it is given, which the plan judged, over this same store (`planKitDocument`). Answers the digest of the store it left. */
export function applyKitDocument(db: DatabaseSync, change: KitDocumentWrites & { readonly storeDigest: string }, actor: string, at: number): KitDocumentWrite {
  return tx(db, (): KitDocumentWrite => {
    const before = kitStoreView(db);
    if (before.kind === 'unreadable') return { kind: 'store-unreadable', detail: before.detail };
    const { storeDigest } = composeKitDocument(before.value);
    if (storeDigest !== change.storeDigest) return { kind: 'store-moved', storeDigest };
    for (const t of change.trust) {
      if (trustIn(db, t.name, t.trusted, actor, at) === 'absent') throw new Error('kit_sources holds no row for a trust the document moves');
    }
    for (const l of change.layers) layerIn(db, l, actor, at);
    const left = kitStoreView(db);
    if (left.kind === 'unreadable') throw new Error(left.detail);
    return { kind: 'applied', storeDigest: composeKitDocument(left.value).storeDigest };
  });
}

// ─── Package installs (Kit W25) ───────────────────────────────────────────────────────────────────────────────────────

/** What an install write answers when it wrote nothing: the row is not in the state the write needs (`not-in-state`), is gone
 *  (`absent`), or moved since the caller read it (`stale`). */
export type KitWrite = { ok: true } | { ok: false; reason: 'absent' | 'not-in-state' | 'stale' | 'source-name-taken' | 'seed-first' };

const CATALOGUE_PARTS = (c: KitCheckedParts): KitPackageParts | 'unmeasured' =>
  // A key the check did not read may declare anything, a hook included: such a package's parts are unmeasured, which the
  // Overlord's no-hook rule fails closed on (`mayCarryHook`). So is a package that brings code the four stored lists do not hold: a
  // language server, a monitor (each runs a command in every session) or any script the check lists (an executable regular file
  // anywhere in the package, or a file or link under `scripts/` or `bin/`: `scriptsOf`; and every workflow file, D-9974), so a skill with an executable script is
  // unmeasured too and is refused for the Overlord's role. The catalogue row keeps
  // only skills, agents, MCP servers and hook events, and the rule is about code that runs without being asked for, so these are
  // counted where a hook is rather than dropped from the summary (Kit W25 fix round 1, A's carry; D-9970). So is a package with an
  // entry at its plugin root the check does not know (`unknownEntries`, a root `settings.json` among them, which Claude Code loads
  // and which can make it run a command and choose an agent): the check's picture of a plugin root is a hand-kept table, so an
  // entry outside it fails closed here rather than passing unread (D-9980). So is a package with an output style (`outputStyles`: the
  // `output-styles/` folder or any path the manifest's `outputStyles` names, whatever its frontmatter says): an output style changes
  // the instructions Claude Code gives Claude, and one marked `force-for-plugin` applies itself to every session with the plugin
  // enabled, over the session's own choice, so it is counted where a hook is (D-9996). Other roles may still be given it.
  (c.unreadKeys.length > 0 || c.lspServers.length > 0 || c.monitors.length > 0 || c.scripts.length > 0 || c.unknownEntries.length > 0
    || c.outputStyles.length > 0
    ? 'unmeasured' : { skills: c.skills, agents: c.agents, mcpServers: c.mcpServers, hookEvents: c.hookEvents });

/** Starts one install, `fetching`, unless another is `fetching` or `placing` (`busy`: one at a time, as the box's desk is). */
export function startInstall(db: DatabaseSync, row: { id: string; at: number; actor: string; source: KitInstallSource }): 'started' | 'busy' {
  return tx(db, () => {
    if (db.prepare("SELECT 1 AS held FROM kit_installs WHERE state IN ('fetching','placing') LIMIT 1").get() !== undefined) return 'busy';
    db.prepare("INSERT INTO kit_installs (id, at, actor, source, state, revision) VALUES (?, ?, ?, ?, 'fetching', 0)")
      .run(row.id, row.at, row.actor, JSON.stringify(row.source));
    return 'started';
  });
}

/** The fetch's end: a check (`checked`) or a refusal (`refused`), only from `fetching`. */
export function recordCheck(
  db: DatabaseSync, id: string, at: number,
  outcome: { kind: 'checked'; check: KitCheck; detail?: string | null } | { kind: 'refused'; refusal: KitFetchRefusal; detail: string | null },
): KitWrite {
  return tx(db, () => {
    // A check's own detail (a submodule left out, templates cut) is kept on the row, so the view carries it to the confirm screen.
    const r = outcome.kind === 'checked'
      ? db.prepare("UPDATE kit_installs SET state = 'checked', \"check\" = ?, detail = ?, endedAt = ?, revision = revision + 1 WHERE id = ? AND state = 'fetching'")
        .run(JSON.stringify(outcome.check), outcome.detail ?? null, at, id)
      : db.prepare("UPDATE kit_installs SET state = 'refused', refusal = ?, detail = ?, endedAt = ?, revision = revision + 1 WHERE id = ? AND state = 'fetching'")
        .run(outcome.refusal, outcome.detail, at, id);
    return r.changes > 0 ? { ok: true } : missed(db, id);
  });
}

/** One guarded move: the row must be in a state of `from` and, when `revision` is given, at that revision (the screen the operator
 *  read). `refusal` and `detail` are cleared unless given. */
export function markInstall(
  db: DatabaseSync, id: string, from: readonly KitInstallState[], to: KitInstallState,
  opts: { revision?: number; refusal?: KitFetchRefusal | KitDeliveryRefusal; detail?: string | null } = {},
): KitWrite {
  return tx(db, () => {
    const marks = from.map(() => '?').join(',');
    const rev = opts.revision === undefined ? '' : ' AND revision = ?';
    const r = db.prepare(
      `UPDATE kit_installs SET state = ?, refusal = ?, detail = ?, revision = revision + 1 WHERE id = ? AND state IN (${marks})${rev}`,
    ).run(to, opts.refusal ?? null, opts.detail ?? null, id, ...from, ...(opts.revision === undefined ? [] : [opts.revision]));
    return r.changes > 0 ? { ok: true } : missed(db, id, opts.revision !== undefined);
  });
}

/** Why a guarded update changed nothing: no row, a row at another revision (`stale`, only when a revision was asked) or in another state. */
function missed(db: DatabaseSync, id: string, revisionAsked = false): KitWrite {
  const row = db.prepare('SELECT state FROM kit_installs WHERE id = ?').get(id);
  if (row === undefined) return { ok: false, reason: 'absent' };
  return { ok: false, reason: revisionAsked ? 'stale' : 'not-in-state' };
}

/** The Confirm's end, ONE transaction (plan Decisions 6, 9, 13): each package's catalogue row (a row of the same name moves to the new
 *  version), the source row if absent (`sourceRowOf`, untrusted, origin `install`), the source's trust when `trust` (through
 *  `trustIn`), each package's templates, and the install `stored`. Only from `placing`; anything else writes nothing. */
export function recordInstall(
  db: DatabaseSync, install: KitInstallView, placed: readonly { name: string; version: string; outcome: string }[],
  trust: boolean, actor: string, at: number,
): KitWrite {
  const check = install.check;
  if (check === null) return { ok: false, reason: 'not-in-state' };
  return tx(db, () => {
    const row = db.prepare('SELECT state FROM kit_installs WHERE id = ?').get(install.id);
    if (row === undefined) return { ok: false, reason: 'absent' };
    if (row['state'] !== 'placing') return { ok: false, reason: 'not-in-state' };
    // An install is the first writer of `kit_packages` on an unseeded store, which would shut the seed for good (`applySeed` refuses
    // `already-seeded` on any package row): `seededOf`, the one reading of "seeded", is asked in this transaction (D-9971). It is
    // fed the two facts it needs (a package row exists, a seed event was recorded) and no other row is parsed, so one unrelated
    // stored row that no longer parses cannot fail a delivery that was placed.
    if (!seededOf(seedFacts(db))) return { ok: false, reason: 'seed-first' };
    // A source row of this name that stands as another repository (it may have appeared since the check) gets neither these
    // packages nor this trust: nothing is written (plan Decision 3; `installDecide.ts#sourceNameTakenOf`, the one predicate).
    const held = db.prepare('SELECT name, kind, location, trusted FROM kit_sources WHERE name = ?').get(check.source.name);
    if (sourceNameTakenOf(check.source, held === undefined ? undefined : sourceOf(held))) return { ok: false, reason: 'source-name-taken' };
    const sourceRow = sourceRowOf(check.source);
    db.prepare(
      "INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES (?, ?, ?, 0, 'install', ?, ?) ON CONFLICT(name) DO NOTHING",
    ).run(check.source.name, sourceRow.kind, sourceRow.location, at, actor);
    if (trust) trustIn(db, check.source.name, true, actor, at);
    const putPackage = db.prepare(
      "INSERT INTO kit_packages (name, version, source, kind, parts, origin, addedAt) VALUES (?, ?, ?, 'claude-code-plugin', ?, 'install', ?) "
      + "ON CONFLICT(name) DO UPDATE SET version = excluded.version, source = excluded.source, kind = excluded.kind, parts = excluded.parts, origin = 'install', addedAt = excluded.addedAt",
    );
    const putTemplate = db.prepare('INSERT OR REPLACE INTO kit_package_templates (name, version, path, text) VALUES (?, ?, ?, ?)');
    for (const p of check.packages) {
      if (!placed.some((q) => q.name === p.name && q.version === p.version)) throw new Error(`the box did not place ${p.name}@${p.version}`);
      putPackage.run(p.name, p.version, check.source.name, JSON.stringify(CATALOGUE_PARTS(p.parts)), at);
      for (const t of p.templates) putTemplate.run(p.name, p.version, t.path, t.text);
    }
    db.prepare("UPDATE kit_installs SET state = 'stored', refusal = NULL, detail = NULL, revision = revision + 1 WHERE id = ?").run(install.id);
    return { ok: true };
  });
}

/** Boot settle (plan Decision 12): an install a restart found mid-way ends. A `fetching` row becomes `refused` `interrupted`, a
 *  `placing` row `delivery-failed` `interrupted`. Returns how many rows it moved. */
export function settleInterruptedInstalls(db: DatabaseSync, now: number): number {
  return tx(db, () => {
    const a = db.prepare(
      "UPDATE kit_installs SET state = 'refused', refusal = 'interrupted', detail = NULL, endedAt = ?, revision = revision + 1 WHERE state = 'fetching'",
    ).run(now);
    const b = db.prepare(
      "UPDATE kit_installs SET state = 'delivery-failed', refusal = 'interrupted', detail = NULL, revision = revision + 1 WHERE state = 'placing'",
    ).run();
    return Number(a.changes) + Number(b.changes);
  });
}

// ─── Reading installs ─────────────────────────────────────────────────────────────────────────────────────────────────

/** How many installs the console reads. */
export const KIT_INSTALLS_SHOWN = 20;

function installOf(
  r: Record<string, unknown>, now: number, sources: ReadonlyMap<string, KitSource>, layered: ReadonlySet<string>,
): KitInstallView {
  const id = text('kit_installs', String(r['id']), 'id', r['id']);
  const source = readKitInstallSource(jsonOf('kit_installs', id, 'source', r['source']));
  if (source === null) return bad('kit_installs', id, 'source is not an install source');
  const stored = r['state'];
  if (!(KIT_INSTALL_STATES as readonly unknown[]).includes(stored)) return bad('kit_installs', id, `state '${String(stored)}' is unknown`);
  const refusal = r['refusal'];
  if (refusal !== null && !isKitFetchRefusal(refusal) && !isKitDeliveryRefusal(refusal)) return bad('kit_installs', id, `refusal '${String(refusal)}' is unknown`);
  const check = r['check'] === null ? null : readKitCheck(jsonOf('kit_installs', id, 'check', r['check']));
  if (r['check'] !== null && check === null) return bad('kit_installs', id, 'check is not a check');
  const at = Number(r['at']);
  // An install nobody confirmed within its day reads `expired`, on every read (the box's reaper drops its tar at the same age).
  const state = (stored === 'checked' || stored === 'delivery-failed') && now - at >= KIT_INSTALL_TTL_MS ? 'expired' : (stored as KitInstallState);
  return {
    id, at, actor: text('kit_installs', id, 'actor', r['actor']), source, state,
    refusal: refusal as KitFetchRefusal | KitDeliveryRefusal | null, detail: typeof r['detail'] === 'string' ? r['detail'] : null, check,
    // null: no check yet, or the store holds no row for the source (a first install).
    sourceTrusted: check === null ? null : sources.get(check.source.name)?.trusted ?? null,
    layered: check === null ? [] : check.packages.map((p) => p.name).filter((n) => layered.has(n)).sort(),
    revision: Number(r['revision']),
  };
}

function readInstalls(db: DatabaseSync, now: number, sql: string, args: readonly (string | number)[]): KitRead<KitInstallView[]> {
  try {
    const v = kitStoreView(db);
    if (v.kind === 'unreadable') return v;
    const layered = new Set(v.value.layers.flatMap((l) => l.packages));
    return { kind: 'read', value: db.prepare(sql).all(...args).map((r) => installOf(r, now, v.value.sources, layered)) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'unreadable', detail: err instanceof RowUnreadable ? message : `kit installs query failed: ${message}` };
  }
}

const INSTALL_COLUMNS = 'SELECT id, at, actor, source, state, refusal, detail, "check", revision FROM kit_installs';

/** The newest installs (`KIT_INSTALLS_SHOWN`), newest first. An unreadable row is the read's own answer, never a shorter list. */
export function installsView(db: DatabaseSync, now: number): KitRead<KitInstallView[]> {
  return readInstalls(db, now, `${INSTALL_COLUMNS} ORDER BY at DESC, id DESC LIMIT ?`, [KIT_INSTALLS_SHOWN]);
}

/** One install by id, or `null` for none. */
export function installViewOf(db: DatabaseSync, id: string, now: number): KitRead<KitInstallView | null> {
  const r = readInstalls(db, now, `${INSTALL_COLUMNS} WHERE id = ?`, [id]);
  return r.kind === 'unreadable' ? r : { kind: 'read', value: r.value[0] ?? null };
}
