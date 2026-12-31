// Context C12 Kit, L0 shared kernel (Kit wave 23 PR B; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.2,
// 3.4 and 3.5): how a pinned release's files are asked for, by the server (`server/src/kit/twgRelease.ts`) and by the test box
// (`agent/src/testbox/twgRelease.ts`). A redirect is followed only within the address's origin, by hand, so another origin is never
// asked. The caller hands in the fetch and owns the deadline; this file imports nothing.

/** Redirects followed, each on the address's own origin. */
const MAX_REDIRECTS = 3;

/** An error's code as a word, or `error`: never its message. Its own code first, then its cause's: Node's fetch throws a `TypeError`
 *  with no code over a cause that has it. */
export const errWord = (e: unknown): string => {
  const { code, cause } = (e ?? {}) as { code?: unknown; cause?: { code?: unknown } | null };
  const word = [code, cause?.code].find((c): c is string => typeof c === 'string' && /^[A-Z0-9_]{1,48}$/.test(c));
  return word?.toLowerCase() ?? 'error';
};

/** GETs `url` and answers its 200 with a body unread, or why not: `redirect` (a target that is no address), `redirect-off-origin`,
 *  `redirects` (too many) or `status-<n>`. A fetch that throws throws here: the caller owns the deadline and names it. */
export async function fetchOnOrigin(url: string, doFetch: typeof globalThis.fetch, signal: AbortSignal):
  Promise<{ ok: true; headers: Headers; body: ReadableStream<Uint8Array> } | { ok: false; why: string }> {
  const { origin } = new URL(url);
  let at = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const r = await doFetch(at, { redirect: 'manual', signal });
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel();
      const loc = r.headers.get('location');
      let next: URL;
      try { next = new URL(loc ?? '', at); } catch { return { ok: false, why: 'redirect' }; }
      if (loc === null || next.origin !== origin) return { ok: false, why: 'redirect-off-origin' };
      at = next.href;
      continue;
    }
    if (r.status !== 200 || r.body === null) {
      await r.body?.cancel();
      return { ok: false, why: `status-${r.status}` };
    }
    return { ok: true, headers: r.headers, body: r.body };
  }
  return { ok: false, why: 'redirects' };
}
