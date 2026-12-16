// The edited transcripts the own-lists reader's two suites share (`own-lists-transcript.test.ts` reads them with the
// TypeScript reader, `own-lists-transcript-parity.test.ts` with that reader AND the hook's jq `start_loads`). Each is built
// from a committed fixture's text, one line at a time (parse, mutate, re-stringify), never a new fixture file.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const START_LOADS_DIR = path.join(here, 'fixtures', 'start-loads');
export const FIXTURE_NAMES = [
  'transcript-2.1.323-startup.jsonl',
  'transcript-2.1.323-resume.jsonl',
  'transcript-2.1.325-startup.jsonl',
  'transcript-2.1.325-resume.jsonl',
] as const;
export const fixtureText = (name: string): string => readFileSync(path.join(START_LOADS_DIR, name), 'utf8');

type Row = Record<string, any>;
const parseRows = (text: string): Row[] => text.split('\n').filter((l) => l.length > 0).map((l) => JSON.parse(l) as Row);
const render = (rows: readonly (Row | string)[]): string => rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';

const isMarker = (r: Row): boolean => r.type === 'api-request' && r.querySource === 'repl_main_thread';
const isAtt = (r: Row, kind: string): boolean => r.type === 'attachment' && r.attachment?.type === kind;
const markerAt = (rows: Row[]): number => rows.findIndex(isMarker);
const lastAt = (rows: Row[], kind: string): number => rows.map((r, i) => (isAtt(r, kind) ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
const listing = (names: unknown): Row => ({ isSidechain: false, type: 'attachment', attachment: { type: 'skill_listing', names, isInitial: true } });
const delta = (a: Row): Row => ({ isSidechain: false, type: 'attachment', attachment: { type: 'agent_listing_delta', ...a } });

/** A name an own-lists capture refuses as plugin-shaped, and a neutral plugin agent type. */
export const PLUGIN_SKILL = 'rig-plugin:w0-plugin-cmd';
export const PLUGIN_AGENT_TYPE = 'acme-plugin:helper';

/** Every edit is applied to a startup fixture; the name says what it breaks, and the parity suite reads each one with both
 *  readers. Each rule of the reader that a mutant could drop has a case that changes an answer when it is dropped. */
export const EDITS: ReadonlyArray<{ name: string; edit: (rows: Row[]) => (Row | string)[] }> = [
  { name: 'the marker removed', edit: (rows) => rows.filter((r) => !isMarker(r)) },
  { name: 'a sidechain marker first, before every listing', edit: (rows) => [{ isSidechain: true, type: 'api-request', querySource: 'repl_main_thread' }, ...rows] },
  { name: 'a main-thread request that is not the main thread, first', edit: (rows) => [{ isSidechain: false, type: 'api-request', querySource: 'compact' }, ...rows] },
  { name: 'skill names that are a string', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows[i]!.attachment.names = 'a,b'; return rows; } },
  { name: 'skill names with a non-string element', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows[i]!.attachment.names.push(7); return rows; } },
  { name: 'agent addedTypes that is an object', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows[i]!.attachment.addedTypes = { a: 1 }; return rows; } },
  { name: 'a plugin-shaped skill added to the newest listing', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows[i]!.attachment.names.push(PLUGIN_SKILL); return rows; } },
  { name: 'a plugin agent type listed', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows[i]!.attachment.builtInPluginTypes = [PLUGIN_AGENT_TYPE]; return rows; } },
  { name: 'a later delta that removes a type', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows.splice(i + 1, 0, delta({ addedTypes: [], removedTypes: ['Explore'], builtInTypes: [], builtInPluginTypes: [], isInitial: false })); return rows; } },
  { name: 'a removal that removes every occurrence of a duplicate', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows.splice(i + 1, 0, delta({ addedTypes: ['dup', 'dup'], removedTypes: [], builtInTypes: [], builtInPluginTypes: [], isInitial: false }), delta({ addedTypes: [], removedTypes: ['dup'], builtInTypes: [], builtInPluginTypes: [], isInitial: false })); return rows; } },
  { name: 'a removedTypes that is not an array removes nothing', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows.splice(i + 1, 0, delta({ addedTypes: ['extra'], removedTypes: 'extra', builtInTypes: [], builtInPluginTypes: [], isInitial: false })); return rows; } },
  { name: 'a later delta whose addedTypes is not an array, then a good one', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows.splice(i + 1, 0, delta({ addedTypes: 'x', removedTypes: [], isInitial: false }), delta({ addedTypes: ['y'], removedTypes: [], builtInTypes: [], builtInPluginTypes: [], isInitial: false })); return rows; } },
  { name: 'a sidechain skill listing after the real one', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows.splice(i + 1, 0, { ...listing(['sidechain-skill']), isSidechain: true }); return rows; } },
  { name: 'a skill listing after the marker', edit: (rows) => { rows.splice(markerAt(rows) + 1, 0, listing(['after-marker-skill'])); return rows; } },
  { name: 'an agent delta after the marker', edit: (rows) => { rows.splice(markerAt(rows) + 1, 0, delta({ addedTypes: ['after-marker-agent'], removedTypes: [], builtInTypes: [], builtInPluginTypes: [], isInitial: true })); return rows; } },
  { name: 'two skill listings, the newest is the answer', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows.splice(i, 0, listing(['stale-skill'])); return rows; } },
  { name: 'two initial deltas, the last is the answer', edit: (rows) => { const i = lastAt(rows, 'agent_listing_delta'); rows.splice(i, 0, delta({ addedTypes: ['stale-agent'], removedTypes: [], builtInTypes: ['StaleBuiltIn'], builtInPluginTypes: [], isInitial: true })); return rows; } },
  { name: 'skill names unsorted with a duplicate', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows[i]!.attachment.names = ['zeta', 'alpha', 'zeta', 'Beta', '\u{1F600}', 'Ａ']; return rows; } },
  { name: 'skill names across the BMP and the astral plane', edit: (rows) => { const i = lastAt(rows, 'skill_listing'); rows[i]!.attachment.names = ['\u{1F600}a', '\u{E000}a', 'a']; return rows; } },
  { name: 'a plugin agent type on a delta before the newest initial one', edit: (rows) => { const i = rows.findIndex((r) => isAtt(r, 'agent_listing_delta')); rows.splice(i, 0, delta({ addedTypes: [], removedTypes: [], builtInTypes: [], builtInPluginTypes: [PLUGIN_AGENT_TYPE], isInitial: false })); return rows; } },
  { name: 'unparseable, non-object and empty lines', edit: (rows) => [ '{not json', '[1,2]', '42', '', ...rows.slice(0, 3), 'garbage {', ...rows.slice(3) ] },
];

/** The edited transcripts, each over the newest startup fixture. */
export const EDITED_TRANSCRIPTS: ReadonlyArray<{ name: string; text: string }> = EDITS.map((e) => ({
  name: e.name,
  text: render(e.edit(parseRows(fixtureText('transcript-2.1.325-startup.jsonl')))),
}));
