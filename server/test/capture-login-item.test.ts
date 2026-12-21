// Overlord wave 197 (capture-new-builds-stall; the coordinator's ruling 2, option A, and fix round 1): the test box refusing the
// admin lane's login is a lasting refusal only the operator can clear, so the capture lane raises ONE Waiting on you item naming
// the remedy of the record's word, raises no second one while it is open, and settles it by itself only once a pass's copy
// reaches the box again. The decider is `server/src/coord/captureLoginItem.ts`; the lane acts on it
// (`build-capture-lane.test.ts` drives the real pass).
import { describe, expect, it } from 'vitest';
import { BUILD_LOGIN_REFUSALS, type BuildLoginRefusal, type ClaudeBuildRecord } from '../../shared/claudeBuildTrust.js';
import { ITEM_KINDS, UNTRUSTED_BUILD_SETTINGS_PATH, parseItemAction, type ItemAction } from '../../shared/ledgers.js';
import {
  CAPTURE_LOGIN_CHANGED_NOTE, CAPTURE_LOGIN_ITEM_PROGRAMME, CAPTURE_LOGIN_SETTLED_NOTE, captureLoginItemInput, captureLoginItemMoves,
  openCaptureLoginItems,
} from '../src/coord/captureLoginItem.js';
import { serverItemClass } from '../src/coord/askClass.js';

const rec = (build: string, over: Partial<ClaudeBuildRecord> = {}): ClaudeBuildRecord => ({
  build, source: 'fleet', capture: 'queued', cwd: false, seenAt: 1, attempts: 0, lastAttemptAt: null, notSent: null, verdictAt: null, output: null, fails: 0, ...over,
});
const RUN = ['2.1.346'];
const refusedBy = (w: BuildLoginRefusal): ClaudeBuildRecord[] => [rec('2.1.346', { lastAttemptAt: 9, notSent: w })];
const refused = refusedBy('admin-login-refused');
const sent = [rec('2.1.346', { lastAttemptAt: 9, attempts: 1 })];
const unmeasured = [rec('2.1.346', { lastAttemptAt: 9, notSent: 'not-started' })];
const open = (id: number, refusal: BuildLoginRefusal = 'admin-login-refused') => ({ id, refusal });
const textOf = (w: BuildLoginRefusal): string => { const i = captureLoginItemInput(w); return [i.title, i.why, ...i.how].join(' '); };

describe('the capture login item (overlord wave 197)', () => {
  it('a refused login raises one item on the Overlord\'s programme, keyed by its own verb and the refusal, class O4', () => {
    const moves = captureLoginItemMoves([], refused, RUN, null);
    expect(moves.settle).toEqual([]);
    expect(moves.raise).toEqual(captureLoginItemInput('admin-login-refused'));
    const input = captureLoginItemInput('admin-login-refused');
    expect(input.program).toBe(CAPTURE_LOGIN_ITEM_PROGRAMME);
    expect(CAPTURE_LOGIN_ITEM_PROGRAMME).toBe('overlord');
    expect(input.action).toEqual({ verb: 'testbox-login-refused', refusal: 'admin-login-refused' });
    expect(serverItemClass(input.action!)).toBe('O4');
    expect(ITEM_KINDS).toContain(input.kind);
    expect(input.kind).toBe('do');
    expect(input.neededBy).toBe('soon');
    expect(input.runId).toBeNull();
  });

  it('each refusal raises its own remedy (fix round 1 F4): the access line, the new fingerprint, or the fingerprint to pin', () => {
    for (const w of BUILD_LOGIN_REFUSALS) {
      expect(captureLoginItemMoves([], refusedBy(w), RUN, null).raise).toEqual(captureLoginItemInput(w));
      const text = textOf(w);
      expect(text).toContain(UNTRUSTED_BUILD_SETTINGS_PATH);
      // A public tree and an item the operator may forward: no address, host or key text in the words.
      expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+|ssh-ed25519|from="/);
      // F5: the item stays open until a later copy succeeds, and promises no retry within the hour.
      expect(text).toMatch(/once a later copy/);
      expect(text).toMatch(/stays open until then/);
      expect(text).not.toMatch(/within the hour/);
    }
    expect(textOf('admin-login-refused')).toContain('Show the access line');
    expect(textOf('admin-host-key-changed')).toContain('Show the new fingerprint');
    expect(textOf('admin-host-key-unknown')).toContain('Show the fingerprint');
    // A host key no one pinned is not cleared by the access line: Check refuses it again (review 5921 F4).
    expect(textOf('admin-host-key-unknown')).not.toMatch(/access line/);
    expect(textOf('admin-host-key-changed')).not.toMatch(/access line/);
    for (const w of ['admin-host-key-changed', 'admin-host-key-unknown'] as const) expect(textOf(w)).toContain('Confirm');
    expect(new Set(BUILD_LOGIN_REFUSALS.map(textOf)).size).toBe(BUILD_LOGIN_REFUSALS.length);
  });

  it('no duplicate while one naming the same refusal is open', () => {
    expect(captureLoginItemMoves([open(41)], refused, RUN, null)).toEqual({ settle: [], raise: null });
    expect(captureLoginItemMoves([open(41)], refused, RUN, ['build-absent', 'admin-login-refused'])).toEqual({ settle: [], raise: null });
  });

  it('a refusal for another reason settles the open item with its note and raises one naming the new remedy', () => {
    expect(captureLoginItemMoves([open(41)], refusedBy('admin-host-key-unknown'), RUN, null)).toEqual({
      settle: [{ id: 41, note: CAPTURE_LOGIN_CHANGED_NOTE }], raise: captureLoginItemInput('admin-host-key-unknown'),
    });
  });

  it('a pass whose copy placed the build and whose capture went out settles every open one with its note (fix round 1 F1)', () => {
    const proved = ['build-absent', 'copied', 'sent'] as const;
    expect(captureLoginItemMoves([open(41), open(42, 'admin-host-key-changed')], sent, RUN, proved)).toEqual({
      settle: [{ id: 41, note: CAPTURE_LOGIN_SETTLED_NOTE }, { id: 42, note: CAPTURE_LOGIN_SETTLED_NOTE }], raise: null,
    });
    expect(captureLoginItemMoves([], sent, RUN, proved)).toEqual({ settle: [], raise: null });
  });

  it('a send that needed no copy settles nothing: the box already held the build, so the lane never logged in (F1)', () => {
    expect(captureLoginItemMoves([open(41)], sent, RUN, ['sent'])).toEqual({ settle: [], raise: null });
    // Nor does a sent try read from the record, at the pass's head.
    expect(captureLoginItemMoves([open(41)], sent, RUN, null)).toEqual({ settle: [], raise: null });
    // Nor a copy whose capture then sent nothing.
    expect(captureLoginItemMoves([open(41)], unmeasured, RUN, ['build-absent', 'copied', 'not-started'])).toEqual({ settle: [], raise: null });
  });

  it('a stale refused row of a build no session runs raises nothing once the newest try was requeued (fix round 1 F2)', () => {
    // 2.1.345 was refused during the outage and no session runs it any more; 2.1.346 was copied and sent since, failed its
    // verdict and was queued again, which clears its own try.
    const records = [rec('2.1.345', { lastAttemptAt: 5, notSent: 'admin-login-refused' }), rec('2.1.346', { attempts: 1, fails: 1 })];
    expect(captureLoginItemMoves([], records, RUN, null)).toEqual({ settle: [], raise: null });
    // The control: the same row, a build a session runs, is the newest try and raises.
    expect(captureLoginItemMoves([], records, ['2.1.345', '2.1.346'], null).raise).toEqual(captureLoginItemInput('admin-login-refused'));
  });

  it('a pass that says nothing about the login (a box or agent link down) neither settles nor raises', () => {
    expect(captureLoginItemMoves([open(41)], unmeasured, RUN, null)).toEqual({ settle: [], raise: null });
    expect(captureLoginItemMoves([], unmeasured, RUN, ['not-started'])).toEqual({ settle: [], raise: null });
  });

  it('a record that could not be read moves nothing', () => {
    expect(captureLoginItemMoves([open(41)], null, RUN, null)).toEqual({ settle: [], raise: null });
    expect(captureLoginItemMoves([], null, RUN, null)).toEqual({ settle: [], raise: null });
  });

  it('the open items are read by their verb, with the refusal each names', () => {
    const items: { id: number; action: ItemAction | null }[] = [
      { id: 1, action: { verb: 'testbox-login-refused', refusal: 'admin-host-key-unknown' } },
      { id: 2, action: { verb: 'untrusted-build', build: '2.1.346' } },
      { id: 3, action: null },
      { id: 4, action: { verb: 'temp-cleanup-stop' } },
    ];
    expect(openCaptureLoginItems(items)).toEqual([{ id: 1, refusal: 'admin-host-key-unknown' }]);
  });

  it('the stored action is read back with its refusal, and one naming no known refusal reads as no action', () => {
    for (const w of BUILD_LOGIN_REFUSALS) expect(parseItemAction(JSON.stringify({ verb: 'testbox-login-refused', refusal: w }))).toEqual({ verb: 'testbox-login-refused', refusal: w });
    expect(parseItemAction(JSON.stringify({ verb: 'testbox-login-refused' }))).toBeNull();
    expect(parseItemAction(JSON.stringify({ verb: 'testbox-login-refused', refusal: 'copy-failed' }))).toBeNull();
  });
});
