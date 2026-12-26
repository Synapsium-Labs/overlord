// The Atlassian CLI's own package in the Kit page's install part (Kit wave 23; `kit/KitInstallPart.tsx`, ring L4): the one button that
// starts its capture, the release's name on the confirm screen, and what a box without the capture unit says. The api object is spied.
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { KIT_FETCH_REFUSAL_SENTENCE, type KitInstallView } from '../../shared/kitInstall';
import { TWG_MANIFEST, TWG_RELEASE } from '../../shared/twgManifest';
import { api } from '../src/lib/api';
import { KitScreen } from '../src/kit/KitScreen';

const source = { kind: 'twg-release', manifest: TWG_MANIFEST.id } as const;
const install = (over: Partial<KitInstallView>): KitInstallView => ({
  id: 'a'.repeat(32), at: 10, actor: 'op', source, state: 'checked', refusal: null, detail: null, sourceTrusted: true, layered: [], revision: 3, check: null, ...over,
});
let start: ReturnType<typeof vi.spyOn>;

beforeEach(() => { start = vi.spyOn(api, 'startKitInstall').mockResolvedValue({ ok: true, id: 'd'.repeat(32) }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
/** The Kit page over a store and these installs; its other reads answer empty. */
async function open(installs: KitInstallView[], seeded = true): Promise<void> {
  vi.spyOn(api, 'kitStore').mockResolvedValue({ kind: 'view', view: { ok: true, seeded, seededAt: seeded ? 5 : null, packages: [], sources: [], layers: [] } });
  vi.spyOn(api, 'kitDrift').mockResolvedValue({ kind: 'view', view: { ok: true, rows: [], census: { homesRead: 1, homesUnread: 0 }, rolesAt: 1 } });
  vi.spyOn(api, 'kitSeedPreview').mockResolvedValue({ kind: 'view', view: { ok: true, seeded: true } });
  vi.spyOn(api, 'kitServices').mockResolvedValue({ kind: 'absent' });
  vi.spyOn(api, 'kitInstalls').mockResolvedValue({ kind: 'view', view: installs });
  render(createElement(KitScreen));
  await settle();
}
const part = (): HTMLElement => document.querySelector<HTMLElement>('[data-kit-install]')!;
const capture = (): HTMLElement => within(part()).getByRole('button', { name: 'Capture the Atlassian CLI package' });

describe('the Atlassian CLI\'s own package (Kit wave 23)', () => {
  it('one button starts the capture of the pinned release, whatever the form holds, and the release is named beside it', async () => {
    await open([]);
    expect(part().querySelector('[data-kit-install-capture]')!.textContent).toContain(`Atlassian CLI ${TWG_RELEASE.version}`);
    fireEvent.change(document.getElementById('kit-install-repo')!, { target: { value: 'not a repo' } });
    fireEvent.click(capture());
    await settle();
    expect(start.mock.calls).toEqual([[source]]);
    expect(part().querySelector('[data-kit-install-nosource]')).toBeNull();
  });

  it('the confirm screen names the release, and never the manifest\'s id', async () => {
    await open([install({})]);
    expect(part().querySelector('[data-kit-install-row] .kit-name')!.textContent).toBe(`Atlassian CLI ${TWG_RELEASE.version}`);
    expect(part().textContent).not.toContain(TWG_MANIFEST.id);
  });

  it('a box without the unit yet says to apply the release', async () => {
    await open([install({ state: 'refused', refusal: 'twg-box-not-applied' })]);
    expect(part().querySelector('[data-kit-install-refusal]')!.textContent).toBe(KIT_FETCH_REFUSAL_SENTENCE['twg-box-not-applied']);
    expect(KIT_FETCH_REFUSAL_SENTENCE['twg-box-not-applied']).toContain('Apply release');
  });

  it('an unseeded store holds the capture too', async () => {
    await open([], false);
    expect(capture()).toHaveProperty('disabled', true);
  });
});
