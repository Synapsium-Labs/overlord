// The settings writer port (settings plan 2026-12-13, wave S2; spec 2026-12-08 §2 and §4). L2, context K: declared by its
// consumer, the planner and the Apply door, and filled by each owning context from its own door (the writer contract, plan
// section 3). A writer wraps its door's own decider (L1) and its act (L4), and never holds a second copy of the door's rule.
//
// THE FAILURE CONTRACT: a writer's `check` and `write` never reject. An owner's refusal is `refused` with the owner's own word,
// unchanged; a live value that is no longer the change's `from` is `moved`, checked inside the door's own hold; an owner that
// could not tell is `unmeasured`, never folded into `refused`. A writer whose act takes the coordination serialiser takes it
// itself, as its door does, so Apply never nests a hold (the serialiser contract, plan section 3). `check` and `stepUp` never
// take it: Apply calls them inside its re-plan, under the serialiser, which is not re-entrant, so a `check` that took it would
// wait on itself. Only `write` runs outside the hold.
import { SETTINGS_CATALOGUE } from '../../../shared/settingsCatalogue.js';
import type { ResolvedChange } from '../../../shared/settingsDoc.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import type { OwnerCheck } from './planner.js';

/** The owner's decider over one resolved change, declared by the planner that reads it (so no import points outward). */
export type { OwnerCheck };

export type WriteResult =
  | { readonly kind: 'applied' } | { readonly kind: 'unchanged' }
  | { readonly kind: 'refused'; readonly word: string; readonly detail: string }    // the owner's own refusal word, unchanged
  | { readonly kind: 'moved'; readonly detail: string }                             // the live value is no longer the change's `from`
  | { readonly kind: 'unmeasured'; readonly why: string };                          // the owner could not tell; never folded into refused

export interface SettingWriter {
  /** The owner's decider over one resolved change, with the live view the writer reads. A warning becomes the line's `warning`. */
  check(change: ResolvedChange): Promise<OwnerCheck>;
  /** The door's own step-up rule for this change. The planner ORs it with the direction's; direction never lowers it. */
  stepUp(change: ResolvedChange): boolean;
  /** Writes one change through the door's act. Refuses `moved` when the live value is not `change.from`, checked inside the
   *  door's own hold. */
  write(change: ResolvedChange, actor: RecordedActor): Promise<WriteResult>;
}

/** One writer per catalogue path pattern (`retiring.automation.rollIdle`, `accounts.<id>.pool`). A writable path with no writer
 *  plans as `do-it-there`. */
export type SettingWriters = ReadonlyMap<string, SettingWriter>;

/** Adds a writer wave's writers to the table. Each path must be a `writable` catalogue entry's own path (its pattern, as
 *  `accounts.<id>.pool`), so no writer registers a `never` or `read-only` key, a key the catalogue does not name, or one
 *  instance of a pattern; and a path registered twice is refused, so two writers can never race for one key. Each is a
 *  programming error, thrown at composition, and nothing is added. */
export function registerSettingWriters(into: Map<string, SettingWriter>, add: ReadonlyMap<string, SettingWriter>): void {
  for (const path of add.keys()) {
    const entry = SETTINGS_CATALOGUE.find((e) => e.path === path);
    if (entry === undefined) throw new Error(`settings writer for a path the catalogue does not name: ${path}`);
    if (entry.write !== 'writable') throw new Error(`settings writer for a ${entry.write} entry: ${path}`);
    if (into.has(path)) throw new Error(`settings writer registered twice: ${path}`);
  }
  for (const [path, w] of add) into.set(path, w);
}
