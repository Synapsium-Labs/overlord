// L3 adapter (C3 Session Conversation): a session's conversation chain, read for the older pages (Overlord wave 375).
//
// When an older page reaches the start of a transcript, the stream asks which conversation came before it. The answer is
// the generation lineage the continuity store keeps (`continuityStore.ts#generationLineageOf`): the proven conversations of
// the session's live generation, of the same identity, session id and registry row incarnation. This file reads it as ONE
// fact, `ChainFacts`, and decides nothing: `olderPageGate.ts#chainStep` and `earlierMember` do, from these facts.
//
// Five reads make the fact, and a failure of any is `unmeasured`, never `none` (no overloaded null): the designation (the
// identity's spelling), the identity's live generation, that generation's lineage, the registry row's incarnation now, and
// the conversations other row incarnations of the session recorded (`registryRowOfSession`, the review of wave 375's finding
// 1). All but the registry's are synchronous reads of the coordination store, so a throw (a closed database) is caught here.
import type { CoordStore } from '../coord/store.js';
import { registryIncarnationOf } from '../coord/attribution.js';
import { generationLineageOf, registryRowOfSession } from '../continuity/continuityStore.js';
import { designationFactFrom, identityOf } from '../roleOf.js';
import type { CcrcConfig } from '../config.js';
import type { FleetIO } from '../io.js';
import type { IncarnationRead } from '../coord/incarnationRebindPolicy.js';
import type { ChainFacts } from './olderPageGate.js';

/** The part of the coordination store the chain reads. */
export type ChainStore = Pick<CoordStore, 'db' | 'designationRead' | 'liveGenerationOfIdentity'>;

const unmeasured = (detail: string): ChainFacts => ({ kind: 'unmeasured', detail });

/** The session's conversation chain now. Never throws. `none`: the session's identity has no live generation, so there is
 *  nothing before its current conversation to page into. */
export async function readConversationChain(coord: ChainStore, io: FleetIO, cfg: CcrcConfig, session: string): Promise<ChainFacts> {
  let lineage: ReturnType<typeof generationLineageOf>;
  try {
    const designation = designationFactFrom(coord.designationRead());
    if (designation === 'unmeasured') return unmeasured('the designation could not be read');
    const live = coord.liveGenerationOfIdentity(identityOf(session, designation));
    if (!live.ok) return unmeasured(live.detail);
    if (live.row === null) return { kind: 'none' };
    lineage = generationLineageOf(coord.db, live.row.id);
  } catch (e) {
    return unmeasured(`the generation chain could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (lineage.sessionId === null || lineage.lineage.kind !== 'read') {
    return unmeasured(lineage.lineage.kind === 'unreadable' ? lineage.lineage.detail : 'the generation lineage names no session');
  }
  const registryIncarnation: IncarnationRead = await registryIncarnationOf(io, cfg, session)
    .catch((e: unknown): IncarnationRead => ({ kind: 'unmeasured', detail: String(e) }));
  // Every conversation another row recorded, by the registry's incarnation now (the rebind's own read, D-9495), so the
  // gate can keep the live conversation out too when another row recorded it (review of wave 375, finding 1). Only when
  // the registry measured the row: otherwise the gate refuses the chain anyway.
  let otherRows: readonly string[] = [];
  if (registryIncarnation.kind !== 'unmeasured') {
    let row: ReturnType<typeof registryRowOfSession>;
    try {
      row = registryRowOfSession(coord.db, lineage.sessionId, registryIncarnation);
    } catch (e) {
      return unmeasured(`the session's recorded conversations could not be read: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (row.kind === 'unmeasured') return unmeasured(row.detail);
    otherRows = row.otherRows;
  }
  const l = lineage.lineage;
  return { kind: 'read', session: lineage.sessionId, incarnation: l.incarnation, registryIncarnation, conversation: l.conversation,
    ownRead: l.ownRead, earlier: l.earlier, otherRows };
}
