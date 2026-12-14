// L3 adapter (C3 Session Conversation): the older pages of a session's EARLIER conversations (Overlord wave 375).
//
// A stream's older pages go on past the first line of its current transcript into the conversation before it, chosen here
// from the session's conversation chain (`conversationChain.ts`), never from anything the client sent. This file makes the
// reads, each through the FleetIO port: the chain, the earlier conversation's own file (the stream's resolve ladder with no
// `continued-in` follow), and the page or the newest window of it. Every decision is `olderPageGate.ts`'s (L1): membership
// (`earlierMember`), the step to the conversation before (`chainStep`), what an unresolved file means (`earlierFileOf`), and
// each answer. Every request re-reads the chain and re-proves the member, so a continuation names a conversation only as a
// keyed tag the chain must match. The stream (`sessionws.ts`, L4) wires these in, drops a late answer, and masks every frame
// it sends.
import type { OlderPageAnswer, OlderPageEnd } from '../../../shared/olderPage.js';
import type { CcrcConfig } from '../config.js';
import type { FleetIO } from '../io.js';
import type { ContinuationKey, OpenedEntry, OpenedPage } from './continuation.js';
import { readConversationChain, type ChainStore } from './conversationChain.js';
import { readOlderPage } from './olderPage.js';
import {
  chainStep, earlierFileOf, earlierMember, earlierNewestAnswer, mayBeEmpty, olderAnswer, pageAnswer, pageBinding, type ChainFacts,
} from './olderPageGate.js';
import { resolveHead, type ResolveOpts } from './resolve.js';
import { readBacklog } from './tail.js';

/** What a stream lends an earlier page: its session, its key, its masker, the conversation it serves now (`current`), and
 *  what its own resolve gave the ladder besides the uuid (`resolveBase`, `null` before its first measured resolve). A
 *  stream with no coordination store (`coord` undefined) has no chain. */
export type EarlierDeps = {
  readonly io: FleetIO; readonly cfg: CcrcConfig; readonly coord: ChainStore | undefined; readonly key: ContinuationKey;
  readonly mask: <T>(v: T) => T; readonly session: string; readonly current: string | null;
  readonly resolveBase: Omit<ResolveOpts, 'uuid'> | null; readonly backlogN: number;
};

/** The session's conversation chain. With no coordination store the stream offers no entry (its page that reaches the
 *  start answers `start`), so this answer is only for a continuation it did not issue. Never rejects. */
function readChain(d: EarlierDeps): Promise<ChainFacts> {
  if (d.coord === undefined) return Promise.resolve({ kind: 'unmeasured', detail: 'no coordination store' });
  return readConversationChain(d.coord, d.io, d.cfg, d.session);
}

/** The file of an earlier conversation's own transcript, resolved as the stream resolves its own, with no `continued-in`
 *  follow; or the end word for why it cannot be. */
async function earlierHead(d: EarlierDeps, uuid: string): Promise<{ file: string } | { end: OlderPageEnd }> {
  if (d.resolveBase === null) return { end: 'earlier-unmeasured' };
  return earlierFileOf(await resolveHead(d.io, { ...d.resolveBase, uuid }), uuid);
}

/** One page of an earlier conversation: its membership in the chain, its file, then the page, each re-proved here. */
export async function earlierPage(d: EarlierDeps, c: OpenedPage): Promise<OlderPageAnswer> {
  const member = earlierMember(await readChain(d), d.session, (u) => d.key.matches('conv', u, c.generation ?? ''), d.current);
  if (member.kind !== 'member') return olderAnswer('earlier-unmeasured');
  const head = await earlierHead(d, member.uuid);
  if ('end' in head) return olderAnswer(head.end);
  if (!d.key.matches('path', head.file, c.pathTag)) return olderAnswer('changed');
  const page = await readOlderPage(d.io, head.file, c.cursor, pageBinding(d.key, c, d.mask));
  return pageAnswer(d.key, c, page, member.uuid);
}

/** An entry: the conversation before the one it names, and that conversation's newest page. */
export async function entryPage(d: EarlierDeps, c: OpenedEntry): Promise<OlderPageAnswer> {
  const step = chainStep(await readChain(d), d.session, (u) => d.key.matches('conv', u, c.before), d.current);
  if (step.kind === 'none') return olderAnswer('start');
  if (step.kind === 'unmeasured') return olderAnswer('earlier-unmeasured');
  const head = await earlierHead(d, step.uuid);
  if ('end' in head) return olderAnswer(head.end);
  const read = await readBacklog(d.io, head.file, d.backlogN);
  // A window that framed no record at offset 0 is an empty file only when its size measures 0 (F11 of the wave's review).
  const size = mayBeEmpty(read) ? await d.io.statMeasured(head.file) : null;
  return earlierNewestAnswer(d.key, d.session, step.uuid, head.file, read, size !== null && size.ok && size.size === 0);
}
