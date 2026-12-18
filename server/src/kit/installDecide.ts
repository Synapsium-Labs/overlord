// L1 policy, context C12 (Kit): `installActOf`, what the operator's Confirm or Decline of one install may do (Kit W25, plan
// Decisions 6 and 12). Pure: the install as the console read it, the act, the body, the clock and the facts arrive as arguments.
// The doors read, ask this, and act on the verdict; they decide nothing.
import { KIT_INSTALL_TTL_MS, type KitInstallView } from '../../../shared/kitInstall.js';

export type InstallAct = 'confirm' | 'decline';
export type InstallActRefusal = 'not-checked' | 'expired' | 'stale-revision' | 'fleet-not-ready' | 'busy';

/** What the doors measured beside the install: whether the fleet box advertises `kit-install-v1`, whether the install's source is
 *  trusted now (null: no row yet), and the install's package names some layer already names. */
export interface InstallFacts {
  readonly capKitInstall: boolean;
  readonly sourceTrusted: boolean | null;
  readonly layered: readonly string[];
}

export type InstallActVerdict =
  | { ok: true; pull: boolean; trust: boolean; stepUp: boolean }
  | { ok: false; refusal: InstallActRefusal };

/**
 * Confirm is accepted from `checked` and from `delivery-failed` within `KIT_INSTALL_TTL_MS` of the install's start (Decision 12: a
 * second Confirm recovers a delivery that failed). Decline from the same two states. The order of refusals is the order the
 * operator can act on: a day gone (`expired`), a state that takes no act (`busy` while it is being placed, `not-checked`
 * otherwise, a stored install included), a screen that moved (`stale-revision`), and, for Confirm only, a fleet box that
 * cannot place a package (`fleet-not-ready`).
 *
 * The step-up (Decision 6): Confirm takes it when the body trusts the source, and when any layer already names one of the
 * install's packages, since the catalogue row moves to the new version for every session whose layer names it. A first install
 * that no layer names asks the account gate alone. A Decline never takes it: it narrows.
 */
export function installActOf(
  view: KitInstallView, act: InstallAct, body: { revision: number; trustSource: boolean }, now: number, facts: InstallFacts,
): InstallActVerdict {
  const open = view.state === 'checked' || view.state === 'delivery-failed';
  if (view.state === 'expired' || (open && now - view.at >= KIT_INSTALL_TTL_MS)) return { ok: false, refusal: 'expired' };
  if (!open) return { ok: false, refusal: view.state === 'placing' ? 'busy' : 'not-checked' };
  if (body.revision !== view.revision) return { ok: false, refusal: 'stale-revision' };
  if (act === 'decline') return { ok: true, pull: false, trust: false, stepUp: false };
  if (!facts.capKitInstall) return { ok: false, refusal: 'fleet-not-ready' };
  return { ok: true, pull: true, trust: body.trustSource, stepUp: body.trustSource || facts.layered.length > 0 };
}
