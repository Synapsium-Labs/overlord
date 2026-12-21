// THE REFUSED TEST BOX LOGIN'S ITEM (overlord wave 197, `docs/superpowers/programs/overlord/capture-new-builds-stall.md`; the
// coordinator's ruling 2, option A, and fix round 1). Ring L1, beside the capture lane's other item (`untrustedBuildItem.ts`),
// and in the context its directory row gives it: pure, no I/O, no clock.
//
// Before it captures a new Claude Code build, the capture lane copies it to the test box over the admin lane. When the box
// refuses that lane's own login (a `BuildLoginRefusal` word: the access key, a changed host key or none pinned), no build can
// reach the box, and no retry changes that until the operator acts on the Test box card. For ten days after a fleet host move
// that read as a failed copy ccrc would retry within the hour, and nobody was asked. So the capture lane, the owner of the
// copy, raises ONE Waiting on you item naming the remedy of the record's word when the newest try at a build a session runs
// was refused at the login (`shared/claudeBuildTrust.ts#captureLoginRefusal`) and no item for that word is open.
//
// IT SETTLES ONLY ON PROOF (fix round 1 F1). A capture job travels the fleet agent's link, not the admin lane, so a job that
// went out proves nothing about the login: a build the box already holds is sent with no copy. Only a pass whose copy placed
// the build and whose capture then went out proves it (`captureLoginProved`), and only the pass that made it can say so, since
// the record keeps a pass's last act alone. So an open item stays open until a later copy succeeds; while no queued build
// needs a copy, none is made, and the item waits (the task note's known limits). A pass that says nothing about the login (no
// try, the box or the agent link down, a copy refused or failed for another reason, a send that needed no copy) neither raises
// nor settles, so a link that drops for a pass does not close the item only for the next pass to raise a new one.
//
// A refusal whose word changes while an item is open settles that item, which names the other remedy, and raises one for the
// new word. An item the operator dismisses while the box still refuses comes back on the next pass that reads the refusal, as
// the temp-cleanup stop's does: the decider reads only the open items.
//
// The item takes no act of its own: its remedy is the Test box card's, and the lane settles it. It pushes nothing (`soon`, no
// label). The capture lane raises and settles; it acts on these answers only.
import {
  captureLoginProved, captureLoginRefusal, type BuildLoginRefusal, type CapturePassStep, type ClaudeBuildRecord,
} from '../../../shared/claudeBuildTrust.js';
import { isTestboxLoginRefusedAction, TESTBOX_LOGIN_REFUSED_VERB, UNTRUSTED_BUILD_SETTINGS_PATH, type ItemAction } from '../../../shared/ledgers.js';
import { OVERLORD_PROJECT } from '../../../shared/overlord-designation.js';
import type { RaiseItemInput } from './ledgersStore.js';

/** The programme the item is raised on: the Overlord's, as the untrusted-build item's (the capture lane's other item). */
export const CAPTURE_LOGIN_ITEM_PROGRAMME = OVERLORD_PROJECT;

/** The note an open item settles with, once a pass proved the login (a copy placed a build and its capture went out). */
export const CAPTURE_LOGIN_SETTLED_NOTE =
  'A copy reached the test box again, so Overlord captures the waiting Claude Code builds by itself.';

/** The note an open item settles with when the box now refuses the login for another reason: a new item names its remedy. */
export const CAPTURE_LOGIN_CHANGED_NOTE =
  'The test box now refuses the login for another reason, so a new item names what to do.';

/** One open item of this kind: its id and the refusal it names. */
export interface OpenCaptureLoginItem { readonly id: number; readonly refusal: BuildLoginRefusal }

/** The open items of this kind, from the programme's open items (any other item is left out). */
export function openCaptureLoginItems(open: readonly { readonly id: number; readonly action?: ItemAction | null }[]): OpenCaptureLoginItem[] {
  return open.flatMap((i) => {
    const a = i.action ?? null;
    return isTestboxLoginRefusedAction(a) ? [{ id: i.id, refusal: a.refusal }] : [];
  });
}

/** What the card shows for each refusal, and the step that clears it, in words that name no address, host or key. */
const REMEDY: Readonly<Record<BuildLoginRefusal, { readonly said: string; readonly step: string }>> = {
  'admin-login-refused': {
    said: 'It says Overlord can no longer log in to the box with its access key.',
    step: 'Choose Show the access line, add the line it shows to the login user\'s authorized_keys on the box, and choose '
      + 'Check. If the box was rebuilt or replaced, Disconnect it and connect it again instead.',
  },
  'admin-host-key-changed': {
    said: 'It says the box presented a different host key than the one Overlord pinned.',
    step: 'Choose Show the new fingerprint, check it against the box\'s own, and choose Confirm. If you did not expect the box '
      + 'to change, Disconnect it instead.',
  },
  'admin-host-key-unknown': {
    said: 'It says Overlord has no pinned host key for the box.',
    step: 'Choose Show the fingerprint, check it against the box\'s own, and choose Confirm. If the box was rebuilt or '
      + 'replaced, Disconnect it and connect it again instead.',
  },
};

/** The item for one refusal: the card's remedy for that word, and when it closes. */
export function captureLoginItemInput(refusal: BuildLoginRefusal): RaiseItemInput {
  const r = REMEDY[refusal];
  return {
    program: CAPTURE_LOGIN_ITEM_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do',
    title: 'The test box refuses Overlord\'s admin login, so no new Claude Code build can be captured',
    why: 'Overlord copies each new Claude Code build to the test box over its admin lane before it captures the build there. '
      + 'The box refused that lane\'s login, so no new build reaches it, and each one stays untrusted: a child\'s permission '
      + 'prompt on one comes to you in the session. Trying again does not help until the box lets the lane in.',
    how: [
      `Open ${UNTRUSTED_BUILD_SETTINGS_PATH} and find the Test box card. ${r.said}`,
      r.step,
      'Overlord closes this item by itself once a later copy of a build reaches the box, and captures the waiting builds with no '
        + 'other step from you. It stays open until then, even after the card checks out, and while no waiting build needs a '
        + 'copy none is made.',
    ],
    options: null,
    // `soon` with no label: nothing pushes; the item is the one place this is said.
    neededBy: 'soon', soonLabel: null, secretSlot: null,
    action: { verb: TESTBOX_LOGIN_REFUSED_VERB, refusal },
  };
}

/** A pass's moves: the open items to settle, each with its note, and the item to raise, if any. `steps` is the pass's own acts
 *  when it just recorded its try, null at the pass's head. A pass whose acts prove the login settles every open item. Else the
 *  record's refusal, if any, settles each open item naming another and raises one for it unless one naming it is open. A
 *  record that could not be read, or no refusal, moves nothing. */
export function captureLoginItemMoves(
  open: readonly OpenCaptureLoginItem[], records: readonly ClaudeBuildRecord[] | null, versions: readonly (string | null)[],
  steps: readonly CapturePassStep[] | null,
): { settle: { id: number; note: string }[]; raise: RaiseItemInput | null } {
  if (steps !== null && captureLoginProved(steps)) {
    return { settle: open.map((i) => ({ id: i.id, note: CAPTURE_LOGIN_SETTLED_NOTE })), raise: null };
  }
  const refusal = records === null ? null : captureLoginRefusal(records, versions);
  if (refusal === null) return { settle: [], raise: null };
  return {
    settle: open.filter((i) => i.refusal !== refusal).map((i) => ({ id: i.id, note: CAPTURE_LOGIN_CHANGED_NOTE })),
    raise: open.some((i) => i.refusal === refusal) ? null : captureLoginItemInput(refusal),
  };
}
