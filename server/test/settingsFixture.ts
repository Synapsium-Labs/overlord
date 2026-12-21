// The settings document's fixture readings (settings plan 2026-12-13, wave S1): Example 1 of spec 2026-12-08, as readers
// would answer it, shared by the compose test and the route test. Neutral names only: this repository is public.
import { SETTINGS_CATALOGUE } from '../../shared/settingsCatalogue.js';
import type { ReadingRow, SettingsReadings } from '../src/settings/compose.js';
import type { BoxSettingsSource } from '../src/settings/readings.js';

export const reading = (keys: string[], value: unknown, derived?: boolean): ReadingRow =>
  ({ keys, reading: derived === undefined ? { value } : { value, derived } });
const v = reading;

/** A reading for every literal entry the example does not name: its default, so the fixture leaves nothing unread. An `auto`
 *  entry's derived stand-in fits its kind, a text entry's included, because a read-only reading is checked before it is
 *  spelled (review 5952's F16). */
const restAtDefault = (): ReadingRow[] => SETTINGS_CATALOGUE
  .filter((e) => !/<(node|id|name|row)>/.test(e.path) && e.value.kind !== 'elsewhere' && e.path !== 'measured.unreadable')
  .map((e) => v(e.path.split('.'),
    e.default.kind === 'value' ? e.default.value : e.default.kind === 'auto' ? (e.value.kind === 'text' ? 'derived' : 1) : null,
    e.default.kind === 'auto' ? true : undefined));

/** Example 1 of the spec, as readers would answer it (G4 to G8, G17 and G21 applied). */
export const example1 = (): SettingsReadings => ({
  unlisted: [],
  rows: [
    ...restAtDefault().filter((r) => !['fleet.workersCap', 'security.signIn', 'overlord.running', 'overlord.rung',
      'overlord.accountPools', 'fleet.approvalsOnSingleBox', 'measured.workersCap', 'retiring.automation.stallWatch',
      'secrets.consolePassphrase', 'secrets.dnsSecret', 'secrets.decisionModelKey', 'secrets.cloudApiToken']
      .includes(r.keys.join('.'))),
    v(['fleet', 'approvalsOnSingleBox'], true),
    v(['fleet', 'workersCap'], 3, true),
    v(['boxes', 'node-1', 'role'], 'server'),
    v(['boxes', 'node-1', 'serverPort'], 7788),
    v(['boxes', 'node-1', 'proxyBind'], '*'),
    v(['boxes', 'node-1', 'publicName'], 'console.example.org'),
    v(['boxes', 'node-2', 'role'], 'fleet'),
    v(['boxes', 'node-2', 'address'], 'fleet-box.example'),
    v(['boxes', 'node-2', 'agentPort'], 7789),
    v(['boxes', 'node-2', 'sessionSliceMemoryMax'], '12G', true),
    v(['security', 'signIn'], true),
    v(['overlord', 'accountPools'], ['pool-a']),
    v(['overlord', 'running'], true),
    v(['overlord', 'rung'], 'advise'),
    v(['decisionModel', 'gates', 'programme.pick'], 'shadow'),
    v(['accounts', 'lane-a', 'enabled'], true),
    v(['accounts', 'lane-a', 'pool'], 'pool-a'),
    v(['accounts', 'lane-a', 'costliestClassIncluded'], false),
    v(['projects', 'project-a', 'pool'], null),
    v(['projects', 'project-a', 'treatAsPublic'], false),
    v(['secrets', 'consolePassphrase'], { set: true }),
    v(['secrets', 'dnsSecret'], { set: true }),
    v(['secrets', 'linear:workspace-a'], { set: false }),
    v(['secrets', 'decisionModelKey'], { set: false }),
    v(['secrets', 'cloudApiToken'], { set: false }),
    v(['retiring', 'node-2', 'CCRC_TEST_SLICE_MEMORY_MAX'], '20G'),
    v(['retiring', 'node-2', 'CCRC_GRAPH_BUDGET'], '4G', true),
    v(['retiring', 'automation', 'stallWatch'], 'alert'),
    v(['measured', 'workersCap'], 3),
    v(['measured', 'node-2', 'sessionSliceMemoryMax'], '12G'),
  ],
});

/** The doors' `freshBox` for a test whose `read` ignores its box source (the readings are canned): a source that lists no node.
 *  Settings S6: Export, Check and Apply take a fresh box read, and these fixtures stand in for it. */
export const noFreshBox = async (): Promise<BoxSettingsSource> => ({
  nodes: () => ({ ok: true, nodes: [] }), key: () => ({ unmeasured: 'canned readings take no box read' }),
});
