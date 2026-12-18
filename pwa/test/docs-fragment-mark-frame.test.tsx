// Waves 97 and 130 (plan 2026-12-04-docs-fragment-arrival-mark §3; native Docs reader wave 130, D-9950): the reader frame's arrival
// is the library's. Since 1.3.0 a frame that opens at `initialHash` lands on the place and marks it once, and takes a comment
// anchor's heading itself, so the bridge opens every frame at the hash as handed (an anchor stays the anchor, never rewritten to its
// heading) and sends no `goto` at `ready`: the only `goto` a frame is sent is a held Back or Forward. What this file pins, on the
// real bridge: where each frame opens (a heading id, an anchor, a lone anchor, a place that names nothing, no hash, a mount with no
// `onPlace`), that nothing is sent at `ready` but a held command (and nothing after a held command the frame refuses), that the
// opening's hash travels (a frame replaced before its `ready`, a reopening riding reader mode's swap, a riding anchor whose swap does
// not mount) and a frame replaced after its `ready` opens with none, and that the body hands the bridge the fragment decoded once.
// Every case injects the library's `mount`; none reaches a worker, the library's host or a server. Placeholders only (`demo`).
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { render as renderMd } from '@synapsium-labs/pinax-lib/render';
import { DOC_SECTION_SLUGS } from '../../shared/docs';
import { DocsAssetContext, type DocsAssetContextValue } from '../src/docs/DocImage';
import type { DocLinkContextValue } from '../src/docs/DocLink';
import { ReaderFrame, type ReaderDeps } from '../src/docs/ReaderFrame';
import { mountReader, type ReaderMount, type ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderLayout } from '../src/docs/reader/policy';
import type { DocFrame, HostAdapters, mountDocFrame } from '@synapsium-labs/pinax-lib/host';
import type { RenderInput } from '@synapsium-labs/pinax-lib/frame';
import { createFetchQueue } from '../src/docs/fetchQueue';
import { parseMarkdown, type ParseOutcome } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { navigate, replaceFragment } from '../src/lib/router';
import { fakeLoaders, fileResponse, treeOk } from './docsFixtures';

vi.mock('../src/lib/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/router')>()),
  navigate: vi.fn(),
  replaceFragment: vi.fn(),
}));
vi.mock('../src/docs/share', () => ({ copyText: vi.fn(async () => {}) }));

const LINK: Omit<DocLinkContextValue, 'urls'> = {
  project: 'demo', pageRef: null, pageAt: null, pageVariant: null, view: 'effective', section: DOC_SECTION_SLUGS[0]!, path: 'a.md', tree: treeOk(),
  pageSource: 'committed', onFragment: () => {},
};

/** Two goals, each a heading with a comment anchor under it, and a lone anchor before a paragraph. */
const MD = '# Goals\n\n## Goal one\n<!-- id:g-1 -->\n\nOne.\n\n## Goal two\n<!-- id:g-2 -->\n\nTwo.\n\nIntro.\n\n<!-- id:lone -->\n\nAfter.\n';

function htmlOf(md: string): string {
  const r = renderMd(md, { highlight: false });
  if (r.outcome !== 'rendered') throw new Error(`fixture not rendered: ${r.outcome}`);
  return r.html;
}
const HTML = htmlOf(MD);

function rendered(md: string): ReaderRenderOutcome {
  return {
    kind: 'rendered',
    result: { outcome: 'rendered', html: htmlOf(md), meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
    mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
    images: [],
    imagesTruncated: false,
  };
}

/** One library frame as the bridge sees it: its `goto` (a held Back or Forward is the only one the bridge sends) and its `destroy`. */
interface LibFrame {
  readonly goto: Mock<(id: string, from?: string) => void>;
  readonly destroy: Mock<() => void>;
}

const STUB_ASSETS = { guard: 'g', bootstrap: 'b', enhance: 'e', css: 'c' };

/** The real `mountReader` over an injected library `mount`. The live layout's texts load at once; any other layout's are held
 *  until `release` (or `fail`, which rejects them), so a swap can be caught while it loads. `ready(n)` is frame `n`'s own `ready`. */
async function bridge(o: { hash?: string; onPlace?: boolean; layout?: ReaderLayout } = {}) {
  const initial = o.layout ?? 'default';
  const frames: LibFrame[] = [];
  const opened: { document: RenderInput; adapters: HostAdapters }[] = [];
  const mount = vi.fn((_el: HTMLElement, opts: { document: RenderInput; adapters: HostAdapters }) => {
    opened.push(opts);
    const f = {
      goto: vi.fn(), destroy: vi.fn(), setReading: vi.fn(), setPrefs: vi.fn(), setAppearance: vi.fn(), update: vi.fn(), command: vi.fn(),
      closeOverlay: vi.fn(), printFigures: vi.fn(),
    };
    frames.push(f);
    return f as unknown as DocFrame;
  });
  const held = new Map<ReaderLayout, { resolve: () => void; reject: () => void }>();
  const el = document.createElement('div');
  document.body.append(el);
  const m = await mountReader(el, {
    document: {
      result: { outcome: 'rendered', html: HTML, meta: { title: 'T', frontList: null } },
      ...(o.hash === undefined ? {} : { initialHash: o.hash }),
    },
    bytes: 100, docKey: 'demo:sec:a/b.md', title: 'b.md', prefs: { theme: 'auto' },
    onLink: vi.fn(), onHash: vi.fn(), copy: vi.fn(), onReady: vi.fn(), onFallback: vi.fn(),
    ...(o.onPlace === false ? {} : { onPlace: vi.fn() }),
    ...(initial === 'default' ? {} : { layout: initial }),
  }, {
    mount: mount as unknown as typeof mountDocFrame, store: () => null, mermaid: () => Promise.resolve('M'), e17: 'does-not-hold',
    assets: (layout) => (layout === initial
      ? Promise.resolve(layout === 'default' ? STUB_ASSETS : { ...STUB_ASSETS, enhance: `e:${layout}`, layoutCss: `css:${layout}` })
      : new Promise((resolve, reject) => {
        held.set(layout, {
          resolve: () => resolve(layout === 'default' ? STUB_ASSETS : { ...STUB_ASSETS, enhance: `e:${layout}`, layoutCss: `css:${layout}` }),
          reject: () => reject(new Error(`the ${layout} texts did not load`)),
        });
      })),
  });
  return {
    m, frames,
    /** Each frame's opening hash, in mount order (`null` for none). */
    hashes: (): (string | null)[] => opened.map((x) => x.document.initialHash ?? null),
    /** Each frame's layout texts, in mount order: the enhance text it was mounted with (`e` for default, `e:<layout>` else). */
    texts: (): (string | undefined)[] => opened.map((x) => x.adapters.assets?.enhance),
    ready: (n: number): void => { opened[n]!.adapters.onReady!(); },
    release: (l: ReaderLayout): void => { held.get(l)!.resolve(); },
    fail: (l: ReaderLayout): void => { held.get(l)!.reject(); },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the bridge\'s opening: where a frame opens, and that nothing is sent at its ready (the real bridge)', () => {
  it('an anchor under a heading opens the frame at the ANCHOR as handed, and no goto is sent before or at ready', async () => {
    const b = await bridge({ hash: 'g-2' });
    expect(b.hashes(), 'the library takes the heading itself: the hash is never rewritten').toEqual(['g-2']);
    expect(b.frames[0]!.goto, 'nothing is sent before ready: the library drops a command then').not.toHaveBeenCalled();
    b.ready(0);
    expect(b.frames[0]!.goto, 'the library\'s opening has marked the place: the console sends no jump').not.toHaveBeenCalled();
  });

  it('a heading id, a lone anchor, a place that names nothing and no hash each open as handed, and no goto is sent at ready', async () => {
    for (const hash of ['goal-one', 'lone', 'no-such-place', undefined]) {
      const b = await bridge(hash === undefined ? {} : { hash });
      b.ready(0);
      expect(b.hashes(), String(hash)).toEqual([hash ?? null]);
      expect(b.frames[0]!.goto, String(hash)).not.toHaveBeenCalled();
    }
  });

  it('a mount with no `onPlace` (the reader lab) opens at the anchor as handed and sends no goto', async () => {
    const b = await bridge({ hash: 'g-1', onPlace: false });
    b.ready(0);
    expect(b.hashes()).toEqual(['g-1']);
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
  });

  // Wave 126 (D-9533): a command held before ready is delivered at ready as before. The console has no flash of its own to replace
  // now (wave 130, D-9950); the library's opening mark is drawn by the frame whatever is held (D-9951). This case is the unchanged
  // half of D-9533 (delivery at ready), kept as a pin: it passes against the old bridge too, so it is no red-first guard of this wave.
  it('a Back held before ready is delivered alone at ready', async () => {
    const b = await bridge({ hash: 'g-2' });
    b.m.goto!('goal-one', 'token');
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
    b.ready(0);
    expect(b.frames[0]!.goto.mock.calls).toEqual([['goal-one', 'token']]);
  });

  // Review 5663 F3, wave 130: a held command the frame refuses moves nothing, and nothing follows it (the console no longer flashes).
  it('a held Back the frame refuses: nothing else is sent after it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const b = await bridge({ hash: 'g-2' });
    b.frames[0]!.goto.mockImplementation((_id: string, from?: string) => { if (from !== undefined) throw new Error('refused'); });
    b.m.goto!('goal-one', 'token');
    b.ready(0);
    expect(b.frames[0]!.goto.mock.calls, 'the refused Back only').toEqual([['goal-one', 'token']]);
  });

  it('a frame replaced before its ready opens at the hash the first was opened at, and neither frame is sent a goto', async () => {
    // Review 4954 F13: a layout chosen while the first frame loads remounts before its ready.
    const b = await bridge({ hash: 'g-2' });
    b.m.remount!({ layout: 'review' });
    b.release('review');
    await vi.waitFor(() => { expect(b.frames).toHaveLength(2); });
    expect(b.frames[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(b.hashes(), 'the new frame opens at the hash the first was opened at').toEqual(['g-2', 'g-2']);
    b.ready(0);
    expect(b.frames[0]!.goto, 'the frame that went is sent nothing, even by its late ready').not.toHaveBeenCalled();
    expect(b.frames[1]!.goto, 'nothing before the new frame\'s ready').not.toHaveBeenCalled();
    b.ready(1);
    expect(b.frames[1]!.goto, 'nothing at its ready either').not.toHaveBeenCalled();
    // CONTROL: a frame replaced after its ready hands nothing on: the next one opens with no hash, so the stored place wins.
    b.m.remount!({ layout: 'default' });
    await vi.waitFor(() => { expect(b.frames).toHaveLength(3); });
    b.ready(2);
    expect(b.hashes()[2]).toBeNull();
    expect(b.frames[2]!.goto).not.toHaveBeenCalled();
  });

  it('a same-page reopening opens a new frame at the anchor as handed, and no goto is sent', async () => {
    const b = await bridge();
    b.ready(0);
    b.m.openAt!('g-1');
    expect(b.frames[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(b.frames[0]!.goto).not.toHaveBeenCalled();
    expect(b.hashes()).toEqual([null, 'g-1']);
    expect(b.frames[1]!.goto).not.toHaveBeenCalled();
    b.ready(1);
    expect(b.frames[1]!.goto, 'the library\'s opening marks the place: nothing is sent at ready').not.toHaveBeenCalled();
  });

  it('a reopening that rides reader mode\'s swap into default: the old frame gets no command, the new frame opens at the anchor', async () => {
    // Review 4954 F1, the behaviour lens's probe: {"oldFrameGoto":[["goal-two"]],"oldFrameDestroyed":1,
    // "newFrameInitialHash":"goal-two","newFrameGoto":[]} before the fix; here the old frame's goto is empty, and the hash rides.
    const b = await bridge({ layout: 'review' });
    b.ready(0);
    b.m.remount!({ layout: 'default', reading: 'screens' });
    b.m.openAt!('g-2');
    expect(b.frames, 'the anchor rides the swap: nothing is mounted yet').toHaveLength(1);
    expect(b.frames[0]!.goto, 'the frame about to go is sent nothing').not.toHaveBeenCalled();
    b.release('default');
    await vi.waitFor(() => { expect(b.frames).toHaveLength(2); });
    expect(b.frames[0]!.destroy).toHaveBeenCalledTimes(1);
    expect(b.frames[0]!.goto, 'the old frame is never sent a jump').not.toHaveBeenCalled();
    expect(b.hashes()[1], 'the swap opens at the anchor as handed').toBe('g-2');
    expect(b.frames[1]!.goto).not.toHaveBeenCalled();
    b.ready(1);
    expect(b.frames[1]!.goto, 'nothing is sent at the new frame\'s ready').not.toHaveBeenCalled();
  });

  it('a riding anchor whose swap does not mount opens in the live layout at the anchor, and no goto is sent', async () => {
    // Review 5001 A1: both arms of the swap that does not mount (`keepFrame`), one rig each.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The swap dropped: a request for the layout the frame already carries.
    const dropped = await bridge({ layout: 'review' });
    dropped.ready(0);
    dropped.m.remount!({ layout: 'default', reading: 'screens' });
    dropped.m.openAt!('g-2');
    const kept = vi.fn();
    dropped.m.remount!({ layout: 'review', onKept: kept });
    expect(kept).toHaveBeenCalledTimes(1);
    expect(dropped.frames, 'the anchor opens now').toHaveLength(2);
    // Review 5017 B2 (wave 126): the layout the new frame is mounted in is read, not only promised by the title.
    expect(dropped.m.layout, 'the live layout stays the one the frame carries').toBe('review');
    expect(dropped.texts()[1], 'the new frame is mounted with the live layout\'s texts').toBe('e:review');
    expect(dropped.frames[0]!.goto, 'the frame that went is sent nothing').not.toHaveBeenCalled();
    expect(dropped.hashes()[1]).toBe('g-2');
    expect(dropped.frames[1]!.goto, 'nothing before its ready').not.toHaveBeenCalled();
    dropped.ready(1);
    expect(dropped.frames[1]!.goto, 'nothing at its ready').not.toHaveBeenCalled();
    // The texts failing to load.
    const failed = await bridge({ layout: 'review' });
    failed.ready(0);
    failed.m.remount!({ layout: 'default', reading: 'screens' });
    failed.m.openAt!('g-1');
    failed.fail('default');
    await vi.waitFor(() => { expect(failed.frames).toHaveLength(2); });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(failed.m.layout, 'texts that did not load leave the live layout as it was').toBe('review');
    expect(failed.texts()[1], 'the new frame is mounted with the live layout\'s texts').toBe('e:review');
    expect(failed.frames[0]!.goto).not.toHaveBeenCalled();
    expect(failed.hashes()[1]).toBe('g-1');
    expect(failed.frames[1]!.goto).not.toHaveBeenCalled();
    failed.ready(1);
    expect(failed.frames[1]!.goto, 'nothing at its ready').not.toHaveBeenCalled();
  });
});

interface Harness {
  readonly reader: ReaderDeps;
  readonly inputs: ReaderMountInput[];
  readonly openAt: ReturnType<typeof vi.fn<NonNullable<ReaderMount['openAt']>>>;
  readonly goto: ReturnType<typeof vi.fn<NonNullable<ReaderMount['goto']>>>;
  readonly focusIfAway: ReturnType<typeof vi.fn<NonNullable<ReaderMount['focusIfAway']>>>;
  readonly consumed: ReturnType<typeof vi.fn<() => void>>;
  readonly parser: MarkdownParser;
}

function harness(md = MD): Harness {
  const inputs: ReaderMountInput[] = [];
  const openAt = vi.fn<NonNullable<ReaderMount['openAt']>>();
  const goto = vi.fn<NonNullable<ReaderMount['goto']>>();
  const focusIfAway = vi.fn<NonNullable<ReaderMount['focusIfAway']>>();
  const handle = {
    destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), openAt, goto, focusIfAway, seed: { hosted: false as const }, follow: vi.fn(),
  };
  const parser = vi.fn<MarkdownParser>(async (): Promise<ParseOutcome> => parseMarkdown('# Formatted', 'docs'));
  return {
    reader: {
      render: vi.fn<ReaderDeps['render']>(async () => rendered(md)),
      mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { inputs.push(input); return handle as ReaderMount; }),
      images: vi.fn<ReaderDeps['images']>(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    },
    inputs, openAt, goto, focusIfAway, consumed: vi.fn<() => void>(), parser,
  };
}

function frame(h: Harness, pending: string | null, md = MD): ReactNode {
  const assets: DocsAssetContextValue = { loaders: fakeLoaders().loaders, queue: createFetchQueue(), onDraftAsset: vi.fn() };
  return (
    <DocsAssetContext value={assets}>
      <ReaderFrame
        key="k1" show={fileResponse(md).show} bodyKey="k1" link={{ ...LINK, onFragment: vi.fn() }}
        parser={h.parser} reader={h.reader} pendingFragment={pending} onFragmentConsumed={h.consumed}
      />
    </DocsAssetContext>
  );
}

async function ready(h: Harness): Promise<ReaderMountInput> {
  await waitFor(() => expect(h.inputs.length).toBeGreaterThan(0));
  return h.inputs[h.inputs.length - 1] as ReaderMountInput;
}

async function settled(): Promise<void> {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

describe('the body hands the bridge the fragment; the arrival is the library\'s', () => {
  beforeEach(() => {
    vi.mocked(navigate).mockClear();
    vi.mocked(replaceFragment).mockClear();
  });

  it('through the real bridge: the frame opens at the anchor as handed and is sent no goto at its ready, moving nothing else', async () => {
    const h = harness();
    const frames: LibFrame[] = [];
    const opened: { document: RenderInput; adapters: HostAdapters }[] = [];
    const lib = vi.fn((_el: HTMLElement, o: { document: RenderInput; adapters: HostAdapters }) => {
      opened.push(o);
      const f = { goto: vi.fn(), destroy: vi.fn(), setReading: vi.fn(), setPrefs: vi.fn(), setAppearance: vi.fn(), update: vi.fn(), command: vi.fn(), closeOverlay: vi.fn() };
      frames.push(f);
      return f as unknown as DocFrame;
    });
    const reader: ReaderDeps = {
      ...h.reader,
      mount: (el, input) => mountReader(el, input, {
        mount: lib as unknown as typeof mountDocFrame, store: () => null, mermaid: () => Promise.resolve('M'), e17: 'does-not-hold',
        assets: () => Promise.resolve(STUB_ASSETS),
      }),
    };
    render(frame({ ...h, reader }, 'g-2'));
    await waitFor(() => expect(opened).toHaveLength(1));
    await settled();
    expect(opened[0]!.document.initialHash).toBe('g-2');
    expect(frames[0]!.goto).not.toHaveBeenCalled();
    act(() => { opened[0]!.adapters.onReady!(); });
    expect(frames[0]!.goto, 'the library\'s opening marks the place: no jump from the console').not.toHaveBeenCalled();
    expect(h.consumed, 'the fragment is spent at the ready, as before').toHaveBeenCalledTimes(1);
    expect(replaceFragment, 'the address keeps the fragment as written').not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('a direct arrival hands the fragment decoded once, and sends no goto and takes no focus of its own', async () => {
    const h = harness();
    render(frame(h, 'g-2'));
    const input = await ready(h);
    await settled();
    expect(input.document.initialHash).toBe('g-2');
    act(() => { input.onReady(); });
    expect(h.goto).not.toHaveBeenCalled();
    expect(h.focusIfAway).not.toHaveBeenCalled();
    expect(h.consumed).toHaveBeenCalledTimes(1);
  });

  it('a link to this very page spelled with its file name reopens at the fragment decoded once; the address keeps its spelling', async () => {
    const h = harness();
    render(frame(h, null));
    const input = await ready(h);
    await settled();
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'g-2' }); });
    expect(h.openAt.mock.calls).toEqual([['g-2']]);
    expect(replaceFragment).toHaveBeenCalledWith('g-2');
    act(() => { input.onLink({ kind: 'relative', path: 'a.md', fragment: 'caf%C3%A9' }); });
    expect(h.openAt.mock.lastCall).toEqual(['café']);
  });
});
