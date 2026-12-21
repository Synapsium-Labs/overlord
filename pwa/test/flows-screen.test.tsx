// The Flows screen (flows design 2026-11-19 §9): the list, a copy from a template, and the editor's save and publish.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { flowExportJson, flowMoveSeenOf, skeletonFlowDoc, type FlowAnswer, type FlowDoc, type FlowMoveAnswer, type FlowMovePreview, type FlowsListAnswer } from '../../shared/flows';
import type { FlowNeed, FlowNeedsView } from '../../shared/kit';
import { FlowsScreen } from '../src/flows/FlowsScreen';
import { addStepAfter, setBlock } from '../src/flows/flowEdits';
import { flowHandleName, stepButtonName } from '../src/flows/flowWords';

type Call = { url: string; method: string; body: unknown };

function stubServer(answers: (c: Call) => { status?: number; body: unknown }): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const c: Call = { url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const a = answers(c);
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200, headers: { 'content-type': 'application/json' } });
  }));
  return calls;
}

const answerFor = (doc: FlowDoc, versions: number[] = []): FlowAnswer => ({
  flow: { id: 4, title: doc.title, source: { template: 'ccrc', version: 1 }, updatedAt: 1, latestVersion: versions.at(-1) ?? null },
  draft: { ok: true, doc }, problems: [], versions: versions.map((v) => ({ version: v, publishedAt: 1 })),
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the Flows list', () => {
  it('shows the templates and copies one', async () => {
    const list: FlowsListAnswer = { flows: [], templates: [{ id: 'ccrc', version: 1, title: 'ccrc', note: 'ccrc\'s own method.', doc: skeletonFlowDoc('ccrc') }] };
    const calls = stubServer((c) => (c.method === 'POST' ? { body: { ok: true, id: 4 } } : { body: list }));
    render(<FlowsScreen />);
    expect(await screen.findByText('ccrc\'s own method.')).toBeInTheDocument();
    expect(screen.getByText(/No flow yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use template' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.url === '/api/flows')).toBe(true));
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ template: 'ccrc' });
    await waitFor(() => expect(location.pathname).toBe('/flows/4'));
  });
});

// Kit wave 18, §13 Q2: hiding changes the list only; a hidden template stays usable from Show hidden.
describe('the Flows list: hiding a template', () => {
  const template = (id: string, title: string) => ({ id, version: 1, title, note: `${title} note.`, doc: skeletonFlowDoc(title) });
  const two: FlowsListAnswer = { flows: [], templates: [template('ccrc', 'Ccrc method'), template('lean', 'Lean method')] };
  const HIDE = '/api/flows/templates/hidden';
  const gate = { status: 403, body: { ok: false, error: 'auth-off' } };

  it('Hide takes a template off the list, and Show hidden brings it back', async () => {
    const hidden = new Set<string>();
    const calls = stubServer((c) => {
      if (c.url === HIDE) {
        const b = c.body as { template: string; hidden: boolean };
        if (b.hidden) hidden.add(b.template); else hidden.delete(b.template);
        return { body: { ok: true, hiddenTemplates: [...hidden] } };
      }
      return { body: { ...two, hiddenTemplates: [] } };
    });
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide the template Ccrc method' }));
    await waitFor(() => expect(screen.queryByText('Ccrc method note.')).toBeNull());
    expect(calls.find((c) => c.url === HIDE)).toMatchObject({ method: 'PUT', body: { template: 'ccrc', hidden: true } });
    expect(screen.getByText('Lean method note.')).toBeInTheDocument();
    const show = screen.getByRole('button', { name: 'Show hidden (1)' });
    // The result is said in a polite status line, and focus lands on the Show hidden button (the pressed row is gone).
    expect(screen.getByRole('status')).toHaveTextContent('Ccrc method is hidden.');
    expect(show).toHaveFocus();
    expect(show).toHaveAttribute('aria-expanded', 'false');
    expect(show).toHaveAttribute('aria-controls');
    // Red when the panel is drawn only open: `aria-controls` would name nothing while the disclosure is closed.
    const collapsed = document.getElementById(show.getAttribute('aria-controls')!);
    expect(collapsed).not.toBeNull();
    expect(collapsed).not.toBeVisible();
    fireEvent.click(show);
    expect(show).toHaveAttribute('aria-expanded', 'true');
    const panel = document.getElementById(show.getAttribute('aria-controls')!)!;
    expect(panel).toBeVisible();
    expect(within(panel).getByText('Ccrc method note.')).toBeInTheDocument();
    expect(within(panel).getByText('hidden')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Use template' })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Unhide the template Ccrc method' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Show hidden/ })).toBeNull());
    expect(calls.filter((c) => c.url === HIDE).at(-1)?.body).toEqual({ template: 'ccrc', hidden: false });
    const back = screen.getByRole('button', { name: 'Hide the template Ccrc method' });
    expect(screen.getByRole('status')).toHaveTextContent('Ccrc method is back in the list.');
    expect(back).toHaveFocus();
    // The last hidden template is back: the disclosure closes, so a later hide does not open it by itself.
    fireEvent.click(screen.getByRole('button', { name: 'Hide the template Lean method' }));
    const again = await screen.findByRole('button', { name: 'Show hidden (1)' });
    expect(again).toHaveAttribute('aria-expanded', 'false');
    // The list is not re-read after an act: the answer carries the hidden ids.
    expect(calls.filter((c) => c.method === 'GET' && c.url === '/api/flows')).toHaveLength(1);
  });

  it('a hidden template can still be used from Show hidden', async () => {
    const calls = stubServer((c) => (c.method === 'POST' ? { body: { ok: true, id: 4 } } : { body: { ...two, hiddenTemplates: ['ccrc'] } }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show hidden (1)' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Use template' })[1]!);
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ template: 'ccrc' }));
  });

  it('an older server\'s list shows every template', async () => {
    stubServer(() => ({ body: two }));
    render(<FlowsScreen />);
    expect(await screen.findByText('Ccrc method note.')).toBeInTheDocument();
    expect(screen.getByText('Lean method note.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Show hidden/ })).toBeNull();
    expect(screen.queryByText('Every template is hidden.')).toBeNull();
  });

  it('every template hidden: the section says so and still offers Show hidden', async () => {
    stubServer(() => ({ body: { ...two, hiddenTemplates: ['ccrc', 'lean'] } }));
    render(<FlowsScreen />);
    expect(await screen.findByText('Every template is hidden.')).toBeInTheDocument();
    expect(screen.queryByText('Ccrc method note.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Show hidden (2)' })).toBeInTheDocument();
  });

  it('a refused hide says why and keeps the list', async () => {
    stubServer((c) => (c.url === HIDE ? gate : { body: { ...two, hiddenTemplates: [] } }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide the template Ccrc method' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not hidden: sign-in is off on this console, and only a signed-in operator can change a flow');
    expect(screen.getByText('Ccrc method note.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Show hidden/ })).toBeNull();
  });

  it('a refused unhide says why and keeps the template hidden', async () => {
    stubServer((c) => (c.url === HIDE ? gate : { body: { ...two, hiddenTemplates: ['ccrc'] } }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show hidden (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unhide the template Ccrc method' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Still hidden: sign-in is off on this console');
    expect(screen.getByRole('button', { name: 'Show hidden (1)' })).toBeInTheDocument();
  });

  // Red when an older answer is applied after a newer one was sent: the list would show the first act's ids.
  it('the newer of two hide answers wins', async () => {
    const releases: (() => void)[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      if (String(input) !== HIDE) return json({ ...two, hiddenTemplates: [] });
      const sent = JSON.parse(String(init?.body)) as { template: string };
      // The first act's answer (only ccrc hidden) resolves after the second's (both hidden).
      const answer = sent.template === 'ccrc' ? ['ccrc'] : ['ccrc', 'lean'];
      await new Promise<void>((r) => { releases.push(r); });
      return json({ ok: true, hiddenTemplates: answer });
    }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide the template Ccrc method' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide the template Lean method' }));
    await waitFor(() => expect(releases).toHaveLength(2));
    releases[1]!();
    expect(await screen.findByText('Every template is hidden.')).toBeInTheDocument();
    releases[0]!();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Every template is hidden.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show hidden (2)' })).toBeInTheDocument();
  });

  // Red when an answer is dropped because a later act was merely sent: the server hid ccrc, and the list would show it.
  it('an older hide answer still lands when the newer act is refused', async () => {
    const releases: Record<string, () => void> = {};
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (String(input) !== HIDE) return json(200, { ...two, hiddenTemplates: [] });
      const sent = JSON.parse(String(init?.body)) as { template: string };
      await new Promise<void>((r) => { releases[sent.template] = r; });
      return sent.template === 'ccrc' ? json(200, { ok: true, hiddenTemplates: ['ccrc'] }) : json(403, { ok: false, error: 'auth-off' });
    }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide the template Ccrc method' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide the template Lean method' }));
    await waitFor(() => expect(Object.keys(releases)).toHaveLength(2));
    releases.lean!();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not hidden: sign-in is off on this console');
    releases.ccrc!();
    await waitFor(() => expect(screen.queryByText('Ccrc method note.')).toBeNull());
    expect(screen.getByText('Lean method note.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show hidden (1)' })).toBeInTheDocument();
    // The refusal still reads for the newest act, and the late answer set no status or focus of its own.
    expect(screen.getByRole('alert')).toHaveTextContent('Not hidden: ');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('a repeated identical refusal is announced again', async () => {
    stubServer((c) => (c.url === HIDE ? gate : { body: { ...two, hiddenTemplates: [] } }));
    render(<FlowsScreen />);
    const hide = await screen.findByRole('button', { name: 'Hide the template Ccrc method' });
    fireEvent.click(hide);
    await screen.findByRole('alert');
    fireEvent.click(hide);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not hidden: ');
  });

  it('a hide answer with no list is a failed act: no throw, the list stays, and the note says why (fix round 1, F5)', async () => {
    const calls = stubServer((c) => (c.url === HIDE ? { body: { ok: true } } : { body: { ...two, hiddenTemplates: [] } }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Hide the template Ccrc method' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not hidden: the answer carried no list of hidden templates');
    expect(calls.filter((c) => c.url === HIDE)).toHaveLength(1);
    expect(screen.getByText('Ccrc method note.')).toBeInTheDocument();
    expect(screen.getByText('Lean method note.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Show hidden/ })).toBeNull();
    expect(screen.queryByText('Ccrc method is hidden.')).toBeNull();
  });

  it('an unhide answer with no list says it is still hidden, and keeps the template hidden (fix round 1, F5)', async () => {
    stubServer((c) => (c.url === HIDE ? { body: { ok: true, hiddenTemplates: 'ccrc' } } : { body: { ...two, hiddenTemplates: ['ccrc'] } }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show hidden (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unhide the template Ccrc method' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Still hidden: the answer carried no list of hidden templates');
    expect(screen.getByRole('button', { name: 'Show hidden (1)' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Unhide the template Ccrc method' })).toBeInTheDocument();
  });

  it('unhiding the last hidden template closes Show hidden, so a later hide leaves it collapsed (fix round 1, F15)', async () => {
    const hidden = new Set<string>(['ccrc']);
    stubServer((c) => {
      if (c.url === HIDE) {
        const b = c.body as { template: string; hidden: boolean };
        if (b.hidden) hidden.add(b.template); else hidden.delete(b.template);
        return { body: { ok: true, hiddenTemplates: [...hidden] } };
      }
      return { body: { ...two, hiddenTemplates: [...hidden] } };
    });
    render(<FlowsScreen />);
    const show = await screen.findByRole('button', { name: 'Show hidden (1)' });
    fireEvent.click(show);
    expect(show).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Unhide the template Ccrc method' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Show hidden/ })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Hide the template Lean method' }));
    const again = await screen.findByRole('button', { name: 'Show hidden (1)' });
    expect(again).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Lean method note.')).toBeNull();
    fireEvent.click(again);
    expect(screen.getByText('Lean method note.')).toBeInTheDocument();
  });

  it('Hide works from the keyboard', async () => {
    const calls = stubServer((c) => (c.url === HIDE ? { body: { ok: true, hiddenTemplates: ['ccrc'] } } : { body: { ...two, hiddenTemplates: [] } }));
    render(<FlowsScreen />);
    const hide = await screen.findByRole('button', { name: 'Hide the template Ccrc method' });
    for (let i = 0; i < 12 && document.activeElement !== hide; i++) await userEvent.tab();
    expect(hide).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(calls.find((c) => c.url === HIDE)?.body).toEqual({ template: 'ccrc', hidden: true }));
    expect(await screen.findByRole('button', { name: 'Show hidden (1)' })).toHaveFocus();
  });
});

describe('the Flows editor', () => {
  it('locks a protocol step, edits an added step, saves the draft, and publishes the next version', async () => {
    let doc = skeletonFlowDoc('Mine');
    const calls = stubServer((c) => {
      if (c.method === 'PUT') { doc = (c.body as { doc: FlowDoc }).doc; return { body: { ok: true, problems: [] } }; }
      if (c.method === 'POST') return { body: { ok: true, version: 1 } };
      return { body: answerFor(doc, calls.some((x) => x.method === 'POST') ? [1] : []) };
    });
    render(<FlowsScreen openId={4} />);
    // The outline's row for the dispatch step, by the title its name starts with: the open-wave row names it too, in its
    // outcome ("opened → Dispatch the wave") (review 4445 F8). Since wave 5a the diagram's blocks are buttons too, named
    // "<title>, <kind>…: arrow keys move it", so the outline's row is the one whose name does not say that.
    fireEvent.click(await screen.findByRole('button', { name: /^Dispatch the wave(?!.*arrow keys move it)/ }));
    expect(screen.getByText(/It can be moved, never edited or removed/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Prompt/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add a step after' }));
    // The Role select offers the operator only on an approval gate (wave 7 review, carried to wave 2).
    const roleOptions = (): (string | null)[] =>
      within(screen.getByRole('combobox', { name: 'Role' })).getAllByRole('option').map((o) => o.textContent);
    expect(roleOptions()).toEqual(['coordinator', 'worker', 'reviewer']);
    fireEvent.change(screen.getByRole('textbox', { name: /Prompt/ }), { target: { value: 'Build it, a failing test first.' } });
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { doc: FlowDoc }).doc;
    const added = saved.blocks.find((b) => b.title === 'New step')!;
    expect(added.prompt).toBe('Build it, a failing test first.');
    // Added after the block it names: the dispatch now leads to the new step, and the new step to the wave-done.
    expect(saved.edges).toContainEqual({ from: 'dispatch', outcome: 'dispatched', to: added.id });
    expect(saved.edges).toContainEqual({ from: added.id, outcome: 'done', to: 'verify' });

    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
  });

  // Review 4445 F4: a save's answer used to put back the document as it left, losing what was typed in the meantime.
  it.each(['Save draft', 'Publish v1'])('text typed while %s is in flight survives, and stays unsaved', async (button) => {
    const doc = skeletonFlowDoc('Mine');
    let release: (() => void) | undefined;
    const puts: FlowDoc[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'PUT') {
        puts.push((JSON.parse(String(init.body)) as { doc: FlowDoc }).doc);
        await new Promise<void>((r) => { release = r; });
        return json({ ok: true, problems: [] });
      }
      if (init?.method === 'POST') return json({ ok: true, version: 1 });
      // The server's draft is the last one saved, and a publish has made v1 once a POST has gone.
      const posted = (fetch as unknown as { mock: { calls: [unknown, RequestInit | undefined][] } }).mock.calls.some(([, i]) => i?.method === 'POST');
      return json(answerFor(puts.at(-1) ?? doc, posted ? [1] : []));
    }));
    render(<FlowsScreen openId={4} />);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Sent' } });
    fireEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(release).toBeDefined());
    fireEvent.change(title, { target: { value: 'Typed while it was in flight' } });
    release!();
    if (button === 'Publish v1') expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
    else expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed while it was in flight'));
    expect(puts.map((d) => d.title)).toEqual(['Sent']);
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  it('will not publish a flow with problems, and lists them', async () => {
    const doc = skeletonFlowDoc('Broken');
    doc.edges = doc.edges.filter((e) => e.from !== 'verify');
    stubServer(() => ({ body: answerFor(doc) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('heading', { name: 'Problems' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
  });

  it('says so when the draft cannot be read, and never shows an empty flow', async () => {
    stubServer(() => ({ body: { ...answerFor(skeletonFlowDoc('x')), draft: { ok: false, reason: 'unknown schema 9' } } }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('heading', { name: 'This draft can\'t be read' })).toBeInTheDocument();
    expect(screen.getByText(/unknown schema 9/)).toBeInTheDocument();
  });
});

describe('sharing a flow as a file (flows design §14.1)', () => {
  const empty: FlowsListAnswer = { flows: [], templates: [] };
  const upload = (text: string, name = 'shared.flow.json'): void => {
    fireEvent.change(screen.getByLabelText('Flow file'), { target: { files: [new File([text], name, { type: 'application/json' })] } });
  };

  it('shows every prompt before importing, and imports only on the operator\'s word', async () => {
    const doc = skeletonFlowDoc('Shared');
    doc.blocks.push({ id: 'build', kind: 'instruction', title: 'Build', role: 'worker', prompt: 'Run the tests first.', outcomes: ['done'], at: { x: 0, y: 0 } });
    doc.edges = doc.edges.map((e) => (e.from === 'dispatch' ? { ...e, to: 'build' } : e));
    doc.edges.push({ from: 'build', outcome: 'done', to: 'verify' });
    const calls = stubServer((c) => (c.method === 'POST' ? { body: { ok: true, id: 9 } } : { body: empty }));
    render(<FlowsScreen />);
    await screen.findByText(/No flow yet/);
    upload(flowExportJson(doc, 2));
    expect(await screen.findByRole('heading', { name: 'Read before you import' })).toBeInTheDocument();
    expect(screen.getByText('Run the tests first.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Import as a draft' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ import: doc }));
    await waitFor(() => expect(location.pathname).toBe('/flows/9'));
  });

  it('refuses a file that is not a flow, or breaks the rules, and sends nothing', async () => {
    const calls = stubServer(() => ({ body: empty }));
    render(<FlowsScreen />);
    await screen.findByText(/No flow yet/);
    upload('{nope');
    expect(await screen.findByText('shared.flow.json can\'t be imported: the file is not JSON.')).toBeInTheDocument();
    const broken = skeletonFlowDoc('x');
    broken.edges = broken.edges.filter((e) => e.from !== 'verify');
    upload(JSON.stringify(broken));
    expect(await screen.findByText(/breaks the flow rules/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Read before you import' })).toBeNull();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('saves a published version as a file', async () => {
    const doc = skeletonFlowDoc('My flow');
    const urls = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: urls, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const calls = stubServer((c) => (c.url.includes('/versions/') ? { body: { doc: { ok: true, doc }, publishedAt: 1 } } : { body: answerFor(doc, [1]) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save v1 as a file' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(calls.some((c) => c.url === '/api/flows/4/versions/1')).toBe(true);
    expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('my-flow-v1.flow.json');
    click.mockRestore();
  });
});

describe('the flow new programmes pin (flows wave 2)', () => {
  const published = (over: Partial<FlowAnswer> = {}): FlowAnswer => ({ ...answerFor(skeletonFlowDoc('Mine'), [1]), ...over });

  // Review 4492 F5: deleting the default also stops new programmes using it, and the console says so before the delete.
  it('the delete confirm of the default flow says new programmes stop using it', async () => {
    stubServer(() => ({ body: published({ isDefault: true }) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText(/if new programmes use it, they stop/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete this flow' }));
    expect(await screen.findByText('New programmes stop using it, and pin no flow until you choose another.')).toBeInTheDocument();
    cleanup();
    stubServer(() => ({ body: published({ isDefault: false }) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this flow' }));
    expect(await screen.findByText('Its draft and every published version are removed.')).toBeInTheDocument();
    expect(screen.queryByText(/New programmes stop using it/)).toBeNull();
  });

  // Review 4492 F1: the default's toggle reads the flow again for its new state, and keeps the document being edited.
  it('a toggle of the default keeps unsaved text and its unsaved mark', async () => {
    let isDefault = false;
    stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') {
        isDefault = (c.body as { flowId: number | null }).flowId === 4;
        return { body: { ok: true, defaultFlowId: isDefault ? 4 : null } };
      }
      return { body: published({ isDefault }) };
    });
    render(<FlowsScreen openId={4} />);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.change(title, { target: { value: 'Typed, not saved' } });
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Stop using for new programmes' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed, not saved');
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  it('names a published flow the one new programmes pin, and can stop', async () => {
    let isDefault = false;
    const calls = stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') {
        isDefault = (c.body as { flowId: number | null }).flowId === 4;
        return { body: { ok: true, defaultFlowId: isDefault ? 4 : null } };
      }
      return { body: published({ isDefault }) };
    });
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Stop using for new programmes' })).toBeInTheDocument();
    expect(calls.find((c) => c.url === '/api/flows/default')?.body).toEqual({ flowId: 4 });
    expect(screen.getByText('New programmes pin this flow\'s newest version.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stop using for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Use for new programmes' })).toBeInTheDocument();
    expect(calls.filter((c) => c.url === '/api/flows/default').at(-1)?.body).toEqual({ flowId: null });
  });

  it('offers nothing for a flow never published, and shows how many programmes pin one', async () => {
    stubServer(() => ({ body: answerFor(skeletonFlowDoc('Mine')) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Nothing published yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use for new programmes' })).toBeNull();
    cleanup();
    stubServer((c) => ({ body: c.url.endsWith('/programmes') ? { programmes: [] } : published({ flow: { ...published().flow, pinnedBy: 2 } }) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('pinned by 2 programmes')).toBeInTheDocument();
  });

  it('shows the server\'s reason when a pinned flow is not deleted', async () => {
    stubServer((c) => (c.method === 'DELETE'
      ? { status: 409, body: { ok: false, error: 'flow-pinned', detail: 'pinned by 1 programme' } }
      : { body: published() }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this flow' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Not deleted: it is pinned by 1 programme, and a pinned flow is kept')).toBeInTheDocument();
  });

  it('marks the default and the pinned flows in the list', async () => {
    const flow = { id: 4, title: 'Mine', source: null, updatedAt: 1, latestVersion: 1, pinnedBy: 3 };
    const list: FlowsListAnswer = { flows: [flow, { ...flow, id: 5, title: 'Other', pinnedBy: 0 }], templates: [], defaultFlowId: 4 };
    stubServer(() => ({ body: list }));
    render(<FlowsScreen />);
    expect(await screen.findByText('new programmes')).toBeInTheDocument();
    expect(screen.getByText('pinned by 3 programmes')).toBeInTheDocument();
    expect(screen.getAllByText(/^pinned by/)).toHaveLength(1);
  });
});

describe('the programmes on a flow (flows wave 3a)', () => {
  it('lists each pinning programme with the step it is on, and why', async () => {
    const base = answerFor(skeletonFlowDoc('Mine'), [1]);
    const answer: FlowAnswer = { ...base, flow: { ...base.flow, pinnedBy: 2 } };
    // The draft calls the dispatch step "Dispatch the wave"; the pinned version the server placed programme A on calls it
    // otherwise, and that is the name shown (review 4528 F6). Programme C is an older server's row, with no title: its id.
    const programmes = [
      { slug: 'programme-a', title: 'Programme A', version: 1,
        position: { blockId: 'dispatch', blockTitle: 'Dispatch, as pinned', why: 'run 12 is dispatched (wave 1 of 2)' } },
      { slug: 'programme-b', title: 'Programme B', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' } },
      { slug: 'programme-c', title: 'Programme C', version: 1, position: { blockId: 'dispatch', why: 'run 13 is working (wave 1 of 2)' } },
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: answer }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('v1 · Dispatch, as pinned')).toBeInTheDocument();
    expect(screen.queryByText('v1 · Dispatch the wave')).toBeNull();
    expect(screen.getByText('run 12 is dispatched (wave 1 of 2)')).toBeInTheDocument();
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
    expect(screen.getByText('before the first wave')).toBeInTheDocument();
    expect(screen.getByText('v1 · dispatch')).toBeInTheDocument();
  });

  const pinnedAnswer = (): FlowAnswer => {
    const base = answerFor(skeletonFlowDoc('Mine'), [1]);
    return { ...base, flow: { ...base.flow, pinnedBy: 1 } };
  };

  // Review 4528 F2: a row whose position did not arrive (an answer from a build that sends none) is shown, never thrown.
  it('a row with no position says where it is could not be read, and the section still draws', async () => {
    stubServer((c) => (c.url.endsWith('/programmes')
      ? { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: 1 }] } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('Where it is could not be read.')).toBeInTheDocument();
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
  });

  // Review 4528 F5: the loading and the error branch.
  it('says it is loading while the read is out', async () => {
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => String(input).endsWith('/programmes')
      ? new Promise<Response>(() => {})
      : Promise.resolve(new Response(JSON.stringify(pinnedAnswer()), { status: 200, headers: { 'content-type': 'application/json' } }))));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programmes on this flow')).toBeInTheDocument();
    expect(screen.getAllByRole('status').filter((n) => n.textContent === 'Loading…')).toHaveLength(1);
  });

  it('says the programmes could not be read when the read fails', async () => {
    stubServer((c) => (c.url.endsWith('/programmes') ? { status: 503, body: { ok: false, error: 'unavailable' } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/^The programmes could not be read: /);
  });

  // Flows wave 3b: the newest outcome the coordinator reported, titled from the version it was reported against.
  it('shows the last reported outcome, and what the flow would do, as not acted on', async () => {
    const programmes = [
      { slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
        lastOutcome: { blockId: 'build', blockTitle: 'Build, as reported', outcome: 'done', nextBlock: 'verify', wouldSend: 'observe verify', at: 1 } },
      { slug: 'programme-b', title: 'Programme B', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
        lastOutcome: { blockId: 'build', outcome: 'done', nextBlock: 'verify', wouldSend: 'observe verify', at: 2 } },
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('Last reported: Build, as reported → done; the flow would observe verify')).toBeInTheDocument();
    // An older server's outcome carries no title: the block's id.
    expect(screen.getByText('Last reported: build → done; the flow would observe verify')).toBeInTheDocument();
    // Kit wave 15 B6: the line no longer guesses "(not acted on yet)"; the entry line under it says what the engine did.
    expect(screen.queryByText(/not acted on yet/)).toBeNull();
  });

  // Kit wave 17 (M2): the operator's own tick on a gate reads "You answered", never "Last reported".
  it("says the operator's answer to a gate as 'You answered', and a coordinator's report as before", async () => {
    const row = (slug: string, by?: 'operator' | 'coordinator') => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { blockId: 'gate', blockTitle: 'Approve the plan', outcome: 'approved', nextBlock: 'ship', wouldSend: 'observe ship', at: 3,
        ...(by === undefined ? {} : { by }) },
    });
    const programmes = [row('answered', 'operator'), row('reported', 'coordinator')];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme answered')).toBeInTheDocument();
    expect(screen.getAllByText('You answered Approve the plan → approved')).toHaveLength(1);
    expect(screen.getAllByText(/^Last reported/)).toHaveLength(1);
    expect(screen.getByText('Last reported: Approve the plan → approved; the flow would observe ship')).toBeInTheDocument();
  });

  // Kit wave 15 B6: the entry line says what the engine did, never the session or the mail of a send; an older server's row
  // (no `entered`) reads as recorded, not sent. Red when a branch of `flowEntryWords` or its line is dropped.
  it('says under each last outcome what the engine did with it', async () => {
    const at = { blockId: 'build', outcome: 'done', nextBlock: 'verify', wouldSend: 'send worker verify', at: 1 };
    const row = (slug: string, entered?: string) => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { ...at, ...(entered === undefined ? {} : { entered }) },
    });
    const programmes = [
      row('sent', 'sent worker lane-a-session mail 4821'), row('held', 'held missing spec.path'), row('shadow', 'shadow'),
      row('observe', 'observe verify'), row('old'),
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme sent')).toBeInTheDocument();
    expect(screen.getAllByText('sent to worker')).toHaveLength(1);
    expect(screen.getAllByText('held: missing spec.path')).toHaveLength(1);
    // shadow, observe and the older server's absent entry each say nothing was sent.
    expect(screen.getAllByText('recorded, not sent')).toHaveLength(3);
    expect(document.body.textContent).not.toMatch(/lane-a-session|4821/);
  });

  // Kit wave 16: a raise verdict is said as an ask, and Shadow's nothing-raised is stated; a Live entry says it asked.
  it('says what an approval gate would ask, and that the engine asked when it did', async () => {
    const at = { blockId: 'build', outcome: 'done', nextBlock: 'gate', at: 1 };
    const programmes = [
      { slug: 'shadowed', title: 'Programme shadowed', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
        lastOutcome: { ...at, wouldSend: 'raise approval gate options=approved,changes', entered: 'shadow' } },
      { slug: 'asked', title: 'Programme asked', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
        lastOutcome: { ...at, wouldSend: 'raise approval gate options=approved,changes', entered: 'raised approval item 812' } },
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme shadowed')).toBeInTheDocument();
    expect(screen.getAllByText(/the flow would ask you at gate \(approved, changes\); your answer settles its item and the coordinator confirms nothing; in Shadow nothing is raised, so the coordinator reports the step after the gate/)).toHaveLength(2);
    expect(screen.getAllByText('asked you (item 812)')).toHaveLength(1);
  });

  // Kit wave 15 B6: whether the coordinator went where the earlier report said the flow led. Red when the comparison or
  // either line is dropped; a row with no `prior` shows neither.
  it('says whether the coordinator went where the flow led, and nothing without an earlier report', async () => {
    // Each row reports a different block, so a swapped comparison cannot pass by symmetry. The flow led programme `led` to
    // `verify`, and it reported `verify`; it led `elsewhere` to `verify` too, and that one reported `review`.
    const row = (slug: string, blockId: string, blockTitle: string, prior?: { nextBlock: string }) => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { blockId, blockTitle, outcome: 'done', nextBlock: 'ship', wouldSend: 'observe ship', at: 3, entered: 'shadow',
        ...(prior === undefined ? {} : { prior }) },
    });
    const programmes = [
      row('led', 'verify', 'Verify the build', { nextBlock: 'verify' }),
      row('elsewhere', 'review', 'Review the plan', { nextBlock: 'verify' }),
      row('first', 'build', 'Build it'),
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme led')).toBeInTheDocument();
    expect(screen.getAllByText('the coordinator then reported Verify the build, as the flow led')).toHaveLength(1);
    expect(screen.getAllByText('the coordinator then reported Review the plan, not where the flow led')).toHaveLength(1);
    expect(screen.getAllByText(/^the coordinator then reported/)).toHaveLength(2);
  });

  // Review 6069 A-1: an older server sends a prior with no `at` and a row with no `moves`; the line is still judged as before.
  // A prior with no `at` is judged from the newest report's time (`last.at`): the second row's move came before that
  // report, so its line stays; a fallback to any earlier time would hide it.
  it("an older server's prior with no `at` and a row with no `moves` still shows the judged line", async () => {
    const row = (slug: string, moves?: object[]) => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { blockId: 'review', blockTitle: 'Review the plan', outcome: 'done', nextBlock: 'ship', wouldSend: 'observe ship', at: 3, entered: 'shadow', prior: { nextBlock: 'verify' } },
      ...(moves === undefined ? {} : { moves }),
    });
    const programmes = [row('older'), row('moved-before', [{ from: 1, to: 2, fromBlock: null, toBlock: null, picked: false, at: 2 }])];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme older')).toBeInTheDocument();
    expect(screen.getAllByText('the coordinator then reported Review the plan, not where the flow led')).toHaveLength(2);
  });

  // Review 6069 A-6: the operator's own tick is not a coordinator's report, so a row it ended is not judged; a coordinator's is.
  it("shows no 'the coordinator then reported' line for the operator's own tick, and shows it for a coordinator's", async () => {
    const row = (slug: string, by: 'operator' | 'coordinator') => ({
      slug, title: `Programme ${slug}`, version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { blockId: 'gate', blockTitle: 'Approve the plan', outcome: 'approved', nextBlock: 'ship', wouldSend: 'observe ship', at: 3, entered: 'shadow', by, prior: { nextBlock: 'verify' } },
    });
    const programmes = [row('ticked', 'operator'), row('reported', 'coordinator')];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme ticked')).toBeInTheDocument();
    const judged = screen.getAllByText(/^the coordinator then reported/);
    expect(judged).toHaveLength(1);
    expect(judged[0]!.closest('div')!.textContent ?? '').toContain('Programme reported');
  });

  // Wave 9's review (round 2): a JSON null position or outcome is "not arrived", never a throw.
  it('a null position and a null outcome draw as not arrived, and nothing throws', async () => {
    stubServer((c) => (c.url.endsWith('/programmes')
      ? { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: 1, position: null, lastOutcome: null }] } }
      : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(screen.getByText('Where it is could not be read.')).toBeInTheDocument();
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
    expect(screen.queryByText(/^Last reported/)).toBeNull();
  });

  it('asks nothing for a flow no programme pins', async () => {
    const calls = stubServer(() => ({ body: answerFor(skeletonFlowDoc('Mine'), [1]) }));
    render(<FlowsScreen openId={4} />);
    await screen.findByText('Nothing published yet.').catch(() => screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(calls.some((c) => c.url.endsWith('/programmes'))).toBe(false);
    expect(screen.queryByText('Programmes on this flow')).toBeNull();
  });

  // Kit wave 18, task 5: one read of the programmes, shared by the section and the canvas.
  const reads = (calls: Call[]): number => calls.filter((c) => c.url.endsWith('/programmes')).length;

  it('reads the programmes once for a pinned flow, and never for an unpinned one', async () => {
    const programmes = [{ slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: 'dispatch', blockTitle: null, why: 'w' } }];
    const pinned = stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    const one = render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Programme A')).toBeInTheDocument();
    expect(reads(pinned)).toBe(1);
    one.unmount();
    vi.unstubAllGlobals();
    const unpinned = stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: answerFor(skeletonFlowDoc('Mine'), [1]) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Steps')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(reads(unpinned)).toBe(0);
    expect(screen.queryByText('Programmes on this flow')).toBeNull();
  });

  it("draws a programme's dot on its step in the diagram, and none for a null, an unplaced or a vanished step", async () => {
    const programmes = [
      { slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: 'dispatch', blockTitle: null, why: 'w' } },
      { slug: 'programme-b', title: 'Programme B', version: 1, position: null },
      { slug: 'programme-c', title: 'Programme C', version: 1 },
      { slug: 'programme-d', title: 'Programme D', version: 1, position: { blockId: 'removed-since', blockTitle: 'Gone', why: 'w' } },
    ];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    const { container } = render(<FlowsScreen openId={4} />);
    await screen.findByText('Programme A');
    await waitFor(() => expect(container.querySelectorAll('circle.flow-live')).toHaveLength(1));
    const dispatch = skeletonFlowDoc('Mine').blocks.find((b) => b.id === 'dispatch')!;
    const step = screen.getByRole('button', { name: stepButtonName(dispatch, { titles: ['Programme A'], ended: false }) });
    expect(step.querySelector('circle.flow-live')).not.toBeNull();
    // The vanished step's programme is still listed below, not drawn.
    expect(screen.getByText('Programme D')).toBeInTheDocument();
  });

  it('an answer whose list holds a null reads as a failed read and does not throw while rendering (fix round 1, F3)', async () => {
    const programmes = [{ slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: 'dispatch', blockTitle: null, why: 'w' } }, null];
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: pinnedAnswer() }));
    const { container } = render(<FlowsScreen openId={4} />);
    expect(await screen.findByText(/The programmes could not be read/)).toBeInTheDocument();
    expect(screen.queryByText('Programme A')).toBeNull();
    expect(container.querySelectorAll('circle.flow-live')).toHaveLength(0);
  });

  it('reads the programmes again after a move succeeds (two reads in all)', async () => {
    let moved = false;
    const base = answerFor(skeletonFlowDoc('Mine'), [1, 3]);
    const twoVersions: FlowAnswer = { ...base, flow: { ...base.flow, pinnedBy: 1 } };
    const preview: FlowMovePreview = {
      from: 1, to: 3, current: { blockId: 'build', title: 'Build it', source: 'report' },
      mapping: { kind: 'maps', blockId: 'build', title: 'Build it' }, changedPrompts: [], removedBlocks: [],
    };
    const MOVE = '/api/flows/4/programmes/programme-a/move';
    const calls = stubServer((c) => {
      if (c.url === MOVE) return (c.body as { apply?: boolean }).apply === true
        ? (moved = true, { body: { ok: true, id: 4, version: 3, mapping: preview.mapping, toBlock: 'build', picked: false, notice: null } satisfies FlowMoveAnswer })
        : { body: { ok: true, preview } };
      if (c.url.endsWith('/programmes')) return { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: moved ? 3 : 1, position: { blockId: null, blockTitle: null, why: 'w' } }] } };
      return { body: twoVersions };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: { stepUpStart: vi.fn(), stepUpFinish: vi.fn(), stepUpPassphrase: vi.fn() } }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    expect(reads(calls)).toBe(1);
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    await waitFor(() => expect(reads(calls)).toBe(2));
    expect(await screen.findByText('v3 · not on a step')).toBeInTheDocument();
  });

  // Fix round 1 (review of task 5, item 1): a read that fails after a good one keeps the rows, and says they may be old.
  it('a failed re-read after a move keeps the rows and says they may be out of date; a later good read clears it', async () => {
    let moved = false;
    let down = false;
    const base = answerFor(skeletonFlowDoc('Mine'), [1, 3]);
    const twoVersions: FlowAnswer = { ...base, flow: { ...base.flow, pinnedBy: 1 } };
    const preview: FlowMovePreview = {
      from: 1, to: 3, current: { blockId: 'build', title: 'Build it', source: 'report' },
      mapping: { kind: 'maps', blockId: 'build', title: 'Build it' }, changedPrompts: [], removedBlocks: [],
    };
    const MOVE = '/api/flows/4/programmes/programme-a/move';
    stubServer((c) => {
      if (c.url === MOVE) return (c.body as { apply?: boolean }).apply === true
        ? (moved = true, down = true, { body: { ok: true, id: 4, version: 3, mapping: preview.mapping, toBlock: 'build', picked: false, notice: null } satisfies FlowMoveAnswer })
        : { body: { ok: true, preview } };
      if (c.url.endsWith('/programmes')) {
        return down ? { status: 503, body: { ok: false, error: 'unavailable' } }
          : { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: moved ? 3 : 1, position: { blockId: null, blockTitle: null, why: 'w' } }] } };
      }
      return { body: twoVersions };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: { stepUpStart: vi.fn(), stepUpFinish: vi.fn(), stepUpPassphrase: vi.fn() } }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/^Not read again: .+\. What is shown may be out of date\.$/);
    expect(screen.getByText('v1 · not on a step')).toBeInTheDocument();
    down = false;
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByText('v3 · not on a step')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a first read that fails shows the could-not-be-read alert and no rows, and no stale line', async () => {
    stubServer((c) => (c.url.endsWith('/programmes') ? { status: 503, body: { ok: false, error: 'unavailable' } } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/^The programmes could not be read: /);
    expect(screen.queryByText(/Not read again/)).toBeNull();
    expect(screen.queryByText(/^v1 · (not on a step|dispatch)/)).toBeNull();
  });

  // Fix round 1, item 4: an answer with no list is a failed read, with a word, not an empty list and not a throw.
  it('an answer with no programmes list is a failed read with a word', async () => {
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: {} } : { body: pinnedAnswer() }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The programmes could not be read: the answer carried no list of programmes');
  });

  // Fix round 1, item 3: the dots follow the pin. A flow that stops being pinned while open draws none.
  it('draws no dot once the flow is no longer pinned', async () => {
    let pinnedBy = 1;
    stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') { pinnedBy = 0; return { body: { ok: true, defaultFlowId: 4 } }; }
      if (c.url.endsWith('/programmes')) return { body: { programmes: [{ slug: 'programme-a', title: 'Programme A', version: 1, position: { blockId: 'dispatch', blockTitle: null, why: 'w' } }] } };
      const a = answerFor(skeletonFlowDoc('Mine'), [1]);
      return { body: { ...a, flow: { ...a.flow, pinnedBy } } };
    });
    const { container } = render(<FlowsScreen openId={4} />);
    await waitFor(() => expect(container.querySelectorAll('circle.flow-live')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Use for new programmes' }));
    await waitFor(() => expect(screen.queryByText('Programmes on this flow')).toBeNull());
    expect(container.querySelectorAll('circle.flow-live')).toHaveLength(0);
  });
});

describe('moving a step on the canvas (flows wave 5a)', () => {
  it('a moved step is an unsaved change, and the saved draft carries its new place', async () => {
    let doc = skeletonFlowDoc('Mine');
    const calls = stubServer((c) => {
      if (c.method === 'PUT') { doc = (c.body as { doc: FlowDoc }).doc; return { body: { ok: true, problems: [] } }; }
      return { body: answerFor(doc) };
    });
    render(<FlowsScreen openId={4} />);
    const first = doc.blocks[0]!;
    const step = await screen.findByRole('button', { name: stepButtonName(first) });
    fireEvent.keyDown(step, { key: 'ArrowRight', shiftKey: true });
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const saved = (calls.find((c) => c.method === 'PUT')!.body as { doc: FlowDoc }).doc;
    expect(saved.blocks.find((b) => b.id === first.id)?.at).toEqual({ x: first.at.x + 40, y: first.at.y });
    // A move is a draft edit only: nothing publishes, and no flow runs.
    expect(calls.filter((c) => c.method === 'POST'), 'no publish, no other write').toEqual([]);
  });
});

// Kit wave 18, task 6: connecting on the canvas, and selection's one owner (the editor's `selected`).
describe('connecting steps on the canvas (Kit wave 18)', () => {
  const byId = (doc: FlowDoc, id: string) => doc.blocks.find((b) => b.id === id)!;
  const outlineRow = (word: string): HTMLElement => screen.getByText(word, { exact: false }).closest('button')!;

  it('a keyboard connection changes the outline, marks the draft unsaved, selects the source step and opens its inspector', async () => {
    const doc = skeletonFlowDoc('Mine');
    const [dispatch, verify, review] = [byId(doc, 'dispatch'), byId(doc, 'verify'), byId(doc, 'review')];
    const calls = stubServer(() => ({ body: answerFor(doc) }));
    render(<FlowsScreen openId={4} />);
    const handle = await screen.findByRole('button', { name: flowHandleName('dispatched', dispatch.title, verify.title) });
    expect(outlineRow(`dispatched → ${verify.title}`).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('unsaved changes')).toBeNull();
    fireEvent.keyDown(handle, { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: stepButtonName(review) }), { key: 'Enter' });
    // The outline's line for the step now reads the new target, and that row is the pressed one.
    const row = outlineRow(`dispatched → ${review.title}`);
    expect(row.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: dispatch.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: stepButtonName(dispatch) }).getAttribute('aria-pressed')).toBe('true');
    // The inspector shows the new target.
    expect(screen.getByLabelText('Where dispatched leads')).toHaveValue('review');
    expect(calls.filter((c) => c.method !== 'GET'), 'a connection is a draft edit only').toEqual([]);
  });

  it('a pointer drag from a handle to a step does the same', async () => {
    const doc = skeletonFlowDoc('Mine');
    const [verify, review] = [byId(doc, 'verify'), byId(doc, 'review')];
    stubServer(() => ({ body: answerFor(doc) }));
    render(<FlowsScreen openId={4} />);
    const handle = await screen.findByRole('button', { name: flowHandleName('verified', verify.title, review.title) });
    // verify stands at (464, 96): its handle is centred at (624, 160); close-wave at (904, 96) has its centre at (992, 128).
    // The drop is the pointer's own point (jsdom's svg box is all zeros, so a client point is the diagram's own).
    fireEvent.pointerDown(handle, { clientX: 624, clientY: 160, pointerId: 1, button: 0 });
    fireEvent.pointerMove(handle, { clientX: 992, clientY: 128, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 992, clientY: 128, pointerId: 1 });
    expect(outlineRow(`verified → ${byId(doc, 'close-wave').title}`).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  it('selecting on the canvas presses the outline row, and selecting in the outline presses the canvas step', async () => {
    const doc = skeletonFlowDoc('Mine');
    const [dispatch, verify] = [byId(doc, 'dispatch'), byId(doc, 'verify')];
    stubServer(() => ({ body: answerFor(doc) }));
    render(<FlowsScreen openId={4} />);
    const canvasStep = (b: typeof dispatch) => screen.getByRole('button', { name: stepButtonName(b) });
    fireEvent.click(await screen.findByRole('button', { name: stepButtonName(dispatch) }), { detail: 1 });
    expect(outlineRow(`dispatched → ${verify.title}`).getAttribute('aria-pressed')).toBe('true');
    expect(canvasStep(dispatch).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(outlineRow(`verified → `));
    expect(canvasStep(verify).getAttribute('aria-pressed')).toBe('true');
    expect(canvasStep(dispatch).getAttribute('aria-pressed')).toBe('false');
    expect(outlineRow(`dispatched → `).getAttribute('aria-pressed')).toBe('false');
  });
});

// Kit wave 15 PR A: every Flows write asks the account gate. The step's client is a double (jsdom has no passkey, so the step
// offers the passphrase), and the doors answer through the stubbed fetch.
describe('the account gate on the Flows writes (Kit wave 15 PR A)', () => {
  const stepClient = () => ({
    stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
    stepUpFinish: vi.fn(),
    stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
  });
  const confirmWithPassphrase = async (): Promise<void> => {
    fireEvent.change(await screen.findByLabelText('Passphrase'), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm with passphrase' }));
    await waitFor(() => expect(screen.queryByLabelText('Passphrase')).toBeNull());
  };

  // Red when Publish stops going through the step (a refused publish would then only say its wire word).
  it('a publish refused step-up-required shows the step and says nothing changed; pressed again after it, it publishes', async () => {
    let posts = 0;
    const calls = stubServer((c) => {
      if (c.method === 'POST') {
        posts += 1;
        return posts === 1 ? { status: 403, body: { ok: false, error: 'step-up-required' } } : { body: { ok: true, version: 1 } };
      }
      return { body: answerFor(skeletonFlowDoc('Mine'), posts > 1 ? [1] : []) };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText("Changing this flow needs a fresh check that it's you.")).toBeInTheDocument();
    expect(screen.getByText("Nothing changed yet. Confirm it's you, then press Publish again.")).toBeInTheDocument();
    await confirmWithPassphrase();
    // The step never sends the act by itself: one publish so far.
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });

  // Red when "Use for new programmes" stops going through the step (D-9305).
  it('naming the flow the default refused step-up-required shows the step; stopping needs none', async () => {
    let isDefault = false;
    let puts = 0;
    stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') {
        puts += 1;
        if (puts === 1) return { status: 403, body: { ok: false, error: 'step-up-required' } };
        isDefault = (c.body as { flowId: number | null }).flowId === 4;
        return { body: { ok: true, defaultFlowId: isDefault ? 4 : null } };
      }
      return { body: { ...answerFor(skeletonFlowDoc('Mine'), [1]), isDefault } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByText("Nothing changed yet. Confirm it's you, then press Use for new programmes again.")).toBeInTheDocument();
    await confirmWithPassphrase();
    fireEvent.click(screen.getByRole('button', { name: 'Use for new programmes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop using for new programmes' }));
    expect(await screen.findByRole('button', { name: 'Use for new programmes' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Passphrase')).toBeNull();
  });

  // D-9306: red when Publish stops carrying the draft on screen, or a superseded publish stops reading the draft again.
  it('Publish carries the draft on screen; refused superseded, it says the draft changed and reads it again', async () => {
    const shown = skeletonFlowDoc('Mine');
    const changed = { ...shown, title: 'Changed elsewhere' };
    let reads = 0;
    const calls = stubServer((c) => {
      if (c.method === 'POST') return { status: 409, body: { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' } };
      reads += 1;
      return { body: answerFor(reads === 1 ? shown : changed) };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Not published: the draft changed since this page read it. It has been read again; check it, then publish.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ doc: shown });
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Changed elsewhere'));
    expect(screen.queryByText(/fresh check that it's you/)).toBeNull();
  });

  // Review 4863 F4: red when a superseded publish's re-read puts the stored draft over text typed while the publish was in
  // flight (the answer handler's rule).
  it('text typed while a Publish is in flight survives a superseded, and stays unsaved', async () => {
    const shown = skeletonFlowDoc('Mine');
    let release: (() => void) | undefined;
    let reads = 0;
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'POST') {
        await new Promise<void>((r) => { release = r; });
        return json(409, { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' });
      }
      reads += 1;
      return json(200, answerFor(reads === 1 ? shown : { ...shown, title: 'Changed elsewhere' }));
    }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    const title = await screen.findByRole('textbox', { name: 'Title' });
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    await waitFor(() => expect(release).toBeDefined());
    fireEvent.change(title, { target: { value: 'Typed while it was in flight' } });
    release!();
    expect(await screen.findByText('Not published: the draft changed since this page read it. What you typed since is kept, not saved; saving it replaces the stored draft.')).toBeInTheDocument();
    expect(reads).toBe(2);
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Typed while it was in flight');
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  // Review 4868 F-D: red when Publish is enabled again before the re-read lands (a second press would send the old text, and
  // its refusal would read the first re-read's text as typing).
  it('Publish stays disabled while a superseded publish re-reads the draft', async () => {
    const shown = skeletonFlowDoc('Mine');
    let releaseRead: (() => void) | undefined;
    let reads = 0;
    vi.stubGlobal('fetch', vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (init?.method === 'POST') return json(409, { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' });
      reads += 1;
      if (reads === 2) await new Promise<void>((r) => { releaseRead = r; });
      return json(200, answerFor(reads === 1 ? shown : { ...shown, title: 'Changed elsewhere' }));
    }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    await waitFor(() => expect(releaseRead).toBeDefined());
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
    releaseRead!();
    expect(await screen.findByText(/It has been read again; check it, then publish\./)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish v1' })).toBeEnabled());
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Changed elsewhere');
  });

  // Review 4863 F4: red when a failed re-read after a superseded publish replaces the editor with the failure page.
  it('a superseded publish whose re-read fails keeps the editor and says the draft changed', async () => {
    let reads = 0;
    stubServer((c) => {
      if (c.method === 'POST') return { status: 409, body: { ok: false, error: 'superseded', detail: 'the draft changed since it was shown' } };
      reads += 1;
      return reads === 1 ? { body: answerFor(skeletonFlowDoc('Mine')) } : { status: 503, body: { ok: false, error: 'unavailable' } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Not published: the draft changed since this page read it, and it could not be read again (unavailable). What is on screen is kept.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Mine');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Red when the gate's refusal words are dropped: the note would read the bare wire word `auth-off`.
  it('a write refused auth-off on a dark console says so in words, and shows no step', async () => {
    stubServer((c) => (c.method === 'PUT'
      ? { status: 501, body: { ok: false, error: 'auth-off' } }
      : { body: answerFor(skeletonFlowDoc('Mine')) }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Not saved: sign-in is off on this console, and only a signed-in operator can change a flow')).toBeInTheDocument();
    expect(screen.queryByText(/fresh check that it's you/)).toBeNull();
  });

  // Red when a refused create replaces the list with "could not be read" again.
  it('a new flow refused auth-off keeps the list and says why', async () => {
    const list: FlowsListAnswer = { flows: [], templates: [{ id: 'ccrc', version: 1, title: 'ccrc', note: 'ccrc\'s own method.', doc: skeletonFlowDoc('ccrc') }] };
    stubServer((c) => (c.method === 'POST' ? { status: 501, body: { ok: false, error: 'auth-off' } } : { body: list }));
    render(<FlowsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use template' }));
    expect(await screen.findByText('Not created: sign-in is off on this console, and only a signed-in operator can change a flow')).toBeInTheDocument();
    expect(screen.getByText('ccrc\'s own method.')).toBeInTheDocument();
    expect(screen.queryByText(/could not be read/)).toBeNull();
  });
});

// Kit wave 17: Move to vN on the programmes of a flow. The offer fetches the preview; Confirm applies behind the step-up.
describe('Move to vN on the Flows page (Kit wave 17)', () => {
  const stepClient = () => ({
    stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
    stepUpFinish: vi.fn(),
    stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
  });
  const twoVersions = (): FlowAnswer => {
    const base = answerFor(skeletonFlowDoc('Mine'), [1, 3]);
    return { ...base, flow: { ...base.flow, pinnedBy: 2 } };
  };
  const row = (slug: string, version: number, extra: object = {}): object => ({
    slug, title: `Title ${slug}`, version, position: { blockId: null, blockTitle: null, why: 'before the first wave' }, ...extra,
  });
  const MOVE = '/api/flows/4/programmes/programme-a/move';
  const mapsPreview = {
    from: 1, to: 3, current: { blockId: 'build', title: 'Build it', source: 'report' as const },
    mapping: { kind: 'maps' as const, blockId: 'build', title: 'Build it' },
    changedPrompts: [{ blockId: 'build', title: 'Build it', before: 'Old words', after: 'New words' }],
    removedBlocks: [{ blockId: 'old-step', title: 'Old step' }],
  };
  const pickPreview = {
    ...mapsPreview, mapping: { kind: 'pick' as const, options: [{ blockId: 'verify', title: 'Verify it' }, { blockId: 'merge', title: 'Merge it' }] },
  };
  const serve = (over: (c: Call) => { status?: number; body: unknown } | undefined, programmes: object[] = [row('programme-a', 1), row('programme-b', 3)]): Call[] =>
    stubServer((c) => over(c) ?? (c.url.endsWith('/programmes') ? { body: { programmes } } : { body: twoVersions() }));
  const offer = async (): Promise<void> => { fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ })); };

  it('offers the move on a row older than the newest version only', async () => {
    serve(() => undefined);
    render(<FlowsScreen openId={4} />);
    await screen.findByText('Title programme-a');
    expect(screen.getAllByRole('button', { name: /^Move to v3/ })).toHaveLength(1);
  });

  it('previews with { from, to } alone, and lists the changed prompts, the removed steps and where it lands', async () => {
    const calls = serve((c) => (c.url === MOVE ? { body: { ok: true, preview: mapsPreview } } : undefined));
    render(<FlowsScreen openId={4} />);
    await offer();
    expect(await screen.findByText("Now at Build it, where its coordinator's last report places it.")).toBeInTheDocument();
    expect(screen.getByText('It lands on Build it, the step it is at now.')).toBeInTheDocument();
    expect(screen.getByText('Old words')).toBeInTheDocument();
    expect(screen.getByText('New words')).toBeInTheDocument();
    // Which is which: each prompt carries its label, and its name says which step it is.
    expect(screen.getByText('Before')).toBeInTheDocument();
    expect(screen.getByText('After')).toBeInTheDocument();
    expect(screen.getByLabelText('Before: Build it')).toHaveTextContent('Old words');
    expect(screen.getByLabelText('After: Build it')).toHaveTextContent('New words');
    expect(screen.getByText('Old step')).toBeInTheDocument();
    const sent = calls.find((c) => c.url === MOVE)!;
    expect(sent.method).toBe('POST');
    expect(sent.body).toEqual({ from: 1, to: 3 });
    expect(sent.body).not.toHaveProperty('apply');
  });

  it('a pick shows a Select of the newer version\'s steps, and Confirm waits for one', async () => {
    const calls = serve((c) => (c.url === MOVE
      ? (c.body as { apply?: boolean }).apply === true ? { body: { ok: true, id: 4, version: 3, mapping: pickPreview.mapping, toBlock: 'merge', picked: true, notice: { mailId: 7 } } satisfies FlowMoveAnswer }
        : { body: { ok: true, preview: pickPreview } } : undefined));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    const pick = await screen.findByRole('combobox', { name: 'Step it lands on' });
    expect(within(pick).getAllByRole('option').map((o) => o.textContent)).toEqual(['Pick a step', 'Verify it', 'Merge it']);
    expect(screen.getByRole('button', { name: /^Confirm the move/ })).toBeDisabled();
    fireEvent.change(pick, { target: { value: 'merge' } });
    fireEvent.click(screen.getByRole('button', { name: /^Confirm the move/ }));
    await waitFor(() => expect(calls.some((c) => (c.body as { apply?: boolean } | undefined)?.apply === true)).toBe(true));
    expect(calls.find((c) => (c.body as { apply?: boolean } | undefined)?.apply === true)!.body)
      .toEqual({ from: 1, to: 3, ...flowMoveSeenOf(pickPreview), block: 'merge', apply: true });
  });

  // Red when the screen sends only `current`: the door answers superseded for a missing source, mapping or target.
  it('the apply carries what the preview showed (current, source, mapping, target) for a maps, a pick and a run preview', async () => {
    const runPreview: FlowMovePreview = {
      ...mapsPreview, current: { blockId: 'verify', title: 'Verify it', source: 'run' },
      mapping: { kind: 'run', position: { blockId: 'verify', blockTitle: 'Verify it', why: 'its runs say so' } },
    };
    for (const preview of [mapsPreview, pickPreview, runPreview]) {
      cleanup();
      const calls = serve((c) => (c.url === MOVE
        ? (c.body as { apply?: boolean }).apply === true ? { body: { ok: true, id: 4, version: 3, mapping: preview.mapping, toBlock: null, picked: false, notice: null } satisfies FlowMoveAnswer }
          : { body: { ok: true, preview } } : undefined));
      render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
      await offer();
      if (preview.mapping.kind === 'pick') fireEvent.change(await screen.findByRole('combobox', { name: 'Step it lands on' }), { target: { value: 'merge' } });
      fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
      await waitFor(() => expect(calls.some((c) => (c.body as { apply?: boolean } | undefined)?.apply === true)).toBe(true));
      const body = calls.find((c) => (c.body as { apply?: boolean } | undefined)?.apply === true)!.body;
      expect(body).toEqual({ from: 1, to: 3, ...flowMoveSeenOf(preview), block: preview.mapping.kind === 'pick' ? 'merge' : null, apply: true });
      expect(body).toMatchObject({ mapping: preview.mapping.kind });
    }
  });

  it('Confirm on a maps mapping sends block null, then closes the preview and reads the programmes again', async () => {
    let moved = false;
    const calls = serve((c) => {
      if (c.url === MOVE) return (c.body as { apply?: boolean }).apply === true
        ? (moved = true, { body: { ok: true, id: 4, version: 3, mapping: mapsPreview.mapping, toBlock: 'build', picked: false, notice: null } satisfies FlowMoveAnswer })
        : { body: { ok: true, preview: mapsPreview } };
      if (c.url.endsWith('/programmes')) return { body: { programmes: [row('programme-a', moved ? 3 : 1, moved ? { moves: [{ from: 1, to: 3, fromBlock: 'build', toBlock: 'build', picked: false, at: 1 }] } : {})] } };
      return undefined;
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText('Moved from v1 to v3, at build')).toBeInTheDocument();
    expect(calls.find((c) => (c.body as { apply?: boolean } | undefined)?.apply === true)!.body)
      .toEqual({ from: 1, to: 3, ...flowMoveSeenOf(mapsPreview), block: null, apply: true });
    expect(screen.queryByText('Old words')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Move to v3/ })).toBeNull();
  });

  it('an apply refused step-up-required shows the editor\'s step, and pressed again after it, moves', async () => {
    let applies = 0;
    const calls = serve((c) => {
      if (c.url !== MOVE) return undefined;
      if ((c.body as { apply?: boolean }).apply !== true) return { body: { ok: true, preview: mapsPreview } };
      applies += 1;
      return applies === 1 ? { status: 403, body: { ok: false, error: 'step-up-required' } }
        : { body: { ok: true, id: 4, version: 3, mapping: mapsPreview.mapping, toBlock: 'build', picked: false, notice: { mailId: 8 } } satisfies FlowMoveAnswer };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    // The step names the move (a programme's flow version), never "this flow", and the row echoes it (T5).
    expect(await screen.findByText("Changing which version of a flow a programme follows needs a fresh check that it's you.")).toBeInTheDocument();
    expect(screen.getByText("Nothing changed yet. Confirm it's you, then press Confirm the move again.")).toBeInTheDocument();
    expect(screen.getByText("Confirm it's you in the note above, then press Confirm the move again.")).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText('Passphrase'), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm with passphrase' }));
    await waitFor(() => expect(screen.queryByLabelText('Passphrase')).toBeNull());
    expect(applies).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /^Confirm the move/ }));
    await waitFor(() => expect(applies).toBe(2));
    expect(calls.filter((c) => c.url === MOVE)).toHaveLength(3);
    // Review of task 4: red when the success path stops releasing the note this move claimed: it would still say "press Confirm again".
    await waitFor(() => expect(screen.queryByText(STEP_NOTE)).toBeNull());
  });

  // Red when `open()` does not reset the echo: after Cancel and a reopen the stale step-up line shows again.
  it('the step-up echo is gone when the preview is cancelled and opened again', async () => {
    serve((c) => (c.url !== MOVE ? undefined
      : (c.body as { apply?: boolean }).apply === true ? { status: 403, body: { ok: false, error: 'step-up-required' } }
        : { body: { ok: true, preview: mapsPreview } }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText("Confirm it's you in the note above, then press Confirm the move again.")).toBeInTheDocument();
    expect(screen.getByText("Nothing changed yet. Confirm it's you, then press Confirm the move again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel the move/ }));
    // Review 6069 A-2: Cancel also takes back the page note this move set.
    expect(screen.queryByText("Nothing changed yet. Confirm it's you, then press Confirm the move again.")).toBeNull();
    await offer();
    await screen.findByText('Old words');
    expect(screen.queryByText("Confirm it's you in the note above, then press Confirm the move again.")).toBeNull();
  });

  const STEP_NOTE = "Nothing changed yet. Confirm it's you, then press Confirm the move again.";
  const confirmPassphrase = async (): Promise<void> => {
    fireEvent.change(await screen.findByLabelText('Passphrase'), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm with passphrase' }));
    await waitFor(() => expect(screen.queryByLabelText('Passphrase')).toBeNull());
  };

  // Review 6069 F1: red when a second Confirm loses the note's owner, so a later refusal or Cancel leaves "press Confirm again".
  it('a second refusal after the step-up, then Cancel: the move\'s note is gone', async () => {
    let applies = 0;
    serve((c) => {
      if (c.url !== MOVE) return undefined;
      if ((c.body as { apply?: boolean }).apply !== true) return { body: { ok: true, preview: mapsPreview } };
      applies += 1;
      return applies === 1 ? { status: 403, body: { ok: false, error: 'step-up-required' } }
        : { status: 409, body: { ok: false, error: 'superseded', detail: 'the programme moved since the preview' } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText(STEP_NOTE)).toBeInTheDocument();
    await confirmPassphrase();
    fireEvent.click(screen.getByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText('Not moved: superseded: the programme moved since the preview')).toBeInTheDocument();
    expect(screen.queryByText(STEP_NOTE)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel the move/ }));
    expect(screen.queryByText(STEP_NOTE)).toBeNull();
  });

  // Review 6069 A-1: red when Cancel clears whichever note is showing, not only the one this move set.
  it('Cancel leaves a note another act set while the preview was open', async () => {
    serve((c) => {
      if (c.method === 'PUT') return { body: { ok: true, problems: [] } };
      if (c.url !== MOVE) return undefined;
      return (c.body as { apply?: boolean }).apply === true ? { status: 403, body: { ok: false, error: 'step-up-required' } }
        : { body: { ok: true, preview: mapsPreview } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText(STEP_NOTE)).toBeInTheDocument();
    await confirmPassphrase();
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel the move/ }));
    expect(screen.getByText('Draft saved.')).toBeInTheDocument();
  });

  // Wave 17 note section 6 minor (plan decision 9, D-9804): red when a successful move wipes a note another act set.
  it('a move that succeeds leaves another act\'s note alone', async () => {
    serve((c) => {
      if (c.method === 'PUT') return { body: { ok: true, problems: [] } };
      if (c.url !== MOVE) return undefined;
      return (c.body as { apply?: boolean }).apply === true
        ? { body: { ok: true, id: 4, version: 3, mapping: mapsPreview.mapping, toBlock: 'build', picked: false, notice: null } satisfies FlowMoveAnswer }
        : { body: { ok: true, preview: mapsPreview } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    await screen.findByText('Old words');
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Confirm the move/ }));
    await waitFor(() => expect(screen.queryByText('Old words')).toBeNull());
    expect(screen.getByText('Draft saved.')).toBeInTheDocument();
  });

  // Red when the move's refusal says it cannot "change a flow": a move changes a programme's pin, not a flow.
  it('a move refused auth-off says it moves a programme\'s flow pin', async () => {
    serve((c) => (c.url !== MOVE ? undefined
      : (c.body as { apply?: boolean }).apply === true ? { status: 501, body: { ok: false, error: 'auth-off' } }
        : { body: { ok: true, preview: mapsPreview } }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText("Not moved: sign-in is off on this console, and only a signed-in operator can move a programme's flow pin")).toBeInTheDocument();
  });

  // Red when the page judges the coordinator against the flow after the operator moved the programme since its report (M3).
  it('judges the coordinator only when no move came at or after the prior report (before judged; between and newer not)', async () => {
    // The prior report is at 3 and the newest at 6; the move is at 2 (before), 4 (between) or 9 (after the newest).
    const rows = [['before', 2], ['between', 4], ['newer', 9]].map(([slug, at]) => ({
      slug, title: `Title ${slug}`, version: 3, position: { blockId: null, blockTitle: null, why: 'before the first wave' },
      lastOutcome: { blockId: 'review', blockTitle: 'Review the plan', outcome: 'done', nextBlock: 'ship', wouldSend: 'observe ship', at: 6, entered: 'shadow', prior: { nextBlock: 'verify', at: 3 } },
      moves: [{ from: 1, to: 3, fromBlock: null, toBlock: null, picked: false, at }],
    }));
    stubServer((c) => (c.url.endsWith('/programmes') ? { body: { programmes: rows } } : { body: twoVersions() }));
    render(<FlowsScreen openId={4} />);
    await screen.findByText('Title before');
    const judged = screen.getAllByText(/^the coordinator then reported/);
    expect(judged).toHaveLength(1);
    const rowText = judged[0]!.closest('div')!.textContent ?? '';
    expect(rowText).toContain('Title before');
    expect(rowText).not.toContain('Title between');
    expect(rowText).not.toContain('Title newer');
  });

  it('an apply the server refuses shows its detail, and the preview stays', async () => {
    serve((c) => (c.url !== MOVE ? undefined
      : (c.body as { apply?: boolean }).apply === true ? { status: 409, body: { ok: false, error: 'conflict', detail: 'the programme moved since the preview' } }
        : { body: { ok: true, preview: mapsPreview } }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await offer();
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText('Not moved: conflict: the programme moved since the preview')).toBeInTheDocument();
    expect(screen.getByText('Old words')).toBeInTheDocument();
  });

  it('a refused preview shows the detail in place of the preview, with no Confirm', async () => {
    serve((c) => (c.url === MOVE ? { status: 409, body: { ok: false, error: 'conflict', detail: 'a gate item is open' } } : undefined));
    render(<FlowsScreen openId={4} />);
    await offer();
    expect(await screen.findByText('Not previewed: conflict: a gate item is open')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Confirm the move/ })).toBeNull();
  });

  it('with two older rows, each offer, confirm and cancel is named by its own programme', async () => {
    serve((c) => (c.url.endsWith('/move') ? { body: { ok: true, preview: mapsPreview } } : undefined),
      [row('programme-a', 1), row('programme-c', 1)]);
    render(<FlowsScreen openId={4} />);
    const second = await screen.findByRole('button', { name: 'Move to v3, Title programme-c' });
    expect(screen.getByRole('button', { name: 'Move to v3, Title programme-a' })).toBeInTheDocument();
    fireEvent.click(second);
    expect(await screen.findByRole('button', { name: 'Confirm the move, Title programme-c' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel the move, Title programme-c' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm the move, Title programme-a/ })).toBeNull();
  });

  it('a moved row shows its history, oldest first, and a null step says where its runs place it', async () => {
    serve(() => undefined, [row('programme-a', 3, { moves: [
      { from: 1, to: 2, fromBlock: 'build', toBlock: null, picked: false, at: 1 },
      { from: 2, to: 3, fromBlock: 'build', toBlock: 'merge', picked: true, at: 2 },
    ] })]);
    render(<FlowsScreen openId={4} />);
    const first = await screen.findByText('Moved from v1 to v2, where its runs place it');
    const second = screen.getByText('Moved from v2 to v3, at merge (picked)');
    expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

// Kit wave 19, task 7: what a flow needs from the kit store, its Plugins section and the templates a package contributes.
describe('what a flow needs, and its plugins (Kit wave 19)', () => {
  const need = (n: Partial<FlowNeed> = {}): FlowNeed => ({ package: 'package-a', source: null, why: 'absent', from: 'skill', ...n });
  const withNeeds = (doc: FlowDoc, needs: FlowNeedsView | undefined, versions: number[] = []): FlowAnswer => ({ ...answerFor(doc, versions), ...(needs !== undefined ? { needs } : {}) });
  /** A skeleton with one skill step naming `package-a`'s skill. */
  const skillDoc = (): FlowDoc => {
    const added = addStepAfter(skeletonFlowDoc('Mine'), 'dispatch')!;
    return setBlock(added.doc, added.id, { kind: 'skill', skill: 'package-a:lean' });
  };
  const needsRefusal = { status: 409, body: { error: 'needs-packages', detail: 'needs 2 plugin(s)', needs: [need(), need({ package: 'package-b', why: 'untrusted-source', source: 'source-b' })] } };
  const stepClient = () => ({
    stepUpStart: vi.fn().mockResolvedValue({ allowCredentialIdsB64url: [] }),
    stepUpFinish: vi.fn(),
    stepUpPassphrase: vi.fn().mockResolvedValue({ stepUpFreshUntil: Date.now() + 300_000 }),
  });

  // Red when the Publish gate is removed: the button would be enabled over a draft the kit store cannot serve.
  it('a saved draft with needs says what, offers Open Kit, and Publish waits', async () => {
    stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [need(), need({ package: 'package-b', why: 'other-version', source: 'source-b', from: 'requires' })] }) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('Needs 2 plugins.')).toBeInTheDocument();
    expect(screen.getByText('package-a is not in the kit store. Installing a package is not available yet.')).toBeInTheDocument();
    expect(screen.getByText('The kit store holds package-b at another version: change or drop the version under Plugins.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Kit' })).toHaveAttribute('href', '/kit');
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
  });

  it('a needs read that failed says so, and Publish waits', async () => {
    stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), { state: 'unreadable', detail: 'disk gone' }) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('The kit store could not be read: disk gone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
  });

  it('a draft that needs nothing, and an older server that says nothing, show no needs and publish', async () => {
    stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }) }));
    const first = render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('button', { name: 'Publish v1' })).toBeEnabled();
    expect(screen.queryByText(/^Needs \d/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open Kit' })).toBeNull();
    first.unmount();
    stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
    render(<FlowsScreen openId={4} />);
    expect(await screen.findByRole('button', { name: 'Publish v1' })).toBeEnabled();
    expect(screen.queryByText(/^Needs \d/)).toBeNull();
  });

  // Red when Publish publishes after a save that answered needs: it must save, show the needs and stop.
  it('Publish on an unsaved draft saves first, and does not publish when the save answers needs', async () => {
    const calls = stubServer((c) => {
      if (c.method === 'PUT') return { body: { ok: true, problems: [], needs: { state: 'read', needs: [need()] } } };
      if (c.method === 'POST') return { body: { ok: true, version: 1 } };
      return { body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }) };
    });
    render(<FlowsScreen openId={4} />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Needs 1 plugin.')).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
    // Red when the status line says only "Draft saved.": the page's one live region would never say Publish did not happen.
    expect(screen.getByText('Draft saved. Not published: the kit store cannot serve this flow')).toBeInTheDocument();
  });

  it('a save that answers no needs lets Publish go on', async () => {
    let saved = false;
    stubServer((c) => {
      if (c.method === 'PUT') { saved = true; return { body: { ok: true, problems: [], needs: { state: 'read', needs: [] } } }; }
      if (c.method === 'POST') return { body: { ok: true, version: 1 } };
      // The stored draft needed a plugin until the save; the server reads it again after the publish.
      return { body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: saved ? [] : [need()] }) };
    });
    render(<FlowsScreen openId={4} />);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
    expect(screen.queryByText(/^Needs \d/)).toBeNull();
  });

  it('a needs-packages refusal of Publish shows the same line, the sentences and Open Kit', async () => {
    stubServer((c) => (c.method === 'POST' ? needsRefusal : { body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    // A refusal of Publish is the draft being published: its block is headed with the version it would have become.
    expect(await screen.findByText('v1 needs 2 plugins.')).toBeInTheDocument();
    expect(screen.getByText("package-b's source, source-b, is not trusted: trust it on the Kit page.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Kit' })).toHaveAttribute('href', '/kit');
    expect(screen.getByText('Not published: the kit store cannot serve this flow')).toBeInTheDocument();
  });

  it('a flow-too-large refusal of Publish says its detail after "Not published:", with no needs block', async () => {
    const detail = "this version's packages alone make a kit of 1248 bytes, over the launch limit of 1024";
    stubServer((c) => (c.method === 'POST' ? { status: 409, body: { ok: false, error: 'flow-too-large', detail } } : { body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText(`Not published: ${detail}`)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open Kit' })).toBeNull();
  });

  it('a store-unreadable refusal shows its detail', async () => {
    stubServer((c) => (c.method === 'POST' ? { status: 503, body: { error: 'store-unreadable', detail: 'disk gone' } } : { body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('The kit store could not be read: disk gone')).toBeInTheDocument();
  });

  // Red when a refusal outlives a later success: the retry publishes, and the page still says the store could not be read.
  it('a refusal never outlives a later success: a 503 Publish, then a Publish that works, leaves no "could not be read" line', async () => {
    let posts = 0;
    stubServer((c) => {
      if (c.method === 'POST') { posts += 1; return posts === 1 ? { status: 503, body: { error: 'store-unreadable', detail: 'disk gone' } } : { body: { ok: true, version: 1 } }; }
      return { body: withNeeds(skeletonFlowDoc('Mine'), undefined, posts > 1 ? [1] : []) };
    });
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('The kit store could not be read: disk gone')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('Published as version 1.')).toBeInTheDocument();
    expect(screen.queryByText(/The kit store could not be read/)).toBeNull();
  });

  it('a refused default, then a default that works, leaves no needs line behind', async () => {
    let puts = 0;
    stubServer((c) => {
      if (c.method === 'PUT' && c.url === '/api/flows/default') { puts += 1; return puts === 1 ? needsRefusal : { body: { ok: true, defaultFlowId: 4 } }; }
      return { body: { ...withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, [1]), isDefault: puts > 1 } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByText('v1 needs 2 plugins.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use for new programmes' }));
    expect(await screen.findByText("New programmes pin this flow's newest version.")).toBeInTheDocument();
    expect(screen.queryByText('v1 needs 2 plugins.')).toBeNull();
  });

  it('naming the flow the default refused for needs says which version needs them, beside the control', async () => {
    stubServer((c) => (c.method === 'PUT' && c.url === '/api/flows/default' ? needsRefusal : { body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, [1]) }));
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use for new programmes' }));
    const line = await screen.findByText('v1 needs 2 plugins.');
    expect(screen.getByText('Not changed: the kit store cannot serve this flow')).toBeInTheDocument();
    // It sits in the Versions section, where the refused control is, and not in the draft's own place.
    expect(line.closest('section')).toBe(screen.getByRole('heading', { name: 'Versions' }).closest('section'));
    expect(screen.getByRole('button', { name: 'Publish v2' })).toBeEnabled();
  });

  // Review 6206 F1: the server refuses a move the store cannot serve at the PREVIEW (`decideMove` checks the needs before the
  // preview and apply split), so these two refuse the preview. Red when the preview's refusal is said as its raw code.
  const MOVE_URL = '/api/flows/4/programmes/programme-a/move';
  const moveRows = { body: { programmes: [{ slug: 'programme-a', title: 'Title programme-a', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' } }] } };
  it('a move whose preview is refused for needs says the line in the row, labelled with the version, with Open Kit', async () => {
    const base = withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, [1, 3]);
    stubServer((c) => {
      if (c.url === MOVE_URL) return needsRefusal;
      if (c.url.endsWith('/programmes')) return moveRows;
      return { body: { ...base, flow: { ...base.flow, pinnedBy: 1 } } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    const line = await screen.findByText('v3 needs 2 plugins.');
    expect(screen.getByText('Not previewed: the kit store cannot serve this flow')).toBeInTheDocument();
    expect(screen.queryByText(/needs-packages/)).toBeNull();
    const section = line.closest('section')!;
    expect(section).toBe(screen.getByRole('heading', { name: 'Programmes on this flow' }).closest('section'));
    expect(within(section).getByRole('link', { name: 'Open Kit' })).toHaveAttribute('href', '/kit');
    expect(screen.queryByText('Needs 2 plugins.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Publish v4' })).toBeEnabled();
  });

  it('a move whose preview is refused store-unreadable says the store could not be read, and why, in the row', async () => {
    const base = withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, [1, 3]);
    stubServer((c) => {
      if (c.url === MOVE_URL) return { status: 503, body: { error: 'store-unreadable', detail: 'disk gone' } };
      if (c.url.endsWith('/programmes')) return moveRows;
      return { body: { ...base, flow: { ...base.flow, pinnedBy: 1 } } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    const line = await screen.findByText('The kit store could not be read: disk gone');
    expect(screen.getByText('Not previewed: the kit store could not be read')).toBeInTheDocument();
    expect(screen.queryByText(/store-unreadable/)).toBeNull();
    expect(line.closest('section')).toBe(screen.getByRole('heading', { name: 'Programmes on this flow' }).closest('section'));
  });

  // The apply's refusal stays reachable when the store stops serving the version between the preview and the apply.
  it('a move whose apply is refused for needs (the store changed after the preview) says the line in the row', async () => {
    const base = withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, [1, 3]);
    const MOVE = MOVE_URL;
    const preview = { from: 1, to: 3, current: null, mapping: { kind: 'run' as const, position: { blockId: null, why: 'before the first wave' } }, changedPrompts: [], removedBlocks: [] };
    stubServer((c) => {
      if (c.url === MOVE) return (c.body as { apply?: boolean }).apply === true ? needsRefusal : { body: { ok: true, preview } };
      if (c.url.endsWith('/programmes')) return { body: { programmes: [{ slug: 'programme-a', title: 'Title programme-a', version: 1, position: { blockId: null, blockTitle: null, why: 'before the first wave' } }] } };
      return { body: { ...base, flow: { ...base.flow, pinnedBy: 1 } } };
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    // The refused version's needs are its own, in the row, labelled with the version; the draft's block is not drawn for them
    // (the draft is mended, so Publish stays on).
    const line = await screen.findByText('v3 needs 2 plugins.');
    expect(screen.getByText('Not moved: the kit store cannot serve this flow')).toBeInTheDocument();
    expect(line.closest('section')).toBe(screen.getByRole('heading', { name: 'Programmes on this flow' }).closest('section'));
    expect(screen.queryByText('Needs 2 plugins.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Publish v4' })).toBeEnabled();
  });

  const movePreview = { from: 1, to: 3, current: null, mapping: { kind: 'run' as const, position: { blockId: null, why: 'before the first wave' } }, changedPrompts: [], removedBlocks: [] };
  const pinned = (versions: number[]) => {
    const base = withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, versions);
    return { body: { ...base, flow: { ...base.flow, pinnedBy: 1 } } };
  };

  // Review 6213 F3: red when a refused apply is headed with the flow's newest version, not the one its preview showed.
  it('a move refused at its apply after a newer version was published says the needs of the version it was moving to', async () => {
    let published = false;
    stubServer((c) => {
      if (c.url === MOVE_URL) return (c.body as { apply?: boolean }).apply === true ? needsRefusal : { body: { ok: true, preview: movePreview } };
      if (c.url.endsWith('/programmes')) return moveRows;
      if (c.method === 'POST' && c.url === '/api/flows/4/publish') { published = true; return { body: { ok: true, version: 4 } }; }
      return pinned(published ? [1, 3, 4] : [1, 3]);
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    await screen.findByRole('button', { name: /^Confirm the move/ });
    fireEvent.click(screen.getByRole('button', { name: 'Publish v4' }));
    await screen.findByRole('button', { name: 'Publish v5' });
    fireEvent.click(screen.getByRole('button', { name: /^Confirm the move/ }));
    expect(await screen.findByText('v3 needs 2 plugins.')).toBeInTheDocument();
    expect(screen.queryByText('v4 needs 2 plugins.')).toBeNull();
  });

  // Review 6213 F6 (and F4's Close): red when Close leaves the refused preview's needs under the row.
  it('a refused preview\'s needs leave with Close, so a second preview that is answered draws none', async () => {
    let asked = 0;
    stubServer((c) => {
      if (c.url === MOVE_URL) { asked += 1; return asked === 1 ? needsRefusal : { body: { ok: true, preview: movePreview } }; }
      if (c.url.endsWith('/programmes')) return moveRows;
      return pinned([1, 3]);
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    await screen.findByText('v3 needs 2 plugins.');
    fireEvent.click(screen.getByRole('button', { name: /^Close the preview/ }));
    expect(screen.queryByText('v3 needs 2 plugins.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Move to v3/ }));
    await screen.findByRole('button', { name: /^Confirm the move/ });
    expect(screen.queryByText('v3 needs 2 plugins.')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open Kit' })).toBeNull();
  });

  // Review 6213 F4: red when Cancel leaves a refused apply's needs under the row's idle offer.
  it('a refused apply\'s needs leave with Cancel', async () => {
    stubServer((c) => {
      if (c.url === MOVE_URL) return (c.body as { apply?: boolean }).apply === true ? needsRefusal : { body: { ok: true, preview: movePreview } };
      if (c.url.endsWith('/programmes')) return moveRows;
      return pinned([1, 3]);
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Move to v3/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Confirm the move/ }));
    await screen.findByText('v3 needs 2 plugins.');
    fireEvent.click(screen.getByRole('button', { name: /^Cancel the move/ }));
    expect(screen.queryByText('v3 needs 2 plugins.')).toBeNull();
    expect(screen.getByRole('button', { name: /^Move to v3/ })).toBeInTheDocument();
  });

  // Review 6213 F5: red when opening a row's move wipes another act's refusal (here Publish's), and red when the row's own Cancel
  // clears a block it does not hold.
  it('opening a row\'s move, and cancelling it, keep a refused Publish\'s needs', async () => {
    stubServer((c) => {
      if (c.method === 'POST' && c.url === '/api/flows/4/publish') return needsRefusal;
      if (c.url === MOVE_URL) return { body: { ok: true, preview: movePreview } };
      if (c.url.endsWith('/programmes')) return moveRows;
      return pinned([1, 3]);
    });
    render(<FlowsScreen openId={4} stepUpDeps={{ client: stepClient() }} />);
    await screen.findByRole('button', { name: /^Move to v3/ });
    fireEvent.click(screen.getByRole('button', { name: 'Publish v4' }));
    await screen.findByText('v4 needs 2 plugins.');
    fireEvent.click(screen.getByRole('button', { name: /^Move to v3/ }));
    await screen.findByRole('button', { name: /^Confirm the move/ });
    expect(screen.getByText('v4 needs 2 plugins.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel the move/ }));
    expect(screen.getByRole('button', { name: /^Move to v3/ })).toBeInTheDocument();
    expect(screen.getByText('v4 needs 2 plugins.')).toBeInTheDocument();
  });

  // Review 6213 F1: red when a store that was never seeded is said as a package missing for good. The remedy is the seed.
  it('a Publish refused because the kit store was never seeded says to apply the seed, with Open Kit', async () => {
    const unseeded = { status: 409, body: { error: 'needs-packages', detail: 'needs 1 plugin', needs: [need({ package: 'superpowers', why: 'not-seeded' })] } };
    stubServer((c) => (c.method === 'POST' ? unseeded : { body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    expect(await screen.findByText('superpowers is not in the kit store, which is not seeded yet: apply the seed on the Kit page.')).toBeInTheDocument();
    expect(screen.getByText('v1 needs 1 plugin.')).toBeInTheDocument();
    expect(screen.queryByText(/Installing a package/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Kit' })).toHaveAttribute('href', '/kit');
  });

  // Red when the default's needs lose their place: the flow's newest version is no longer served and the page says nothing.
  it('the default flow\'s newest version that the store no longer serves says so under the default line, with Open Kit', async () => {
    const needs: FlowNeedsView = { state: 'read', needs: [need(), need({ package: 'package-b', why: 'untrusted-source', source: 'source-b' })] };
    stubServer(() => ({ body: { ...withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }, [1, 2]), isDefault: true, defaultNeeds: needs } }));
    render(<FlowsScreen openId={4} />);
    const line = await screen.findByText('v2 needs 2 plugins: new programmes are pinned to it anyway.');
    expect(line.closest('section')).toBe(screen.getByRole('heading', { name: 'Versions' }).closest('section'));
    expect(within(line.closest('section')!).getByRole('link', { name: 'Open Kit' })).toHaveAttribute('href', '/kit');
    expect(screen.getByRole('button', { name: 'Publish v3' })).toBeEnabled();
  });

  // Review 6213 F2: red when a version that cannot be had is said as the kit store's failure, with Open Kit.
  it('the default whose newest version could not be read says why; no needs and an older server say nothing', async () => {
    stubServer(() => ({ body: { ...withNeeds(skeletonFlowDoc('Mine'), undefined, [1]), isDefault: true, defaultNeeds: { state: 'version-unreadable', detail: 'flow 4 version 1 cannot be read: torn' } } }));
    const first = render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('What v1 needs is not known: flow 4 version 1 cannot be read: torn')).toBeInTheDocument();
    expect(screen.queryByText(/The kit store could not be read/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open Kit' })).toBeNull();
    first.unmount();
    // The kit store's own failure keeps its words and Open Kit.
    stubServer(() => ({ body: { ...withNeeds(skeletonFlowDoc('Mine'), undefined, [1]), isDefault: true, defaultNeeds: { state: 'unreadable', detail: 'disk gone' } } }));
    const storeGone = render(<FlowsScreen openId={4} />);
    expect(await screen.findByText('The kit store could not be read: disk gone')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Kit' })).toHaveAttribute('href', '/kit');
    storeGone.unmount();
    stubServer(() => ({ body: { ...withNeeds(skeletonFlowDoc('Mine'), undefined, [1]), isDefault: true, defaultNeeds: { state: 'read', needs: [] } } }));
    const second = render(<FlowsScreen openId={4} />);
    await screen.findByText("New programmes pin this flow's newest version.");
    expect(screen.queryByText(/pinned to it anyway/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open Kit' })).toBeNull();
    second.unmount();
    stubServer(() => ({ body: { ...withNeeds(skeletonFlowDoc('Mine'), undefined, [1]), isDefault: true } }));
    render(<FlowsScreen openId={4} />);
    await screen.findByText("New programmes pin this flow's newest version.");
    expect(screen.queryByRole('link', { name: 'Open Kit' })).toBeNull();
  });

  it('editing after a refusal clears it, so the line is the stored draft\'s again', async () => {
    stubServer((c) => (c.method === 'POST' ? needsRefusal : { body: withNeeds(skeletonFlowDoc('Mine'), { state: 'read', needs: [] }) }));
    render(<FlowsScreen openId={4} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Publish v1' }));
    await screen.findByText('v1 needs 2 plugins.');
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Renamed' } });
    expect(screen.queryByText('v1 needs 2 plugins.')).toBeNull();
  });

  describe('the Plugins section', () => {
    it('lists the plugins the steps name, read-only, and says none when none is named', async () => {
      stubServer(() => ({ body: withNeeds(skillDoc(), { state: 'read', needs: [] }) }));
      const first = render(<FlowsScreen openId={4} />);
      const section = (await screen.findByRole('heading', { name: 'Plugins' })).closest('section')!;
      expect(within(section).getByText('From steps')).toBeInTheDocument();
      expect(within(section).getByText('package-a')).toBeInTheDocument();
      expect(within(section).queryByRole('button', { name: /Remove package-a$/ })).toBeNull();
      first.unmount();
      stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
      render(<FlowsScreen openId={4} />);
      expect(await screen.findByText('No step names a plugin.')).toBeInTheDocument();
      expect(screen.getByText('None listed.')).toBeInTheDocument();
    });

    it('adds a listed plugin, marks the draft unsaved, saves it, and removes it again', async () => {
      const calls = stubServer((c) => (c.method === 'PUT' ? { body: { ok: true, problems: [] } } : { body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
      render(<FlowsScreen openId={4} />);
      fireEvent.change(await screen.findByRole('textbox', { name: 'Plugin package' }), { target: { value: 'package-a' } });
      expect(screen.getByRole('button', { name: 'Add plugin' })).toBeDisabled();
      fireEvent.change(screen.getByRole('textbox', { name: 'Plugin source' }), { target: { value: 'source-a' } });
      fireEvent.change(screen.getByRole('textbox', { name: 'Plugin version (optional)' }), { target: { value: '1.0.0' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add plugin' }));
      expect(screen.getByText('package-a@source-a 1.0.0')).toBeInTheDocument();
      expect(screen.getByText('unsaved changes')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Plugin package' })).toHaveValue('');
      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
      expect((calls.find((c) => c.method === 'PUT')!.body as { doc: FlowDoc }).doc.requires).toEqual([{ package: 'package-a', source: 'source-a', version: '1.0.0' }]);
      fireEvent.click(screen.getByRole('button', { name: 'Remove package-a@source-a' }));
      expect(screen.queryByText('package-a@source-a 1.0.0')).toBeNull();
      expect(screen.getByText('None listed.')).toBeInTheDocument();
    });

    // Red when a duplicate Add is silent: nothing would say why the list did not grow.
    it('a duplicate Add says "Already listed." in the status line and leaves the fields as they are', async () => {
      stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
      render(<FlowsScreen openId={4} />);
      const type = (name: string, value: string): void => { fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } }); };
      await screen.findByRole('textbox', { name: 'Plugin package' });
      type('Plugin package', 'package-a'); type('Plugin source', 'source-a');
      fireEvent.click(screen.getByRole('button', { name: 'Add plugin' }));
      expect(screen.getByText('package-a@source-a')).toBeInTheDocument();
      type('Plugin package', 'package-a'); type('Plugin source', 'source-a'); type('Plugin version (optional)', '2.0.0');
      fireEvent.click(screen.getByRole('button', { name: 'Add plugin' }));
      expect(screen.getByText('Already listed.')).toBeInTheDocument();
      expect(screen.getAllByText('package-a@source-a')).toHaveLength(1);
      expect(screen.getByRole('textbox', { name: 'Plugin package' })).toHaveValue('package-a');
      expect(screen.getByRole('textbox', { name: 'Plugin source' })).toHaveValue('source-a');
      expect(screen.getByRole('textbox', { name: 'Plugin version (optional)' })).toHaveValue('2.0.0');
    });

    it('the package field says it is the name before @', async () => {
      stubServer(() => ({ body: withNeeds(skeletonFlowDoc('Mine'), undefined) }));
      render(<FlowsScreen openId={4} />);
      expect(await screen.findByRole('textbox', { name: 'Plugin package' })).toHaveAttribute('placeholder', 'package (the name before @)');
    });

    it('shows a listed plugin of the stored draft, and rule 8\'s problem for a name the kit cannot take', async () => {
      const doc = { ...skeletonFlowDoc('Mine'), requires: [{ package: 'Package A', source: 'source-a' }] };
      stubServer(() => ({ body: withNeeds(doc, undefined) }));
      render(<FlowsScreen openId={4} />);
      expect(await screen.findByText('Package A@source-a')).toBeInTheDocument();
      const problems = (await screen.findByRole('heading', { name: 'Problems' })).closest('section')!;
      expect(within(problems).getByText(/not a package name/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Publish v1' })).toBeDisabled();
    });
  });

  describe('templates a package contributes', () => {
    const template = (id: string, title: string, extra: object = {}) => ({ id, version: 1, title, note: `${title} note.`, doc: skeletonFlowDoc(title), ...extra });
    const HIDE = '/api/flows/templates/hidden';

    it('marks a package template with its package and version, and a built-in one with nothing', async () => {
      stubServer(() => ({ body: { flows: [], templates: [template('ccrc', 'Ccrc method'), template('package-a:lean', 'Lean', { package: { name: 'package-a', version: '1.2.0' } })] } }));
      render(<FlowsScreen />);
      expect(await screen.findByText('from package-a 1.2.0')).toBeInTheDocument();
      expect(screen.getAllByText(/^from package-/)).toHaveLength(1);
    });

    it('says how many package templates could not be read, and nothing when none', async () => {
      stubServer(() => ({ body: { flows: [], templates: [template('ccrc', 'Ccrc method')], skippedTemplates: [{ id: 'package-a:x', reason: 'bad' }, { id: 'package-a:y', reason: 'bad' }] } }));
      const first = render(<FlowsScreen />);
      expect(await screen.findByText('2 package templates could not be read.')).toBeInTheDocument();
      first.unmount();
      stubServer(() => ({ body: { flows: [], templates: [template('ccrc', 'Ccrc method')], skippedTemplates: [] } }));
      render(<FlowsScreen />);
      await screen.findByText('Ccrc method note.');
      expect(screen.queryByText(/could not be read\.$/)).toBeNull();
    });

    // Red when the stale id is dropped from Show hidden: a template gone from the store could never be unhidden.
    it('a hidden id no template carries is listed under Show hidden as no longer offered, and Unhide asks the door for that id', async () => {
      const hidden = new Set(['package-a:gone']);
      const calls = stubServer((c) => {
        if (c.url === HIDE) { hidden.delete((c.body as { template: string }).template); return { body: { ok: true, hiddenTemplates: [...hidden] } }; }
        return { body: { flows: [], templates: [template('ccrc', 'Ccrc method')], hiddenTemplates: [...hidden] } };
      });
      render(<FlowsScreen />);
      const show = await screen.findByRole('button', { name: 'Show hidden (1)' });
      fireEvent.click(show);
      expect(screen.getByText('package-a:gone: no longer offered')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Unhide the template package-a:gone' }));
      await waitFor(() => expect(screen.queryByRole('button', { name: /^Show hidden/ })).toBeNull());
      expect(calls.filter((c) => c.url === HIDE).at(-1)).toMatchObject({ method: 'PUT', body: { template: 'package-a:gone', hidden: false } });
      expect(screen.queryByText('package-a:gone: no longer offered')).toBeNull();
      // Red when focus falls back to Show hidden, which has unmounted with the last hidden id: focus would drop to the body.
      await waitFor(() => expect(screen.getByRole('button', { name: 'Use template' })).toHaveFocus());
    });

    // Review 6206 A4: with every template hidden too, Show hidden stays drawn after the last stale id is unhidden, so focus lands
    // on it, never on the body. Red when the unhide's focus has no fall-back to Show hidden.
    it('with every template hidden, unhiding the last stale id leaves focus on Show hidden', async () => {
      const hidden = new Set(['ccrc', 'package-a:gone']);
      stubServer((c) => {
        if (c.url === HIDE) { hidden.delete((c.body as { template: string }).template); return { body: { ok: true, hiddenTemplates: [...hidden] } }; }
        return { body: { flows: [], templates: [template('ccrc', 'Ccrc method')], hiddenTemplates: [...hidden] } };
      });
      render(<FlowsScreen />);
      fireEvent.click(await screen.findByRole('button', { name: 'Show hidden (2)' }));
      fireEvent.click(screen.getByRole('button', { name: 'Unhide the template package-a:gone' }));
      const show = await screen.findByRole('button', { name: 'Show hidden (1)' });
      expect(screen.getByText('Every template is hidden.')).toBeInTheDocument();
      await waitFor(() => expect(show).toHaveFocus());
    });

    it('a stale hidden id counts beside a hidden template, and the all-hidden line is only for templates', async () => {
      stubServer(() => ({ body: { flows: [], templates: [template('ccrc', 'Ccrc method')], hiddenTemplates: ['package-a:gone'] } }));
      render(<FlowsScreen />);
      expect(await screen.findByText('Ccrc method note.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Show hidden (1)' })).toBeInTheDocument();
      expect(screen.queryByText('Every template is hidden.')).toBeNull();
    });
  });
});
