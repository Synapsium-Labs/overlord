// L3 adapter, context C12 (Kit): what the server fetches from the pinned release's own origin (Kit wave 23 PR B, slice 1; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.4 and 3.5). One rule for both files: a redirect is
// followed only within the address's origin, by hand, so another origin is never asked. The binary's body is `twgBinary.ts`'s to
// stream and check; the update policy is small, and is read here.

/** Redirects followed, each on the address's own origin. */
const MAX_REDIRECTS = 3;
/** The most the policy file may hold. CHOSEN, not measured: it is a small JSON file, and its real size was not read. */
export const TWG_POLICY_MAX_BYTES = 1024 * 1024;
/** The whole policy read's deadline. CHOSEN, not measured. */
export const TWG_POLICY_DEADLINE_MS = 30_000;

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

/** Reads the release's update policy file as JSON, or answers why it could not: `fetchOnOrigin`'s words, `too-large`, `not-json`,
 *  `deadline` or `network-<code>`. Never throws. What the file means is `twgOutcome.ts#twgPolicyOf`'s. */
export async function readTwgPolicyFile(url: string, deps: { fetch?: typeof globalThis.fetch; maxBytes?: number; deadlineMs?: number } = {}):
  Promise<{ ok: true; manifest: unknown } | { ok: false; why: string }> {
  const maxBytes = deps.maxBytes ?? TWG_POLICY_MAX_BYTES;
  const signal = AbortSignal.timeout(deps.deadlineMs ?? TWG_POLICY_DEADLINE_MS);
  try {
    const got = await fetchOnOrigin(url, deps.fetch ?? globalThis.fetch, signal);
    if (!got.ok) return got;
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of got.body as unknown as AsyncIterable<Uint8Array>) {
      total += chunk.byteLength;
      if (total > maxBytes) return { ok: false, why: 'too-large' };
      chunks.push(chunk);
    }
    try { return { ok: true, manifest: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown }; } catch { return { ok: false, why: 'not-json' }; }
  } catch (e) {
    return { ok: false, why: signal.aborted ? 'deadline' : `network-${errWord(e)}` };
  }
}
