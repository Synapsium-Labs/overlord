// D-8289 (plan docs/superpowers/plans/2026-11-11-new-build-capture.md): Settings › Automation › Test box's Claude Code builds in
// jsdom. The list is read at the fetch (`GET /api/testbox/builds`), each row says its verdict in words, a failure carries its
// replay output and Capture again, and the write is held at the fetch: `{build}` and nothing else, the answer installed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { BuildLoginRefusalTry, ClaudeBuildRecord } from '../../../shared/claudeBuildTrust';
import { captureAgainPlan, type OwnListsRow } from '../../../shared/ownListsLane';
import { TESTBOX_BUILDS_TEXT, TestBoxBuilds, buildVerdict, captureAgainLine, readOwnListsGivenUp } from './TestBoxBuilds';
import { TESTBOX_UNANSWERED } from './testboxFailure';

const T = TESTBOX_BUILDS_TEXT;
const rec = (build: string, over: Partial<ClaudeBuildRecord> = {}): ClaudeBuildRecord => ({
  build, source: 'fleet', capture: 'queued', cwd: false, seenAt: Date.now() - 3_600_000, attempts: 0, lastAttemptAt: null,
  notSent: null, verdictAt: null, output: null, fails: 0, ...over,
});
const BUILDS: ClaudeBuildRecord[] = [
  rec('2.1.321', { capture: 'fail', attempts: 1, verdictAt: 1, fails: 3, output: 'replay: 1 failed\nStop: the field background is missing' }),
  rec('2.1.320', { attempts: 2 }),
  rec('2.1.310', { capture: 'pass', cwd: false, attempts: 1 }),
  rec('2.1.302', { source: 'rig', capture: 'pass', cwd: true, seenAt: 0, verdictAt: 0 }),
];
/** The fleet's builds: a session runs every build these cases list (overlord wave 197 reads the newest try among them only). */
const RUN = ['2.1.302', '2.1.310', '2.1.312', '2.1.320', '2.1.321', '2.1.329', '2.1.330', '2.1.346'];

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const rowOf = (build: string): HTMLElement => document.querySelector<HTMLElement>(`[data-build="${build}"]`)!;

function stub(answer: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) => { calls.push({ url: String(url), init }); return answer(String(url), init); }));
  return calls;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the build list (D-8289)', () => {
  it('every build in its row, newest first, with its verdict and where it came from', async () => {
    stub(() => json({ ok: true, claudeBuilds: BUILDS }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    const list = screen.getByRole('list', { name: T.title });
    // The newest trusted build stays in the list; the older one is folded (below), still drawn in its row.
    expect(within(list).getAllByRole('listitem').map((li) => li.getAttribute('data-build'))).toEqual(['2.1.321', '2.1.320', '2.1.310']);
    expect(document.querySelector('[data-testbox="builds-older"]')).toContainElement(rowOf('2.1.302'));
    expect(rowOf('2.1.302')).toHaveTextContent(T.trusted);
    expect(rowOf('2.1.302')).toHaveTextContent(T.rig);
    expect(rowOf('2.1.310')).toHaveTextContent(T.trustedNoCwd);
    expect(rowOf('2.1.320')).toHaveTextContent(T.queuedSent(2));
    expect(rowOf('2.1.320')).toHaveTextContent(/First seen on the fleet .* ago/);
    expect(rowOf('2.1.321')).toHaveTextContent(T.failed);
  });

  it('only a failed build carries its output and Capture again', async () => {
    stub(() => json({ ok: true, claudeBuilds: BUILDS }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(within(rowOf('2.1.321')).getByText(T.output)).toBeInTheDocument();
    expect(rowOf('2.1.321').querySelector('pre')?.textContent).toBe('replay: 1 failed\nStop: the field background is missing');
    expect(within(rowOf('2.1.321')).getByRole('button', { name: T.again })).toBeEnabled();
    for (const b of ['2.1.320', '2.1.310', '2.1.302']) expect(within(rowOf(b)).queryByRole('button')).toBeNull();
  });

  it('Capture again posts {build} and nothing else, and installs the answer', async () => {
    const calls = stub((url) => (url.endsWith('/capture')
      ? json({ ok: true, claudeBuilds: [rec('2.1.321', { attempts: 1 }), ...BUILDS.slice(1)] })
      : json({ ok: true, claudeBuilds: BUILDS })));
    render(<TestBoxBuilds band="phone" versions={RUN} />);
    await settle();
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    const sent = calls.filter((c) => c.url.endsWith('/api/testbox/builds/capture'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.init?.method).toBe('POST');
    expect(JSON.parse(String(sent[0]!.init?.body))).toEqual({ build: '2.1.321' });
    expect(rowOf('2.1.321')).toHaveTextContent(T.queuedSent(1));
    expect(screen.getByText(T.queuedAgain)).toBeInTheDocument();
  });

  it('Capture again says the build goes only while a session runs it, never just "on the next pass" (slug capture-queue-sends-run-builds-only)', async () => {
    stub((url) => (url.endsWith('/capture')
      ? json({ ok: true, claudeBuilds: [rec('2.1.321'), ...BUILDS.slice(1)] })
      : json({ ok: true, claudeBuilds: BUILDS })));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    // The words are the page's one copy (the literal census refuses a second spelling); the pattern pins what they promise.
    expect(screen.getByText(T.queuedAgain)).toBeInTheDocument();
    expect(T.queuedAgain).toMatch(/^Queued again: the test box gets it on the next pass while a session runs this build\.$/);
  });

  it('a refusal says the server\'s detail, and the list stays as it was', async () => {
    stub((url) => (url.endsWith('/capture')
      ? json({ ok: false, error: 'conflict', detail: 'build 2.1.321 has not failed its capture' }, 409)
      : json({ ok: true, claudeBuilds: BUILDS })));
    render(<TestBoxBuilds band="wide" versions={RUN} />);
    await settle();
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    expect(screen.getByText('build 2.1.321 has not failed its capture')).toBeInTheDocument();
    expect(rowOf('2.1.321')).toHaveTextContent(T.failed);
  });

  it('a capture that gets no answer (the fetch rejects) says so in the answer tone, never the raw error', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
      if (String(url).endsWith('/capture')) throw new TypeError('Failed to fetch');
      return json({ ok: true, claudeBuilds: BUILDS });
    }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    const said = screen.getByText(TESTBOX_UNANSWERED);
    expect(said).not.toHaveClass('settings-catalogue--amber');
    expect(screen.queryByText(/Failed to fetch/)).toBeNull();
  });

  it('a Capture again that lands clears the could-not-be-read note with the fresh list', async () => {
    let reads = 0;
    let captures = 0;
    stub((url) => {
      if (url.endsWith('/capture')) {
        captures += 1;
        return captures === 1
          ? json({ ok: false, error: 'conflict', detail: 'not now' }, 409)
          : json({ ok: true, claudeBuilds: [rec('2.1.321', { attempts: 1 }), ...BUILDS.slice(1)] });
      }
      reads += 1;
      return reads === 1 ? json({ ok: true, claudeBuilds: BUILDS }) : json({ ok: true, claudeBuilds: 'garbled' });
    });
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    await settle();
    expect(screen.getByText(T.unread)).toBeInTheDocument();
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    expect(screen.getByText(T.queuedAgain)).toBeInTheDocument();
    expect(screen.queryByText(T.unread)).toBeNull();
  });

  it('older trusted builds fold behind one closed disclosure; the newest trusted and every untrusted build stay out', async () => {
    const many = [
      rec('2.1.330', { lastAttemptAt: 9, notSent: 'no-runner' }),
      rec('2.1.321', { capture: 'fail', attempts: 1, verdictAt: 1, output: 'x' }),
      rec('2.1.320', { attempts: 2 }),
      rec('2.1.312', { capture: 'pass', cwd: true, attempts: 1 }),
      rec('2.1.310', { capture: 'pass', cwd: false, attempts: 1 }),
      rec('2.1.302', { source: 'rig', capture: 'pass', cwd: true, seenAt: 0, verdictAt: 0 }),
    ];
    stub(() => json({ ok: true, claudeBuilds: many }));
    render(<TestBoxBuilds band="phone" versions={RUN} />);
    await settle();
    const list = screen.getByRole('list', { name: T.title });
    expect(within(list).getAllByRole('listitem').map((li) => li.getAttribute('data-build'))).toEqual(['2.1.330', '2.1.321', '2.1.320', '2.1.312']);
    const fold = document.querySelector<HTMLDetailsElement>('[data-testbox="builds-older"]')!;
    expect(fold).not.toBeNull();
    expect(fold.open).toBe(false);
    expect(within(fold).getByText(T.older(2))).toBeInTheDocument();
    expect([...fold.querySelectorAll('[data-build]')].map((e) => e.getAttribute('data-build'))).toEqual(['2.1.310', '2.1.302']);
    expect(list.contains(fold)).toBe(false);
  });

  it('one trusted build folds nothing', async () => {
    stub(() => json({ ok: true, claudeBuilds: BUILDS.slice(0, 3) }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(document.querySelector('[data-testbox="builds-older"]')).toBeNull();
    expect(T.older(1)).toBe('Show 1 older trusted build');
  });

  it('a read the wire reader refuses says so, never an empty list', async () => {
    stub(() => json({ ok: true, claudeBuilds: [{ build: '2.1.321', capture: 'maybe' }] }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(screen.getByText(T.unread)).toBeInTheDocument();
    expect(screen.queryByText(T.empty)).toBeNull();
  });

  it('buildVerdict: amber only for a failure', () => {
    expect(BUILDS.map((b) => buildVerdict(b).amber)).toEqual([true, false, false, false]);
    expect(buildVerdict(rec('2.1.330')).text).toBe(T.queued);
  });

  it('a failure ccrc tries again by itself says so, with its count, and is not amber; at the ceiling it is (slug capture-retry-ceiling)', async () => {
    expect(buildVerdict(rec('2.1.321', { capture: 'fail', verdictAt: 1, fails: 1 }))).toEqual({ text: 'Capture failed (1 of 3): ccrc tries again by itself while a session runs it', amber: false });
    expect(buildVerdict(rec('2.1.321', { capture: 'fail', verdictAt: 1, fails: 2 })).amber).toBe(false);
    expect(buildVerdict(rec('2.1.321', { capture: 'fail', verdictAt: 1, fails: 3 }))).toEqual({ text: T.failed, amber: true });
    stub(() => json({ ok: true, claudeBuilds: [rec('2.1.321', { capture: 'fail', attempts: 1, verdictAt: 1, fails: 1, output: 'x' })] }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.321')).toHaveTextContent(T.failedRetrying(1));
    expect(within(rowOf('2.1.321')).getByRole('button', { name: T.again }), 'Capture again stays as a manual option').toBeInTheDocument();
  });

  it('a failed row with no count (an older server) says only that it failed, amber, and never that ccrc stopped retrying (review 3234 F15)', () => {
    expect(buildVerdict(rec('2.1.321', { capture: 'fail', verdictAt: 1, fails: 0 }))).toEqual({ text: T.failedUncounted, amber: true });
    expect(T.failedUncounted).not.toContain('retrying');
  });

  it('a row queued again by itself keeps its last replay output behind the disclosure, with no Capture again (review 3234 F12)', async () => {
    stub(() => json({ ok: true, claudeBuilds: [rec('2.1.321', { attempts: 1, verdictAt: 1, fails: 1, output: 'replay: 1 failed' }), rec('2.1.320')] }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.321')).toHaveTextContent('replay: 1 failed');
    expect(within(rowOf('2.1.321')).queryByRole('button', { name: T.again })).toBeNull();
    expect(rowOf('2.1.320')).not.toHaveTextContent(T.output);
  });

  it('a build the queue could not send says so, never "sent N times", and the card says no build can be captured', async () => {
    const blocked = [rec('2.1.330', { lastAttemptAt: 9, notSent: 'no-runner' }), rec('2.1.329', { lastAttemptAt: 5, notSent: 'no-runner' }), ...BUILDS.slice(2)];
    stub(() => json({ ok: true, claudeBuilds: blocked }));
    render(<TestBoxBuilds band="phone" versions={RUN} />);
    await settle();
    for (const b of ['2.1.330', '2.1.329']) {
      // The card says why once; each row says only that it was not sent.
      expect(rowOf(b)).toHaveTextContent(T.notSentSaid);
      expect(rowOf(b)).not.toHaveTextContent(T.notSent['no-runner']);
      expect(rowOf(b)).not.toHaveTextContent(/sent \d+ time/);
    }
    expect(buildVerdict(blocked[0]!)).toEqual({ text: T.notSent['no-runner'], amber: true });
    expect(buildVerdict(blocked[0]!, 'no-runner')).toEqual({ text: T.notSentSaid, amber: true });
    expect(document.querySelectorAll('[data-testbox="builds-blocked"]')).toHaveLength(1);
    expect(document.querySelector('[data-testbox="builds-blocked"]')).toHaveTextContent(T.blocked['no-runner']);
  });

  it('a row not sent for a reason the card does not say keeps its own reason', async () => {
    stub(() => json({ ok: true, claudeBuilds: [
      rec('2.1.330', { lastAttemptAt: 9, notSent: 'no-runner' }), rec('2.1.329', { lastAttemptAt: 5, notSent: 'no-test-box' }),
    ] }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.330')).toHaveTextContent(T.notSentSaid);
    expect(rowOf('2.1.330')).not.toHaveTextContent(T.notSent['no-runner']);
    expect(rowOf('2.1.329')).toHaveTextContent(T.notSent['no-test-box']);
  });

  it('no test box answering is said the same way; a queue that sends its jobs shows no such note', async () => {
    stub(() => json({ ok: true, claudeBuilds: [rec('2.1.330', { lastAttemptAt: 9, notSent: 'no-test-box' })] }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.330')).toHaveTextContent(T.notSentSaid);
    expect(rowOf('2.1.330')).not.toHaveTextContent(T.notSent['no-test-box']);
    expect(document.querySelector('[data-testbox="builds-blocked"]')).toHaveTextContent(T.blocked['no-test-box']);
    cleanup();
    stub(() => json({ ok: true, claudeBuilds: BUILDS }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(document.querySelector('[data-testbox="builds-blocked"]')).toBeNull();
  });

  // Overlord wave 197 (capture-new-builds-stall): for ten days the box refused the admin lane's login, and this card said the
  // copy failed and ccrc would try again within the hour. The refusal now says what it is and what the operator does.
  it('a refused admin login is never a failed copy ccrc retries: it names the refusal and the card\'s access line', async () => {
    stub(() => json({ ok: true, claudeBuilds: [rec('2.1.346', { lastAttemptAt: 9, notSent: 'admin-login-refused' }), ...BUILDS.slice(2)] }));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    const said = document.querySelector('[data-testbox="builds-blocked"]')!;
    expect(said).toHaveTextContent(T.blocked['admin-login-refused']);
    expect(T.blocked['admin-login-refused']).not.toBe(T.blocked['copy-failed']);
    expect(T.blocked['admin-login-refused']).not.toMatch(/tries again within the hour/);
    expect(T.blocked['admin-login-refused']).toMatch(/refused/);
    expect(T.blocked['admin-login-refused']).toMatch(/access line/);
    expect(T.blocked['admin-login-refused']).toMatch(/connect/i);
    expect(T.notSent['admin-login-refused']).not.toBe(T.notSent['copy-failed']);
    expect(rowOf('2.1.346')).toHaveTextContent(T.notSentSaid);
  });

  it('each refused login names its own remedy, never a retry (fix round 1 F4)', () => {
    const words = ['admin-login-refused', 'admin-host-key-changed', 'admin-host-key-unknown'] as const;
    for (const w of words) {
      expect(T.blocked[w], w).not.toMatch(/tries again within the hour/);
      expect(T.blocked[w], w).toMatch(/no other step/);
    }
    expect(T.blocked['admin-host-key-changed']).toMatch(/new fingerprint/);
    expect(T.blocked['admin-host-key-unknown']).toMatch(/no pinned host key/);
    // A host key nobody pinned is not cleared by the access line.
    for (const w of ['admin-host-key-changed', 'admin-host-key-unknown'] as const) expect(T.blocked[w], w).not.toMatch(/access line/);
    expect(new Set(words.map((w) => T.blocked[w])).size).toBe(3);
    expect(new Set(words.map((w) => T.notSent[w])).size).toBe(3);
  });

  it('a refusal at a build no session runs is never named, once the newest try was queued again (fix round 1 F2)', async () => {
    // 2.1.345 was refused during an outage and the fleet no longer runs it; 2.1.346, the build it runs, was queued again.
    const records = [rec('2.1.345', { lastAttemptAt: 5, notSent: 'admin-login-refused' }), rec('2.1.346', { attempts: 1, fails: 1 })];
    stub(() => json({ ok: true, claudeBuilds: records }));
    const seen: (string | null)[] = [];
    render(<TestBoxBuilds band="laptop" versions={['2.1.346']} onLoginRefusal={(r) => seen.push(r?.word ?? null)} />);
    await settle();
    expect(document.querySelector('[data-testbox="builds-blocked"]')).toBeNull();
    expect(seen.at(-1), 'the section hears no refusal, so the card shows no block').toBeNull();
    cleanup();
    // The control: were the fleet still running 2.1.345, its refusal is the newest try.
    render(<TestBoxBuilds band="laptop" versions={['2.1.345', '2.1.346']} />);
    await settle();
    expect(document.querySelector('[data-testbox="builds-blocked"]')).toHaveTextContent(T.blocked['admin-login-refused']);
  });

  it('tells the section what the newest try says, and again when a fresh list says otherwise', async () => {
    const failed = rec('2.1.321', { capture: 'fail', attempts: 1, verdictAt: 1, fails: 3, output: 'replay: 1 failed' });
    stub((url) => (url.endsWith('/capture')
      ? json({ ok: true, claudeBuilds: [rec('2.1.346', { lastAttemptAt: 99, attempts: 1 }), rec('2.1.321', { attempts: 1 })] })
      : json({ ok: true, claudeBuilds: [rec('2.1.346', { lastAttemptAt: 9, notSent: 'admin-login-refused' }), failed] })));
    const seen: (BuildLoginRefusalTry | null)[] = [];
    render(<TestBoxBuilds band="laptop" versions={RUN} onLoginRefusal={(r) => seen.push(r)} />);
    await settle();
    expect(seen.at(-1), 'the try rides with the word (fix round 2 F1)').toEqual({ word: 'admin-login-refused', build: '2.1.346', at: 9 });
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    expect(seen.at(-1)).toBeNull();
    expect(seen.filter((r) => r !== null), 'said once per change, not once per render').toHaveLength(1);
  });

  it('a newer try refused the same way is said again, with its own stamp (fix round 2 F1)', async () => {
    const failed = rec('2.1.321', { capture: 'fail', attempts: 1, verdictAt: 1, fails: 3, output: 'replay: 1 failed' });
    const refusedAt = (at: number): ClaudeBuildRecord => rec('2.1.346', { lastAttemptAt: at, notSent: 'admin-login-refused' });
    stub((url) => json({ ok: true, claudeBuilds: url.endsWith('/capture') ? [refusedAt(20), failed] : [refusedAt(9), failed] }));
    const seen: (BuildLoginRefusalTry | null)[] = [];
    const hear = (r: BuildLoginRefusalTry | null): void => { seen.push(r); };
    const view = render(<TestBoxBuilds band="laptop" versions={RUN} onLoginRefusal={hear} />);
    await settle();
    view.rerender(<TestBoxBuilds band="laptop" versions={RUN} onLoginRefusal={hear} />);
    await settle();
    expect(seen.filter((r) => r !== null).map((r) => r!.at), 'a render of the same try says nothing new').toEqual([9]);
    fireEvent.click(within(rowOf('2.1.321')).getByRole('button', { name: T.again }));
    await settle();
    expect(seen.at(-1)).toEqual({ word: 'admin-login-refused', build: '2.1.346', at: 20 });
  });
});

// Own lists W3 step 1: the builds read carries `ownLists`, and a build whose own-lists capture ccrc stopped asking for (the lane's
// retry bound) says so in plain words and offers Capture again, which resets it.
describe('a given-up own-lists capture', () => {
  const view = (build: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
    build, word: null, version: null, at: null, attempts: 3, lastAttemptAt: 1, notSent: null, faults: 3, givenUp: true, ...over,
  });
  const read = (ownLists: unknown, builds: ClaudeBuildRecord[] = BUILDS): Response => json({ ok: true, claudeBuilds: builds, ownLists });

  it('says so in plain words on that build\'s row, and the row offers Capture again; other rows say nothing new', async () => {
    stub(() => read([view('2.1.310')]));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.310')).toHaveTextContent(T.ownListsGivenUp(3));
    expect(T.ownListsGivenUp(3)).toMatch(/stopped asking the test box for the Overlord's own lists of this build after 3 tries with no answer/);
    expect(T.ownListsGivenUp(3)).toMatch(/Capture again asks again/);
    expect(within(rowOf('2.1.310')).getByRole('button', { name: T.again })).toBeEnabled();
    for (const b of ['2.1.320', '2.1.302']) {
      expect(rowOf(b)).not.toHaveTextContent(/own lists/);
    }
    expect(within(rowOf('2.1.320')).queryByRole('button')).toBeNull();
  });

  // Review 6176 F4: the answer's `detail` is the server's own sentence (`captureAgainPlan`'s words), which for an own-lists-only
  // reset says the capture also goes while it is the newest trusted build; the console says that, not the trust sentence.
  it('Capture again posts {build}, says the answer\'s detail, and the answer\'s own-lists view takes the words away', async () => {
    const given: OwnListsRow = {
      build: '2.1.310', digest: 'd'.repeat(64), role: 'overlord', version: null, word: null, skills: null, agents: null, builtInTypes: null,
      evidence: null, at: null, attempts: 3, lastAttemptAt: 1, notSent: null, faults: 3, faultVersion: 'v1', unreads: 0, unreadVersion: null,
    };
    const plan = captureAgainPlan('2.1.310', { capture: 'pass' }, given, 'v1');
    if (plan.kind !== 'act' || plan.requeueTrust || !plan.resetOwnLists) throw new Error('the fixture is not an own-lists-only reset');
    const calls = stub((url) => (url.endsWith('/capture')
      ? json({ ok: true, claudeBuilds: BUILDS, ownLists: [view('2.1.310', { faults: 0, givenUp: false, attempts: 3 })], detail: plan.words })
      : read([view('2.1.310')])));
    render(<TestBoxBuilds band="phone" versions={RUN} />);
    await settle();
    fireEvent.click(within(rowOf('2.1.310')).getByRole('button', { name: T.again }));
    await settle();
    const sent = calls.filter((c) => c.url.endsWith('/api/testbox/builds/capture'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.init?.method).toBe('POST');
    expect(JSON.parse(String(sent[0]!.init?.body))).toEqual({ build: '2.1.310' });
    expect(screen.getByText(captureAgainLine({ detail: plan.words }))).toBeInTheDocument();
    expect(captureAgainLine({ detail: plan.words })).toMatch(/^Build 2\.1\.310 is queued for its own-lists capture again: .* or it is the newest trusted build\.$/);
    expect(screen.queryByText(T.queuedAgain)).toBeNull();
    expect(rowOf('2.1.310')).not.toHaveTextContent(/stopped asking/);
    expect(within(rowOf('2.1.310')).queryByRole('button')).toBeNull();
  });

  it('a build that also failed its trust capture keeps one Capture again, and says both', async () => {
    stub(() => read([view('2.1.321', { faults: 1 })]));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.321')).toHaveTextContent(T.failed);
    expect(rowOf('2.1.321')).toHaveTextContent(T.ownListsGivenUp(1));
    expect(T.ownListsGivenUp(1)).toContain('after 1 try with');
    expect(within(rowOf('2.1.321')).getAllByRole('button', { name: T.again })).toHaveLength(1);
  });

  it('an older server (no ownLists, or no givenUp in it) shows nothing new', async () => {
    for (const ownLists of [undefined, [], 'garbled', [{ build: '2.1.310', word: null, faults: 3 }], [view('2.1.310', { givenUp: 'yes' })]]) {
      stub(() => (ownLists === undefined ? json({ ok: true, claudeBuilds: BUILDS }) : read(ownLists)));
      render(<TestBoxBuilds band="laptop" versions={RUN} />);
      await settle();
      expect(rowOf('2.1.310'), JSON.stringify(ownLists)).not.toHaveTextContent(/stopped asking/);
      expect(within(rowOf('2.1.310')).queryByRole('button'), JSON.stringify(ownLists)).toBeNull();
      expect(rowOf('2.1.320')).not.toHaveTextContent(/stopped asking/);
      cleanup();
    }
  });

  // Review 6176 F1: a given-up row always sits on a trusted build, and the lane also asks for an OLDER trusted build a session
  // runs, so the operator must see it without opening the fold of older trusted builds.
  it('a given-up older trusted build is lifted out of the fold, with its words and Capture again; the fold keeps the rest', async () => {
    const many = [
      rec('2.1.321', { capture: 'fail', attempts: 1, verdictAt: 1, output: 'x' }),
      rec('2.1.312', { capture: 'pass', cwd: true, attempts: 1 }),
      rec('2.1.310', { capture: 'pass', cwd: false, attempts: 1 }),
      rec('2.1.302', { source: 'rig', capture: 'pass', cwd: true, seenAt: 0, verdictAt: 0 }),
    ];
    stub(() => read([view('2.1.310')], many));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    const list = screen.getByRole('list', { name: T.title });
    expect(within(list).getAllByRole('listitem').map((li) => li.getAttribute('data-build'))).toEqual(['2.1.321', '2.1.312', '2.1.310']);
    expect(within(list).getByText(T.ownListsGivenUp(3))).toBeVisible();
    expect(within(rowOf('2.1.310')).getByRole('button', { name: T.again })).toBeEnabled();
    const fold = document.querySelector<HTMLDetailsElement>('[data-testbox="builds-older"]')!;
    expect(fold.open).toBe(false);
    expect(within(fold).getByText(T.older(1))).toBeInTheDocument();
    expect([...fold.querySelectorAll('[data-build]')].map((e) => e.getAttribute('data-build'))).toEqual(['2.1.302']);
  });

  it('when the only older trusted build is the given-up one, nothing is folded', async () => {
    stub(() => read([view('2.1.302')]));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(document.querySelector('[data-testbox="builds-older"]')).toBeNull();
    expect(within(screen.getByRole('list', { name: T.title })).getByText(T.ownListsGivenUp(3))).toBeInTheDocument();
    expect(within(rowOf('2.1.302')).getByRole('button', { name: T.again })).toBeEnabled();
  });

  it('a view that is not given up shows nothing', async () => {
    stub(() => read([view('2.1.310', { givenUp: false, faults: 2 })]));
    render(<TestBoxBuilds band="laptop" versions={RUN} />);
    await settle();
    expect(rowOf('2.1.310')).not.toHaveTextContent(/stopped asking/);
    expect(within(rowOf('2.1.310')).queryByRole('button')).toBeNull();
  });

  it('captureAgainLine: the answer\'s detail as a sentence, or the trust sentence when the answer carries none it can say', () => {
    expect(captureAgainLine({ detail: 'build 2.1.310 is queued again' })).toBe('Build 2.1.310 is queued again.');
    expect(captureAgainLine({ detail: 'Queued.' })).toBe('Queued.');
    for (const answer of [{}, { detail: null }, { detail: 7 }, { detail: '' }, { detail: '   ' }, { detail: 'a\u0007b' }, { detail: 'x'.repeat(513) }, null, 'x']) {
      expect(captureAgainLine(answer), JSON.stringify(answer)).toBe(T.queuedAgain);
    }
  });

  it('readOwnListsGivenUp: the given-up builds with their faults, from a guarded read of the field', () => {
    expect([...readOwnListsGivenUp([view('2.1.310'), view('2.1.320', { givenUp: false }), view('2.1.330', { faults: 4 }), null, 7])])
      .toEqual([['2.1.310', 3], ['2.1.330', 4]]);
    expect(readOwnListsGivenUp(undefined).size).toBe(0);
    expect(readOwnListsGivenUp({ build: '2.1.310', givenUp: true, faults: 3 }).size).toBe(0);
    expect(readOwnListsGivenUp([view('2.1.310', { faults: -1 }), view('2.1.311', { faults: 1.5 }), view('2.1.312', { build: 4 })]).size).toBe(0);
  });
});
