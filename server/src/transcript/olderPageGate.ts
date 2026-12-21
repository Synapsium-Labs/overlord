// L1 policy (C3 Session Conversation): the session stream's older-page decisions (desktop polish wave 171). No I/O: the
// stream (`sessionws.ts#olderPage`, L4) acts on what these answer, and the page itself reads through the FleetIO port
// (`olderPage.ts`, L3). The continuation's MAC and tags are computations under the process key (`continuation.ts`), not I/O.
import type { ChatEvent } from '../../../shared/api.js';
import type { OlderPageAnswer, OlderPageEnd } from '../../../shared/olderPage.js';
import type { ReadFailure } from '../../../shared/agent-protocol.js';
import type { ContinuationKey, OpenedEntry, OpenedPage } from './continuation.js';
import type { IncarnationRead } from '../coord/incarnationRebindPolicy.js';
import type { OlderPageBinding, OlderPageRead } from './olderPage.js';
import type { TranscriptResolution } from './resolve.js';
import type { BacklogRead } from './tail.js';

/** What a stream serves, for an older page's checks. `ok`: the file the stream serves now, and the identity token its
 *  backlog's reads carried (`null` when no backlog measured one: a resumed stream, or a read that carried none; every
 *  page read then carries the check). Any other word: the stream's last backlog could not measure the file. */
export type Serving = { state: 'ok'; file: string; ident: string | null } | { state: ReadFailure | 'unmeasured' };

/** An answer to `older-page` that carries no event: a refusal, or `busy`. */
export function olderAnswer(end: OlderPageEnd, events: ChatEvent[] = [], gap = false): OlderPageAnswer {
  return { type: 'older-page', events, gap, end };
}

/** What a stream serves after this backlog read. A measured file is `ok`, with the identity token its reads carried, if
 *  one; a proven absence is `absent`; an unreadable file `unreadable`; a stat that measured nothing `unmeasured`. */
export function servingOf(file: string, read: BacklogRead): Serving {
  if (read.measured && !read.missing) return { state: 'ok', file, ident: read.older?.ident ?? null };
  if (read.measured) return { state: 'absent' };
  return { state: read.missing ? 'unmeasured' : 'unreadable' };
}

/** The backlog's continuation: issued only when the read measured every fact a page binds to (`BacklogRead.older`). Its
 *  first page ends at the anchor, the oldest record the backlog covers. */
export function olderOf(key: ContinuationKey, session: string, file: string, read: BacklogRead, generation?: string): string | undefined {
  const b = read.older;
  if (b === undefined) return undefined;
  return key.issue({
    session, path: file, ident: b.ident,
    cursor: { kind: 'line-start', before: b.anchor },
    witness: { at: b.anchor, len: b.witness.len, sha256: b.witness.sha256 },
    ...(generation !== undefined ? { generation } : {}),
  });
}

/** What the gate answers. `go: true`: a page of the file THIS stream serves now. `go: 'earlier'`: a page of an earlier
 *  conversation (Overlord wave 375): the stream resolves that conversation's file from the chain, so no serving check
 *  applies. `go: 'entry'`: the conversation before the one reached, decided from the chain. */
export type OlderPageGate =
  | { go: false; answer: OlderPageAnswer }
  | { go: true; file: string; c: OpenedPage }
  | { go: 'earlier'; c: OpenedPage }
  | { go: 'entry'; c: OpenedEntry };

/** Every check that needs no I/O, in order: one page in flight (`busy`), the continuation's grammar, key and MAC
 *  (`invalid`, `expired`), its session (`invalid`), then by shape: an entry and a page of an earlier conversation go on to
 *  the stream's chain reads; a page of the current file checks what this stream serves now (its own word, `unmeasured`
 *  before any), the file's tag and, when the backlog measured one, the identity's tag (`changed`). `go: true` names the
 *  file THIS stream serves, never anything the continuation names. */
export function gateOlderPage(
  key: ContinuationKey, token: string, session: string, serving: Serving | null, inFlight: boolean,
): OlderPageGate {
  const no = (end: OlderPageEnd): OlderPageGate => ({ go: false, answer: olderAnswer(end) });
  if (inFlight) return no('busy');
  const opened = key.open(token);
  if (!opened.ok) return no(opened.reason);
  const c = opened.value;
  if (c.session !== session) return no('invalid');
  if (c.kind === 'entry') return { go: 'entry', c };
  if (c.generation !== null) return { go: 'earlier', c };
  if (serving === null) return no('unmeasured');
  if (serving.state !== 'ok') return no(serving.state);
  if (!key.matches('path', serving.file, c.pathTag)) return no('changed');
  if (serving.ident !== null && !key.matches('ident', serving.ident, c.identTag)) return no('changed');
  return { go: true, file: serving.file, c };
}

/** What every read of the page is checked against: the continuation's identity and witness tags, each compared in constant
 *  time under the key, and the stream's masker. */
export function pageBinding(key: ContinuationKey, c: OpenedPage, mask: <T>(v: T) => T): OlderPageBinding {
  return {
    identOk: (ident) => key.matches('ident', ident, c.identTag), witness: { at: c.witness.at, len: c.witness.len },
    witnessOk: (sha256) => key.matches('witness', sha256, c.witness.tag), mask,
  };
}

/** An earlier conversation's read failure on the wire (Overlord wave 375): a transcript proven gone is `earlier-absent`,
 *  one that could not be read or measured `earlier-unmeasured` (asking again may help), and `changed` stays `changed`. */
export function earlierEnd(reason: 'changed' | ReadFailure | 'unmeasured'): OlderPageEnd {
  if (reason === 'changed') return 'changed';
  return reason === 'absent' ? 'earlier-absent' : 'earlier-unmeasured';
}

/** The frame a finished page answers: a refusal's word (an earlier conversation's through `earlierEnd`), `start`, or `more`
 *  with the next continuation (every bound field kept, the generation included, only the cursor moved). A page that reached
 *  the start of its file answers `start` unless `entryBefore` (the uuid of the conversation the page belongs to) is given:
 *  then it answers `more` with an entry that asks for the conversation before it. */
export function pageAnswer(key: ContinuationKey, c: OpenedPage, page: OlderPageRead, entryBefore?: string): OlderPageAnswer {
  if (!page.ok) return olderAnswer(c.generation === null ? page.reason : earlierEnd(page.reason));
  if (page.next.kind === 'start') {
    if (entryBefore === undefined) return olderAnswer('start', page.events, page.gap);
    return { ...olderAnswer('more', page.events, page.gap), continuation: key.issueEntry({ session: c.session, before: entryBefore }) };
  }
  return { ...olderAnswer('more', page.events, page.gap), continuation: key.reissue(c, page.next.cursor) };
}

/** The conversation a stream serves now: the file's own uuid when the ladder found one (a `continued-in` follow
 *  included), else the registry's. The entry a page of it ends in names this one. */
export function currentConversationOf(tailed: TranscriptResolution | null, registryUuid: string | null): string | null {
  return tailed !== null && tailed.kind === 'found' ? tailed.uuid : registryUuid;
}

/** What a page of the current file that reaches its start names as the conversation to go back from (`pageAnswer`'s
 *  `entryBefore`): the current conversation, only when the stream can read chains (a coordination store is wired); with
 *  none it answers `start`, as before wave 375. */
export function entryBeforeOf(chainsReadable: boolean, current: string | null): string | undefined {
  return chainsReadable && current !== null ? current : undefined;
}

/** An earlier conversation's newest page, from a backlog read of its file: a failed read's word, or none. */
export function earlierBacklogEnd(read: BacklogRead): OlderPageEnd | null {
  // `missing` with `measured` is a proven absence; unmeasured and unreadable are both "asking again may help".
  if (!read.measured) return 'earlier-unmeasured';
  return read.missing ? 'earlier-absent' : null;
}

/** The answer to an entry once the earlier conversation `uuid`'s newest window is read from `file`: that window's events,
 *  `renewed` (the boundary sits at their newer edge) with the `conversation` it is (the client spends a held boundary row
 *  only on the conversation that row names: review round 2 of wave 375, F1), and the continuation for what is older in it,
 *  bound to that file and conversation. A file measured EMPTY (`empty`, its size read as 0) has nothing in it: the continuation is an entry for the
 *  conversation before it. Any other window with nothing bound (no identity token, no whole record, or one record with no
 *  newline yet, which frames exactly as an empty file does: review of wave 375, F11) is unmeasured, never a silent jump:
 *  the backlog read answers only the newest records even of a window that began at the file's first byte, so the records
 *  before them would be skipped. That is where this departs from the plan's §2.5, which offered an entry there (D-9662).
 *  A file the whole of which the window covered is bound at offset 0, and its first page answers its start. A failed read
 *  is its own word. */
export function earlierNewestAnswer(
  key: ContinuationKey, session: string, uuid: string, file: string, read: BacklogRead, empty: boolean,
): OlderPageAnswer {
  const failed = earlierBacklogEnd(read);
  if (failed !== null) return olderAnswer(failed);
  const page = olderOf(key, session, file, read, uuid);
  if (page !== undefined) return { ...olderAnswer('more', read.events), continuation: page, renewed: true, conversation: uuid };
  if (!empty) return olderAnswer('earlier-unmeasured');
  return { ...olderAnswer('more', []), continuation: key.issueEntry({ session, before: uuid }), renewed: true, conversation: uuid };
}

/** Whether a backlog read of an earlier file may be an empty file, which only the file's measured size can tell apart from
 *  one record with no newline yet (both frame no record at offset 0). */
export const mayBeEmpty = (read: BacklogRead): boolean =>
  read.measured && !read.missing && read.offset === 0 && read.events.length === 0 && read.older === undefined;

/** What the ladder answered for an earlier conversation's uuid: its file, or why it cannot be read. A fallback that searched
 *  everywhere and found nothing is a proven absence; an incomplete one is unmeasured. What keeps the file the conversation's
 *  own is the ladder itself: every rung looks only at `<uuid>.jsonl` (`resolve.ts#resolveHead`), which a stream case pins
 *  rung by rung (review round 2 of wave 375, F6: the arm that re-checked a found answer's uuid here could never fire). */
export function earlierFileOf(
  r: { readonly kind: 'found'; readonly path: string } | { readonly kind: 'fallback'; readonly complete: boolean },
): { file: string } | { end: OlderPageEnd } {
  if (r.kind === 'found') return { file: r.path };
  return { end: r.complete ? 'earlier-absent' : 'earlier-unmeasured' };
}

/** A session's conversation chain as `conversationChain.ts` read it: no live generation (`none`), a read that failed
 *  (`unmeasured`), or the live generation's lineage (`generationLineageOf`): its session, its recorded row incarnation
 *  (`null`: it recorded none), the registry row's incarnation now, its conversation, whether that conversation read its own
 *  card (`ownRead`: proven), the proven conversations before it (`earlier`; another row's are never in it), and every
 *  conversation a generation of this session under another row incarnation than the registry's now ever recorded
 *  (`otherRows`, `continuityStore.ts#registryRowOfSession`: the live conversation is NOT filtered out of it, as the
 *  lineage's own list filters it). */
export type ChainFacts =
  | { readonly kind: 'none' }
  | { readonly kind: 'unmeasured'; readonly detail: string }
  | { readonly kind: 'read'; readonly session: string; readonly incarnation: string | null; readonly registryIncarnation: IncarnationRead;
      readonly conversation: string; readonly ownRead: boolean; readonly earlier: readonly string[]; readonly otherRows: readonly string[] };

/** The chain's usable part: the proven conversations oldest first, with the live one last and whether it may be read as an
 *  earlier conversation (`liveProven`). `null` when the lineage is not this stream's session's, or not this registry row's
 *  incarnation now (a recreated workspace under a reused id), or either incarnation is unmeasured. OTHER-ROW WINS for the
 *  live conversation too (the rebind's security ruling, D-9495): a start report is stored as sent, so a start planted under
 *  this row naming a conversation another row recorded, and a card read by it, never make that conversation this row's
 *  (review of wave 375, finding 1). */
function usableChain(chain: Extract<ChainFacts, { kind: 'read' }>, streamSession: string): { earlier: readonly string[]; live: string; liveProven: boolean } | null {
  if (chain.session !== streamSession || chain.incarnation === null) return null;
  const now = chain.registryIncarnation;
  if (now.kind !== 'measured' || now.incarnation !== chain.incarnation) return null;
  const other = new Set(chain.otherRows);
  return { earlier: chain.earlier.filter((u) => !other.has(u)), live: chain.conversation, liveProven: chain.ownRead && !other.has(chain.conversation) };
}

export type ChainStep = { kind: 'none' } | { kind: 'previous'; uuid: string } | { kind: 'unmeasured' };

/** The conversation before the one an entry names. `reachedMatches` asks whether a conversation uuid is the one the entry's
 *  tag names (the key's compare; this stays pure). The chain is `[...earlier, conversation]`. A reached conversation found
 *  at i > 0 has full[i-1] before it, at 0 none. One not in the chain, but the stream's own `current` (the lane has not minted
 *  it yet), has the live conversation before it, when that one read its own card and is not `current`. Anything else, and
 *  any chain that is not this session's row's, is unmeasured. */
export function chainStep(
  chain: ChainFacts, streamSession: string, reachedMatches: (uuid: string) => boolean, current: string | null,
): ChainStep {
  if (chain.kind === 'none') return { kind: 'none' };
  if (chain.kind === 'unmeasured') return { kind: 'unmeasured' };
  const usable = usableChain(chain, streamSession);
  if (usable === null) return { kind: 'unmeasured' };
  const full = [...usable.earlier, usable.live];
  const at = full.findIndex(reachedMatches);
  if (at > 0) return { kind: 'previous', uuid: full[at - 1]! };
  if (at === 0) return { kind: 'none' };
  if (current !== null && reachedMatches(current)) {
    return usable.liveProven && usable.live !== current ? { kind: 'previous', uuid: usable.live } : { kind: 'unmeasured' };
  }
  return { kind: 'unmeasured' };
}

export type EarlierMember = { kind: 'member'; uuid: string } | { kind: 'unmeasured' };

/** The conversation a page of an earlier conversation names, only when it is one of the chain's proven earlier ones, or the
 *  proven live one while it is not the stream's `current`. A tag naming anything else (another row's conversation, an
 *  unknown one) is unmeasured. Pure. */
export function earlierMember(
  chain: ChainFacts, streamSession: string, tagMatches: (uuid: string) => boolean, current: string | null,
): EarlierMember {
  if (chain.kind !== 'read') return { kind: 'unmeasured' };
  const usable = usableChain(chain, streamSession);
  if (usable === null) return { kind: 'unmeasured' };
  const members = usable.liveProven && usable.live !== current ? [...usable.earlier, usable.live] : usable.earlier;
  const hit = members.find(tagMatches);
  return hit === undefined ? { kind: 'unmeasured' } : { kind: 'member', uuid: hit };
}
