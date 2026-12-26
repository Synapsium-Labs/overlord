// The Kit page's install part (Kit W25 Task 8; `kit/KitInstallPart.tsx`, ring L4): name a source, watch the check, see what the package
// brings, install it or decline. The api object is spied; the server's step-up verdict is played by a rejected `step-up-required`.
// Neutral names only (the repository is public).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  KIT_DELIVERY_REFUSALS, KIT_DELIVERY_REFUSAL_SENTENCE, KIT_FETCH_REFUSALS, KIT_FETCH_REFUSAL_SENTENCE, type KitCheckedPackage, type KitInstallState,
  type KitInstallView,
} from '../../shared/kitInstall';
import { TWG_MANIFEST, TWG_RELEASE } from '../../shared/twgManifest';
import { ApiError, api } from '../src/lib/api';
import { KitScreen } from '../src/kit/KitScreen';
import { INSTALL_WORDS, INSTALL_DOOR_SENTENCE } from '../src/kit/kitInstallWords';
import type { KitRead } from '../src/kit/kitWords';

const pkgOf = (name: string, parts: Partial<KitCheckedPackage['parts']> = {}, over: Partial<KitCheckedPackage> = {}): KitCheckedPackage => ({
  name: `${name}@market-a`, plugin: name, manifestName: null, version: '1.0.0', bytes: 2048, files: 3, wrapped: false, templates: [],
  parts: { skills: ['skill-a'], agents: [], commands: [], hookEvents: [], mcpServers: [], scripts: [], unreadKeys: [], lspServers: [], monitors: [], otherLocations: [], unknownEntries: [], outputStyles: [], ...parts }, ...over,
});
const COMMIT = 'abcdef0123456789abcdef0123456789abcdef01';
const installOf = (over: Partial<KitInstallView> = {}, packages: KitCheckedPackage[] = [pkgOf('pkg-a')]): KitInstallView => ({
  id: 'a'.repeat(32), at: 10, actor: 'op', source: { kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: null }, state: 'checked', refusal: null,
  detail: null, sourceTrusted: true, layered: [], revision: 3,
  check: { commit: COMMIT, source: { name: 'market-a', location: 'owner-a/repo-a' }, packages, tarSha256: 'b'.repeat(64), tarBytes: 5000, listing: '', listingSha256: 'c'.repeat(64) },
  ...over,
});
const view = <T,>(v: T): KitRead<T> => ({ kind: 'view', view: v });
const refused = (status: number, error: string): ApiError => new ApiError(status, { ok: false, error });
const client = () => ({
  stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
  stepUpFinish: vi.fn(),
  stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
});

let listSpy: ReturnType<typeof vi.spyOn>;
let confirmSpy: ReturnType<typeof vi.spyOn>;
let declineSpy: ReturnType<typeof vi.spyOn>;
let startSpy: ReturnType<typeof vi.spyOn>;

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
/** The page's other reads, answered with an empty seeded store (the screen draws nothing of the page for an absent one). */
function otherReads(): void {
  vi.spyOn(api, 'kitStore').mockResolvedValue(view({ ok: true, seeded: true, seededAt: 5, packages: [], sources: [], layers: [] }));
  vi.spyOn(api, 'kitDrift').mockResolvedValue(view({ ok: true, rows: [], census: { homesRead: 1, homesUnread: 0 }, rolesAt: 1 }));
  vi.spyOn(api, 'kitSeedPreview').mockResolvedValue(view({ ok: true, seeded: true }));
  vi.spyOn(api, 'kitServices').mockResolvedValue({ kind: 'absent' });
}
async function open(installs: KitInstallView[]): Promise<void> {
  otherReads();
  listSpy.mockResolvedValue(view(installs));
  render(<KitScreen stepUpDeps={{ client: client() }} />);
  await settle();
}
const root = (): HTMLElement => document.querySelector<HTMLElement>('[data-kit-install]')!;
const button = (name: RegExp | string): HTMLElement => within(root()).getByRole('button', { name });

beforeEach(() => {
  listSpy = vi.spyOn(api, 'kitInstalls');
  confirmSpy = vi.spyOn(api, 'confirmKitInstall').mockResolvedValue({ ok: true, state: 'placing' });
  declineSpy = vi.spyOn(api, 'declineKitInstall').mockResolvedValue({ ok: true, state: 'declined' });
  startSpy = vi.spyOn(api, 'startKitInstall').mockResolvedValue({ ok: true, id: 'd'.repeat(32) });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('what a checked package brings', () => {
  it('shows each package with its name, the pinned commit in 12 hex, its size and its lists', async () => {
    await open([installOf({}, [pkgOf('pkg-a', { skills: ['skill-a'], commands: ['cmd-a'], scripts: ['run.sh'] })])]);
    const p = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-a@market-a"]')!;
    expect(p.textContent).toContain('pkg-a@market-a');
    expect(p.querySelector('[data-kit-install-commit]')!.textContent).toBe(COMMIT.slice(0, 12));
    expect(p.textContent).toContain('2.0 KiB');
    expect(p.querySelector('[data-kit-install-list="skills"]')!.textContent).toContain('skill-a');
    expect(p.querySelector('[data-kit-install-list="commands"]')!.textContent).toContain('cmd-a');
    expect(p.querySelector('[data-kit-install-list="scripts"]')!.textContent).toContain('run.sh');
    for (const k of ['agents', 'hooks', 'mcp']) expect(p.querySelector(`[data-kit-install-list="${k}"]`)).not.toBeNull();
  });

  it('the hook line shows exactly for the packages with a hook', async () => {
    await open([installOf({}, [pkgOf('pkg-a'), pkgOf('pkg-b', { hookEvents: ['PreToolUse'] })])]);
    const a = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-a@market-a"]')!;
    const b = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-b@market-a"]')!;
    expect(a.querySelector('[data-kit-install-hook]')).toBeNull();
    expect(b.querySelector('[data-kit-install-hook]')!.textContent).toBe('This package has a hook. A hook runs in every session that has the package.');
    expect(root().querySelectorAll('[data-kit-install-hook]')).toHaveLength(1);
  });

  it('the unread-parts line shows exactly for the packages with unread keys, named, in the hook line\'s style', async () => {
    await open([installOf({}, [pkgOf('pkg-a', { hookEvents: ['PreToolUse'] }), pkgOf('pkg-b', { unreadKeys: ['lspServers'] })])]);
    const a = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-a@market-a"]')!;
    const b = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-b@market-a"]')!;
    expect(a.querySelector('[data-kit-install-unread]')).toBeNull();
    const line = b.querySelector<HTMLElement>('[data-kit-install-unread]')!;
    expect(line.textContent).toBe('This package declares parts the check does not read: lspServers. They may run code in every session that has the package.');
    const hookClass = a.querySelector<HTMLElement>('[data-kit-install-hook]')!.className;
    expect(hookClass).not.toBe('');
    expect(line.className).toBe(hookClass);
    expect(root().querySelectorAll('[data-kit-install-unread]')).toHaveLength(1);
  });

  it('D-9980: a package with a root settings.json shows it in its own row and the warning, in the hook line\'s style', async () => {
    await open([installOf({}, [pkgOf('pkg-a', { hookEvents: ['PreToolUse'] }), pkgOf('pkg-b', { unknownEntries: ['settings.json'] })])]);
    const a = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-a@market-a"]')!;
    const b = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-b@market-a"]')!;
    expect(b.querySelector('[data-kit-install-list="unknown"]')!.textContent).toBe('Root entries the check does not read: settings.json');
    const line = b.querySelector<HTMLElement>('[data-kit-install-unread]')!;
    expect(line.textContent).toContain('settings.json');
    expect(line.textContent).toContain(INSTALL_WORDS.settingsLine);
    expect(line.className).toBe(a.querySelector<HTMLElement>('[data-kit-install-hook]')!.className);
    expect(a.querySelector('[data-kit-install-unread]')).toBeNull();
  });

  it('D-9996: a package with an output style shows the output style warning, in the hook line\'s style', async () => {
    await open([installOf({}, [
      pkgOf('pkg-a', { hookEvents: ['PreToolUse'] }), pkgOf('pkg-b', { otherLocations: ['output-styles/'], outputStyles: ['output-styles/'] }),
    ])]);
    const a = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-a@market-a"]')!;
    const b = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-b@market-a"]')!;
    expect(b.querySelector('[data-kit-install-list="other"]')!.textContent).toBe('Other places Claude Code loads: output-styles/');
    const line = b.querySelector<HTMLElement>('[data-kit-install-unread]')!;
    expect(line.textContent).toBe(`This package holds output styles: output-styles/. ${INSTALL_WORDS.outputStylesLine}`);
    expect(line.className).toBe(a.querySelector<HTMLElement>('[data-kit-install-hook]')!.className);
  });

  it('shows a language server, a monitor and the named places as rows, a starts warning, and both names of a renamed plugin', async () => {
    await open([installOf({}, [
      pkgOf('pkg-a', { lspServers: ['lang-a'], monitors: ['mon-a'], otherLocations: ['themes/', 'SKILL.md'] }, { manifestName: 'pkg-other' }), pkgOf('pkg-b'),
    ])]);
    const a = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-a@market-a"]')!;
    const b = root().querySelector<HTMLElement>('[data-kit-install-package="pkg-b@market-a"]')!;
    expect(a.querySelector('[data-kit-install-list="lsp"]')!.textContent).toBe('Language servers: lang-a');
    expect(a.querySelector('[data-kit-install-list="monitors"]')!.textContent).toBe('Monitors: mon-a');
    expect(a.querySelector('[data-kit-install-list="other"]')!.textContent).toBe('Other places Claude Code loads: themes/, SKILL.md');
    expect(a.querySelector('[data-kit-install-starts]')!.textContent).toBe(INSTALL_WORDS.startsLine);
    expect(a.querySelector('[data-kit-install-renamed]')!.textContent).toContain('pkg-other');
    expect(b.querySelector('[data-kit-install-starts]')).toBeNull();
    expect(b.querySelector('[data-kit-install-renamed]')).toBeNull();
  });

  it('a wrapped skill says so', async () => {
    await open([installOf({}, [pkgOf('pkg-a', {}, { wrapped: true }), pkgOf('pkg-b')])]);
    expect(root().querySelectorAll('[data-kit-install-wrapped]')).toHaveLength(1);
    expect(root().querySelector('[data-kit-install-wrapped]')!.textContent).toBe('This skill folder was packed as a package with one skill.');
  });
});

describe('trust, the update line and the step-up', () => {
  it('the trust checkbox and notice show for any source not trusted: a stored untrusted one and a first-time one with no row', async () => {
    await open([installOf({ sourceTrusted: true })]);
    expect(root().querySelector('[data-kit-install-trust]')).toBeNull();
    for (const trusted of [false, null]) {
      cleanup(); vi.restoreAllMocks(); listSpy = vi.spyOn(api, 'kitInstalls');
      confirmSpy = vi.spyOn(api, 'confirmKitInstall').mockResolvedValue({ ok: true });
      await open([installOf({ sourceTrusted: trusted })]);
      expect(root().querySelector('[data-kit-install-trust]')!.textContent).toContain(INSTALL_WORDS.trustNotice);
      expect(within(root()).getByLabelText('Trust market-a')).toBeInTheDocument();
    }
  });

  it('a first-time source (no row) sends the ticked box as trustSource', async () => {
    await open([installOf({ sourceTrusted: null })]);
    fireEvent.click(within(root()).getByLabelText('Trust market-a'));
    fireEvent.click(button('Install'));
    await settle();
    expect(confirmSpy).toHaveBeenCalledWith('a'.repeat(32), 3, true);
  });

  it('Install sends the box as trustSource and, when the door asks for the step-up, shows it and sends nothing more', async () => {
    await open([installOf({ sourceTrusted: false })]);
    confirmSpy.mockRejectedValueOnce(refused(403, 'step-up-required'));
    fireEvent.click(within(root()).getByLabelText('Trust market-a'));
    fireEvent.click(button('Install'));
    await settle();
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith('a'.repeat(32), 3, true);
    expect(within(root()).getByLabelText('Passphrase')).toBeInTheDocument();
  });

  it('with the box unticked, Install sends trustSource false', async () => {
    await open([installOf({ sourceTrusted: false })]);
    fireEvent.click(button('Install'));
    await settle();
    expect(confirmSpy).toHaveBeenCalledWith('a'.repeat(32), 3, false);
  });

  it('a layered install says it is an update and Install takes the step-up path the door asks for', async () => {
    await open([installOf({ layered: ['pkg-a@market-a'] })]);
    expect(root().querySelector('[data-kit-install-update]')!.textContent).toBe(
      'This is an update. Sessions whose layers name pkg-a@market-a get this version at their next launch.',
    );
    confirmSpy.mockRejectedValueOnce(refused(403, 'step-up-required'));
    fireEvent.click(button('Install'));
    await settle();
    expect(within(root()).getByLabelText('Passphrase')).toBeInTheDocument();
  });

  it('an install with no layer naming it shows no update line', async () => {
    await open([installOf({ layered: [] })]);
    expect(root().querySelector('[data-kit-install-update]')).toBeNull();
  });

  it('a flow-driven step-up, which the screen cannot see, is shown the same way', async () => {
    await open([installOf({ sourceTrusted: true, layered: [] })]);
    confirmSpy.mockRejectedValueOnce(refused(403, 'step-up-required'));
    fireEvent.click(button('Install'));
    await settle();
    expect(within(root()).getByLabelText('Passphrase')).toBeInTheDocument();
  });
});

describe('Not now, and the doors\' refusals', () => {
  it('Not now calls decline with the revision and never confirm', async () => {
    await open([installOf()]);
    fireEvent.click(button(INSTALL_WORDS.notNow));
    await settle();
    expect(declineSpy).toHaveBeenCalledWith('a'.repeat(32), 3);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('a refused Install reads as its sentence, and the list is read again', async () => {
    await open([installOf()]);
    const before = listSpy.mock.calls.length;
    confirmSpy.mockRejectedValueOnce(refused(409, 'stale-revision'));
    fireEvent.click(button('Install'));
    await settle();
    expect(root().querySelector('[data-settings-refusal="install"]')!.textContent).toBe(INSTALL_DOOR_SENTENCE['stale-revision']);
    expect(listSpy.mock.calls.length).toBeGreaterThan(before);
  });

  it('starting an install sends the source the form names, and a field outside the grammar sends nothing', async () => {
    await open([]);
    fireEvent.click(button('Check it'));
    await settle();
    expect(startSpy).not.toHaveBeenCalled();
    expect(root().querySelector('[data-kit-install-nosource]')).not.toBeNull();
    fireEvent.change(within(root()).getByLabelText(/^Repository/), { target: { value: 'owner-a/repo-a' } });
    fireEvent.change(within(root()).getByLabelText(/^Branch, tag or commit/), { target: { value: 'v1' } });
    fireEvent.click(button('Check it'));
    await settle();
    expect(startSpy).toHaveBeenCalledWith({ kind: 'repo', repo: 'owner-a/repo-a', path: null, ref: 'v1' });
  });

  it('D-9971: an unseeded store says to apply the seed first and holds Check it; a seeded one says nothing of it', async () => {
    await open([]);
    expect(root().querySelector('[data-kit-install-seedfirst]')).toBeNull();
    cleanup();
    otherReads();
    vi.spyOn(api, 'kitStore').mockResolvedValue(view({ ok: true, seeded: false, seededAt: null, packages: [], sources: [], layers: [] }));
    listSpy.mockResolvedValue(view([]));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(root().querySelector('[data-kit-install-seedfirst]')!.textContent).toBe(INSTALL_WORDS.seedFirst);
    expect((button('Check it') as HTMLButtonElement).disabled).toBe(true);
  });

  it('the form has three choices, and a plugin choice sends a marketplace-plugin source', async () => {
    await open([]);
    for (const label of ['A repository', 'A plugin in a marketplace', 'A whole marketplace']) expect(within(root()).getByLabelText(label)).toBeInTheDocument();
    fireEvent.click(within(root()).getByLabelText('A plugin in a marketplace'));
    fireEvent.change(within(root()).getByLabelText(/^Repository/), { target: { value: 'owner-a/repo-a' } });
    fireEvent.change(within(root()).getByLabelText(/^Plugin/), { target: { value: 'pkg-a' } });
    fireEvent.click(button('Check it'));
    await settle();
    expect(startSpy).toHaveBeenCalledWith({ kind: 'marketplace-plugin', repo: 'owner-a/repo-a', plugin: 'pkg-a', ref: null });
  });
});

describe('the Atlassian CLI\'s own package (Kit wave 23)', () => {
  const source = { kind: 'twg-release', manifest: TWG_MANIFEST.id } as const;
  it('one button starts the capture of the pinned release, whatever the form holds, and the release is named beside it', async () => {
    await open([]);
    expect(root().querySelector('[data-kit-install-capture]')!.textContent).toContain(`Atlassian CLI ${TWG_RELEASE.version}`);
    fireEvent.change(document.getElementById('kit-install-repo')!, { target: { value: 'not a repo' } });
    fireEvent.click(button('Capture the Atlassian CLI package'));
    await settle();
    expect(startSpy.mock.calls).toEqual([[source]]);
    expect(root().querySelector('[data-kit-install-nosource]')).toBeNull();
  });

  it('the confirm screen names the release, and never the manifest\'s id', async () => {
    await open([installOf({ source })]);
    const row = root().querySelector<HTMLElement>('[data-kit-install-row]')!;
    expect(row.querySelector('.kit-name')!.textContent).toBe(`Atlassian CLI ${TWG_RELEASE.version}`);
    expect(root().textContent).not.toContain(TWG_MANIFEST.id);
  });

  it('a box without the unit yet says to apply the release', async () => {
    await open([installOf({ source, state: 'refused', refusal: 'twg-box-not-applied', check: null })]);
    expect(root().querySelector('[data-kit-install-refusal]')!.textContent).toBe(KIT_FETCH_REFUSAL_SENTENCE['twg-box-not-applied']);
    expect(KIT_FETCH_REFUSAL_SENTENCE['twg-box-not-applied']).toContain('Apply release');
  });

  it('an unseeded store holds the capture too', async () => {
    otherReads();
    listSpy.mockResolvedValue(view([]));
    vi.spyOn(api, 'kitStore').mockResolvedValue(view({ ok: true, seeded: false, seededAt: null, packages: [], sources: [], layers: [] }));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    expect(button('Capture the Atlassian CLI package')).toHaveProperty('disabled', true);
  });
});

describe('refusals and states', () => {
  it.each(KIT_FETCH_REFUSALS)('a refused install with the fetch word %s shows its sentence', async (w) => {
    await open([installOf({ state: 'refused', refusal: w, check: null })]);
    expect(root().querySelector('[data-kit-install-refusal]')!.textContent).toBe(KIT_FETCH_REFUSAL_SENTENCE[w]);
    expect(within(root()).queryByRole('button', { name: 'Install' })).toBeNull();
  });
  it.each(KIT_DELIVERY_REFUSALS)('a failed delivery with the word %s shows its sentence and can be tried again', async (w) => {
    await open([installOf({ state: 'delivery-failed', refusal: w })]);
    expect(root().querySelector('[data-kit-install-refusal]')!.textContent).toBe(KIT_DELIVERY_REFUSAL_SENTENCE[w]);
    expect(within(root()).getByRole('button', { name: 'Install' })).toBeInTheDocument();
  });
  it('M1/M2: the install\'s detail shows as a quiet line beside the sentence (refused, failed delivery, and a check\'s own note), and only when there is one', async () => {
    await open([installOf({ state: 'delivery-failed', refusal: 'box-unreachable', detail: 'the test box gave no answer to the release (transport)' })]);
    expect(root().querySelector('[data-kit-install-detail]')!.textContent).toBe('the test box gave no answer to the release (transport)');
    expect(root().querySelector('[data-kit-install-refusal]')!.textContent).toBe(KIT_DELIVERY_REFUSAL_SENTENCE['box-unreachable']);
  });
  it('M2: a checked install shows its check\'s detail on the confirm screen, and none when it has none', async () => {
    await open([installOf({ state: 'checked', detail: 'A submodule of pkg-a was left out.' })]);
    expect(root().querySelector('[data-kit-install-detail]')!.textContent).toBe('A submodule of pkg-a was left out.');
  });
  it('a stored or detail-less install shows no detail line', async () => {
    await open([installOf({ state: 'stored', detail: 'stale words' })]);
    expect(root().querySelector('[data-kit-install-detail]')).toBeNull();
  });
  it('a refusal word with no sentence still shows one', async () => {
    await open([installOf({ state: 'refused', refusal: 'brand-new-word' as never, check: null })]);
    const text = root().querySelector('[data-kit-install-refusal]')!.textContent!;
    expect(text.length).toBeGreaterThan(10);
    expect(text).not.toContain('brand-new-word');
  });
  it('a stored install says where to go next and offers no buttons', async () => {
    await open([installOf({ state: 'stored' })]);
    expect(root().querySelector('[data-kit-install-stored]')!.textContent).toBe('Stored. Add it to a role or project layer to give it to sessions.');
    expect(within(root()).queryByRole('button', { name: 'Install' })).toBeNull();
    expect(within(root()).queryByRole('button', { name: INSTALL_WORDS.notNow })).toBeNull();
  });
  it('a fetching install shows no Install, and the newest install is the one shown', async () => {
    await open([installOf({ id: 'b'.repeat(32), at: 1, state: 'stored' }), installOf({ id: 'c'.repeat(32), at: 9, state: 'fetching', check: null })]);
    expect(root().querySelector('[data-kit-install-row]')!.getAttribute('data-kit-install-row')).toBe('c'.repeat(32));
    expect(root().querySelector('[data-kit-install-fetching]')).not.toBeNull();
    expect(within(root()).queryByRole('button', { name: 'Install' })).toBeNull();
  });
});

describe('polling', () => {
  const states = (s: KitInstallState): KitRead<KitInstallView[]> => view([installOf({ state: s, check: null })]);

  it('re-reads every 2 s while fetching or placing, and stops at a final state', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    otherReads();
    listSpy.mockResolvedValue(states('fetching'));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    const first = listSpy.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(listSpy.mock.calls.length).toBe(first + 1);
    listSpy.mockResolvedValue(states('placing'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    const placing = listSpy.mock.calls.length;
    expect(placing).toBe(first + 3);
    listSpy.mockResolvedValue(states('stored'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    // The cadence ending re-arms the poll once (one more read of the same final answer); after that, none.
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const last = listSpy.mock.calls.length;
    expect(last).toBeGreaterThan(placing);
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(listSpy.mock.calls.length).toBe(last);
    expect(screen.getByText(INSTALL_WORDS.stored)).toBeInTheDocument();
  });

  it('one failed read keeps the install on screen with a note, and the next tick reads again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    otherReads();
    listSpy.mockResolvedValue(states('fetching'));
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    listSpy.mockResolvedValueOnce({ kind: 'no-answer' });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(root().querySelector('[data-kit-install-fetching]')).not.toBeNull();
    expect(root().querySelector('[data-kit-unread="install"]')!.textContent).toBe(INSTALL_WORDS.noAnswer);
    const after = listSpy.mock.calls.length;
    listSpy.mockResolvedValue(states('stored'));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(listSpy.mock.calls.length).toBeGreaterThan(after);
    expect(root().querySelector('[data-kit-install-stored]')).not.toBeNull();
    expect(root().querySelector('[data-kit-unread="install"]')).toBeNull();
  });

  it('after unmount no further read is made', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    otherReads();
    listSpy.mockResolvedValue(states('fetching'));
    const { unmount } = render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    unmount();
    const n = listSpy.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(listSpy.mock.calls.length).toBe(n);
  });

  it('a list that cannot be read says so in words, never its word', async () => {
    otherReads();
    listSpy.mockResolvedValue({ kind: 'refused', word: 'store-unreadable' });
    render(<KitScreen stepUpDeps={{ client: client() }} />);
    await settle();
    const note = root().querySelector('[data-kit-unread="install"]')!.textContent!;
    expect(note).toContain(INSTALL_WORDS.unreadable);
    expect(note).not.toContain('store-unreadable');
  });
});
