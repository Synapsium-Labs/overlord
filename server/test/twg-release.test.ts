// Kit wave 23 PR B, slice 1: what the server fetches from the pinned release's own origin (`server/src/kit/twgRelease.ts`). A fake fetch
// only. A redirect is followed inside the origin and nowhere else, the policy file is bounded in size and time, and every way it is
// not read has its own word.
import { describe, expect, it } from 'vitest';
import { errWord, fetchOnOrigin, readTwgPolicyFile } from '../src/kit/twgRelease.js';

const URL_OK = 'https://release.example.invalid/cli/manifest.json';
const MOVED = 'https://release.example.invalid/cli/moved.json';
const to = (location: string | null): Response => new Response(null, { status: 302, headers: location === null ? {} : { location } });
/** Answers each address from the table; an address not in it is a test's mistake. */
const serving = (table: Record<string, () => Response>) => {
  const asked: { at: string; redirect: string | undefined }[] = [];
  const fetch = (async (at: unknown, init?: RequestInit) => {
    asked.push({ at: String(at), redirect: init?.redirect });
    const make = table[String(at)];
    if (make === undefined) throw new Error(`unexpected address ${String(at)}`);
    return make();
  }) as unknown as typeof globalThis.fetch;
  return { fetch, asked };
};

describe('fetchOnOrigin', () => {
  const get = (s: ReturnType<typeof serving>) => fetchOnOrigin(URL_OK, s.fetch, AbortSignal.timeout(5000));

  it('follows a redirect on its own origin by hand, a relative one included', async () => {
    for (const location of [MOVED, 'moved.json', '/cli/moved.json']) {
      const s = serving({ [URL_OK]: () => to(location), [MOVED]: () => new Response('x') });
      expect(await get(s), location).toMatchObject({ ok: true });
      expect(s.asked).toEqual([{ at: URL_OK, redirect: 'manual' }, { at: MOVED, redirect: 'manual' }]);
    }
  });

  it('refuses another origin without asking it: another host, port or scheme', async () => {
    for (const location of ['https://elsewhere.example.invalid/x', 'https://release.example.invalid:8443/x', 'http://release.example.invalid/x']) {
      const s = serving({ [URL_OK]: () => to(location) });
      expect(await get(s), location).toEqual({ ok: false, why: 'redirect-off-origin' });
      expect(s.asked).toHaveLength(1);
    }
  });

  it('refuses a redirect with no address, one that is no address, too many of them, and any status but 200', async () => {
    expect(await get(serving({ [URL_OK]: () => to(null) }))).toEqual({ ok: false, why: 'redirect-off-origin' });
    expect(await get(serving({ [URL_OK]: () => to('https://[bad') }))).toEqual({ ok: false, why: 'redirect' });
    const loop = serving({ [URL_OK]: () => to(URL_OK) });
    expect(await get(loop)).toEqual({ ok: false, why: 'redirects' });
    expect(loop.asked).toHaveLength(4);
    for (const status of [204, 404, 503]) {
      expect(await get(serving({ [URL_OK]: () => new Response(null, { status }) })), String(status)).toEqual({ ok: false, why: `status-${status}` });
    }
  });
});

describe('readTwgPolicyFile', () => {
  it('answers the file parsed', async () => {
    const s = serving({ [URL_OK]: () => Response.json({ updatePolicy: { mode: 'warn' } }) });
    expect(await readTwgPolicyFile(URL_OK, { fetch: s.fetch })).toEqual({ ok: true, manifest: { updatePolicy: { mode: 'warn' } } });
  });

  it('refuses a body past its bound, and one that is not JSON', async () => {
    const body = JSON.stringify({ a: 'x'.repeat(50) });
    const s = serving({ [URL_OK]: () => new Response(body) });
    expect(await readTwgPolicyFile(URL_OK, { fetch: s.fetch, maxBytes: body.length })).toMatchObject({ ok: true });
    expect(await readTwgPolicyFile(URL_OK, { fetch: s.fetch, maxBytes: body.length - 1 })).toEqual({ ok: false, why: 'too-large' });
    expect(await readTwgPolicyFile(URL_OK, { fetch: serving({ [URL_OK]: () => new Response('<html>') }).fetch })).toEqual({ ok: false, why: 'not-json' });
  });

  it('never throws: a failed network and a passed deadline are words', async () => {
    const down = (async () => { throw Object.assign(new Error('secret text'), { code: 'ECONNRESET' }); }) as unknown as typeof globalThis.fetch;
    expect(await readTwgPolicyFile(URL_OK, { fetch: down })).toEqual({ ok: false, why: 'network-econnreset' });
    // The shape Node's own fetch throws: a TypeError with no code, over a cause that has it. TLS and connect-timeout codes are long.
    for (const code of ['ENOTFOUND', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY']) {
      const real = (async () => { throw new TypeError('fetch failed', { cause: Object.assign(new Error('secret text'), { code }) }); }) as unknown as typeof globalThis.fetch;
      expect(await readTwgPolicyFile(URL_OK, { fetch: real })).toEqual({ ok: false, why: `network-${code.toLowerCase()}` });
    }
    const slow = ((_at: unknown, init?: RequestInit) => new Promise((_r, reject) => {
      init?.signal?.addEventListener('abort', () => { reject(init.signal!.reason as Error); });
    })) as unknown as typeof globalThis.fetch;
    // The deadline's own timer does not hold the process open, so the case holds it.
    const held = setTimeout(() => undefined, 5000);
    try { expect(await readTwgPolicyFile(URL_OK, { fetch: slow, deadlineMs: 20 })).toEqual({ ok: false, why: 'deadline' }); } finally { clearTimeout(held); }
  });

  it('an error is named by its code alone', () => {
    expect(errWord(Object.assign(new Error('text'), { code: 'ENOENT' }))).toBe('enoent');
    for (const e of [new Error('text'), null, 'x', { code: 'has spaces' }, { code: 7 }, { code: 'A'.repeat(49) }, { cause: null }, { cause: { code: 'has spaces' } }]) {
      expect(errWord(e)).toBe('error');
    }
    expect(errWord({ code: 'EACCES', cause: { code: 'EIO' } }), 'its own code first').toBe('eacces');
  });
});
