// L3 adapter, context C12 (Kit): the install lane's delivery of one confirmed package, `ccrc testbox-admin kit-pull` on the fleet box,
// reached through the `TestboxAdminOps` port the server already has (Kit W25, plan Decision 7). The sub is not on the operator's
// admin route, so this is the one caller. It keeps every distinction the port gives: the answer is the delivery vocabulary's word
// (`shared/kitInstall.ts`), and an outcome that may have run (a timeout, a lost link, an output past its cap) is `pull-failed` with
// the fact in `detail`, never `ok` and never a word that says nothing ran. A second Confirm re-pulls: a version already placed
// answers `kept`.
import { isKitDeliveryRefusal, type KitCheck, type KitDeliveryRefusal } from '../../../shared/kitInstall.js';
import type { Decision, TestboxAdminOps, TestboxAdminOutcome } from '../testboxAdmin.js';

/** The reading of what the verb printed: `testboxAdmin.ts#decisionOf`, the ONE reader, handed in by the lane (L4) because an
 *  adapter (L3) imports no delivery code. */
export type KitPullReader = (ran: TestboxAdminOutcome) => Decision;

export interface KitPlaced { readonly name: string; readonly version: string; readonly outcome: 'staged' | 'kept' }
export type KitPullAnswer =
  | { ok: true; placed: readonly KitPlaced[] }
  | { ok: false; refusal: KitDeliveryRefusal; detail: string | null };

const fail = (refusal: KitDeliveryRefusal, detail: string | null = null): KitPullAnswer => ({ ok: false, refusal, detail });

/** The placed list the box printed, read to its grammar; null for any other shape. */
function placedOf(v: unknown): KitPlaced[] | null {
  if (!Array.isArray(v) || v.length > 64) return null;
  const out: KitPlaced[] = [];
  for (const r of v as unknown[]) {
    if (typeof r !== 'object' || r === null) return null;
    const o = r as Record<string, unknown>;
    if (typeof o['name'] !== 'string' || typeof o['version'] !== 'string' || (o['outcome'] !== 'staged' && o['outcome'] !== 'kept')) return null;
    out.push({ name: o['name'], version: o['version'], outcome: o['outcome'] });
  }
  return out;
}

/** Runs the delivery of `installId`'s tar (`check.tarSha256`, `check.listingSha256`, `check.commit`). The answer names exactly the
 *  packages the check listed, each at the commit's first twelve hex, or it is refused: a box that placed other names or other
 *  versions than were checked is not a delivery this side records. */
export async function kitPull(ops: Pick<TestboxAdminOps, 'run'>, read: KitPullReader, installId: string, check: KitCheck): Promise<KitPullAnswer> {
  const ran = await ops.run('kit-pull', { install: installId, sha256: check.tarSha256, listingSha256: check.listingSha256, commit: check.commit });
  switch (ran.kind) {
    case 'refused': return fail('pull-failed', 'the request was refused before it was sent');
    case 'unsupported': return fail('box-unsupported');
    case 'not-started': return fail('box-unreachable');
    case 'timeout': case 'too-large': case 'lost':
      return fail('pull-failed', `the outcome is unknown (${ran.kind}); confirm again to re-run it`);
    case 'exited': break;
  }
  const d = read(ran);
  if (d.kind === 'refuse') {
    return isKitDeliveryRefusal(d.code) ? fail(d.code) : fail('pull-failed', `the fleet box answered ${d.code}`);
  }
  const placed = placedOf(d.json['placed']);
  const version = check.commit.slice(0, 12);
  const want = check.packages.map((p) => p.name).sort();
  const got = placed === null ? null : placed.map((p) => p.name).sort();
  if (placed === null || got === null || got.length !== want.length || got.some((n, i) => n !== want[i]) || placed.some((p) => p.version !== version)) {
    return fail('pull-failed', 'the fleet box placed other packages than were checked');
  }
  return { ok: true, placed };
}
