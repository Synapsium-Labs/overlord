// Kit wave 23 PR B, slice 3 (spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 3.2): the service's own wiring of
// the Atlassian CLI's release check asks the registry the box is configured with, the one its firewall opens, and never npm's own
// address. The release's two hashes are replaced by a fixture's, so the check gets as far as the registry; `fetch` is a stand-in.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { KitStateFrame } from '../../shared/kitInstall.js';
import { TWG_MANIFEST, TWG_RELEASE } from '../../shared/twgManifest.js';
import type { TestboxConfig } from '../src/testbox/config.js';
import { kitDeskFor } from '../src/testbox/main.js';
import type { SystemManager } from '../src/testbox/systemd.js';
import { mkTmp } from './tmpHelpers.js';

const FILES = vi.hoisted(() => ({ binary: 'the build', distribution: '{}' }));
vi.mock('../../shared/twgManifest.js', async (original) => {
  const real = await original<typeof import('../../shared/twgManifest.js')>();
  const { createHash: hash } = await import('node:crypto');
  const of = (s: string): string => hash('sha256').update(s).digest('hex');
  return { ...real, TWG_RELEASE: { ...real.TWG_RELEASE, sha256: of(FILES.binary), distributionSha256: of(FILES.distribution) } };
});
afterEach(() => { vi.unstubAllGlobals(); });

it('asks the box\'s configured registry for the release, and npm\'s own address for nothing', async () => {
  expect(TWG_RELEASE.sha256, 'the fixture\'s hash stands in for the pin').toBe(createHash('sha256').update(FILES.binary).digest('hex'));
  const { addresses } = TWG_RELEASE;
  const answers: Record<string, string> = {
    [addresses.binary]: FILES.binary, [addresses.checksums]: `${TWG_RELEASE.sha256}  twg-${TWG_RELEASE.platform}\n`, [addresses.distribution]: FILES.distribution,
  };
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (u: string) => { asked.push(u); return u in answers ? new Response(answers[u]) : new Response('', { status: 404 }); });

  const lines = new Map([
    ['A_BOX_LINE', { key: 'A_BOX_LINE', def: '', value: '/x', from: 'file' }],
    ['CCRC_TESTBOX_REGISTRY_PROXY', { value: '127.0.0.1:4873' }], ['CCRC_TESTBOX_REGISTRY_UPSTREAM', { value: 'https://registry.example.invalid/npm/' }],
  ]);
  const cfg = { root: path.join(mkTmp('kit-registry-'), 'box'), lines } as unknown as TestboxConfig;
  const box = kitDeskFor(cfg, () => 0, undefined, { loaded: async () => true } as unknown as SystemManager);
  const got: KitStateFrame[] = [];
  box.submit({ t: 'kit.submit', installId: '1'.padStart(32, '0'), source: { kind: 'twg-release', manifest: TWG_MANIFEST.id } }, (s) => got.push(s));
  await vi.waitFor(() => { expect(got.at(-1)).toMatchObject({ state: 'ended', refusal: 'fetch-failed' }); });
  expect(asked).toEqual([addresses.binary, addresses.checksums, addresses.distribution, 'https://registry.example.invalid/npm/@atlassian%2Ftwg-cli-linux-x64/1.5.0']);
});
