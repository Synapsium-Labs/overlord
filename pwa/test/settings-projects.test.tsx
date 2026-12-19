// Settings › Projects (Projects P1, plan `docs/superpowers/plans/2026-12-16-projects-p1.md`, Task 4): the operator's projects, their
// repositories and programmes. The doors are fakes (`productsApi`) and the box's repositories are handed in, so nothing here reaches
// a server. Every sentence is `projectsWords.ts`'s. Neutral fixtures: `product-a`, `repo-a`, `programme-a`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ProductsAnswer, ProductWire } from '../../shared/products';
import { ProjectsSection, type ProjectsApi } from '../src/screens/settings/ProjectsSection';
import {
  PROJECTS_TEXT as W, mergeTargets, nameToSend, productLine, productsOf, projectsRefusal, repositoriesInNoProject, repositoriesToAdd,
  sourceOptions, sourceToSend,
} from '../src/screens/settings/projectsWords';

vi.mock('../src/fleet/useProjectRows', () => ({ loadProjects: () => Promise.resolve({ roots: [], projects: [] }) }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const product = (id: number, name: string, repositories: string[], more: Partial<ProductWire> = {}): ProductWire => ({
  id, name, createdAt: 0, repositories, programmes: [], poolOf: null, trackerOf: null,
  counts: { repositories: repositories.length, programmes: 0, liveProgrammes: 0, openRuns: 0 }, ...more,
});
const A = product(1, 'product-a', ['repo-a']);
const B = product(2, 'product-b', ['repo-b']);
const LIST: ProductsAnswer = {
  ok: true, products: [A, B], unassigned: [{ slug: 'programme-a', title: 'Programme A', state: 'active', homeProject: null }],
};

const fakeApi = (list: unknown = LIST) => {
  const answer = { ok: true, product: A };
  return {
    products: vi.fn(async () => list),
    createProduct: vi.fn(async () => answer),
    renameProduct: vi.fn(async () => answer),
    setProductRepository: vi.fn(async () => answer),
    deleteProduct: vi.fn(async () => ({ ok: true })),
    mergeProduct: vi.fn(async () => answer),
    assignProgrammeProduct: vi.fn(async () => ({ ok: true, slug: 'programme-a', product: 1 })),
    setProductSources: vi.fn(async () => answer),
  };
};
const mount = async (api = fakeApi(), box: string[] = ['repo-a', 'repo-b', 'repo-c']) => {
  render(<ProjectsSection productsApi={api as unknown as ProjectsApi} boxRepositories={box} />);
  await waitFor(() => expect(document.querySelector('[data-projects="loading"]')).toBeNull());
  return api;
};
it('confirms deletion with the current name and preserves projects on cancel', async () => {
  const api = await mount();
  const toggle = screen.getByRole('button', { name: /product-a.*1 repository/ });
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(toggle);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  const open = () => fireEvent.click(rowOf(1).querySelector('[data-settings-control="project-delete"]')!);
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(api.deleteProduct).not.toHaveBeenCalled();
  open();
  fireEvent.click(document.querySelector('[data-settings-control="project-delete-confirm"]')!);
  await waitFor(() => expect(api.deleteProduct).toHaveBeenCalledWith(1, 'product-a'));
});

const rowOf = (id: number): HTMLElement => document.querySelector(`[data-product="${id}"]`) as HTMLElement;

describe('projectsWords (L1)', () => {
  it('reads the list answer, and refuses a body it cannot read', () => {
    expect(productsOf(LIST)).toBe(LIST);
    for (const bad of [null, {}, { ok: true, products: [{}], unassigned: [] }, { ok: false }]) expect(productsOf(bad)).toBeNull();
  });

  it('offers the box repositories a project does not hold, and those no project holds', () => {
    expect(repositoriesToAdd(['repo-c', 'repo-a', 'repo-b'], A)).toEqual(['repo-b', 'repo-c']);
    expect(repositoriesInNoProject(['repo-c', 'repo-a', 'repo-b', 'repo-c'], [A, B])).toEqual(['repo-c']);
    expect(mergeTargets([A, B], 1)).toEqual([B]);
  });

  it("says a project's line, a name to send, and a refusal by the server's word", () => {
    expect(productLine(product(3, 'p', ['r1', 'r2'], { counts: { repositories: 2, programmes: 2, liveProgrammes: 1, openRuns: 3 } })))
      .toBe('2 repositories · 1 programme · 3 open runs');
    expect(nameToSend('  ')).toBeNull();
    expect(nameToSend(' product-c ')).toBe('product-c');
    expect(projectsRefusal({ status: 409, body: { ok: false, error: 'product-name-taken' } })).toBe('Another project already has that name.');
    expect(projectsRefusal(new Error('network'))).toBe('The request failed. Try again.');
    expect(projectsRefusal({ status: 409, body: { ok: false, error: 'repository-not-in-product' } }))
      .toBe('That repository is not in this project any more. Read the list again.');
  });

  it('offers none, then each of the project\'s repositories, as a pool or team source; none is sent as null', () => {
    expect(sourceOptions(product(3, 'p', ['repo-a', 'repo-b'])).map((o) => o.value)).toEqual(['', 'repo-a', 'repo-b']);
    expect(sourceToSend('')).toBeNull();
    expect(sourceToSend('repo-a')).toBe('repo-a');
  });
});

describe('Settings › Projects', () => {
  it('lists the projects, the repositories in no project and the programmes in none', async () => {
    await mount();
    expect([...document.querySelectorAll('[data-product-name]')].map((e) => e.textContent)).toEqual(['product-a', 'product-b']);
    expect(within(rowOf(1)).getByText(productLine(A))).toBeTruthy();
    expect([...document.querySelectorAll('[data-projects="loose"] [data-repository]')].map((e) => e.getAttribute('data-repository'))).toEqual(['repo-c']);
    expect(document.querySelector('[data-projects="unassigned"] [data-programme="programme-a"]')).not.toBeNull();
  });

  it('creates a project, and makes one of a repository in none', async () => {
    const api = await mount();
    const create = document.querySelector('[data-settings-control="project-create"]') as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(document.querySelector('[data-settings-input="project-new-name"]')!, { target: { value: ' product-c ' } });
    fireEvent.click(create);
    await waitFor(() => expect(api.createProduct).toHaveBeenCalledWith('product-c'));
    await screen.findByText(W.created('product-c'));
    fireEvent.click(document.querySelector('[data-projects="loose"] [data-settings-control="project-make"]')!);
    await waitFor(() => expect(api.createProduct).toHaveBeenCalledWith('repo-c', ['repo-c']));
    await waitFor(() => expect(api.products.mock.calls.length).toBeGreaterThanOrEqual(3));   // the first read and one after each write
  });

  it('renames a project', async () => {
    const api = await mount();
    fireEvent.click(within(rowOf(1)).getByText(W.rename));
    fireEvent.change(rowOf(1).querySelector('[data-settings-input="project-rename"]')!, { target: { value: 'product-z' } });
    fireEvent.click(rowOf(1).querySelector('[data-settings-control="project-rename-save"]')!);
    await waitFor(() => expect(api.renameProduct).toHaveBeenCalledWith(1, 'product-z'));
  });

  it('adds a repository from the box and removes one', async () => {
    const api = await mount();
    const add = rowOf(1).querySelector('[data-settings-input="project-repository-add"]') as HTMLSelectElement;
    expect([...add.options].filter((o) => !o.disabled).map((o) => o.value)).toEqual(['repo-b', 'repo-c']);
    fireEvent.change(add, { target: { value: 'repo-c' } });
    fireEvent.click(rowOf(1).querySelector('[data-settings-control="project-repository-add"]')!);
    await waitFor(() => expect(api.setProductRepository).toHaveBeenCalledWith(1, 'repo-c', true));
    fireEvent.click(rowOf(1).querySelector('[data-repository="repo-a"] [data-settings-control="project-repository-remove"]')!);
    await waitFor(() => expect(api.setProductRepository).toHaveBeenCalledWith(1, 'repo-a', false));
  });

  it("merges into another project, keeping the target's pool and team unless the operator picks this project's", async () => {
    const api = await mount();
    fireEvent.click(rowOf(1).querySelector('[data-settings-control="project-merge"]')!);
    const sheet = await screen.findByRole('dialog');
    const confirm = within(sheet).getByText(W.mergeConfirm).closest('button') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect((sheet.querySelector('[data-settings-input="project-merge-pool"]') as HTMLSelectElement).value).toBe('target');
    expect((sheet.querySelector('[data-settings-input="project-merge-tracker"]') as HTMLSelectElement).value).toBe('target');
    fireEvent.change(sheet.querySelector('[data-settings-input="project-merge-into"]')!, { target: { value: '2' } });
    fireEvent.change(sheet.querySelector('[data-settings-input="project-merge-tracker"]')!, { target: { value: 'source' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(api.mergeProduct).toHaveBeenCalledWith(1, { into: 2, pool: 'target', tracker: 'source' }));
  });

  it('assigns a programme in no project', async () => {
    const api = await mount();
    const row = document.querySelector('[data-programme="programme-a"]') as HTMLElement;
    fireEvent.change(row.querySelector('[data-settings-input="programme-assign"]')!, { target: { value: '2' } });
    fireEvent.click(row.querySelector('[data-settings-control="programme-assign"]')!);
    await waitFor(() => expect(api.assignProgrammeProduct).toHaveBeenCalledWith('programme-a', 2));
    await screen.findByText(W.assigned('programme-a', 'product-b'));
  });

  it("a refused write says the server's word", async () => {
    const api = fakeApi();
    api.renameProduct.mockRejectedValueOnce({ status: 409, body: { ok: false, error: 'product-name-taken' } });
    await mount(api);
    fireEvent.click(within(rowOf(1)).getByText(W.rename));
    fireEvent.change(rowOf(1).querySelector('[data-settings-input="project-rename"]')!, { target: { value: 'product-b' } });
    fireEvent.click(rowOf(1).querySelector('[data-settings-control="project-rename-save"]')!);
    await screen.findByText('Another project already has that name.');
  });

  it("sets whose pool and Linear team a project keeps: one of its repositories or none (Projects P2)", async () => {
    const two = product(1, 'product-a', ['repo-a', 'repo-b'], { poolOf: 'repo-a' });
    const api = await mount(fakeApi({ ...LIST, products: [two, B] }));
    const pool = rowOf(1).querySelector('[data-settings-input="project-pool-from"]') as HTMLSelectElement;
    const tracker = rowOf(1).querySelector('[data-settings-input="project-tracker-from"]') as HTMLSelectElement;
    expect([...pool.options].map((o) => o.value)).toEqual(['', 'repo-a', 'repo-b']);
    expect([pool.value, tracker.value]).toEqual(['repo-a', '']);
    fireEvent.change(pool, { target: { value: 'repo-b' } });
    await waitFor(() => expect(api.setProductSources).toHaveBeenCalledWith(1, { pool: 'repo-b' }));
    fireEvent.change(tracker, { target: { value: 'repo-a' } });
    await waitFor(() => expect(api.setProductSources).toHaveBeenCalledWith(1, { tracker: 'repo-a' }));
    fireEvent.change(pool, { target: { value: '' } });
    await waitFor(() => expect(api.setProductSources).toHaveBeenCalledWith(1, { pool: null }));
  });

  it('a project with no repositories offers no pool or team choice', async () => {
    await mount(fakeApi({ ...LIST, products: [product(1, 'product-a', [])] }));
    expect(rowOf(1).querySelector('[data-product-sources]')).toBeNull();
  });

  it('a failed read shows Read again, never an empty list', async () => {
    await mount(fakeApi({ ok: false }));
    expect(document.querySelector('[data-projects="failed"]')).not.toBeNull();
    expect(document.querySelector('[data-projects="empty"]')).toBeNull();
    expect(screen.getByText(W.retry)).toBeTruthy();
  });
});

describe("a project's tracker (programme console C7)", () => {
  it('words: a stored link seeds the draft (an older server\'s project reads Linear), and a keyed draft is sent only when whole', async () => {
    const { trackerDraftOf, trackerLinkToSend } = await import('../src/screens/settings/projectsWords');
    expect(trackerDraftOf(A)).toEqual({ kind: 'linear', base: '', projectKey: '' });
    expect(trackerDraftOf(product(3, 'p', [], { trackerLink: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } })))
      .toEqual({ kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' });
    expect(trackerLinkToSend({ kind: 'none', base: 'x', projectKey: '' })).toEqual({ kind: 'none' });
    expect(trackerLinkToSend({ kind: 'keryx', base: ' https://keryx.example.test ', projectKey: 'ABC' }))
      .toEqual({ kind: 'keryx', base: 'https://keryx.example.test', projectKey: 'ABC' });
    expect(trackerLinkToSend({ kind: 'jira', base: '', projectKey: 'ABC' })).toBeNull();
    expect(trackerLinkToSend({ kind: 'jira', base: 'https://jira.example.test', projectKey: 'abc' })).toBeNull();
  });

  it('the card saves a Jira link through the sources door, and Save stays off until the link is whole', async () => {
    const api = await mount();
    const row = rowOf(1);
    const kind = row.querySelector('[data-settings-input="project-tracker-kind"]') as HTMLSelectElement;
    expect(kind.value).toBe('linear');
    expect(row.querySelector('[data-settings-input="project-tracker-base"]')).toBeNull();
    fireEvent.change(kind, { target: { value: 'jira' } });
    const save = row.querySelector('[data-settings-control="project-tracker-save"]') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    expect(within(row).getByText(W.trackerKeyedNeeds)).toBeTruthy();
    fireEvent.change(row.querySelector('[data-settings-input="project-tracker-base"]')!, { target: { value: 'https://jira.example.test' } });
    fireEvent.change(row.querySelector('[data-settings-input="project-tracker-key"]')!, { target: { value: 'ABC' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(api.setProductSources).toHaveBeenCalledWith(1, { trackerLink: { kind: 'jira', base: 'https://jira.example.test', projectKey: 'ABC' } }));
  });

  it('choosing none saves no address', async () => {
    const api = await mount();
    const row = rowOf(2);
    fireEvent.change(row.querySelector('[data-settings-input="project-tracker-kind"]')!, { target: { value: 'none' } });
    fireEvent.click(row.querySelector('[data-settings-control="project-tracker-save"]')!);
    await waitFor(() => expect(api.setProductSources).toHaveBeenCalledWith(2, { trackerLink: { kind: 'none' } }));
    expect(screen.queryByText(W.trackerKeyedNeeds)).toBeNull();
  });
});
