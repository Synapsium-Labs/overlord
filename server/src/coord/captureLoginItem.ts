// THE REFUSED TEST BOX LOGIN'S ITEM (overlord wave 197, `docs/superpowers/programs/overlord/capture-new-builds-stall.md`; the
// coordinator's ruling 2, option A). Ring L1, beside the capture lane's other item (`untrustedBuildItem.ts`), and in the
// context its directory row gives it: pure, no I/O, no clock.
//
// Before it captures a new Claude Code build, the capture lane copies it to the test box over the admin lane. When the box
// refuses that lane's own login (`admin-login-refused`, the copy adapter's word for `auth-refused` and the two host-key
// refusals), no build can reach the box, and no retry changes that until the operator acts on the Test box card. For ten
// days after a fleet host move that read as a failed copy ccrc would retry within the hour, and nobody was asked. So the
// capture lane, the owner of the copy, raises ONE Waiting on you item naming the remedy when the queue's newest try was
// refused at the login and none is open, and settles every open one once a capture gets through again
// (`shared/claudeBuildTrust.ts#captureLoginStanding`). A pass that says nothing about the login (no try, the box or the agent
// link down, a copy refused or failed for another reason) neither raises nor settles, so a link that drops for a pass does
// not close the item only for the next pass to raise a new one.
//
// The item takes no act of its own: its remedy is the Test box card's (Show the access line and Check, or a host key to
// confirm, or Disconnect and connect again), and the lane settles it. It pushes nothing (`soon`, no label). The capture lane
// raises and settles; it acts on these answers only.
import { captureLoginStanding, type ClaudeBuildRecord } from '../../../shared/claudeBuildTrust.js';
import { isTestboxLoginRefusedAction, TESTBOX_LOGIN_REFUSED_VERB, UNTRUSTED_BUILD_SETTINGS_PATH, type ItemAction } from '../../../shared/ledgers.js';
import { OVERLORD_PROJECT } from '../../../shared/overlord-designation.js';
import type { RaiseItemInput } from './ledgersStore.js';

/** The programme the item is raised on: the Overlord's, as the untrusted-build item's (the capture lane's other item). */
export const CAPTURE_LOGIN_ITEM_PROGRAMME = OVERLORD_PROJECT;

/** The note an open item settles with. */
export const CAPTURE_LOGIN_SETTLED_NOTE =
  'A capture got through to the test box again, so Overlord captures the waiting Claude Code builds by itself.';

/** The ids of the open items of this kind, from the programme's open items (any other item is left out). */
export function openCaptureLoginItems(open: readonly { readonly id: number; readonly action?: ItemAction | null }[]): number[] {
  return open.flatMap((i) => (isTestboxLoginRefusedAction(i.action ?? null) ? [i.id] : []));
}

/** The item, in words that name no address, host or key: the card holds those, and the item may be read anywhere. */
export function captureLoginItemInput(): RaiseItemInput {
  return {
    program: CAPTURE_LOGIN_ITEM_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do',
    title: 'The test box refuses Overlord\'s admin login, so no new Claude Code build can be captured',
    why: 'Overlord copies each new Claude Code build to the test box over its admin lane before it captures the build there. '
      + 'The box refused that lane\'s login, so no new build reaches it, and each one stays untrusted: a child\'s permission '
      + 'prompt on one comes to you in the session. Trying again does not help until the box lets the lane in.',
    how: [
      `Open ${UNTRUSTED_BUILD_SETTINGS_PATH} and find the Test box card. It says Overlord can no longer log in to the box, `
        + 'or, if the box\'s host key changed, shows the new fingerprint for you to check and confirm.',
      'Choose Show the access line, add the line it shows to the login user\'s authorized_keys on the box, and choose Check. '
        + 'If the box was rebuilt or replaced, Disconnect it and connect it again instead.',
      'Overlord closes this item by itself once a capture gets through to the box, and captures the waiting builds with no '
        + 'other step from you.',
    ],
    options: null,
    // `soon` with no label: nothing pushes; the item is the one place this is said.
    neededBy: 'soon', soonLabel: null, secretSlot: null,
    action: { verb: TESTBOX_LOGIN_REFUSED_VERB },
  };
}

/** A pass's moves: the open items to settle, each with its note, and the item to raise, if any. `refused`: raise one unless
 *  one is open. `through`: settle every open one. `unmeasured`, or a record that could not be read: nothing. */
export function captureLoginItemMoves(open: readonly number[], records: readonly ClaudeBuildRecord[] | null):
  { settle: { id: number; note: string }[]; raise: RaiseItemInput | null } {
  if (records === null) return { settle: [], raise: null };
  switch (captureLoginStanding(records)) {
    case 'refused': return { settle: [], raise: open.length === 0 ? captureLoginItemInput() : null };
    case 'through': return { settle: open.map((id) => ({ id, note: CAPTURE_LOGIN_SETTLED_NOTE })), raise: null };
    case 'unmeasured': return { settle: [], raise: null };
  }
}
