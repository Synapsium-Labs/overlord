// Overlord wave 197 (capture-new-builds-stall; the coordinator's ruling 2, option A): the test box refusing the admin lane's
// login is a lasting refusal only the operator can clear, so the capture lane raises ONE Waiting on you item naming the remedy,
// raises no second one while it is open, and settles it by itself once a capture gets through again. The decider is
// `server/src/coord/captureLoginItem.ts`; the lane acts on it (`build-capture-lane.test.ts` drives the real pass).
import { describe, expect, it } from 'vitest';
import type { ClaudeBuildRecord } from '../../shared/claudeBuildTrust.js';
import { ITEM_KINDS, UNTRUSTED_BUILD_SETTINGS_PATH, type ItemAction } from '../../shared/ledgers.js';
import {
  CAPTURE_LOGIN_ITEM_PROGRAMME, CAPTURE_LOGIN_SETTLED_NOTE, captureLoginItemInput, captureLoginItemMoves, openCaptureLoginItems,
} from '../src/coord/captureLoginItem.js';
import { serverItemClass } from '../src/coord/askClass.js';

const rec = (build: string, over: Partial<ClaudeBuildRecord> = {}): ClaudeBuildRecord => ({
  build, source: 'fleet', capture: 'queued', cwd: false, seenAt: 1, attempts: 0, lastAttemptAt: null, notSent: null, verdictAt: null, output: null, fails: 0, ...over,
});
const refused = [rec('2.1.346', { lastAttemptAt: 9, notSent: 'admin-login-refused' })];
const through = [rec('2.1.346', { lastAttemptAt: 9, attempts: 1 })];
const unmeasured = [rec('2.1.346', { lastAttemptAt: 9, notSent: 'not-started' })];

describe('the capture login item (overlord wave 197)', () => {
  it('a refused login raises one item on the Overlord\'s programme, keyed by its own verb, class O4, naming the remedy', () => {
    const moves = captureLoginItemMoves([], refused);
    expect(moves.settle).toEqual([]);
    expect(moves.raise).toEqual(captureLoginItemInput());
    const input = captureLoginItemInput();
    expect(input.program).toBe(CAPTURE_LOGIN_ITEM_PROGRAMME);
    expect(CAPTURE_LOGIN_ITEM_PROGRAMME).toBe('overlord');
    expect(input.action).toEqual({ verb: 'testbox-login-refused' });
    expect(serverItemClass(input.action!)).toBe('O4');
    expect(ITEM_KINDS).toContain(input.kind);
    expect(input.kind).toBe('do');
    expect(input.neededBy).toBe('soon');
    expect(input.runId).toBeNull();
    const text = [input.title, input.why, ...input.how].join(' ');
    expect(text).toContain(UNTRUSTED_BUILD_SETTINGS_PATH);
    expect(text).toContain('Show the access line');
    expect(text).toMatch(/connect/i);
    // A public tree and an item the operator may forward: no address, host or key text in the words.
    expect(text).not.toMatch(/\d+\.\d+\.\d+\.\d+|ssh-ed25519|from="/);
  });

  it('no duplicate while one is open', () => {
    expect(captureLoginItemMoves([41], refused)).toEqual({ settle: [], raise: null });
  });

  it('a capture that got through settles every open one with its note, and raises nothing', () => {
    expect(captureLoginItemMoves([41], through)).toEqual({ settle: [{ id: 41, note: CAPTURE_LOGIN_SETTLED_NOTE }], raise: null });
    expect(captureLoginItemMoves([], through)).toEqual({ settle: [], raise: null });
  });

  it('a pass that says nothing about the login (a box or agent link down) neither settles nor raises', () => {
    expect(captureLoginItemMoves([41], unmeasured)).toEqual({ settle: [], raise: null });
    expect(captureLoginItemMoves([], unmeasured)).toEqual({ settle: [], raise: null });
  });

  it('a record that could not be read moves nothing', () => {
    expect(captureLoginItemMoves([41], null)).toEqual({ settle: [], raise: null });
    expect(captureLoginItemMoves([], null)).toEqual({ settle: [], raise: null });
  });

  it('the open items are read by their verb alone', () => {
    const open: { id: number; action: ItemAction | null }[] = [
      { id: 1, action: { verb: 'testbox-login-refused' } },
      { id: 2, action: { verb: 'untrusted-build', build: '2.1.346' } },
      { id: 3, action: null },
      { id: 4, action: { verb: 'temp-cleanup-stop' } },
    ];
    expect(openCaptureLoginItems(open)).toEqual([1]);
  });
});
