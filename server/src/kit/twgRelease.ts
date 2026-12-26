// L3 adapter, context C12 (Kit): what the server fetches from the pinned release's own origin (Kit wave 23 PR B, slice 1; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, sections 3.4 and 3.5). One rule for both files, and for the test box's
// own reads: `shared/originFetch.ts`, re-exported for this server's callers. The binary's body is `twgBinary.ts`'s to stream and check;
// the update policy is small, and is read here.
import { errWord, fetchOnOrigin } from '../../../shared/originFetch.js';

export { errWord, fetchOnOrigin };

/** The most the policy file may hold. CHOSEN, not measured: it is a small JSON file, and its real size was not read. */
export const TWG_POLICY_MAX_BYTES = 1024 * 1024;
/** The whole policy read's deadline. CHOSEN, not measured. */
export const TWG_POLICY_DEADLINE_MS = 30_000;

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
