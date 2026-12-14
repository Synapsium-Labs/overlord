// The Overlord place's door refusals in words (Overlord W1 home B; review 3998 M3): one table of sentences, one reader. A word
// whose sentence depends on the act says the act that was refused (`auth-off` refuses every stepped door while sign-in is off, and
// "to start the Overlord" is true of Start alone); the facts an answer names are added; an unknown word is drawn raw.
import { describe, expect, it } from 'vitest';
import {
  ApiError, FLEET_DETAIL_MAX, OVERLORD_PLACE_REFUSAL_TEXT, REBIND_MOVED_TEXT, fleetDetailText, overlordRefusalText, type OverlordDoorAct,
} from '../src/lib/api';

const refused = (error: string, extra: Record<string, unknown> = {}): ApiError => new ApiError(409, { ok: false, error, ...extra });
/** The acts whose door asks the account gate, so sign-in off refuses them `auth-off`. Pause and a lowered rung are not among
 *  them: the server asks sign-in only of a raise (home C's carried 4a). */
const GATED: readonly OverlordDoorAct[] = ['start', 'rebind', 'restart', 'raise', 'clear', 'retire', 'model', 'account-set'];
const UNGATED: readonly OverlordDoorAct[] = ['pause', 'lower'];
const ACTS: readonly OverlordDoorAct[] = [...GATED, ...UNGATED];

describe('overlordRefusalText', () => {
  it('auth-off says the act that was refused, one sentence per gated act, and Start keeps its own', () => {
    const said = GATED.map((act) => overlordRefusalText(refused('auth-off'), act));
    expect(said[0]).toBe(OVERLORD_PLACE_REFUSAL_TEXT['auth-off']);
    expect(new Set(said).size, 'each act its own sentence').toBe(GATED.length);
    expect(overlordRefusalText(refused('auth-off'), 'rebind')).toBe('Sign-in must be on to rebind The Overlord.');
    expect(overlordRefusalText(refused('auth-off'), 'raise')).toBe("Sign-in must be on to raise The Overlord's rung.");
    expect(overlordRefusalText(refused('auth-off'), 'clear')).toBe("Sign-in must be on to clear a latch of The Overlord's ladder.");
    expect(overlordRefusalText(refused('auth-off'), 'retire')).toBe('Sign-in must be on to retire The Overlord.');
    for (const act of GATED.slice(1)) expect(overlordRefusalText(refused('auth-off'), act), act).not.toContain('to start The Overlord');
  });

  it('Pause and a lowered rung never claim sign-in is needed: the server asks it only of a raise, so the word is drawn raw', () => {
    for (const act of UNGATED) {
      const said = overlordRefusalText(refused('auth-off'), act);
      expect(said, act).toBe('Refused: auth-off');
      expect(said, act).not.toMatch(/Sign-in must be on/);
    }
  });

  it('stale-designation has a sentence for Rebind alone (call 1685): every other act draws it raw, so no other screen\'s meaning changes', () => {
    expect(overlordRefusalText(refused('stale-designation', { detail: 'lane-b-overlord is bound, at term 2' }), 'rebind')).toBe(REBIND_MOVED_TEXT);
    for (const act of ACTS.filter((a) => a !== 'rebind')) {
      expect(overlordRefusalText(refused('stale-designation'), act), act).toBe('Refused: stale-designation');
    }
    expect(Object.values(OVERLORD_PLACE_REFUSAL_TEXT)).not.toContain(REBIND_MOVED_TEXT);
  });

  it('a word whose sentence does not depend on the act says the same for every act', () => {
    for (const act of ACTS) expect(overlordRefusalText(refused('overlord-exists'), act)).toBe(OVERLORD_PLACE_REFUSAL_TEXT['overlord-exists']);
  });

  it('adds what the answer names: the capability word, the accounts counted, the detail', () => {
    expect(overlordRefusalText(refused('capability-missing', { needs: 'overlord-route-v1' }), 'raise'))
      .toBe(`${OVERLORD_PLACE_REFUSAL_TEXT['capability-missing']} It needs overlord-route-v1.`);
    expect(overlordRefusalText(refused('overlord-single-account', { count: 1 }), 'start'))
      .toBe(`${OVERLORD_PLACE_REFUSAL_TEXT['overlord-single-account']} It counts 1.`);
    expect(overlordRefusalText(refused('overlord-body-alive', { detail: 'unmeasured' }), 'rebind'))
      .toBe(`${OVERLORD_PLACE_REFUSAL_TEXT['overlord-body-alive']} (unmeasured)`);
  });

  it('draws an unknown word raw, and a failure with no word as its message', () => {
    expect(overlordRefusalText(refused('a-newer-word'), 'pause')).toBe('Refused: a-newer-word');
    expect(overlordRefusalText(new TypeError('Failed to fetch'), 'pause')).toBe('Failed to fetch');
  });

  it('overlord-lanes-unarmed (overlord-v1\'s guard): its sentence says where lanes are set live, then each lane the answer names, by the card\'s row name', () => {
    const lanes = [{ lane: 'continuity', reads: 'shadow' }, { lane: 'launch-profile', reads: 'gated' }, { lane: 'anchor-slot', reads: 'unread' }];
    const sentence = OVERLORD_PLACE_REFUSAL_TEXT['overlord-lanes-unarmed'];
    expect(sentence).toContain('Shadow lanes card');
    for (const act of ['start', 'rebind'] as const) {
      expect(overlordRefusalText(refused('overlord-lanes-unarmed', { lanes }), act)).toBe(`${sentence} Not live: Renew long-lived sessions (in shadow), `
        + 'Launch profiles (set live, but its gate is closed), Anchor at every start (could not be read).');
    }
  });

  it('overlord-lanes-unarmed with a lane list this console cannot read draws the sentence alone, never a guessed lane', () => {
    const sentence = OVERLORD_PLACE_REFUSAL_TEXT['overlord-lanes-unarmed'];
    for (const lanes of [undefined, [], 'continuity', [{ lane: 'a-newer-lane', reads: 'shadow' }], [{ lane: 'continuity', reads: 'asleep' }], [null]]) {
      expect(overlordRefusalText(refused('overlord-lanes-unarmed', lanes === undefined ? {} : { lanes }), 'start'), JSON.stringify(lanes)).toBe(sentence);
    }
  });
});

// overlord-start-own-repo: Start now drew "Refused: fleetFailed" and dropped the reason ccd gave. The word now has its sentence,
// and the reason the server answers beside it is drawn as one plain line, with no path on the fleet box.
describe('fleetFailed: the fleet box refused to start the session, and why', () => {
  const fleetFailed = (detail?: unknown): ApiError =>
    new ApiError(502, { ok: false, error: 'fleetFailed', sessionId: 'overlord-a1b2c3d4', ...(detail === undefined ? {} : { detail }) });
  const SENTENCE = OVERLORD_PLACE_REFUSAL_TEXT.fleetFailed;
  const WHY = 'ws-add exited 1: ccd: error: overlord-a1b2c3d4: launch profile refused: the workspace\'s .gitignore is not ccd\'s: its first line is not ccd\'s mark';

  it('Start, Rebind and Restart, the three doors that answer it, draw its sentence and ccd\'s reason, never the raw word', () => {
    for (const act of ['start', 'rebind', 'restart'] as const) {
      const said = overlordRefusalText(fleetFailed(WHY), act);
      expect(said, act).toBe(`${SENTENCE} (${WHY})`);
      expect(said, act).not.toContain('Refused: fleetFailed');
    }
  });

  it('an answer with no reason, or one this console cannot read, draws the sentence alone', () => {
    for (const detail of [undefined, '', '\n  \n', 7, null, { why: 'x' }]) {
      expect(overlordRefusalText(fleetFailed(detail), 'start'), JSON.stringify(detail)).toBe(SENTENCE);
    }
  });

  it('the reason is one line, its absolute paths cut to their last segment, and a runaway line is bounded', () => {
    expect(fleetDetailText(`${WHY}\nccd: overlord-a1b2c3d4: launch profile refused, no pane started\n`)).toBe(WHY);
    expect(fleetDetailText('ccd: error: overlord-a1b2c3d4: launch profile refused: a CLAUDE.md stands above the workspace: /srv/box/projects/CLAUDE.md'))
      .toBe('ccd: error: overlord-a1b2c3d4: launch profile refused: a CLAUDE.md stands above the workspace: …/CLAUDE.md');
    expect(fleetDetailText('ws-add exited 1: ccd: git worktree add failed for /srv/box/worktrees/overlord/a1b2c3d4 (path=/srv/x/y)'))
      .toBe('ws-add exited 1: ccd: git worktree add failed for …/a1b2c3d4 (path=…/y)');
    // A one-segment name is a git pattern or a top-level file, not a place on the box; a URL's path is not a file path.
    expect(fleetDetailText('a lock stands [/srv/a/b.lock]; <a/x> <;/srv/c/d>')).toBe('a lock stands […/b.lock]; <a/x> <;…/d>');
    expect(fleetDetailText('excluded /CLAUDE.md and /.gitignore')).toBe('excluded /CLAUDE.md and /.gitignore');
    expect(fleetDetailText('fetch from https://example.invalid/org/repo.git failed')).toBe('fetch from https://example.invalid/org/repo.git failed');
    const long = fleetDetailText(`ws-add exited 1: ${'x'.repeat(FLEET_DETAIL_MAX * 2)}`)!;
    expect([...long]).toHaveLength(FLEET_DETAIL_MAX);
    expect(long.endsWith('…')).toBe(true);
  });
});
