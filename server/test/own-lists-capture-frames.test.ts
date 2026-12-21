// The capture contract's own-lists recipe (Overlord own lists W1b; spec docs/superpowers/specs/2026-12-14-overlord-own-lists-capture-design.md
// section 4.3, "The wire, every change additive"): the submission's `own-lists` recipe with its ROLE (never a part), and the
// state frame's `ownLists`, each read by its one reader, beside `frames-capture-frames.test.ts`. Build trust, delivery and
// frames read exactly as before, and a frame never names two recipes' fields.
import { describe, expect, it } from 'vitest';
import { readTestboxCaptureReply } from '../../shared/agent-protocol.js';
import { CAPTURE_RECIPE_MAP, captureRecipeOf } from '../../shared/claudeBuildCapture.js';
import { readTestboxFrame } from '../../shared/testbox.js';
import { OWN_LISTS_CHECKS } from '../../shared/ownListsResult.js';

const BUILD = '2.1.332';
const ID = '0123456789abcdef0123456789abcdef';
const read = (frame: Record<string, unknown>) => readTestboxFrame(JSON.stringify(frame));
const submit = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ t: 'capture.submit', captureId: ID, build: BUILD, ...over });
const state = (over: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ t: 'capture.state', captureId: ID, build: BUILD, state: 'ended', refusal: null, detail: null, position: null, result: null, ...over });
const result = (role = 'overlord', over: Record<string, unknown> = {}): Record<string, unknown> => ({
  recipe: 'own-lists', version: '0123456789abcdef', build: BUILD, role, digest: 'b'.repeat(64), word: 'listed',
  skills: ['alpha', 'beta'], agents: ['agent-a'], builtInTypes: ['Explore'],
  evidence: OWN_LISTS_CHECKS.map((check) => ({ check, clean: true, detail: null })), detail: null, ...over,
});

describe('the submission: an own-lists capture names its recipe and a role, never a part', () => {
  it('own-lists is a capture recipe, and the recipe word is the submission\'s', () => {
    expect(Object.keys(CAPTURE_RECIPE_MAP)).toContain('own-lists');
    expect(captureRecipeOf({ recipe: 'own-lists' })).toBe('own-lists');
  });
  it.each(['overlord', 'researcher'])('an own-lists submission for the surfaced role %s reads back equal', (role) => {
    expect(read(submit({ recipe: 'own-lists', role }))).toEqual({ ok: true, value: submit({ recipe: 'own-lists', role }) });
  });
  it.each<[string, Record<string, unknown>]>([
    ['a role with no launch surface', { recipe: 'own-lists', role: 'worker' }],
    ['an unknown role word', { recipe: 'own-lists', role: 'bogus' }],
    ['a role spelled as a number', { recipe: 'own-lists', role: 7 }],
    ['the recipe without a role', { recipe: 'own-lists' }],
    ['a part beside the role', { recipe: 'own-lists', role: 'overlord', part: 0 }],
    ['a part in place of the role', { recipe: 'own-lists', part: 0 }],
    ['a role beside the frames recipe', { recipe: 'frames', part: 0, role: 'overlord' }],
    ['a role beside the delivery recipe', { recipe: 'delivery', part: 0, role: 'overlord' }],
    ['a role with no recipe', { role: 'overlord' }],
    ['any other extra field', { recipe: 'own-lists', role: 'overlord', extra: 1 }],
  ])('refuses %s', (_why, over) => {
    expect(read(submit(over)).ok).toBe(false);
  });
  it('the role refusal names the field and the reason', () => {
    expect(read(submit({ recipe: 'own-lists', role: 'worker' }))).toMatchObject({ ok: false, reason: expect.stringContaining('not a surfaced role') });
  });
  it('a build-trust, delivery and frames submission read as before', () => {
    expect(read(submit()).ok).toBe(true);
    expect(read(submit({ recipe: 'delivery', part: 0 })).ok).toBe(true);
    expect(read(submit({ recipe: 'frames', part: 0 })).ok).toBe(true);
  });
});

describe('the state frame: ownLists on an own-lists capture\'s frames only', () => {
  it('an own-lists capture\'s queued, running and refused frames carry ownLists: null', () => {
    expect(read(state({ state: 'queued', position: 1, ownLists: null })).ok).toBe(true);
    expect(read(state({ state: 'running', ownLists: null })).ok).toBe(true);
    expect(read(state({ state: 'refused', refusal: 'no-runner', detail: 'x', ownLists: null })).ok).toBe(true);
  });
  it('an ended own-lists capture carries its result, read for the role it carries', () => {
    for (const role of ['overlord', 'researcher']) {
      const r = read(state({ ownLists: result(role) }));
      expect(r.ok && (r.value as { ownLists?: { role: string } }).ownLists?.role).toBe(role);
    }
  });
  it('an ended own-lists capture with no result carries null and a detail', () => {
    expect(read(state({ ownLists: null, detail: 'a fault of the box' })).ok).toBe(true);
  });
  it.each<[string, Record<string, unknown>]>([
    ['a result off its shape', { ownLists: result('overlord', { word: 'gaps' }) }],
    ['a result for another build', { ownLists: result('overlord', { build: '2.1.331' }) }],
    ['a result for a role with no surface', { ownLists: result('worker') }],
    ['a result beside a trust verdict', { ownLists: result(), result: { build: BUILD, pass: true, cwd: true, output: 'x' } }],
    ['a result on a running capture', { state: 'running', ownLists: result() }],
    ['a detail beside a result', { ownLists: result(), detail: 'x' }],
    ['ownLists beside delivery', { ownLists: null, delivery: null }],
    ['ownLists beside frames', { ownLists: null, frames: null }],
  ])('refuses %s', (_why, over) => {
    expect(read(state(over)).ok).toBe(false);
  });
  it('a frame never names two recipes\' fields, and says so rather than naming an extra field', () => {
    expect(read(state({ ownLists: null, delivery: null }))).toMatchObject({ ok: false, reason: expect.stringContaining('beside delivery: a capture runs one recipe') });
    expect(read(state({ ownLists: null, frames: null }))).toMatchObject({ ok: false, reason: expect.stringContaining('beside frames: a capture runs one recipe') });
  });
  it('a frame without ownLists reads as before', () => {
    expect(read(state()).ok).toBe(true);
  });
});

describe('the op reply: ownLists on an own-lists request\'s reply only (the reader in agent-protocol.ts)', () => {
  const base = { outcome: 'answered', refusal: null, result: null, detail: null };
  it('reads an own-lists reply with its result, for the role asked', () => {
    const r = readTestboxCaptureReply({ ...base, ownLists: result('researcher') }, BUILD, 'own-lists', undefined, 'researcher');
    expect(r?.ownLists?.role).toBe('researcher');
  });
  it('reads a not-answered own-lists reply with ownLists: null', () => {
    expect(readTestboxCaptureReply({ ...base, outcome: 'unanswered', ownLists: null }, BUILD, 'own-lists', undefined, 'overlord')).not.toBeNull();
  });
  it.each<[string, Record<string, unknown>, 'overlord' | 'researcher' | undefined]>([
    ['no ownLists field', { ...base }, 'overlord'],
    ['a result on a reply not answered', { ...base, outcome: 'unanswered', ownLists: result() }, 'overlord'],
    ['a result for another role', { ...base, ownLists: result('researcher') }, 'overlord'],
    ['no role asked', { ...base, ownLists: result() }, undefined],
    ['a trust verdict beside the result', { ...base, result: { build: BUILD, pass: true, cwd: true, output: 'x' }, ownLists: null }, 'overlord'],
    ['ownLists beside delivery', { ...base, ownLists: null, delivery: null }, 'overlord'],
    ['ownLists beside frames', { ...base, ownLists: null, frames: null }, 'overlord'],
  ])('refuses %s', (_why, raw, role) => {
    expect(readTestboxCaptureReply(raw, BUILD, 'own-lists', undefined, role)).toBeNull();
  });
  it('a trust, delivery or frames reply naming ownLists is no answer', () => {
    expect(readTestboxCaptureReply({ ...base, ownLists: null }, BUILD)).toBeNull();
    expect(readTestboxCaptureReply({ ...base, delivery: null, ownLists: null }, BUILD, 'delivery', 0)).toBeNull();
    expect(readTestboxCaptureReply({ ...base, frames: null, ownLists: null }, BUILD, 'frames', 0)).toBeNull();
  });
});
