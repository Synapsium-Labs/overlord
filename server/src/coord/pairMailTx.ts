// THE PAIR NOTICE'S WRITE (Overlord W2 overlaps B, plan w2-overlaps.md Task 5; review 5849 F2). Ring L4, context Coordination,
// in the idiom of `turnReportTx.ts` and `admissionWakeTx.ts`: ONE `tx` holds a new episode's mail and the stamp of its row, so a
// throw withdraws both. The stamp writer (`programmePairsStore.ts#markPairMailedInTx`) throws for a row that no longer stands or
// was already mailed, so that mail is never queued. Nothing is decided here. `overlapsLane.ts#sendPairMails` gathers the facts,
// asks `overlaps.ts#pairMailVerdict`, and calls this once per episode, so the lane itself never names the database handle.
import { OVERLORD_IDENTITY } from '../roleOf.js';
import { pairNoticeBody, pairNoticeSubject, type StandingPairRow } from './overlaps.js';
import type { WatcherCoordPort } from './ports.js';
import { SERVER_MAIL_SENDER } from './rundefs.js';
import { insertSystemMailTx } from './rundefsTx.js';
import { tx } from './tx.js';

/** The store members this write reaches, declared by this consumer. */
export type PairMailCoord = Pick<WatcherCoordPort, 'db' | 'insertMail' | 'queueDelivery' | 'setDeliveryEnvelope' | 'markPairMailedInTx'>;

/**
 * Queues `row`'s notice from the `server` sender to the Overlord role, delivered to `to` (the bound session the verdict named),
 * and stamps the row mailed at `at`, in one transaction. The mail is run-less and `insertSystemMailTx` opens no transaction of its
 * own. Throws, having written nothing, when either write throws.
 */
export function mailPairEpisode(coord: PairMailCoord, row: StandingPairRow, to: string, at: number): void {
  tx(coord.db, () => {
    insertSystemMailTx(coord, null, { fromId: SERVER_MAIL_SENDER, toId: OVERLORD_IDENTITY, deliverTo: to, runId: null,
      kind: 'finding', subject: pairNoticeSubject(row), body: pairNoticeBody(row) });
    coord.markPairMailedInTx(row.id, at);
  });
}
