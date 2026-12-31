// Context C12 Kit, L1 (Kit wave 23, slice 4; spec docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.4): whether a staging
// frame is the server's own. Every session on the fleet host holds the box's token, so the token says nothing about who asks: the operator's
// console does, through the server's signature over a value this box gave on this very connection.
//
// THE ORDER. The box's copy of the server's key comes first, because the operator repairs that one: no key, or a frame that names another
// key, is said so on every act. Then everything else about the frame, in one word, since both ends of it are this product's: its signature
// over its exact text, the value it names and the value's end by this box's clock. Nothing in the text is used before the signature holds,
// but the name of its key, which chooses between two refusals and opens nothing.
import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import { readTwgStagingSigned, TWG_STAGING_DOMAIN, type TwgStagingFrame } from '../../../shared/twgStaging.js';
import type { SmallRead } from './boxFiles.js';

/** The value a connection was given, until its one frame. */
export interface GivenValue { readonly value: string; readonly expiresAt: number }

export type SignedAct = NonNullable<ReturnType<typeof readTwgStagingSigned>>;
export type FrameRead =
  | { readonly ok: true; readonly signed: SignedAct }
  | { readonly ok: false; readonly refusal: 'twg-box-key-missing' | 'twg-box-key-mismatch' | 'twg-frame-refused' };

/** The key file's one line to the key and its name (the SHA-256 of its SPKI), or null for anything but one ed25519 public key. */
export function serverKeyOf(text: string): { readonly key: KeyObject; readonly name: string } | null {
  const line = text.replace(/\n$/, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(line)) return null;
  const der = Buffer.from(line, 'base64');
  try {
    const key = createPublicKey({ key: der, format: 'der', type: 'spki' });
    return key.asymmetricKeyType === 'ed25519' ? { key, name: createHash('sha256').update(der).digest('hex') } : null;
  } catch { return null; }
}

/** The key a text names, before anything of it is trusted. */
function keyNamed(text: string): unknown {
  try { return (JSON.parse(text) as { key?: unknown } | null)?.key; } catch { return undefined; }
}

/** `given` is the value of the frame's own connection, which the caller has already taken from it: it works once, whatever this answers. */
export function readServerFrame(f: TwgStagingFrame, keyFile: SmallRead, given: GivenValue | null, now: number): FrameRead {
  const no = (refusal: Extract<FrameRead, { ok: false }>['refusal']): FrameRead => ({ ok: false, refusal });
  // A file that is there and is no key cannot check a signature either, and the same act of the operator's puts it right.
  const server = keyFile.t === 'text' ? serverKeyOf(keyFile.text) : null;
  if (server === null) return no('twg-box-key-missing');
  const named = keyNamed(f.signed);
  if (typeof named === 'string' && named !== server.name) return no('twg-box-key-mismatch');
  if (!verify(null, Buffer.from(`${TWG_STAGING_DOMAIN}\n${f.signed}`, 'utf8'), server.key, Buffer.from(f.signature, 'base64'))) return no('twg-frame-refused');
  const signed = readTwgStagingSigned(f.signed);
  if (signed === null || given === null || signed.value !== given.value || signed.expiresAt !== given.expiresAt || now > given.expiresAt) return no('twg-frame-refused');
  return { ok: true, signed };
}
