// A renewal that ended with its session not verified (spec `docs/superpowers/specs/2026-12-26-renewal-checks-design.md`
// section 2, plan `docs/superpowers/plans/2026-12-26-renewal-checks.md`, slice `shown-questions`): a strict expected failure
// under its issued id. The implementation PR removes only the `.fails` marker.
//
// One additive, optional field rides the live generation, read by the field's one reader (`sessionGenerationOf`), with no
// change to the protocol number: `notVerified`, `{ why }`, a word for why the check was not measured. The server decides that a
// session is not verified and sends the field; the console only draws it. A server that does not send it, an older one or one
// whose session is verified, reads as today. The console draws the word in plain words. This case does not fix them: it asks that
// the row gives a sentence, never the word itself, that two different words read differently, and that a word this build does
// not know still reads as a sentence.
//
// The case is whole in itself, as the review gate reads a new test file. `must` holds its controls: a control that reads false
// is an unhandled rejection, which fails the run with the marker or without it. A fixture that throws is not told apart from the
// expected failure while the marker stands, so the case was also run with the marker off, where it stops on its last assertion. The
// renew door and the Overlord's reads are replaced by a `vi.fn` for the case and put back after it; nothing is renewed. Fixture
// ids only.
import { createElement, Fragment } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { reviveFleetSession, type FleetSession } from '../../shared/api';
import type { LadderWire } from '../../shared/overlord-ladder';
import type { SessionGeneration } from '../../shared/sessionGeneration';
import { api } from '../src/lib/api';
import { CommandLayer } from '../src/command/CommandLayer';
import { SessionFlows } from '../src/session/SessionFlows';
import { SessionHeader, useSessionHeaderView, type SessionHeaderProps } from '../src/session/SessionHeader';
import { OverviewSections } from '../src/inspector/OverviewSections';
import { useOverlordStore } from '../src/stores/overlord';

describe('a renewal whose session is not verified (strict expected failure until the implementation PR)', () => {
  // @promise OVD-S223
  it.fails('reads Renewed, not verified, with the reason, and neither Renewed nor Not restored', async () => {
    const must = (held: boolean, what: string): void => { if (!held) void Promise.reject(new Error(`control: ${what}`)); };
    const real = { renewNow: api.renewNow, serverCaps: api.serverCaps, overlordLadder: api.overlordLadder,
      overlordDesignation: api.overlordDesignation, overlordReadiness: api.overlordReadiness };
    try {
      type LiveFrame = Extract<SessionGeneration, { kind: 'live' }> & { readonly notVerified?: { readonly why: string } };
      const row = (id: string, role: string, generation: LiveFrame): FleetSession =>
        reviveFleetSession({ id, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w', status: 'idle',
          dialogPending: false, ultracode: false, role, generation })!;
      const Card = (p: SessionHeaderProps) => createElement(OverviewSections, { view: useSessionHeaderView(p) });
      const page = (s: FleetSession) => {
        const header: SessionHeaderProps = { session: s, status: 'idle', statusUpdatedAt: null, onInterrupt: vi.fn(), onBack: vi.fn() };
        const actions = { changeModel: vi.fn(), changeEffort: vi.fn(), openHistory: vi.fn(), moveAccount: vi.fn(), archive: vi.fn(),
          restore: vi.fn(), openTerminal: vi.fn(), reapWorkspace: vi.fn() };
        return createElement(Fragment, null, createElement(ToastHost), createElement(CommandLayer, { openNewSession: vi.fn() }),
          createElement(SessionFlows, { session: s, actions }, createElement(SessionHeader, header), createElement(Card, header)));
      };
      const renewRow = () => document.querySelector<HTMLButtonElement>('[data-section="overview"] button[data-command="session-renew"]');
      const rowWords = () => {
        const r = renewRow();
        const described = (r?.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x !== '')
          .map((x) => document.getElementById(x)?.textContent ?? '');
        return [r?.textContent ?? '', ...described].join(' ');
      };
      const settle = async () => { await act(async () => { await new Promise((x) => setTimeout(x, 0)); }); };
      const ladder = (effectiveRung: 'chat' | 'full'): LadderWire => {
        const held = effectiveRung === 'chat';
        return { ok: true, operatorRung: 'full', operatorRungSource: 'set', effectiveRung, latches: [], readBy: [], lastChange: null, rungs: [],
          binding: held ? [{ cause: 'generation-degraded', kind: 'condition', cap: 'chat', reading: 'standing', known: true }] : [],
          conditions: held ? [{ cause: 'generation-degraded', reading: 'standing', effect: { kind: 'cap', cap: 'chat' } }] : [] };
      };
      api.renewNow = vi.fn<typeof api.renewNow>(() => Promise.resolve({ ok: true, id: 1, shadow: false }));
      api.serverCaps = vi.fn<typeof api.serverCaps>(() => Promise.resolve({ caps: ['overlord-v1'] }));
      api.overlordDesignation = vi.fn<typeof api.overlordDesignation>(() => Promise.reject(new Error('not read in this case')));
      api.overlordReadiness = vi.fn<typeof api.overlordReadiness>(() => Promise.reject(new Error('not read in this case')));

      const read: { role: string; why: string; notVerified: boolean; reason: boolean; plain: boolean; renewed: boolean; notRestored: boolean }[] = [];
      const reasons: Record<string, string[]> = { coordinator: [], overlord: [] };
      for (const role of ['coordinator', 'overlord']) {
        // The control first: the same page and press, and a new generation whose frame does not say it is not verified. Then the
        // word this slice sends, and one a later server might send, which this build cannot know.
        for (const why of [null, 'nothing-fair', 'zqx-later-word']) {
          const id = `lane-a-${role}-${why === null ? 'a' : why === 'nothing-fair' ? 'b' : 'c'}`;
          // An Overlord that is not verified is held to Chat only, which is no failed step of its renewal.
          api.overlordLadder = vi.fn<typeof api.overlordLadder>(() => Promise.resolve(ladder(why === null ? 'full' : 'chat')));
          const shown = render(page(row(id, role, { kind: 'live', term: 1, n: 5, due: { kind: 'none' } })));
          const button = renewRow();
          must(button !== null && !button.disabled, `Renew now is offered to the ${role}`);
          if (button !== null) fireEvent.click(button);
          await settle();
          must(/Requested/.test(rowWords()), `the request of the ${role} waits`);
          shown.rerender(page(row(id, role, { kind: 'live', term: 1, n: 6, due: { kind: 'none' },
            ...(why === null ? {} : { notVerified: { why } }) })));
          await settle();
          if (role === 'overlord') await act(async () => { await useOverlordStore.getState().readAll(); });
          const words = rowWords();
          if (why === null) {
            must(/Renewed/.test(words) && !/not verified|Not restored/.test(words), `the ${role} reads Renewed after the same press`);
          } else {
            const rest = words.replace(/Renewed, not verified/g, '');
            // The reason is what stands between "Renewed, not verified" and the generation's own words: at least three words of a
            // sentence, and neither the code word, whole or with its hyphens spaced, nor the text of a missing value.
            const reason = /Renewed, not verified\W+(?!generation\b)([a-z']+(?: [a-z']+){2,})/i.exec(words)?.[1] ?? '';
            reasons[role]?.push(reason);
            read.push({ role, why, notVerified: /Renewed, not verified/.test(words), reason: reason !== '',
              plain: !words.includes(why) && !/zqx|later.word|undefined|null|\[object/i.test(words),
              renewed: /Renewed/.test(rest), notRestored: /Not restored/.test(rest) });
          }
          shown.unmount();
        }
      }
      const wanted = { notVerified: true, reason: true, plain: true, renewed: false, notRestored: false };
      expect(read).toEqual([{ role: 'coordinator', why: 'nothing-fair', ...wanted }, { role: 'coordinator', why: 'zqx-later-word', ...wanted },
        { role: 'overlord', why: 'nothing-fair', ...wanted }, { role: 'overlord', why: 'zqx-later-word', ...wanted }]);
      // Two different words read differently, for either role.
      expect(Object.values(reasons).map((r) => new Set(r).size)).toEqual([2, 2]);
    } finally {
      api.renewNow = real.renewNow; api.serverCaps = real.serverCaps; api.overlordLadder = real.overlordLadder;
      api.overlordDesignation = real.overlordDesignation; api.overlordReadiness = real.overlordReadiness;
      useOverlordStore.setState(useOverlordStore.getInitialState(), true);
    }
  });
});
