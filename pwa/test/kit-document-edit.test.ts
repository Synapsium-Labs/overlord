// Kit wave 26, slice `kit-document-apply` (spec docs/superpowers/specs/2026-12-25-kit-json-document-design.md, sections 4 and 5): the
// console's half. In Edit as JSON the operator edits the document, previews it, and confirms once; after `store-moved` the page offers
// Load the current kit beside the operator's own text. Every case is a strict expected failure until the slice's implementation lands,
// whose pull request removes only the `.fails` markers.
//
// The console's whole HTTP client is stubbed below its method names, so these cases fix the two doors' addresses and bodies and three
// button names the spec gives (Preview, Confirm, Load the current kit), and no method name. What the doors answer is fixed by
// `server/test/kit-document-apply.test.ts`.
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api, createApi } from '../src/lib/api';
import { KitDocumentPanel } from '../src/kit/KitDocumentPanel';

describe('Edit as JSON, previewed and confirmed (strict expected failures until the implementation pull request)', () => {
  // @promise OVD-S280
  it.fails('the operator edits the document, sees the preview in plain words, and confirms once with the text and hash they saw', async () => {
    const real = { ...api };
    try {
      const doc = {
        version: 1, storeDigest: 'a'.repeat(64),
        sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }, { name: 'owner-tools', kind: 'github', location: 'owner/tools', trusted: false }],
        packages: [{ name: 'guard-tool@market-a', source: 'market-a', version: '1.0.0' }, { name: 'plain-tool@market-a', source: 'market-a', version: '1.0.0' }],
        layers: { role: { overlord: ['guard-tool@market-a'], reviewer: [], worker: ['plain-tool@market-a'] }, project: {} },
      };
      const edited = JSON.stringify({
        ...doc, sources: doc.sources.map((s) => ({ ...s, trusted: !s.trusted })),
        layers: { role: { overlord: ['guard-tool@market-a'], reviewer: ['guard-tool@market-a'], worker: [] }, project: {} },
      });
      // A line of every group an apply of this slice can carry. `stepUp` is false although it widens: the step-up's own dialog is not
      // pinned here, and the page takes the answer as it is given.
      const plan = {
        planHash: 'c'.repeat(64), stepUp: false, lines: [
          { group: 'added', path: 'layers.role.reviewer', names: ['guard-tool@market-a'], word: null, text: 'reviewer role: adds guard-tool@market-a' },
          { group: 'removed', path: 'layers.role.worker', names: ['plain-tool@market-a'], word: null, text: 'worker role: removes plain-tool@market-a' },
          { group: 'trusted', path: 'sources.1', names: ['owner-tools'], word: null, text: 'source owner-tools: newly trusted' },
          { group: 'distrusted', path: 'sources.0', names: ['market-a'], word: null, text: 'source market-a: no longer trusted' },
          { group: 'hook', path: 'layers.role.reviewer', names: ['guard-tool@market-a'], word: null, text: 'guard-tool@market-a carries a hook (Stop) and joins the reviewer role' },
          { group: 'kept', path: 'layers.role.overlord', names: ['guard-tool@market-a'], word: 'overlord-hook', text: 'overlord role keeps guard-tool@market-a: overlord-hook (stored before, not written now)' },
        ],
      };
      const sent: string[][] = [];
      Object.assign(api, createApi(vi.fn(async (input: unknown, init?: RequestInit) => {
        const call = [init?.method ?? 'GET', String(input)].join(' ');
        if (call === 'GET /api/kit/document') return Response.json({ ok: true, document: doc });
        sent.push([call, String(init?.body)]);
        if (call === 'POST /api/kit/document/plan') return Response.json({ ok: true, plan });
        if (call === 'PUT /api/kit/document') return Response.json({ ok: true, plan, storeDigest: 'b'.repeat(64) });
        return Response.json({ ok: false, error: 'not-found' }, { status: 404 });
      }) as unknown as typeof fetch));
      render(createElement(KitDocumentPanel));
      fireEvent.click(screen.getByRole('button', { name: 'Edit as JSON' }));
      const box = await screen.findByRole('textbox', { name: 'Kit document' }) as HTMLTextAreaElement;
      await waitFor(() => expect(JSON.parse(box.value)).toEqual(doc));
      fireEvent.change(box, { target: { value: edited } });
      expect(screen.queryByRole('button', { name: 'Confirm' }), 'nothing to confirm before a preview').toBeNull();
      expect(sent).toEqual([]);

      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
      const confirm = await screen.findByRole('button', { name: 'Confirm' });
      for (const line of plan.lines) expect(document.body.textContent, [line.group, 'is shown'].join(' ')).toContain(line.text);
      expect(sent.map(([call, body]) => [call, JSON.parse(body ?? '')])).toEqual([['POST /api/kit/document/plan', { text: edited }]]);

      fireEvent.click(confirm);
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1]?.[0]).toBe('PUT /api/kit/document');
      expect(JSON.parse(sent[1]?.[1] ?? '')).toEqual({ text: edited, planHash: plan.planHash });
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull());
      expect(sent, 'one confirm is one write').toHaveLength(2);
    } finally {
      cleanup();
      Object.assign(api, real);
    }
  });

  // @promise OVD-S282
  it.fails('plan-moved shows the new preview; store-moved keeps the operator\'s own text and offers Load the current kit', async () => {
    const real = { ...api };
    try {
      const doc = {
        version: 1, storeDigest: 'a'.repeat(64), sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
        packages: [{ name: 'plain-tool@market-a', source: 'market-a', version: '1.0.0' }], layers: { role: { worker: ['plain-tool@market-a'] }, project: {} },
      };
      const current = { ...doc, storeDigest: 'd'.repeat(64), layers: { role: { worker: ['plain-tool@market-a'] }, project: { 'project-b': [] } } };
      const own = JSON.stringify({ ...doc, layers: { role: { worker: [] }, project: {} } });
      const line = (text: string) => ({ group: 'removed', path: 'layers.role.worker', names: ['plain-tool@market-a'], word: null, text });
      const first = { planHash: 'c'.repeat(64), stepUp: false, lines: [line('worker role: the first preview')] };
      const second = { planHash: 'e'.repeat(64), stepUp: false, lines: [line('worker role: the second preview')] };
      let reads = 0;
      const hashes: string[] = [];
      Object.assign(api, createApi(vi.fn(async (input: unknown, init?: RequestInit) => {
        const call = [init?.method ?? 'GET', String(input)].join(' ');
        if (call === 'GET /api/kit/document') { reads += 1; return Response.json({ ok: true, document: reads === 1 ? doc : current }); }
        if (call === 'POST /api/kit/document/plan') return Response.json({ ok: true, plan: first });
        if (call !== 'PUT /api/kit/document') return Response.json({ ok: false, error: 'not-found' }, { status: 404 });
        hashes.push(String(JSON.parse(String(init?.body)).planHash));
        return hashes.length === 1
          ? Response.json({ ok: false, error: 'plan-moved', plan: second }, { status: 409 })
          : Response.json({ ok: false, error: 'store-moved', storeDigest: current.storeDigest }, { status: 409 });
      }) as unknown as typeof fetch));
      /** Everything the page shows: its text, and what its text boxes hold. */
      const page = (): string => [document.body.textContent, ...screen.queryAllByRole('textbox').map((b) => (b as HTMLTextAreaElement).value)].join('\n');
      render(createElement(KitDocumentPanel));
      fireEvent.click(screen.getByRole('button', { name: 'Edit as JSON' }));
      const box = await screen.findByRole('textbox', { name: 'Kit document' }) as HTMLTextAreaElement;
      await waitFor(() => expect(JSON.parse(box.value)).toEqual(doc));
      fireEvent.change(box, { target: { value: own } });
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
      await waitFor(() => expect(page()).toContain('the first preview'));
      expect(screen.queryByRole('button', { name: 'Load the current kit' })).toBeNull();

      fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
      await waitFor(() => expect(page()).toContain('the second preview'));
      expect(page()).not.toContain('the first preview');
      expect(page()).toContain(own);

      fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
      const load = await screen.findByRole('button', { name: 'Load the current kit' });
      expect(screen.queryByRole('button', { name: 'Confirm' }), 'a preview the store has moved past is not confirmed again').toBeNull();
      expect(hashes, 'the second confirm is of the second preview').toEqual([first.planHash, second.planHash]);
      expect(page(), 'the refusal leaves the operator\'s text').toContain(own);
      expect(reads, 'the page loads nothing by itself').toBe(1);

      fireEvent.click(load);
      // `project-b` is in the store's document alone: neither the operator's text nor the refusal holds it.
      await waitFor(() => expect(page()).toContain('project-b'));
      expect(reads, 'the kit shown was read again').toBe(2);
      expect(page()).toContain(current.storeDigest);
      expect(page(), 'the current kit is beside the operator\'s text, never over it').toContain(own);
      expect(hashes, 'loading writes nothing').toHaveLength(2);
    } finally {
      cleanup();
      Object.assign(api, real);
    }
  });

  // @promise OVD-S282
  it.fails('a preview refused store-moved keeps the operator\'s text, offers Load the current kit and shows nothing to confirm', async () => {
    const real = { ...api };
    try {
      const doc = {
        version: 1, storeDigest: 'a'.repeat(64), sources: [{ name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: true }],
        packages: [{ name: 'plain-tool@market-a', source: 'market-a', version: '1.0.0' }], layers: { role: { worker: ['plain-tool@market-a'] }, project: {} },
      };
      const current = { ...doc, storeDigest: 'd'.repeat(64), layers: { ...doc.layers, project: { 'project-b': [] } } };
      const own = JSON.stringify({ ...doc, layers: { role: { worker: [] }, project: {} } });
      const calls: string[] = [];
      Object.assign(api, createApi(vi.fn(async (input: unknown, init?: RequestInit) => {
        const call = [init?.method ?? 'GET', String(input)].join(' ');
        calls.push(call);
        if (call === 'GET /api/kit/document') return Response.json({ ok: true, document: calls.length === 1 ? doc : current });
        if (call === 'POST /api/kit/document/plan') return Response.json({ ok: false, error: 'store-moved', storeDigest: current.storeDigest }, { status: 409 });
        return Response.json({ ok: false, error: 'not-found' }, { status: 404 });
      }) as unknown as typeof fetch));
      const page = (): string => [document.body.textContent, ...screen.queryAllByRole('textbox').map((b) => (b as HTMLTextAreaElement).value)].join('\n');
      render(createElement(KitDocumentPanel));
      fireEvent.click(screen.getByRole('button', { name: 'Edit as JSON' }));
      const box = await screen.findByRole('textbox', { name: 'Kit document' }) as HTMLTextAreaElement;
      await waitFor(() => expect(JSON.parse(box.value)).toEqual(doc));
      fireEvent.change(box, { target: { value: own } });
      fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

      const load = await screen.findByRole('button', { name: 'Load the current kit' });
      expect(page(), 'the refusal leaves the operator\'s text').toContain(own);
      expect(screen.queryByRole('button', { name: 'Confirm' }), 'nothing was previewed').toBeNull();
      expect(calls, 'the page loads nothing by itself').toEqual(['GET /api/kit/document', 'POST /api/kit/document/plan']);

      fireEvent.click(load);
      await waitFor(() => expect(page()).toContain('project-b'));
      expect(page(), 'the current kit is beside the operator\'s text, never over it').toContain(own);
      expect(calls, 'loading writes nothing').toEqual(['GET /api/kit/document', 'POST /api/kit/document/plan', 'GET /api/kit/document']);
    } finally {
      cleanup();
      Object.assign(api, real);
    }
  });
});
