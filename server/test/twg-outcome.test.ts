// Kit wave 23, Task 3 (plan docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md, Points 3 and 7, Review Focus 3): what a twg run's
// evidence means and what a session is told of it. Each class is built from wave 22's measured shapes; the order of the checks is
// pinned; and the one leak this file exists to hold shut is the service's instruction to a reader (a remediation that says to run
// the login command, an agent guidance string, a hint, a doctor field), a server path, and any stderr text: none reaches an answer.
// Pure: no binary runs and nothing reaches the network.
import { describe, expect, it } from 'vitest';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { TWG_OPS, type TwgOpName } from '../../shared/twgManifest.js';
import {
  twgAnswerOf, twgContractHolds, twgOutcomeOf, twgPolicyOf, twgProjectionOf, type TwgMask, type TwgOutcome,
} from '../src/kit/twgOutcome.js';

type Run = Parameters<typeof twgOutcomeOf>[0];
const run = (over: Partial<Run>): Run => ({ act: 'op', exit: 0, stdout: '', stderr: '', timedOut: false, tooLarge: false, ...over });

const SLOT = '/srv/fixture/slot';
const BIN = '/srv/fixture/bin/twg';
const CALL = '/srv/fixture/call-7f3a';
const HOME = '/home/fixture-user';
const MASK: TwgMask = { paths: [SLOT, BIN, CALL, HOME] };

const REMEDIATION = { remediation: { steps: ['Run `twg login` to sign in'], text: `see ${BIN} doctor` } };
const authError = (code: string): string =>
  JSON.stringify({ ok: false, error: { code, statusCode: 401, message: `no token in ${SLOT}`, ...REMEDIATION } });
const STDERR = `twg: sign in first, run ${BIN} login (cache ${CALL}) STDERR-MARKER`;

describe('twgOutcomeOf: the classes', () => {
  it('ok: exit 0 and JSON stdout, carrying the parsed value', () => {
    expect(twgOutcomeOf(run({ stdout: '{"ok":true,"data":[1,2]}' }))).toEqual({ class: 'ok', value: { ok: true, data: [1, 2] } });
  });
  it('signed-out: exit 77 with AUTH_REQUIRED', () => {
    expect(twgOutcomeOf(run({ exit: 77, stdout: authError('AUTH_REQUIRED'), stderr: STDERR }))).toEqual({ class: 'signed-out' });
  });
  it('sign-in-expired: exit 77 with AUTH_INVALID (auth refresh unsigned)', () => {
    expect(twgOutcomeOf(run({ act: 'refresh', exit: 77, stdout: authError('AUTH_INVALID') }))).toEqual({ class: 'sign-in-expired' });
  });
  it('login-timeout: act login only, exit 1, the marker in stdout or stderr', () => {
    const j = JSON.stringify({ ok: false, error: { code: 'TWG_COMMAND_FAILED', statusCode: 400, message: '[login_timeout] device grant lapsed' } });
    expect(twgOutcomeOf(run({ act: 'login', exit: 1, stdout: j }))).toEqual({ class: 'login-timeout' });
    expect(twgOutcomeOf(run({ act: 'login', exit: 1, stderr: 'x [login_timeout] y' }))).toEqual({ class: 'login-timeout' });
    // Another act never reads the marker as one: the same bytes are a service error.
    expect(twgOutcomeOf(run({ act: 'op', exit: 1, stdout: j }))).toEqual({ class: 'service-error', code: 'TWG_COMMAND_FAILED', statusCode: 400 });
  });
  it('upgrade-required: non-zero exit and the text in stdout or stderr', () => {
    expect(twgOutcomeOf(run({ exit: 1, stderr: 'Upgrade required: 1.5.0 is below 1.6.0' }))).toEqual({ class: 'upgrade-required' });
    expect(twgOutcomeOf(run({ exit: 2, stdout: 'Upgrade required' }))).toEqual({ class: 'upgrade-required' });
    // Exit 0 with the text is not an upgrade demand.
    expect(twgOutcomeOf(run({ exit: 0, stdout: '{"note":"Upgrade required"}' })).class).toBe('ok');
  });
  it('usage: exit 1, stdout not JSON, stderr non-empty', () => {
    expect(twgOutcomeOf(run({ exit: 1, stderr: `unknown option; try ${BIN} doctor` }))).toEqual({ class: 'usage' });
    expect(twgOutcomeOf(run({ exit: 1, stdout: 'plain words', stderr: 'bad' }))).toEqual({ class: 'usage' });
    expect(twgOutcomeOf(run({ exit: 1 })).class).toBe('unreadable');
  });
  it('service-error: non-zero exit, JSON error with a string code and an integer status', () => {
    const j = JSON.stringify({ ok: false, error: { code: 'NOT_FOUND', statusCode: 404, message: 'gone', extra: 1 } });
    expect(twgOutcomeOf(run({ exit: 1, stdout: j }))).toEqual({ class: 'service-error', code: 'NOT_FOUND', statusCode: 404 });
    for (const bad of [{ code: 'X', statusCode: '404' }, { code: 4, statusCode: 404 }, { code: 'X', statusCode: 4.5 }, { code: 'X' }]) {
      expect(twgOutcomeOf(run({ exit: 1, stdout: JSON.stringify({ error: bad }) })).class).toBe('unreadable');
    }
  });
  it('timeout and too-large', () => {
    expect(twgOutcomeOf(run({ timedOut: true, exit: null }))).toEqual({ class: 'timeout' });
    expect(twgOutcomeOf(run({ tooLarge: true, exit: 0, stdout: '{}' }))).toEqual({ class: 'too-large' });
  });
  it('unreadable: everything else', () => {
    expect(twgOutcomeOf(run({ exit: 0, stdout: 'not json' })).class).toBe('unreadable');
    expect(twgOutcomeOf(run({ exit: 0, stdout: '' })).class).toBe('unreadable');
    expect(twgOutcomeOf(run({ exit: 77, stdout: authError('SOMETHING_ELSE') })).class).toBe('unreadable');
    expect(twgOutcomeOf(run({ exit: 77, stdout: 'plain' })).class).toBe('unreadable');
    expect(twgOutcomeOf(run({ exit: null, stdout: '{}' })).class).toBe('unreadable');
    expect(twgOutcomeOf(run({ exit: 3, stdout: '{"a":1}' })).class).toBe('unreadable');
  });
});

describe('twgOutcomeOf: the order', () => {
  it('an upgrade demand at exit 77 is upgrade-required, never an auth failure', () => {
    expect(twgOutcomeOf(run({ exit: 77, stdout: authError('AUTH_REQUIRED'), stderr: 'Upgrade required' }))).toEqual({ class: 'upgrade-required' });
  });
  it('a timeout wins over everything, and too-large over the rest', () => {
    const all = run({ exit: 77, stdout: authError('AUTH_REQUIRED'), stderr: 'Upgrade required', tooLarge: true, timedOut: true });
    expect(twgOutcomeOf(all)).toEqual({ class: 'timeout' });
    expect(twgOutcomeOf({ ...all, timedOut: false })).toEqual({ class: 'too-large' });
  });
});

describe('twgProjectionOf', () => {
  it('drops the instruction keys at any depth, case-sensitively, and keeps array order', () => {
    const v = { a: [{ hint: 'h', keep: 1, deep: { doctor: 'd', agent_guidance: 'g', Hint: 'kept' } }, 2], remediation: 'r' };
    expect(JSON.parse(twgProjectionOf(v, MASK))).toEqual({ a: [{ keep: 1, deep: { Hint: 'kept' } }, 2] });
  });
  it('replaces each mask path, longest first, in keys and values; empty paths are ignored', () => {
    const out = twgProjectionOf({ [`${SLOT}/k`]: `${SLOT}/sub and ${SLOT}`, n: 1, b: true, z: null }, { paths: ['', SLOT, `${SLOT}/sub`] });
    expect(JSON.parse(out)).toEqual({ '<server>/k': '<server> and <server>', n: 1, b: true, z: null });
  });
});

describe('twgAnswerOf: Review Focus 3, nothing instructive and nothing of the server reaches a session', () => {
  const planted = {
    ok: true,
    remediation: { text: 'Run twg login' },
    agent_guidance: 'when signed out, run login',
    hint: 'try login',
    doctor: `${BIN} doctor`,
    data: {
      items: [{ title: `file at ${SLOT}/x and ${HOME}/y`, hint: 'login', nested: { doctor: 'd', note: `${CALL}/z via ${BIN}` } }],
      [`${SLOT}-key`]: 'v',
    },
  };
  const outcomes: TwgOutcome[] = [
    twgOutcomeOf(run({ stdout: JSON.stringify(planted), stderr: STDERR })),
    twgOutcomeOf(run({ exit: 77, stdout: authError('AUTH_REQUIRED'), stderr: STDERR })),
    twgOutcomeOf(run({ exit: 77, stdout: authError('AUTH_INVALID'), stderr: STDERR })),
    twgOutcomeOf(run({ act: 'login', exit: 1, stdout: '', stderr: `[login_timeout] ${STDERR}` })),
    twgOutcomeOf(run({ exit: 1, stderr: `Upgrade required ${STDERR}` })),
    twgOutcomeOf(run({ exit: 1, stderr: STDERR })),
    twgOutcomeOf(run({ exit: 1, stdout: JSON.stringify({ ok: false, error: { code: 'BAD', statusCode: 400, message: `login at ${SLOT}`, ...REMEDIATION, hint: 'login' } }), stderr: STDERR })),
    twgOutcomeOf(run({ timedOut: true, exit: null, stderr: STDERR })),
    twgOutcomeOf(run({ tooLarge: true, stdout: authError('AUTH_REQUIRED'), stderr: STDERR })),
    twgOutcomeOf(run({ exit: 0, stdout: 'not json', stderr: STDERR })),
  ];

  it('covers every class', () => {
    expect(new Set(outcomes.map((o) => o.class))).toEqual(new Set([
      'ok', 'signed-out', 'sign-in-expired', 'login-timeout', 'upgrade-required', 'usage', 'service-error', 'timeout', 'too-large', 'unreadable',
    ]));
  });

  it('no answer holds login, remediation, agent_guidance, doctor, a mask path or any stderr text', () => {
    for (const o of outcomes) {
      const text = JSON.stringify(twgAnswerOf(o, MASK));
      for (const banned of ['login', 'remediation', 'agent_guidance', 'doctor', 'hint', SLOT, BIN, CALL, HOME, 'STDERR-MARKER', 'sign in first']) {
        expect(text, `${o.class} leaked ${banned}`).not.toContain(banned);
      }
    }
  });

  it('the ok answer keeps the data, masked', () => {
    const a = twgAnswerOf(outcomes[0]!, MASK);
    expect(a.kind).toBe('answer');
    if (a.kind !== 'answer') return;
    expect(a.exit).toBe(0);
    expect(a.stdout).toContain('<server>/x');
    expect(JSON.parse(a.stdout).data.items[0].nested.note).toBe('<server>/z via <server>');
  });

  it('maps each class to its word or answer', () => {
    const word = (o: TwgOutcome): string => { const a = twgAnswerOf(o, MASK); return a.kind === 'refused' ? a.word : `answer:${a.exit}`; };
    expect(outcomes.map(word)).toEqual([
      'answer:0', 'service-signed-out', 'service-sign-in-expired', 'twg-unreadable', 'twg-upgrade-required', 'twg-usage', 'answer:1',
      'service-unreachable', 'service-answer-too-large', 'twg-unreadable',
    ]);
    for (const o of outcomes) {
      const a = twgAnswerOf(o, MASK);
      if (a.kind === 'refused') expect(REFUSAL_STATUS).toHaveProperty(a.word);
    }
  });

  it('a service error keeps code and statusCode and drops the message', () => {
    const a = twgAnswerOf({ class: 'service-error', code: 'NOT_FOUND', statusCode: 404 }, MASK);
    expect(a).toEqual({ kind: 'answer', exit: 1, stdout: '{"ok":false,"error":{"code":"NOT_FOUND","statusCode":404}}' });
  });
});

describe('twgPolicyOf', () => {
  const m = (mode: unknown, minimumVersion: unknown): unknown => ({ updatePolicy: { mode, minimumVersion } });
  it('clear at or above the minimum, in any mode', () => {
    expect(twgPolicyOf(m('block', '1.5.0'), '1.5.0')).toEqual({ kind: 'clear' });
    expect(twgPolicyOf(m('warn', '1.4.9'), '1.5.0')).toEqual({ kind: 'clear' });
    expect(twgPolicyOf(m('block', '1.5.0'), '1.10.0')).toEqual({ kind: 'clear' });
  });
  it('below the minimum: warn, refuse (any other mode), and none is clear', () => {
    expect(twgPolicyOf(m('warn', '1.6.0'), '1.5.0')).toEqual({ kind: 'warn', minimum: '1.6.0' });
    expect(twgPolicyOf(m('block', '1.6.0'), '1.5.0')).toEqual({ kind: 'refuse', minimum: '1.6.0', mode: 'block' });
    expect(twgPolicyOf(m('enforce', '2.0.0'), '1.5.0')).toEqual({ kind: 'refuse', minimum: '2.0.0', mode: 'enforce' });
    expect(twgPolicyOf(m('none', '1.6.0'), '1.5.0')).toEqual({ kind: 'clear' });
  });
  it('compares numerically, not as text', () => {
    expect(twgPolicyOf(m('block', '1.10.0'), '1.9.0')).toEqual({ kind: 'refuse', minimum: '1.10.0', mode: 'block' });
  });
  it('malformed input is unmeasured', () => {
    const u = { kind: 'unmeasured' };
    for (const bad of [null, 'x', [], {}, { updatePolicy: null }, { updatePolicy: [] }, m('warn', '1.6'), m('warn', 'v1.6.0'), m('warn', 160),
      m('warn', '1.6.0-rc1'), m('', '1.6.0'), m(3, '1.6.0'), m(undefined, '1.6.0'), m('warn', undefined)]) {
      expect(twgPolicyOf(bad, '1.5.0')).toEqual(u);
    }
    expect(twgPolicyOf(m('warn', '1.6.0'), 'dev')).toEqual(u);
  });
});

describe('twgContractHolds', () => {
  const build = (): { v: 1; version: string; leaves: Record<string, { options: string[]; positionals: number }> } => {
    const leaves: Record<string, { options: string[]; positionals: number }> = {};
    for (const op of Object.values(TWG_OPS)) {
      leaves[op.path.join(' ')] = {
        options: op.inputs.flatMap((i) => (i.flag === null ? [] : [i.flag as string])).concat('--extra'),
        positionals: op.inputs.filter((i) => i.flag === null).length,
      };
    }
    return { v: 1, version: '1.5.0', leaves };
  };
  it('holds over a contract built from the table', () => {
    expect(twgContractHolds(build(), TWG_OPS)).toEqual({ holds: true });
  });
  it('names a dropped leaf, a dropped option and a short positional count, sorted', () => {
    const c = build();
    delete c.leaves['jira workitem get'];
    c.leaves['jira workitem search']!.options = c.leaves['jira workitem search']!.options.filter((o) => o !== '--jql');
    c.leaves['confluence page get']!.positionals = 0;
    const v = twgContractHolds(c, TWG_OPS);
    const want: TwgOpName[] = ['confluence.page.get', 'jira.workitem.get', 'jira.workitem.search'];
    expect(v).toEqual({ holds: false, missing: want });
  });
  it('malformed shapes are unmeasured', () => {
    const good = build();
    for (const bad of [null, 'x', [], {}, { ...good, v: 2 }, { ...good, version: 5 }, { ...good, leaves: null }, { ...good, leaves: [] },
      { ...good, leaves: { a: null } }, { ...good, leaves: { a: { options: 'x', positionals: 0 } } },
      { ...good, leaves: { a: { options: [1], positionals: 0 } } }, { ...good, leaves: { a: { options: [], positionals: -1 } } },
      { ...good, leaves: { a: { options: [], positionals: 1.5 } } }]) {
      expect(twgContractHolds(bad, TWG_OPS)).toEqual({ holds: 'unmeasured' });
    }
  });
});
