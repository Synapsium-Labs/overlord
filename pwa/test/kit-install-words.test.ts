// The install part's words (Kit W25 Task 8; `kit/kitInstallWords.ts`, ring L1): every refusal word of both shared vocabularies has a
// sentence derived from the shared maps, the form reads a source through the one reader, and the list reader refuses what it cannot read.
import { describe, expect, it } from 'vitest';
import {
  KIT_DELIVERY_REFUSALS, KIT_DELIVERY_REFUSAL_SENTENCE, KIT_FETCH_REFUSALS, KIT_FETCH_REFUSAL_SENTENCE, KIT_INSTALL_STATES, type KitCheckedPackage,
  type KitInstallView,
} from '../../shared/kitInstall';
import { KIT_INSTALL_REFUSALS } from '../../shared/refusal';
import { ApiError } from '../src/lib/api';
import {
  EMPTY_FORM, INSTALL_DOOR_SENTENCE, detailLineOf, INSTALL_WORDS, hookLineOf, installRefusalText, manifestNameLineOf, newestInstallOf, partRowsOf, pollMsOf,
  readKitInstalls, refusalSentenceOf, sourceOfForm, startsLineOf, unreadLineOf,
} from '../src/kit/kitInstallWords';

const view = (over: Partial<KitInstallView> = {}): KitInstallView => ({
  id: 'a'.repeat(32), at: 1, actor: 'op', source: { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null }, state: 'refused', refusal: null,
  detail: null, check: null, sourceTrusted: null, layered: [], revision: 0, ...over,
});
const pkgOf = (over: Partial<KitCheckedPackage['parts']> = {}): KitCheckedPackage => ({
  name: 'pkg-a@market-a', plugin: 'pkg-a', manifestName: null, version: '1.0.0', bytes: 10, files: 1, wrapped: false, templates: [],
  parts: { skills: [], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [], ...over },
});

describe('M1: the shared delivery sentences name the test box and the fleet box, never one for the other\'s fault', () => {
  it('box-unsupported and box-unreachable name both boxes, and the detail line carries which', () => {
    for (const w of ['box-unsupported', 'box-unreachable'] as const) {
      expect(KIT_DELIVERY_REFUSAL_SENTENCE[w]).toContain('test box');
      expect(KIT_DELIVERY_REFUSAL_SENTENCE[w]).toContain('fleet box');
    }
    expect(detailLineOf(view({ state: 'delivery-failed', detail: ' the test box is too old ' }))).toBe('the test box is too old');
    expect(detailLineOf(view({ state: 'delivery-failed', detail: '  ' }))).toBeNull();
    expect(detailLineOf(view({ state: 'stored', detail: 'x' }))).toBeNull();
  });
});

describe('a refusal word draws its sentence from the shared maps', () => {
  it.each(KIT_FETCH_REFUSALS)('refused install, fetch word %s', (w) => {
    expect(refusalSentenceOf(view({ state: 'refused', refusal: w }))).toBe(KIT_FETCH_REFUSAL_SENTENCE[w]);
  });
  it.each(KIT_DELIVERY_REFUSALS)('failed delivery, delivery word %s', (w) => {
    expect(refusalSentenceOf(view({ state: 'delivery-failed', refusal: w }))).toBe(KIT_DELIVERY_REFUSAL_SENTENCE[w]);
  });
  it('a word in neither map still shows a sentence, never the word', () => {
    const s = refusalSentenceOf(view({ state: 'refused', refusal: 'brand-new-word' as never }));
    expect(s).toBe(INSTALL_WORDS.genericRefusal);
    expect(s).not.toContain('brand-new-word');
  });
  it('a refused install with no word reads generically, and a fetching one says nothing', () => {
    expect(refusalSentenceOf(view({ state: 'refused', refusal: null }))).toBe(INSTALL_WORDS.genericRefusal);
    expect(refusalSentenceOf(view({ state: 'fetching' }))).toBeNull();
  });
  it('every install door word has its sentence, and an unknown one the generic', () => {
    for (const w of Object.keys(KIT_INSTALL_REFUSALS)) expect(INSTALL_DOOR_SENTENCE).toHaveProperty(w);
    for (const w of [...Object.keys(KIT_INSTALL_REFUSALS), 'busy', 'bad-source', 'seed-first']) {
      expect(installRefusalText(new ApiError(409, { ok: false, error: w }))).toBe(INSTALL_DOOR_SENTENCE[w as keyof typeof INSTALL_DOOR_SENTENCE]);
    }
    expect(installRefusalText(new ApiError(500, { ok: false, error: 'brand-new-word' }))).toBe(INSTALL_WORDS.genericRefusal);
    expect(installRefusalText(new Error('x'))).toBe(INSTALL_WORDS.genericRefusal);
  });
});

describe('the lines of a checked package', () => {
  it('the hook line is for a package with a hook event only', () => {
    expect(hookLineOf(pkgOf())).toBeNull();
    expect(hookLineOf(pkgOf({ hookEvents: ['PreToolUse'] }))).toBe('This package has a hook. A hook runs in every session that has the package.');
  });
  it('the unread-parts line names the keys, and is for a package with some only', () => {
    expect(unreadLineOf(pkgOf())).toBeNull();
    expect(unreadLineOf(pkgOf({ unreadKeys: ['lspServers', 'monitors'] }))).toBe(
      'This package declares parts the check does not read: lspServers, monitors. They may run code in every session that has the package.',
    );
  });
});

describe('the code-running and named locations (D-9970), and the manifest\'s own name (M9)', () => {
  it('the starts line is for a package with a language server or a monitor only', () => {
    expect(startsLineOf(pkgOf())).toBeNull();
    expect(startsLineOf(pkgOf({ lspServers: ['lang-a'] }))).toBe(INSTALL_WORDS.startsLine);
    expect(startsLineOf(pkgOf({ monitors: ['mon-a'] }))).toBe(INSTALL_WORDS.startsLine);
  });
  it('the part rows carry the language servers, monitors and the other places, in that order after scripts', () => {
    const rows = partRowsOf(pkgOf({ lspServers: ['lang-a'], monitors: ['mon-a'], otherLocations: ['themes/'] }));
    expect(rows.map((r) => r.key)).toEqual(['skills', 'agents', 'commands', 'hooks', 'mcp', 'scripts', 'lsp', 'monitors', 'other', 'unknown']);
    expect(rows.slice(6).map((r) => r.names)).toEqual([['lang-a'], ['mon-a'], ['themes/'], []]);
  });
  it('D-9980: the root entries the check does not read are their own part row, by name', () => {
    const row = partRowsOf(pkgOf({ unknownEntries: ['CLAUDE.md', 'assets'] })).find((r) => r.key === 'unknown')!;
    expect(row).toEqual({ key: 'unknown', label: 'Root entries the check does not read', names: ['CLAUDE.md', 'assets'] });
  });
  it('D-9980: the may-run-code warning fires for unknown root entries as for unread keys, and a settings.json gets its own words', () => {
    expect(unreadLineOf(pkgOf({ unknownEntries: ['assets'] }))).toBe(
      'This package holds entries at its root the check does not read: assets. They may run code in every session that has the package, or hide a hook.',
    );
    const settings = unreadLineOf(pkgOf({ unknownEntries: ['assets', 'settings.json'] }))!;
    expect(settings).toBe(
      'This package holds entries at its root the check does not read: assets, settings.json. They may run code in every session that has the package, or hide a hook. '
      + 'Claude Code loads the settings.json at a plugin\'s root: it can make Claude Code run a command and choose an agent.',
    );
    expect(INSTALL_WORDS.settingsLine).toContain('run a command and choose an agent');
    expect(unreadLineOf(pkgOf({ unknownEntries: ['assets'] }))).not.toContain('settings.json');
    // Fix round 6, F4: the check lists the entry through its case and Unicode fold, as written, so the words match through the same fold
    for (const name of ['Settings.json', 'SETTINGS.JSON', '\u017Fettings.json']) {
      expect(unreadLineOf(pkgOf({ unknownEntries: [name] })), name).toContain(INSTALL_WORDS.settingsLine);
    }
    expect(unreadLineOf(pkgOf({ unknownEntries: ['settings.jsonc'] }))).not.toContain(INSTALL_WORDS.settingsLine);
    // both lists: the unread keys' sentence first, then the entries'
    expect(unreadLineOf(pkgOf({ unreadKeys: ['widgets'], unknownEntries: ['CLAUDE.md'] }))).toBe(
      'This package declares parts the check does not read: widgets. They may run code in every session that has the package. '
      + 'This package holds entries at its root the check does not read: CLAUDE.md. They may run code in every session that has the package, or hide a hook.',
    );
  });
  it('D-9996: a package with output styles is warned that one can apply itself to every session and replace its instructions', () => {
    expect(INSTALL_WORDS.outputStylesLine).toBe('An output style can apply itself to every session that has the package and replace its instructions.');
    expect(unreadLineOf(pkgOf({ otherLocations: ['output-styles/'], outputStyles: ['output-styles/'] }))).toBe(
      'This package holds output styles: output-styles/. An output style can apply itself to every session that has the package and replace its instructions.',
    );
    // after the entries' sentence, and absent for a package whose other places hold no output style
    expect(unreadLineOf(pkgOf({ unknownEntries: ['assets'], otherLocations: ['os'], outputStyles: ['os'] }))).toBe(
      'This package holds entries at its root the check does not read: assets. They may run code in every session that has the package, or hide a hook. '
      + 'This package holds output styles: os. An output style can apply itself to every session that has the package and replace its instructions.',
    );
    expect(unreadLineOf(pkgOf({ otherLocations: ['themes/', 'workflows/'] }))).toBeNull();
  });
  it('the manifest-name line shows both names when they differ, and nothing when they do not', () => {
    expect(manifestNameLineOf(pkgOf())).toBeNull();
    expect(manifestNameLineOf({ ...pkgOf(), manifestName: 'pkg-other' })).toBe(
      'The marketplace lists this plugin as pkg-a; its own manifest calls it pkg-other, the name a session shows for its skills.',
    );
  });
});

describe('the form', () => {
  it('reads each choice through the one reader of a source, a blank optional field as null', () => {
    expect(sourceOfForm({ ...EMPTY_FORM, repo: 'owner-a/repo-a' })).toEqual({ kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null });
    expect(sourceOfForm({ ...EMPTY_FORM, repo: 'owner-a/repo-a', path: 'sub/pkg', ref: 'v1' })).toEqual({ kind: 'repo', repo: 'owner-a/repo-a', path: 'sub/pkg', ref: 'v1' });
    expect(sourceOfForm({ ...EMPTY_FORM, kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'pkg-a', path: 'ignored' }))
      .toEqual({ kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'pkg-a', ref: null });
    expect(sourceOfForm({ ...EMPTY_FORM, kind: 'marketplace', repo: 'owner-a/repo-a' })).toEqual({ kind: 'marketplace', repo: 'owner-a/repo-a', ref: null });
  });
  it('a field outside the grammar is no source', () => {
    expect(sourceOfForm(EMPTY_FORM)).toBeNull();
    expect(sourceOfForm({ ...EMPTY_FORM, repo: 'not a repo' })).toBeNull();
    expect(sourceOfForm({ ...EMPTY_FORM, kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'a@b' })).toBeNull();
  });
});

describe('the list', () => {
  it('reads a 2xx body of views, refuses a malformed item whole, and tells the other answers apart', () => {
    expect(readKitInstalls(200, { ok: true, installs: [view()] })).toEqual({ kind: 'view', view: [view()] });
    expect(readKitInstalls(200, { ok: true, installs: [{ ...view(), state: 'nope' }] })).toEqual({ kind: 'unreadable' });
    expect(readKitInstalls(200, { ok: true })).toEqual({ kind: 'unreadable' });
    expect(readKitInstalls(404, null)).toEqual({ kind: 'absent' });
    expect(readKitInstalls(503, { error: 'store-unavailable' })).toEqual({ kind: 'refused', word: 'store-unavailable' });
  });
  it('the newest install is the one shown, and only a fetching or placing one is polled', () => {
    expect(newestInstallOf([view({ id: 'b'.repeat(32), at: 1 }), view({ id: 'c'.repeat(32), at: 5 })])!.id).toBe('c'.repeat(32));
    expect(newestInstallOf([])).toBeNull();
    for (const s of KIT_INSTALL_STATES) expect(pollMsOf(view({ state: s }))).toBe(s === 'fetching' || s === 'placing' ? 2000 : null);
    expect(pollMsOf(null)).toBeNull();
  });
});
