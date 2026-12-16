// The Keryx port's HTTP adapter (programme console C7, plan `docs/superpowers/plans/2026-12-16-programme-console-c7.md`,
// D-9817). Ring L3 adapter, context C5: one read-only GET of one ticket, under a deadline and a size bound, and a defensive
// shape of its body into `KeryxTicketWire`. It sends no credential and writes nothing.
//
// Keryx's API is not known yet: the path below, and the fields read from its answer, are this wave's assumption, spelled once
// here. Every answer that is not that shape is `unreachable` with its reason, so the drawer shows the link out instead, which
// is the design's answer until Keryx's API is reachable from the server. The deadline's timer is a local of the one call.
// It answers the shape of the port its consumer declares (`productsRoutes.ts#KeryxTicketPort`) without importing it, so no
// import points outward; the composition root binds the two.
import type { KeryxTicketWire } from '../../../shared/products.js';

type KeryxHttpRead = { readonly kind: 'ticket'; readonly ticket: KeryxTicketWire } | { readonly kind: 'unreachable'; readonly why: string };

/** The ticket read's path under the project's base address; the key is appended (D-9817: assumed). */
export const KERYX_TICKET_API_PATH = '/api/tickets/';
/** How long one read may take, and how large its body may be. */
const KERYX_READ_TIMEOUT_MS = 5_000;
const KERYX_READ_MAX_BYTES = 1_048_576;
const KERYX_MAX_COMMENTS = 200;

export interface KeryxHttpDeps {
  readonly fetch: typeof fetch;
  readonly timeoutMs?: number;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** The ticket in a body, or null when the body is not one: an object with a string `title`. Everything else is optional and
 *  read as empty; a comment with no string `body` is left out. */
export function keryxTicketOf(body: unknown, key: string): KeryxTicketWire | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const title = str(b['title']);
  if (title === null) return null;
  const url = str(b['url']);
  const comments = Array.isArray(b['comments']) ? b['comments'] : [];
  return {
    key: str(b['key']) ?? key, title, description: str(b['description']) ?? '', status: str(b['status']) ?? '',
    url: url !== null && /^https:\/\//i.test(url) ? url : null,
    comments: comments.slice(0, KERYX_MAX_COMMENTS).flatMap((c) => {
      if (typeof c !== 'object' || c === null) return [];
      const r = c as Record<string, unknown>;
      const text = str(r['body']);
      return text === null ? [] : [{ author: str(r['author']) ?? '', body: text, at: str(r['at']) }];
    }),
  };
}

/** The body as text, or null when it passes the size bound. */
async function boundedText(res: Response): Promise<string | null> {
  if (res.body === null) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > KERYX_READ_MAX_BYTES) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function keryxHttpReader(deps: KeryxHttpDeps): { read(base: string, key: string): Promise<KeryxHttpRead> } {
  return {
    async read(base: string, key: string): Promise<KeryxHttpRead> {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), deps.timeoutMs ?? KERYX_READ_TIMEOUT_MS);
      try {
        const res = await deps.fetch(`${base}${KERYX_TICKET_API_PATH}${encodeURIComponent(key)}`, {
          method: 'GET', headers: { accept: 'application/json' }, redirect: 'error', signal: ctl.signal,
        });
        if (!res.ok) {
          await res.body?.cancel().catch(() => undefined);
          return { kind: 'unreachable', why: `Keryx answered ${res.status}.` };
        }
        const text = await boundedText(res);
        if (text === null) return { kind: 'unreachable', why: 'Keryx answered more than this server reads.' };
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { return { kind: 'unreachable', why: 'Keryx answered something that is not a ticket.' }; }
        const ticket = keryxTicketOf(parsed, key);
        return ticket === null ? { kind: 'unreachable', why: 'Keryx answered something that is not a ticket.' } : { kind: 'ticket', ticket };
      } catch {
        return { kind: 'unreachable', why: ctl.signal.aborted ? 'Keryx did not answer in time.' : 'Keryx could not be reached from the server.' };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
