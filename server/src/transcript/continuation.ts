// L3 adapter (C3 Session Conversation): the older-page continuation's codec (desktop polish wave 171).
//
// A SECURITY BOUNDARY. A continuation is a value the server hands a browser on the session socket and the browser sends
// back, unchanged, to ask for the page of chat records before it. The browser never names a path, an offset, a size or a
// file generation: everything a page reads is decided by the stream that serves the socket, and the continuation only
// carries where in THAT stream's file the next page ends, and the witness that the file is still the one it was issued
// for. It is integrity-protected, never secret: an HMAC-SHA256 under a key this process makes when the module loads, keeps
// only in memory, and never stores, logs or sends. A continuation from before a restart names another key id and is
// `expired`; one whose MAC does not verify, or that is not of this grammar, is `invalid`. Both are decided before any file
// I/O and before any field is trusted. (A forger can make any token read as `expired` by naming another key id; that
// costs it nothing and gains it nothing: an `expired` answer reads nothing.)
//
// WHAT IT BINDS, and how. Every field is under the MAC. The session id is carried in clear (the browser already holds it).
// The transcript path and the read identity token are carried only as keyed tags (`tag`), so the token never reaches a
// browser in any form it could compare across files, and the path's tag reveals nothing the backlog frame's `file` does
// not already say. The cursor (`line-start` or `skip-record`, and its byte offset) and the boundary witness's offset and
// length are carried in clear, under the MAC; the witness's sha256 is carried only as a keyed tag, as the path and the
// identity are, so nothing derived from the transcript's raw bytes without the key reaches the browser (review 3643).
//
// THE ENCODING is lowercase hex only, so no part of it can take a credential shape the stream's masker replaces (base64url
// of a JSON object begins `eyJ`, the JWT shape's prefix).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { WITNESS_MAX_BYTES } from './tail.js';

export interface PageCursor { readonly kind: 'line-start' | 'skip-record'; readonly before: number }
/** The boundary witness the backlog measured: `len` bytes at `at`, and their sha256 (server-side only). */
export interface PageWitness { readonly at: number; readonly len: number; readonly sha256: string }
/** The witness as a continuation carries it: the hash only as `ContinuationKey.tag('witness', sha256)`. */
export interface BoundWitness { readonly at: number; readonly len: number; readonly tag: string }
/** A page continuation's fields once its MAC verified. `pathTag`, `identTag` and the witness's `tag` are
 *  `ContinuationKey.tag` values. `generation` (Overlord wave 375) is the `conv` tag of an EARLIER conversation of the
 *  session, whose file the stream resolves itself; `null` is the file the stream serves now (every token before wave 375). */
export interface OpenedPage {
  readonly kind: 'page';
  readonly session: string;
  readonly pathTag: string;
  readonly identTag: string;
  readonly cursor: PageCursor;
  readonly witness: BoundWitness;
  readonly generation: string | null;
}
/** An entry continuation (Overlord wave 375): "the conversation before the one tagged `before`". It names no file and no
 *  offset; the stream reads the generation chain and decides which conversation that is. */
export interface OpenedEntry {
  readonly kind: 'entry';
  readonly session: string;
  /** The `conv` tag of the conversation whose start was reached. */
  readonly before: string;
}
export type OpenedContinuation = OpenedPage | OpenedEntry;
export type OpenAnswer = { ok: true; value: OpenedContinuation } | { ok: false; reason: 'invalid' | 'expired' };

/** The longest continuation the server issues or reads; anything longer is `invalid` before it is parsed. */
export const CONTINUATION_MAX_CHARS = 2048;
/** A session id's longest form in a continuation (a registry id is far shorter). */
const SESSION_MAX_CHARS = 256;
const VERSION = 'c1';
const SHAPE = /^c1\.([0-9a-f]{16})\.((?:[0-9a-f]{2})+)\.([0-9a-f]{64})$/;
const TAG = /^[0-9a-f]{32}$/;

/** Whether `token` has a continuation's length and grammar, the first two checks `open` makes, and nothing more (no key,
 *  MAC or field is read). The stream echoes only such a value back on its answer (desktop polish wave 175): an
 *  over-long or malformed string is never reflected. */
export function continuationShaped(token: unknown): token is string {
  return typeof token === 'string' && token.length <= CONTINUATION_MAX_CHARS && SHAPE.test(token);
}

/** What a tag is of: `conv` (Overlord wave 375) is a conversation's uuid, domain `ccrc-older-conv-v1`. */
export type TagKind = 'path' | 'ident' | 'witness' | 'conv';

const safeOffset = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export class ContinuationKey {
  readonly #key = randomBytes(32);
  /** Names this key in every continuation it issues, so one from another process reads as `expired`, not `invalid`. */
  readonly keyId = randomBytes(8).toString('hex');

  /** A keyed tag of a path, an identity token or a witness hash: 128 bits of HMAC, domain-separated by `kind`. */
  tag(kind: TagKind, value: string): string {
    return createHmac('sha256', this.#key).update(`ccrc-older-${kind}-v1\0${value}`).digest('hex').slice(0, 32);
  }

  /** Whether `tag` is this key's tag of `value`, compared in constant time; a malformed tag is no match. */
  matches(kind: TagKind, value: string, tag: string): boolean {
    return TAG.test(tag) && timingSafeEqual(Buffer.from(this.tag(kind, value), 'hex'), Buffer.from(tag, 'hex'));
  }

  #mac(body: string): Buffer {
    return createHmac('sha256', this.#key).update(`ccrc-older-page-v1\0${body}`).digest();
  }

  /** A continuation for these facts. `path`, `ident`, the witness hash and `generation` (the uuid of an earlier
   *  conversation, when the page is of one) are tagged here and never appear in it; with no generation the payload is the
   *  one wave 171 made, key for key. */
  issue(f: { session: string; path: string; ident: string; cursor: PageCursor; witness: PageWitness; generation?: string }): string {
    const witness = { at: f.witness.at, len: f.witness.len, tag: this.tag('witness', f.witness.sha256) };
    return this.#seal({
      kind: 'page', session: f.session, pathTag: this.tag('path', f.path), identTag: this.tag('ident', f.ident), cursor: f.cursor, witness,
      generation: f.generation === undefined ? null : this.tag('conv', f.generation),
    });
  }

  /** An entry: "the conversation before `before`" (a conversation uuid, tagged here), for this session. */
  issueEntry(f: { session: string; before: string }): string {
    return this.#seal({ kind: 'entry', session: f.session, before: this.tag('conv', f.before) });
  }

  /** The next continuation of an opened page: every bound field kept (the generation included), only the cursor moved. */
  reissue(c: OpenedPage, cursor: PageCursor): string {
    return this.#seal({ ...c, cursor });
  }

  #seal(c: OpenedContinuation): string {
    const payload = JSON.stringify(c.kind === 'entry' ? { s: c.session, e: c.before } : {
      s: c.session, p: c.pathTag, i: c.identTag,
      c: [c.cursor.kind === 'line-start' ? 'l' : 's', c.cursor.before],
      w: [c.witness.at, c.witness.len, c.witness.tag],
      ...(c.generation !== null ? { g: c.generation } : {}),
    });
    const body = `${VERSION}.${this.keyId}.${Buffer.from(payload, 'utf8').toString('hex')}`;
    return `${body}.${this.#mac(body).toString('hex')}`;
  }

  /** Verify a continuation a client sent. Failure contract: never throws; `expired` only for a well-formed token under
   *  another key id; every other failure, a MAC that does not verify included, is `invalid`. No field is read before the
   *  MAC verified. */
  open(token: unknown): OpenAnswer {
    const invalid = { ok: false, reason: 'invalid' } as const;
    if (!continuationShaped(token)) return invalid;
    const m = SHAPE.exec(token);
    if (m === null) return invalid;
    if (m[1] !== this.keyId) return { ok: false, reason: 'expired' };
    const body = token.slice(0, token.lastIndexOf('.'));
    if (!timingSafeEqual(Buffer.from(m[3]!, 'hex'), this.#mac(body))) return invalid;
    let o: unknown;
    try { o = JSON.parse(Buffer.from(m[2]!, 'hex').toString('utf8')); } catch { return invalid; }
    return readContinuationPayload(o);
  }
}

/** The fields of a MAC-verified payload, or `invalid`. Two shapes and no third: a page (`s p i c w`, plus `g` only for an
 *  earlier conversation's) and an entry (`s e`). A payload with `e` beside any page key, or with neither shape complete, is
 *  `invalid`; every field is checked before it is trusted. Pure. */
export function readContinuationPayload(o: unknown): OpenAnswer {
  const invalid = { ok: false, reason: 'invalid' } as const;
  const v = o as { s?: unknown; e?: unknown; p?: unknown; i?: unknown; c?: unknown; w?: unknown; g?: unknown } | null;
  if (v === null || typeof v !== 'object') return invalid;
  if (typeof v.s !== 'string' || v.s === '' || v.s.length > SESSION_MAX_CHARS) return invalid;
  if ('e' in v) {
    if ('p' in v || 'i' in v || 'c' in v || 'w' in v || 'g' in v) return invalid;
    if (typeof v.e !== 'string' || !TAG.test(v.e)) return invalid;
    return { ok: true, value: { kind: 'entry', session: v.s, before: v.e } };
  }
  if (typeof v.p !== 'string' || !TAG.test(v.p) || typeof v.i !== 'string' || !TAG.test(v.i)) return invalid;
  if (!Array.isArray(v.c) || v.c.length !== 2 || (v.c[0] !== 'l' && v.c[0] !== 's') || !safeOffset(v.c[1])) return invalid;
  if (!Array.isArray(v.w) || v.w.length !== 3 || !safeOffset(v.w[0]) || !safeOffset(v.w[1])) return invalid;
  const [at, len, tag] = v.w as [number, number, unknown];
  if (len < 1 || len > WITNESS_MAX_BYTES || typeof tag !== 'string' || !TAG.test(tag)) return invalid;
  const before = v.c[1] as number;
  if (before > at) return invalid;
  if ('g' in v && (typeof v.g !== 'string' || !TAG.test(v.g))) return invalid;
  return {
    ok: true,
    value: {
      kind: 'page', session: v.s, pathTag: v.p, identTag: v.i,
      cursor: { kind: v.c[0] === 'l' ? 'line-start' : 'skip-record', before },
      witness: { at, len, tag },
      generation: typeof v.g === 'string' ? v.g : null,
    },
  };
}

/** This process's one key: made when the module loads, so a restart makes a new one and every earlier continuation reads
 *  as `expired`. Held only here, in memory. */
export const PROCESS_CONTINUATION_KEY = new ContinuationKey();
