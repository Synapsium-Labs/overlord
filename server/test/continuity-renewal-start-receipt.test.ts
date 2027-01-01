// A restart that already happened is never asked for again (#5670, wave 431): every try, the first included, reads the session's
// starts inside its own turn, right before the call, by the stored start's id and never by time or a window of rows. And a restart
// planned under one scope of renewal is not made under another (#6002).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callsMayHaveEnded } from '../src/continuity/renewalFeed.js';
import { conversationVerdict, lastVerdict, receiptOf, replacementVerdict, type PreCallVerdict } from '../src/continuity/renewalPreCall.js';
import { removeTmpFixtures } from './tmpHelpers.js';
import { ccd, LOST, PERIOD, targetWorld, uuidOf, type TargetWorld, type Who } from './renewalTargetWorld.js';

afterEach(() => { vi.restoreAllMocks(); });
afterEach(removeTmpFixtures);

/** The plan of this try: the first, or the second after a first whose answer was lost. */
async function planned(w: TargetWorld, tryN: 1 | 2) {
  const p = await w.owed();
  if (tryN === 1) return p;
  w.x.ccd = () => LOST; await w.act(p); expect(w.calls).toHaveLength(1); w.calls.length = 0; w.x.ccd = () => ccd(0);
  w.wait(PERIOD); const next = w.plan(); expect(next.map((a) => a.act)).toEqual([{ kind: 'renew', try: 2 }]);
  return next;
}
const lastTry = (w: TargetWorld) => w.claims().at(-1);
const answers = (w: TargetWorld) => w.claims().map((c) => c.answer);

describe.each(['coordinator', 'overlord'] as const)('a start recorded before the call: the %s', (who: Who) => {
  describe.each([1, 2] as const)('try %i', (tryN) => {
    // The act's turns on the session's queue: the claim and the seal, then the call.
    it.each<[string, (w: TargetWorld, start: () => void) => void]>([
      ['while the call waits its turn', (w, start) => { w.onTurn(2, start); }],
      ['between the plan and the claim', (w, start) => { w.onTurn(1, start); }],
    ])('is not made again when it lands %s', async (_when, arrange) => {
      for (const old of [false, true]) {
        const w = await targetWorld(who); const p = await planned(w, tryN);
        // Two hundred rows with a newer report stand before a start whose own report is older.
        if (old) for (let i = 0; i < 205; i += 1) w.report({ source: 'compact', uuid: uuidOf(1), at: w.now() + 1 });
        arrange(w, () => { w.begin(old ? w.now() - 1 : undefined); });
        await w.act(p);
        expect(w.calls).toEqual([]); expect(lastTry(w)).toEqual({ try: tryN, answer: 'start-recorded' });
        expect(w.logs.some((l) => l.includes(`try ${tryN} not made: a start is recorded`))).toBe(true);
        expect([w.items(), w.stays()]).toEqual([0, 0]);
        // The new conversation is the next generation, in this process and in a new one.
        w.x.full = false; await w.reopen(); for (let i = 0; i < 3 && w.gen().n === 1; i += 1) await w.go(PERIOD);
        expect(w.gen()).toMatchObject({ n: 2, state: 'carded' }); expect(w.calls).toEqual([]);
        w.close();
      }
    });

    it('is not made again when it lands during the step before the call', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN); let once = true;
      w.x.before = async () => { if (once) { once = false; w.begin(); } return { ok: true }; };
      await w.act(p);
      // A coordinator has no such step, so its call goes out.
      expect(w.calls).toHaveLength(who === 'overlord' ? 0 : 1);
      if (who === 'overlord') expect(lastTry(w)).toEqual({ try: tryN, answer: 'start-recorded' });
      w.close();
    });

    it('control: a compaction, a resume, a start of the same conversation and a neighbour\'s start each leave exactly one call', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN); const mine = uuidOf(1);
      for (let i = 0; i < 198; i += 1) w.report({ source: 'compact', uuid: mine });
      w.onTurn(2, () => { w.report({ source: 'compact', uuid: mine }); w.report({ source: 'resume', uuid: mine }); w.report({ uuid: mine }); w.report({ id: 'lane-a-project-b' }); });
      await w.act(p);
      expect(w.calls).toHaveLength(1); expect(lastTry(w)).toEqual({ try: tryN, answer: 'started' });
      w.close();
    });

    // A `/clear` or a resume of another conversation: the lane has not judged that start yet, and would end this generation for it.
    describe.each(['clear', 'resume'] as const)('another conversation begun by a %s, which the lane has not judged', (source) => {
      it.each([['this process', false], ['a new process', true]] as const)('holds the call with the try not used up, and the old generation ends by the normal rule, in %s', async (_n, fresh) => {
        for (const turn of [1, 2]) {
          const w = await targetWorld(who); const p = await planned(w, tryN); const before = answers(w).length; const old = w.gen().id;
          w.onTurn(turn, () => { w.begin(undefined, source); });
          await w.act(p);
          expect(w.calls).toEqual([]); expect(answers(w)).toHaveLength(tryN === 1 ? 0 : before); expect(answers(w)).not.toContain('start-recorded');
          expect(w.gen()).toMatchObject({ id: old, state: 'clearing', attempts: tryN }); expect([w.items(), w.stays()]).toEqual([0, 0]);
          expect(w.logs.some((l) => l.includes(`try ${tryN} waits: another conversation started (start `))).toBe(true);
          // Asked again before any pass, it waits again.
          await w.act(p); expect(w.calls).toEqual([]);
          if (fresh) await w.reopen();
          w.x.full = false; await w.go(PERIOD);
          expect(w.gen()).toMatchObject({ n: 2, state: 'carded' }); expect(w.calls).toEqual([]);
          expect(w.s.db.prepare('SELECT state, outcome FROM continuity_generations WHERE id = ?').get(old)).toEqual({ state: 'ended', outcome: source === 'clear' ? 'cleared' : 'woken' });
          w.close();
        }
      });
      it('holds no call once the lane has judged that start and left the generation standing', async () => {
        const w = await targetWorld(who); const p = await planned(w, tryN);
        // Reported under a conversation the registry does not name: the lane passes it over.
        w.report({ source, uuid: uuidOf(77) }); await w.act(p); expect(w.calls).toEqual([]);
        await w.go(PERIOD); expect(w.calls).toHaveLength(1); expect(lastTry(w)).toEqual({ try: tryN, answer: 'started' });
        w.close();
      });
    });

    // A `/clear` or a resume whose report is older than the generation's own start: the lane passes it over as late, and its place in
    // the starts moves past it. What the registry names is the other conversation all the same.
    describe.each(['clear', 'resume'] as const)('another conversation begun by a %s the lane passed over as late', (source) => {
      it.each([['this process', false], ['a new process', true]] as const)('is never restarted, and the renewal ends at its deadline as one not made, in %s', async (_n, fresh) => {
        const w = await targetWorld(who); const p = await planned(w, tryN); const before = answers(w).length; const old = w.gen();
        /** The generations ever begun. */
        const starts = (): number => (w.s.db.prepare('SELECT count(*) AS n FROM continuity_generations').get() as { n: number }).n;
        w.begin(old.startReportedAt - 1, source); if (fresh) await w.reopen();
        await w.go(PERIOD);
        expect(w.calls).toEqual([]);
        // The lane has judged that start, and the generation stands on its try.
        const at = w.s.generationsCursor('generations'); expect(at).toMatchObject({ ok: true, lastStartId: w.lastStart() });
        expect(w.gen()).toMatchObject({ id: old.id, state: 'clearing', attempts: tryN }); expect(answers(w)).toHaveLength(tryN === 1 ? 0 : before); expect(answers(w)).not.toContain('start-recorded');
        await w.act(p); expect(w.calls).toEqual([]);
        expect(w.logs.some((l) => l.includes(`try ${tryN} waits: the registry names another conversation`))).toBe(true);
        // Nothing but the deadline ends the wait, and it ends it once: no call, no new generation, and no renewal counted.
        w.x.full = false; w.wait(old.deadlineAt! - w.now() - 1); await w.pass(); expect(w.gen().state).toBe('clearing');
        w.wait(1); await w.pass();
        // After a lost answer the old conversation may be gone already, so that renewal is the degraded one.
        const ended = { id: old.id, state: tryN === 1 ? 'active' : 'degraded', n: 1 }; expect(w.gen()).toMatchObject(ended); expect(starts()).toBe(1);
        // A session that is still full is renewed again after the hold-off, and held again each time, for as long as that lasts.
        w.x.full = true; await w.go(60 * PERIOD); expect(w.calls).toEqual([]); expect(starts()).toBe(1);
        w.x.full = false; await w.go(10 * PERIOD); expect(w.calls).toEqual([]); expect(w.gen()).toMatchObject(ended);
        expect(answers(w)).not.toContain('started'); expect(answers(w)).not.toContain('start-recorded');
        w.close();
      });
    });
    it('is not made when the registry names another conversation and no start of it was reported, and is made once it names this one again', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN); const mine = w.uuid();
      w.onTurn(2, () => { w.name(uuidOf(77)); });
      await w.act(p); expect(w.calls).toEqual([]); expect(w.gen()).toMatchObject({ state: 'clearing', attempts: tryN }); expect([w.items(), w.stays()]).toEqual([0, 0]);
      w.name(mine); await w.go(PERIOD); expect(w.calls).toHaveLength(1); expect(lastTry(w)).toEqual({ try: tryN, answer: 'started' });
      w.close();
    });
    it.each([['has no row for the session', 'gone', 'the registry has no row for the session'], ['cannot be read', 'unreadable', "the registry's conversation could not be read"]] as const)(
      'waits when the registry %s, with the same try left to make', async (_n, how, words) => {
        const w = await targetWorld(who); const p = await planned(w, tryN); const mine = w.uuid();
        w.onTurn(2, () => { w.unregister(how); });
        await w.act(p); expect(w.calls).toEqual([]); expect(w.gen()).toMatchObject({ state: 'clearing', attempts: tryN }); expect([w.items(), w.stays()]).toEqual([0, 0]);
        expect(w.logs.some((l) => l.includes(`try ${tryN} waits: ${words}`))).toBe(true);
        w.name(mine); await w.go(PERIOD); expect(w.calls).toHaveLength(1);
        w.close();
      });
    it('waits when reading the registry throws, with the same try left to make', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN);
      w.x.reading = () => { w.x.reading = null; throw new Error('the link broke'); };
      await w.act(p); expect(w.calls).toEqual([]); expect(w.gen()).toMatchObject({ state: 'clearing', attempts: tryN });
      expect(w.logs.some((l) => l.includes(`try ${tryN} waits: the registry's conversation could not be read (the link broke)`))).toBe(true);
      await w.go(PERIOD); expect(w.calls).toHaveLength(1);
      w.close();
    });
    it('is not made when the other conversation begins while the registry is read', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN);
      w.x.reading = () => { w.x.reading = null; w.begin(undefined, 'clear'); };
      await w.act(p); expect(w.x.reading).toBeNull(); expect(w.calls).toEqual([]); expect(w.gen()).toMatchObject({ state: 'clearing', attempts: tryN });
      w.close();
    });

    it('waits when the lane\'s place in the starts cannot be read, with the same try left to make', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN);
      w.onTurn(2, () => { w.sql('ALTER TABLE continuity_cursor RENAME TO lost'); });
      await w.act(p); w.sql('ALTER TABLE lost RENAME TO continuity_cursor');
      expect(w.calls).toEqual([]); expect(w.gen()).toMatchObject({ state: 'clearing', attempts: tryN });
      await w.go(PERIOD); expect(w.calls).toHaveLength(1);
      w.close();
    });

    it('waits for a later pass when the starts cannot be read, with no failure and the same try left to make', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN); const before = answers(w).length;
      w.onTurn(2, () => { w.sql('ALTER TABLE continuity_starts RENAME TO starts_lost'); });
      await w.act(p);
      expect(w.calls).toEqual([]); expect(answers(w)).toHaveLength(tryN === 1 ? 0 : before);
      w.sql('ALTER TABLE starts_lost RENAME TO continuity_starts');
      expect(w.gen()).toMatchObject({ state: 'clearing', attempts: tryN }); expect([w.items(), w.stays()]).toEqual([0, 0]);
      expect(w.logs.some((l) => l.includes(`try ${tryN} waits: the receipt could not be read`))).toBe(true);
      await w.reopen(); await w.go(PERIOD);
      expect(w.calls).toHaveLength(1); expect(lastTry(w)).toEqual({ try: tryN, answer: 'started' });
      w.close();
    });

    it('waits when the start the renewal is counted from is not there, and the renewal still ends at its deadline', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN); const { startId, deadlineAt } = w.gen();
      w.sql(`PRAGMA foreign_keys = OFF; DELETE FROM continuity_starts WHERE id = ${startId}`);
      await w.act(p); expect(w.calls).toEqual([]);
      w.wait(deadlineAt! - w.now() - 1); await w.pass(); expect(w.gen().state).toBe('clearing');
      w.wait(1); await w.pass(); expect(w.gen().state).not.toBe('clearing'); expect(w.calls).toEqual([]);
      w.close();
    });

    it('is not made when renewal went off and on again since it was planned, though the switch reads live', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN);
      w.onTurn(2, () => { w.flip('off'); w.flip('live'); });
      await w.act(p);
      expect(w.calls).toEqual([]); expect(lastTry(w)).toEqual({ try: tryN, answer: 'refused' });
      expect(w.logs.some((l) => l.includes('renewal was switched off and on again since this renewal began'))).toBe(true);
      expect([w.items(), w.stays()]).toEqual([0, 0]);
      w.close();
    });

    it('is not made when the scope-change marker cannot be read', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN);
      w.onTurn(2, () => { w.sql('DELETE FROM renewal_scope_changes'); });
      await w.act(p); expect(w.calls).toEqual([]);
      w.close();
    });

    it('control: the same switch word written again changes nothing, and the call is made once', async () => {
      const w = await targetWorld(who); const p = await planned(w, tryN);
      w.onTurn(2, () => { w.flip('live'); });
      await w.act(p); expect(w.calls).toHaveLength(1);
      w.close();
    });
  });
});

describe('the conversation the registry names', () => {
  const rows = [{ id: 5, uuid: 'mine', source: 'startup' }, { id: 6, uuid: 'other', source: 'clear' }];
  it('is compared with the generation\'s own start, whatever started since', () => {
    expect(conversationVerdict({ ok: true, rows }, 5, { kind: 'measured', uuid: 'mine' })).toEqual({ go: true });
    expect(conversationVerdict({ ok: true, rows }, 5, { kind: 'measured', uuid: 'other' })).toMatchObject({ go: false, why: 'replaced' });
    expect(conversationVerdict({ ok: true, rows }, 5, { kind: 'measured', uuid: 'never seen' })).toMatchObject({ go: false, why: 'replaced' });
  });
  it('holds when either side cannot be read', () => {
    expect(conversationVerdict({ ok: true, rows }, 4, { kind: 'measured', uuid: 'mine' })).toMatchObject({ go: false, why: 'receipt-unread' });
    expect(conversationVerdict({ ok: false, detail: 'x' }, 5, { kind: 'measured', uuid: 'mine' })).toMatchObject({ go: false, why: 'receipt-unread' });
    expect(conversationVerdict({ ok: true, rows }, 5, { kind: 'absent' })).toMatchObject({ go: false, why: 'registry-unread' });
    expect(conversationVerdict({ ok: true, rows }, 5, { kind: 'unmeasured', detail: 'x' })).toMatchObject({ go: false, why: 'registry-unread' });
  });
});

describe('the order the last checks count in', () => {
  const no = (why: Extract<PreCallVerdict, { go: false }>['why']): PreCallVerdict => ({ go: false, why, detail: why });
  // From the one that says most about the renewal to the ones that only wait: a try is taken back when nothing else stops it.
  const ORDER = [['own', 'moved'], ['receipt', 'started'], ['renewal', 'off'], ['scope', 'off'], ['limit', 'limit'], ['receipt', 'receipt-unread'], ['replaced', 'replaced'], ['conversation', 'registry-unread']] as const;
  const go = { go: true } as const; const all = { own: go, receipt: go, renewal: go, scope: go, limit: go, replaced: go, conversation: go };
  it.each(ORDER.map((o, i) => [i, `${o[0]} ${o[1]}`] as const))('%i: %s comes before every later one', (i) => {
    const mine = no(ORDER[i]![1]);
    for (const later of ORDER.slice(i + 1).filter((o) => o[0] !== ORDER[i]![0])) expect(lastVerdict({ ...all, [later[0]]: no(later[1]), [ORDER[i]![0]]: mine }), later.join(' ')).toBe(mine);
    expect(lastVerdict({ ...all, [ORDER[i]![0]]: mine })).toBe(mine);
  });
  it('goes when nothing stops it', () => { expect(lastVerdict(all)).toEqual(go); });
  it('a recorded start settles the claim also when renewal went off meanwhile', async () => {
    const w = await targetWorld('coordinator'); const p = await planned(w, 1);
    w.onTurn(2, () => { w.begin(); w.flip('off'); });
    await w.act(p); expect(w.calls).toEqual([]); expect(lastTry(w)).toEqual({ try: 1, answer: 'start-recorded' });
    w.close();
  });
});

describe.each(['coordinator', 'overlord'] as const)('the claim of a call: the %s', (who) => {
  it.each([1, 2] as const)('try %i: stands, unanswered, before the call goes out, and with no claim stored there is no call', async (tryN) => {
    const w = await targetWorld(who); const p = await planned(w, tryN); const made = w.calls.length; const prior = answers(w); const seen: unknown[] = [];
    w.x.ccd = () => { seen.push(answers(w)); return ccd(0); };
    await w.act(p); expect(seen).toEqual([[...prior, null]]); expect(w.calls).toHaveLength(made + 1);
    w.close();
    const u = await targetWorld(who); const q = await planned(u, tryN); const before = u.calls.length;
    u.sql("CREATE TRIGGER t BEFORE INSERT ON continuity_renew_calls BEGIN SELECT RAISE(ABORT, 'x'); END");
    await u.act(q); expect(u.calls).toHaveLength(before); expect(u.logs.join('\n')).toContain(`try ${tryN} not made: its claim could not be written`);
    u.close();
  });

  it.each([1, 2] as const)('try %i: claimed by a process that died before the answer, it is never made again, here or after a restart', async (tryN) => {
    for (const fresh of [false, true]) {
      const w = await targetWorld(who); const p = await planned(w, tryN); const g = w.gen(); const made = w.calls.length;
      expect(w.s.claimRenewCall({ generationId: g.id, episode: g.enteredAt, try: tryN }, g.enteredAt)).toEqual({ ok: true, claimed: true });
      if (fresh) await w.reopen();
      await w.act(p); expect(w.calls).toHaveLength(made); expect(w.plan().filter((a) => a.act.kind === 'renew' && a.act.try === tryN)).toEqual([]);
      w.close();
    }
  });
});

describe('the claim of a call that was not made', () => {
  it('a claim that cannot be taken back stays unanswered, and that is said', async () => {
    const w = await targetWorld('coordinator'); const p = await planned(w, 1);
    w.onTurn(2, () => { w.sql("ALTER TABLE continuity_starts RENAME TO starts_lost; CREATE TRIGGER t BEFORE DELETE ON continuity_renew_calls BEGIN SELECT RAISE(ABORT, 'x'); END"); });
    await w.act(p);
    expect(w.calls).toEqual([]); expect(answers(w)).toEqual([null]);
    expect(w.logs.join('\n')).toContain("try 1's claim could not be taken back");
    w.close();
  });

  it('only an unanswered claim is taken back', async () => {
    const w = await targetWorld('coordinator'); await w.act(await planned(w, 1));
    const g = w.s.db.prepare('SELECT generationId, episode FROM continuity_renew_calls').get() as { generationId: number; episode: number };
    expect(w.s.releaseRenewCall({ generationId: g.generationId, episode: g.episode, try: 1 })).toEqual({ ok: true, released: false });
    expect(answers(w)).toEqual(['started']);
    w.close();
  });

  it('a recorded start says the old conversation may have ended', () => {
    expect(callsMayHaveEnded({ ok: true, calls: [{ answer: 'start-recorded' }] })).toBe(true);
    expect(callsMayHaveEnded({ ok: true, calls: [{ answer: 'refused' }] })).toBe(false);
  });
});

describe('a conversation that replaced this one, by the lane\'s place in the starts', () => {
  const row = (id: number, source: string, uuid: string) => ({ id, uuid, source });
  const rows = (...later: ReturnType<typeof row>[]) => ({ ok: true as const, rows: [row(5, 'startup', 'u5'), ...later] });
  const at = (lastStartId: number) => ({ ok: true as const, lastStartId });
  it.each<[string, ReturnType<typeof rows>, number, boolean]>([
    ['a /clear not judged yet', rows(row(6, 'clear', 'u6')), 5, false], ['a resume of another one not judged yet', rows(row(6, 'resume', 'u6')), 5, false],
    ['a fork not judged yet', rows(row(6, 'fork', 'u6')), 5, false], ['the older of two not judged yet', rows(row(8, 'resume', 'u5'), row(6, 'clear', 'u6')), 5, false],
    ['a /clear the lane judged', rows(row(6, 'clear', 'u6')), 6, true], ['a resume of the same one', rows(row(6, 'resume', 'u5')), 5, true],
    ['a compaction', rows(row(6, 'compact', 'u5')), 5, true], ['an older start', { ok: true, rows: [row(5, 'startup', 'u5'), row(4, 'clear', 'u4')] }, 3, true], ['nothing later', rows(), 5, true],
  ])('%s', (_n, starts, judged, go) => { expect(replacementVerdict(starts, 5, at(judged)).go).toBe(go); });
  it('what cannot be read waits', () => {
    expect(replacementVerdict({ ok: false, detail: 'locked' }, 5, at(5))).toMatchObject({ go: false, why: 'receipt-unread' });
    expect(replacementVerdict(rows(), 9, at(5))).toMatchObject({ go: false, why: 'receipt-unread' });
    expect(replacementVerdict(rows(), 5, { ok: false, detail: 'locked' })).toMatchObject({ go: false, why: 'receipt-unread' });
  });
});

describe('the receipt, by the stored start\'s id', () => {
  const row = (id: number, source: 'startup' | 'resume' | 'clear' | 'compact', uuid = `u${id}`) => ({ id, uuid, source });
  it('answers the newest fresh start after it, whatever order the rows come in', () => {
    expect(receiptOf({ ok: true, rows: [row(5, 'startup'), row(7, 'startup'), row(9, 'startup'), row(8, 'startup')] }, 5)).toEqual({ kind: 'started', startId: 9, uuid: 'u9' });
  });
  it('a missing start to count from is unreadable, never a start and never none', () => {
    expect(receiptOf({ ok: true, rows: [row(9, 'startup')] }, 5)).toMatchObject({ kind: 'unreadable' });
    expect(receiptOf({ ok: true, rows: [] }, 5)).toMatchObject({ kind: 'unreadable' });
    expect(receiptOf({ ok: false, detail: 'locked' }, 5)).toEqual({ kind: 'unreadable', detail: 'locked' });
  });
});
