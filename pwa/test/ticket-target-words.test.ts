// Programme console C7 (plan `docs/superpowers/plans/2026-12-16-programme-console-c7.md`, Task 3): what a ticket's name opens,
// in the design's order (Keryx, Linear, Jira, the brief), and every fallback's note. Neutral names only.
import { describe, expect, it } from 'vitest';
import type { PlanView, TicketView } from '../../shared/plan';
import { keryxAnswerLine, ticketNameLabel, ticketTargetOf } from '../src/ledgers/ticketTargetWords';

type T = Pick<TicketView, 'url' | 'identifier' | 'sync' | 'syncWord' | 'trackerKey'>;
const ticket = (over: Partial<T> = {}): T => ({ url: null, identifier: null, sync: 'none', syncWord: null, ...over });
const tracker = (kind: 'linear' | 'jira' | 'keryx' | 'none', base: string | null = null, projectKey: string | null = null): PlanView['tracker'] =>
  ({ product: 7, link: { kind, base, projectKey } });
const JIRA = tracker('jira', 'https://jira.example.test', 'ABC');
const KERYX = tracker('keryx', 'https://keryx.example.test/team-a', 'ABC');
const LINEAR_URL = 'https://linear.example.test/issue/ABC-1';

describe('ticketTargetOf: the order (C7)', () => {
  it('Keryx first: a keyed ticket of a Keryx project renders inside Overlord, even over a Linear binding', () => {
    expect(ticketTargetOf(ticket({ trackerKey: 'ABC-12', url: LINEAR_URL, sync: 'bound' }), KERYX))
      .toEqual({ kind: 'keryx', product: 7, key: 'ABC-12', href: 'https://keryx.example.test/team-a/tickets/ABC-12' });
  });
  it('then Linear: a binding with an address opens it, whatever the tracker, over a Jira key', () => {
    for (const t of [null, tracker('linear'), tracker('none'), JIRA]) {
      expect(ticketTargetOf(ticket({ url: LINEAR_URL, identifier: 'ABC-1', sync: 'bound', trackerKey: 'ABC-12' }), t))
        .toEqual({ kind: 'linear', url: LINEAR_URL, identifier: 'ABC-1' });
    }
  });
  it('then Jira: a keyed ticket of a Jira project links out to <base>/browse/<KEY>', () => {
    expect(ticketTargetOf(ticket({ trackerKey: 'ABC-12' }), JIRA)).toEqual({ kind: 'jira', url: 'https://jira.example.test/browse/ABC-12', key: 'ABC-12' });
  });
  it('else the brief, with no note when nothing stands', () => {
    expect(ticketTargetOf(null, JIRA)).toEqual({ kind: 'brief', note: null });
    expect(ticketTargetOf(ticket(), JIRA)).toEqual({ kind: 'brief', note: null });
    expect(ticketTargetOf(ticket(), null)).toEqual({ kind: 'brief', note: null });
  });
});

describe('ticketTargetOf: a key or a binding that cannot be opened says so (C7)', () => {
  it('a key in another project, a link that is not whole, and a key no tracker of the project takes', () => {
    expect(ticketTargetOf(ticket({ trackerKey: 'XYZ-1' }), JIRA)).toEqual({ kind: 'brief', note: "Its Jira ticket XYZ-1 is not in this project's Jira project ABC." });
    expect(ticketTargetOf(ticket({ trackerKey: 'XYZ-1' }), KERYX)).toEqual({ kind: 'brief', note: "Its Keryx ticket XYZ-1 is not in this project's Keryx project ABC." });
    expect(ticketTargetOf(ticket({ trackerKey: 'ABC-1' }), tracker('keryx'))).toEqual({
      kind: 'brief', note: "Its Keryx ticket ABC-1 cannot be opened: this project's Keryx link has no base address or project key.",
    });
    expect(ticketTargetOf(ticket({ trackerKey: 'ABC-1' }), tracker('none'))).toEqual({ kind: 'brief', note: 'Its ticket key ABC-1 names no tracker this project links to.' });
    expect(ticketTargetOf(ticket({ trackerKey: 'ABC-1' }), null)).toEqual({ kind: 'brief', note: 'Its ticket key ABC-1 names no tracker this project links to.' });
  });
  it('a Keryx key that cannot open still lets a Linear binding open', () => {
    expect(ticketTargetOf(ticket({ trackerKey: 'XYZ-1', url: LINEAR_URL, sync: 'bound' }), KERYX)).toMatchObject({ kind: 'linear' });
  });
  it('C5\'s Linear notes, word for word, when no key stands', () => {
    expect(ticketTargetOf(ticket({ sync: 'failed', syncWord: 'rate-limited' }))).toEqual({ kind: 'brief', note: 'Its Linear issue could not be read: rate-limited.' });
    expect(ticketTargetOf(ticket({ sync: 'pending' }))).toEqual({ kind: 'brief', note: 'Its Linear issue is not made yet.' });
    expect(ticketTargetOf(ticket({ sync: 'retired', url: LINEAR_URL }))).toEqual({ kind: 'brief', note: 'Its Linear issue was set aside.' });
    expect(ticketTargetOf(ticket({ sync: 'bound', identifier: 'ABC-1' }))).toEqual({ kind: 'brief', note: 'Its Linear issue ABC-1 has no address to open.' });
  });
  it('a Linear address that is not https is no address', () => {
    expect(ticketTargetOf(ticket({ url: 'javascript:alert(1)', sync: 'bound' }))).toMatchObject({ kind: 'brief' });
  });
});

describe('the name\'s label and the drawer\'s line (C7)', () => {
  it('says what tapping does', () => {
    expect(ticketNameLabel('t1', { kind: 'keryx', product: 7, key: 'ABC-12', href: 'x' })).toBe('Open ticket t1 from Keryx');
    expect(ticketNameLabel('t1', { kind: 'jira', url: 'x', key: 'ABC-12' })).toBe('Open ticket t1 in Jira');
    expect(ticketNameLabel('t1', { kind: 'brief', note: null })).toBe('Open the brief of ticket t1');
  });
  it('the drawer points at the link out only when there is one', () => {
    expect(keryxAnswerLine({ ok: true, kind: 'unreachable', why: 'Keryx answered 503.', href: 'https://k.example.test/tickets/ABC-1' }))
      .toBe('Keryx answered 503. Open it in Keryx instead.');
    expect(keryxAnswerLine({ ok: true, kind: 'unconfigured', why: "This project's tracker is not Keryx.", href: null })).toBe("This project's tracker is not Keryx.");
  });
});
