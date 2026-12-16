// The flow's diagram (flows design 2026-11-19 §9): two opposite arrows between the same blocks run in their own lanes,
// so neither line nor label is drawn over the other (measured on a phone, 2026-11-19).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { skeletonFlowDoc, type FlowDoc } from '../../shared/flows';
import { FlowDiagram } from '../src/flows/FlowDiagram';
import { KIND_WORD, addStepAfter, setTarget } from '../src/flows/flowEdits';
import { outcomeHandles } from '../src/flows/flowCanvas';
import { FLOW_CONNECT_CANCELLED, FLOW_CONNECT_MISSED, flowConnectedWords, flowConnectingWords, flowDraggingWords, flowHandleName, stepButtonName } from '../src/flows/flowWords';

afterEach(cleanup);

describe('the flow diagram', () => {
  it('draws a pair of opposite arrows apart, each label beside its own arrow', () => {
    const doc = skeletonFlowDoc('x');
    doc.blocks.push(
      { id: 'a', kind: 'instruction', title: 'A', role: 'worker', outcomes: ['go'], at: { x: 0, y: 400 } },
      { id: 'b', kind: 'gate', title: 'B', role: 'operator', gate: { kind: 'approval' }, outcomes: ['back'], at: { x: 300, y: 400 } },
    );
    doc.edges.push({ from: 'a', outcome: 'go', to: 'b' }, { from: 'b', outcome: 'back', to: 'a' });
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    const groups = [...container.querySelectorAll('g')].filter((g) => ['go', 'back'].includes(g.querySelector('text')?.textContent ?? ''));
    expect(groups).toHaveLength(2);
    const [go, back] = groups.map((g) => ({ d: g.querySelector('path')!.getAttribute('d')!, y: Number(g.querySelector('text')!.getAttribute('y')) }));
    // One line drawn twice is the same points run backwards (review 4445 F7: the old check compared a path to bare numbers
    // and could not fail). Each arrow's points, as [x, y] pairs; the pair drawn over itself would match reversed.
    const points = (d: string): number[][] => {
      const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      return Array.from({ length: n.length / 2 }, (_v, i) => [n[2 * i]!, n[2 * i + 1]!]);
    };
    expect(points(go!.d).length).toBeGreaterThanOrEqual(2);
    expect(points(go!.d)).not.toEqual(points(back!.d).reverse());
    expect(Math.abs(go!.y - back!.y)).toBeGreaterThanOrEqual(20);
  });

  it('sits on the page background, never the terminal well', () => {
    const { container } = render(<FlowDiagram doc={skeletonFlowDoc('x')} selected={null} />);
    expect(container.firstElementChild!.className).toContain('bg-page');
    expect(container.firstElementChild!.className).not.toContain('bg-well');
  });

  it('draws each step with a swatch in its own kind colour, hidden from assistive tech, before the kind word (Kit wave 18)', () => {
    const doc = skeletonFlowDoc('x');
    doc.blocks.push(
      { id: 'a', kind: 'instruction', title: 'A', role: 'worker', outcomes: ['go'], at: { x: 0, y: 400 } },
      { id: 's', kind: 'skill', title: 'S', role: 'worker', outcomes: ['go'], at: { x: 200, y: 400 } },
      { id: 'g', kind: 'gate', title: 'G', role: 'operator', gate: { kind: 'approval' }, outcomes: ['go'], at: { x: 400, y: 400 } },
    );
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    expect(new Set(doc.blocks.map((b) => b.kind))).toEqual(new Set(['instruction', 'skill', 'gate', 'protocol']));
    // Each step's own group holds exactly one 8 x 8 swatch, named by the kind word beside it.
    const groups = [...container.querySelectorAll('g[transform]')];
    expect(groups).toHaveLength(doc.blocks.length);
    for (const b of doc.blocks) {
      const g = groups.find((x) => x.querySelector('text')?.textContent?.startsWith(KIND_WORD[b.kind].toUpperCase()) === true && x.getAttribute('transform') === `translate(${b.at.x},${b.at.y})`)!;
      expect(g, b.kind).toBeDefined();
      const swatches = [...g.querySelectorAll('rect[width="8"]')] as SVGRectElement[];
      expect(swatches, b.kind).toHaveLength(1);
      const s = swatches[0]!;
      expect(s.style.fill, b.kind).toBe(`var(--kind-${b.kind})`);
      expect(s.getAttribute('aria-hidden')).toBe('true');
      expect([s.getAttribute('x'), s.getAttribute('y'), s.getAttribute('height'), s.getAttribute('rx')]).toEqual(['12', '12', '8', '2']);
      // The kind word moved right to make room for it.
      expect(g.querySelector('text')!.getAttribute('x')).toBe('24');
    }
  });

  it('loops a fix round in one row under the blocks, never across them', () => {
    const r = addStepAfter(skeletonFlowDoc('x'), 'dispatch')!;
    const doc = setTarget(r.doc, 'review', 'findings', r.id);
    for (const b of doc.blocks) b.at = { ...b.at, y: 100 };
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    const findings = [...container.querySelectorAll('g')].find((g) => g.querySelector('text')?.textContent === 'findings')!;
    const [, y0] = findings.querySelector('path')!.getAttribute('d')!.slice(1).split(/[ C]/)[0]!.split(',').map(Number);
    expect(y0).toBe(100 + 64);
  });
});

describe('moving steps on the diagram (wave 5a)', () => {
  const doc = skeletonFlowDoc('x');
  const first = doc.blocks[0]!;
  const second = doc.blocks[1]!;
  const place = (x: number, y: number): string => `translate(${x},${y})`;
  const mount = (over: { doc?: FlowDoc; selected?: string | null } = {}) => {
    const onMove = vi.fn();
    const onSelect = vi.fn();
    const r = render(<FlowDiagram doc={over.doc ?? doc} selected={over.selected ?? null} onMove={onMove} onSelect={onSelect} />);
    const step = (b = first) => screen.getByRole('button', { name: stepButtonName(b) });
    return { ...r, onMove, onSelect, step };
  };
  const press = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: id, button: 0, ...more });
  };
  const moveTo = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: id, ...more });
  };
  const release = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: id, ...more });
  };

  it('takes no input without a move handler: the read-only diagram of wave 1', () => {
    const { container } = render(<FlowDiagram doc={doc} selected={null} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(container.querySelectorAll('[tabindex]'), 'no tab stop').toHaveLength(0);
    expect(container.querySelectorAll('.flow-movable'), 'no grab cursor, no touch capture').toHaveLength(0);
    expect(container.querySelectorAll('.flow-focus'), 'no focus ring').toHaveLength(0);
    expect(container.querySelector('svg')!.getAttribute('role'), 'one picture').toBe('img');
    // No pointer handler: a press, a move and a release, and a key, on a step reach nothing.
    const g = [...container.querySelectorAll('g')].find((x) => x.textContent?.includes(first.title))!;
    press(g, 1, 0, 0);
    moveTo(g, 1, 80, 80);
    expect(g.getAttribute('transform'), 'no live drag').toBe(place(first.at.x, first.at.y));
    release(g, 1, 80, 80);
    fireEvent.keyDown(g, { key: 'ArrowRight' });
    expect(g.getAttribute('transform')).toBe(place(first.at.x, first.at.y));
    expect(fireEvent.touchMove(g, { touches: [{ clientX: 1, clientY: 1 }] }), 'the page pans over it').toBe(true);
  });

  it('with a move handler every step is a button in the tab order, inside a group; only the selected one is pressed', () => {
    const { container } = mount({ selected: second.id });
    expect(screen.getAllByRole('button')).toHaveLength(doc.blocks.length);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('tabindex')).toBe('0');
    expect(container.querySelector('svg')!.getAttribute('role')).toBe('group');
    expect(screen.getByRole('button', { name: stepButtonName(second) }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: stepButtonName(first) }).getAttribute('aria-pressed')).toBe('false');
  });

  it("names a step by its own text, says when it is ccrc's locked one, and keeps the outcome words out of the tree", () => {
    const { container, step } = mount();
    expect(step().getAttribute('aria-label')).toBe(`${first.title}, protocol, locked, ${first.role}: arrow keys move it`);
    const edgeWords = doc.edges.map((e) => e.outcome);
    const exposed = [...container.querySelectorAll('svg > g')].filter((g) => g.getAttribute('aria-hidden') !== 'true'
      && edgeWords.includes(g.querySelector('text')?.textContent ?? ''));
    expect(exposed, 'every edge group is aria-hidden').toEqual([]);
  });

  it('draws a focus ring a selected step never draws: inside the edge, on every movable step, selected or not', () => {
    const { container } = mount({ selected: first.id });
    const rings = container.querySelectorAll('.flow-movable > rect.flow-focus');
    expect(rings).toHaveLength(doc.blocks.length);
    // The selected look is the edge (the first rect) in the accent; the ring is a second rect, inset, with no paint of its own
    // until :focus-visible (flows.css; the browser file measures the paint).
    const sel = screen.getByRole('button', { name: stepButtonName(first) });
    const [edge, ring] = [...sel.querySelectorAll('rect')];
    expect(edge!.getAttribute('style')).toContain('var(--accent)');
    expect(ring!.getAttribute('class')).toBe('flow-focus');
    expect(Number(ring!.getAttribute('x'))).toBeGreaterThan(0);
    expect(ring!.getAttribute('style')).toBeNull();
  });

  it('moves a step with the arrow keys, a grid step at a time, five with Shift', () => {
    const { onMove, step } = mount();
    fireEvent.keyDown(step(), { key: 'ArrowRight' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: first.at.x + 8, y: first.at.y });
    fireEvent.keyDown(step(), { key: 'ArrowDown', shiftKey: true });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: first.at.x, y: first.at.y + 40 });
  });

  it('leaves a key with Alt, Ctrl or Meta held to the browser', () => {
    const { onMove, onSelect, step } = mount();
    // fireEvent answers false when a listener cancelled the event.
    expect(fireEvent.keyDown(step(), { key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(fireEvent.keyDown(step(), { key: 'ArrowRight', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(step(), { key: 'ArrowUp', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(step(), { key: 'Enter', ctrlKey: true })).toBe(true);
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('takes an off-grid step to the next grid line in the key direction on its first press', () => {
    const off: FlowDoc = { ...doc, blocks: doc.blocks.map((b) => (b.id === first.id ? { ...b, at: { x: 27, y: 99 } } : b)) };
    const { onMove, step } = mount({ doc: off });
    const s = step(off.blocks[0]);
    fireEvent.keyDown(s, { key: 'ArrowRight' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 32, y: 99 });
    fireEvent.keyDown(s, { key: 'ArrowLeft' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 24, y: 99 });
    fireEvent.keyDown(s, { key: 'ArrowDown' });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 27, y: 104 });
    fireEvent.keyDown(s, { key: 'ArrowUp', shiftKey: true });
    expect(onMove).toHaveBeenLastCalledWith(first.id, { x: 27, y: 64 });
  });

  it('drags a step by the pointer; a click without a drag, Enter or Space selects it', () => {
    const { onMove, onSelect, step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 50, 26);
    release(step(), 1, 50, 26);
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 40, y: first.at.y + 16 });
    fireEvent.click(step(), { detail: 1 });   // the click a drag ends with selects nothing (a pointer's click counts 1 and up)
    expect(onSelect).not.toHaveBeenCalled();
    press(step(), 2, 10, 10);
    release(step(), 2, 11, 10);
    expect(onMove).toHaveBeenCalledTimes(1);
    fireEvent.click(step(), { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith(first.id);
    fireEvent.keyDown(step(), { key: 'Enter' });
    fireEvent.keyDown(step(), { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(3);
  });

  it('shows a drag live, before the release, and a cancelled drag puts the step back', () => {
    const { step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 30, 50);
    expect(step().getAttribute('transform')).toBe(place(first.at.x + 20, first.at.y + 40));
    fireEvent.pointerCancel(step(), { pointerId: 1 });
    expect(step().getAttribute('transform')).toBe(place(first.at.x, first.at.y));
  });

  it('a drag spends the flag once: the click it ends with selects nothing, the next pointer click selects', () => {
    const { onSelect, step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 60, 10);
    release(step(), 1, 60, 10);
    fireEvent.click(step(), { detail: 1 });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(step(), { detail: 1 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('a click no pointer made (assistive tech, detail 0) selects even right after a drag, with or without its own click', () => {
    const { onSelect, step } = mount();
    const drag = (id: number): void => { press(step(), id, 10, 10); moveTo(step(), id, 60, 10); release(step(), id, 60, 10); };
    drag(1);   // a touch drag: it ends with no click, so the flag is not spent
    fireEvent.click(step(), { detail: 0 });
    expect(onSelect).toHaveBeenCalledTimes(1);
    drag(2);
    fireEvent.click(step(), { detail: 1 });   // a mouse drag's own click, spent
    fireEvent.click(step(), { detail: 0 });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('a mouse press that travels under 4 px in a straight line is a click; 4 px or more is a drag', () => {
    const { onMove, onSelect, step } = mount();
    press(step(), 1, 10, 10);
    release(step(), 1, 12, 12);   // 2.8 px: a click
    fireEvent.click(step(), { detail: 1 });
    expect(onMove).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(1);
    press(step(), 2, 10, 10);
    release(step(), 2, 13, 13);   // 4.2 px: a drag
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it('holds a one-finger move of a touch on a step; never a touchstart, a two-finger move or the empty canvas', () => {
    const { container, step } = mount();
    const rect = step().querySelector('rect')!;
    const one = { touches: [{ clientX: 1, clientY: 1 }] };
    const two = { touches: [{ clientX: 1, clientY: 1 }, { clientX: 90, clientY: 9 }] };
    // fireEvent answers false when a listener cancelled the event.
    expect(fireEvent.touchMove(rect, one), 'one finger dragging a step: held').toBe(false);
    expect(fireEvent.touchStart(rect, one), "a pinch's first finger lands alone: never held at touchstart").toBe(true);
    expect(fireEvent.touchMove(rect, two), 'two fingers: a pinch zooms').toBe(true);
    expect(fireEvent.touchMove(container.querySelector('svg')!, one), 'the canvas pans').toBe(true);
  });

  it('a touch tap that wobbles under 10 px selects on release and moves nothing; 10 px or more is a drag', () => {
    const { onMove, onSelect, step } = mount();
    const touch = { pointerType: 'touch' };
    press(step(), 3, 10, 10, touch);
    moveTo(step(), 3, 16, 16, touch);
    release(step(), 3, 16, 16, touch);   // 8.5 px of finger wobble
    expect(onSelect).toHaveBeenCalledWith(first.id);
    expect(onMove).not.toHaveBeenCalled();
    press(step(), 4, 10, 10, touch);
    release(step(), 4, 18, 16, touch);   // 10 px: a drag
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('ignores a second pointer while a drag stands: it neither restarts the drag nor ends it', () => {
    const { onMove, step } = mount();
    press(step(), 1, 10, 10);
    press(step(second), 2, 200, 200);
    moveTo(step(), 1, 30, 10);
    expect(step().getAttribute('transform'), 'the first drag stands').toBe(place(first.at.x + 20, first.at.y));
    release(step(second), 2, 260, 260);
    expect(onMove).not.toHaveBeenCalled();
    release(step(), 1, 30, 10);
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 20, y: first.at.y });
  });

  it('drags with the primary button only', () => {
    const { onMove, step } = mount();
    press(step(), 1, 10, 10, { button: 2 });
    moveTo(step(), 1, 60, 60);
    expect(step().getAttribute('transform')).toBe(place(first.at.x, first.at.y));
    release(step(), 1, 60, 60);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("follows only the drag's own pointer: another pointer's move or release changes nothing", () => {
    const { onMove, step } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 9, 90, 90);
    expect(step().getAttribute('transform'), "another pointer's move").toBe(place(first.at.x, first.at.y));
    moveTo(step(), 1, 50, 10);
    release(step(), 9, 90, 90);
    expect(onMove, "another pointer's release").not.toHaveBeenCalled();
    expect(step().getAttribute('transform')).toBe(place(first.at.x + 40, first.at.y));
    release(step(), 1, 50, 10);
    expect(onMove).toHaveBeenCalledWith(first.id, { x: first.at.x + 40, y: first.at.y });
  });
});

// Kit wave 18, task 5: live positions. A programme's step carries a breathing dot, a count when more than one stand there,
// and its name says who is there.
describe('the flow diagram: live positions', () => {
  const doc = skeletonFlowDoc('x');
  const dispatch = doc.blocks.find((b) => b.id === 'dispatch')!;
  const end = doc.blocks.find((b) => b.id === 'end')!;

  it('draws one breathing dot and the count on a step with two programmes, and names them', () => {
    const here = new Map([[dispatch.id, { titles: ['A', 'B'], ended: false }]]);
    const { container } = render(<FlowDiagram doc={doc} selected={null} onMove={() => {}} here={here} />);
    const dots = container.querySelectorAll('circle.flow-live');
    expect(dots).toHaveLength(1);
    expect(dots[0]!.classList.contains('flow-live--ended')).toBe(false);
    expect(dots[0]!.getAttribute('cx')).toBe(String(176 - 14));
    expect(dots[0]!.getAttribute('cy')).toBe('14');
    expect(dots[0]!.getAttribute('r')).toBe('4');
    expect(dots[0]!.getAttribute('style')).toContain('var(--status-busy)');
    expect(screen.getByRole('button', { name: stepButtonName(dispatch, { titles: ['A', 'B'], ended: false }) })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /2 programmes here: A, B/ })).toBeInTheDocument();
    const step = screen.getByRole('button', { name: /2 programmes here/ });
    expect(step.querySelector('title')?.textContent).toContain('A, B');
    expect([...step.querySelectorAll('text')].some((t) => t.textContent === '2')).toBe(true);
  });

  it('draws a single programme with no count', () => {
    const here = new Map([[dispatch.id, { titles: ['A'], ended: false }]]);
    const { container } = render(<FlowDiagram doc={doc} selected={null} here={here} />);
    expect(container.querySelectorAll('circle.flow-live')).toHaveLength(1);
    expect([...container.querySelectorAll('text')].some((t) => t.textContent === '1')).toBe(false);
  });

  it('draws a programme on the end step as a still dot in the done colour', () => {
    const here = new Map([[end.id, { titles: ['A'], ended: true }]]);
    const { container } = render(<FlowDiagram doc={doc} selected={null} here={here} />);
    const dot = container.querySelector('circle.flow-live--ended')!;
    expect(dot).not.toBeNull();
    expect(dot.getAttribute('style')).toContain('var(--status-done)');
    expect(dot.getAttribute('style')).not.toContain('--status-busy');
  });

  it('draws no dot without here, and none for a step the diagram does not have', () => {
    const none = render(<FlowDiagram doc={doc} selected={null} />);
    expect(none.container.querySelectorAll('circle.flow-live')).toHaveLength(0);
    none.unmount();
    const gone = render(<FlowDiagram doc={doc} selected={null} here={new Map([['not-a-step', { titles: ['A'], ended: false }]])} />);
    expect(gone.container.querySelectorAll('circle.flow-live')).toHaveLength(0);
  });
});

// Kit wave 18, task 6: connecting an outcome to a step, by dragging from its handle or by keys and clicks.
describe('the flow diagram: connecting steps', () => {
  const doc = skeletonFlowDoc('x');
  const open = doc.blocks.find((b) => b.id === 'open-wave')!;
  const dispatch = doc.blocks.find((b) => b.id === 'dispatch')!;
  const verify = doc.blocks.find((b) => b.id === 'verify')!;
  const review = doc.blocks.find((b) => b.id === 'review')!;
  // open-wave stands at (24, 96): its one handle, `opened`, is centred at (24 + 160, 96 + 64) = (184, 160); the verify step's
  // centre is (464 + 88, 96 + 32) = (552, 128), and the gap between dispatch and verify holds x 442 (dispatch ends at 420).
  const HANDLE = { x: 184, y: 160 };
  const mount = (over: { doc?: FlowDoc; selected?: string | null; move?: boolean } = {}) => {
    const onMove = vi.fn();
    const onSelect = vi.fn();
    const onConnect = vi.fn();
    const props = { doc: over.doc ?? doc, selected: over.selected ?? null, onSelect, onConnect, ...(over.move === false ? {} : { onMove }) };
    const r = render(<FlowDiagram {...props} />);
    const titleOf = (id: string): string => (over.doc ?? doc).blocks.find((b) => b.id === id)!.title;
    const step = (b = open) => screen.getByRole('button', { name: stepButtonName(b) });
    const handle = (b = open, outcome = 'opened', to: string | null = 'dispatch') =>
      screen.getByRole('button', { name: flowHandleName(outcome, b.title, to === null ? null : titleOf(to)) });
    const status = () => screen.getByRole('status');
    return { ...r, onMove, onSelect, onConnect, step, handle, status };
  };
  const press = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: id, button: 0, ...more });
  };
  const moveTo = (el: Element, id: number, x: number, y: number): void => { fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: id }); };
  const release = (el: Element, id: number, x: number, y: number, more: Record<string, unknown> = {}): void => {
    fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: id, ...more });
  };
  /** A pointer drag from the open step's handle to the doc-space point `to`. jsdom's box is all zeros, so a client point is the
   *  diagram's own point (Kit wave 18, fix round 1: the drop is the pointer's own position, not the handle plus a displacement). */
  const dragTo = (h: Element, id: number, to: { x: number; y: number }, endHere = true): void => {
    press(h, id, HANDLE.x, HANDLE.y);
    moveTo(h, id, to.x, to.y);
    if (endHere) release(h, id, to.x, to.y);
  };

  it('draws a handle for every outcome, right after its own step in the tab order, and none for a step with no outcome', () => {
    const { container } = mount();
    const order = [...container.querySelectorAll('[tabindex]')].map((el) => el.getAttribute('aria-label'));
    const expected: string[] = [];
    for (const b of doc.blocks) {
      expected.push(stepButtonName(b));
      for (const o of b.outcomes) expected.push(flowHandleName(o, b.title, doc.blocks.find((x) => x.id === doc.edges.find((e) => e.from === b.id && e.outcome === o)?.to)!.title));
    }
    expect(order).toEqual(expected);
    const end = doc.blocks.find((b) => b.id === 'end')!;
    expect(end.outcomes).toEqual([]);
    expect(screen.getAllByRole('button')).toHaveLength(doc.blocks.length + doc.blocks.reduce((n, b) => n + b.outcomes.length, 0));
  });

  it('draws a 5 px dot and a transparent 12 px hit circle on the step bottom edge, and keeps the handle out of the step button', () => {
    const { handle, step } = mount();
    const h = handle();
    expect(step().contains(h), 'a sibling, never a child, of the step button').toBe(false);
    expect(h.getAttribute('transform')).toBe('translate(24,96)');
    const [hit, dot] = [...h.querySelectorAll('circle')] as SVGCircleElement[];
    expect([hit!.getAttribute('r'), hit!.getAttribute('cx'), hit!.getAttribute('cy')]).toEqual(['12', '160', '64']);
    expect(hit!.getAttribute('style')).toContain('transparent');
    expect([dot!.getAttribute('r'), dot!.getAttribute('cx'), dot!.getAttribute('cy')]).toEqual(['5', '160', '64']);
    expect(h.getAttribute('tabindex')).toBe('0');
  });

  it('draws no handle and no status line without onConnect; a step is still a button with onSelect alone', () => {
    const { container } = render(<FlowDiagram doc={doc} selected={null} onSelect={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(doc.blocks.length);
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelectorAll('.flow-handle')).toHaveLength(0);
  });

  it('with onSelect alone a step is a button that takes no arrow key, and its name does not offer them', () => {
    const onSelect = vi.fn();
    render(<FlowDiagram doc={doc} selected={open.id} onSelect={onSelect} />);
    const s = screen.getByRole('button', { name: stepButtonName(open, undefined, false) });
    expect(s.getAttribute('aria-label')).not.toContain('arrow keys');
    expect(s.getAttribute('aria-pressed')).toBe('true');
    expect(fireEvent.keyDown(s, { key: 'ArrowRight' }), 'the arrow is left to the browser').toBe(true);
    expect(s.getAttribute('transform')).toBe('translate(24,96)');
    fireEvent.keyDown(s, { key: 'Enter' });
    fireEvent.click(s, { detail: 1 });
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveBeenCalledWith(open.id);
  });

  it('Enter on a handle starts connecting and says so; Enter on another step connects once, says it, and focus returns to the handle', () => {
    const { handle, step, onConnect, onSelect, status } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
    expect(handle().getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(step(verify), { key: 'Enter' });
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
    expect(status().textContent).toBe(flowConnectedWords('opened', open.title, verify.title));
    expect(onSelect, 'the editor selects the source through onConnect, not the diagram').not.toHaveBeenCalled();
    expect(handle()).toHaveFocus();
    expect(handle().getAttribute('aria-pressed')).toBe('false');
    // The mode ended: the next press selects.
    fireEvent.keyDown(step(verify), { key: ' ' });
    expect(onSelect).toHaveBeenCalledWith('verify');
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it('Space on a handle starts connecting; Space on a step connects', () => {
    const { handle, step, onConnect } = mount();
    fireEvent.keyDown(handle(), { key: ' ' });
    fireEvent.keyDown(step(review), { key: ' ' });
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'review');
  });

  it('Escape cancels connecting with its word, calls nothing, and the next press selects again', () => {
    const { handle, step, onConnect, onSelect, status } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    fireEvent.keyDown(step(verify), { key: 'Escape' });
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    expect(onConnect).not.toHaveBeenCalled();
    fireEvent.keyDown(step(verify), { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('verify');
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('Escape pressed on the handle itself cancels too', () => {
    const { handle, status, onConnect } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    fireEvent.keyDown(handle(), { key: 'Escape' });
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('Escape while not connecting changes nothing and says nothing', () => {
    const { step, handle, status, onConnect, onSelect, onMove } = mount();
    expect(fireEvent.keyDown(step(), { key: 'Escape' }), 'not cancelled: it is the browser\'s').toBe(true);
    fireEvent.keyDown(handle(), { key: 'Escape' });
    expect(status().textContent).toBe('');
    expect([onConnect, onSelect, onMove].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    expect(handle().getAttribute('aria-pressed')).toBe('false');
  });

  it('a click on a handle then a click on a step connects', () => {
    const { handle, step, onConnect, onSelect } = mount();
    fireEvent.click(handle(), { detail: 1 });
    fireEvent.click(step(verify), { detail: 1 });
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('pressing a step while connecting connects instead of selecting: no onSelect, on a click or a key', () => {
    const { handle, step, onSelect, onConnect } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    fireEvent.keyDown(step(verify), { key: 'Enter' });
    fireEvent.keyDown(handle(), { key: 'Enter' });
    fireEvent.click(step(review), { detail: 1 });
    expect(onConnect).toHaveBeenCalledTimes(2);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a step pressed while not connecting still selects (the diagram keeps no copy of the selection)', () => {
    const { step, onSelect, rerender } = mount({ selected: 'dispatch' });
    expect(step(dispatch).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(step(verify), { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith('verify');
    expect(step(verify).getAttribute('aria-pressed'), 'only the owner changes it').toBe('false');
    rerender(<FlowDiagram doc={doc} selected="verify" onSelect={onSelect} onConnect={() => {}} onMove={() => {}} />);
    expect(step(verify).getAttribute('aria-pressed')).toBe('true');
    expect(step(dispatch).getAttribute('aria-pressed')).toBe('false');
  });

  it('a click on a step connects its own step too: a loop is the validator\'s to judge', () => {
    const { handle, step, onConnect } = mount();
    fireEvent.click(handle(), { detail: 1 });
    fireEvent.click(step(open), { detail: 1 });
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'open-wave');
  });

  it('Tab to another step while connecting keeps the mode, and the status line, until a press or Escape', () => {
    const { handle, step, status, onConnect } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    step(dispatch).focus();
    fireEvent.focus(step(dispatch));
    fireEvent.blur(handle());
    expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
    expect(handle().getAttribute('aria-pressed')).toBe('true');
    expect(onConnect).not.toHaveBeenCalled();
    fireEvent.keyDown(step(dispatch), { key: 'Enter' });
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'dispatch');
  });

  it('pressing another handle while connecting switches to its outcome', () => {
    const { handle, step, onConnect } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    const finding = handle(review, 'findings', 'close-wave');
    fireEvent.keyDown(finding, { key: 'Enter' });
    fireEvent.keyDown(step(verify), { key: 'Enter' });
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect).toHaveBeenCalledWith('review', 'findings', 'verify');
  });

  describe('a second press on the waiting handle cancels the connection, as Escape does', () => {
    const presses: ReadonlyArray<readonly [string, (el: Element) => void]> = [
      ['Enter', (el) => { fireEvent.keyDown(el, { key: 'Enter' }); }],
      ['Space', (el) => { fireEvent.keyDown(el, { key: ' ' }); }],
      ['a click', (el) => { fireEvent.click(el, { detail: 1 }); }],
      ['a click no pointer made', (el) => { fireEvent.click(el, { detail: 0 }); }],
    ];
    for (const [name, pressIt] of presses) {
      it(`${name} on the active handle cancels: the cancelled words, aria-pressed off, focus kept, nothing connected`, () => {
        const { handle, step, status, onConnect, onSelect } = mount();
        handle().focus();
        pressIt(handle());
        expect(handle().getAttribute('aria-pressed')).toBe('true');
        expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
        pressIt(handle());
        expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
        expect(handle().getAttribute('aria-pressed')).toBe('false');
        expect(handle()).toHaveFocus();
        expect(onConnect).not.toHaveBeenCalled();
        // The mode is over: the next press on a step selects, and a press on the handle starts it again.
        fireEvent.keyDown(step(verify), { key: 'Enter' });
        expect(onSelect).toHaveBeenCalledWith('verify');
        pressIt(handle());
        expect(handle().getAttribute('aria-pressed')).toBe('true');
      });
    }

    it('a press on another handle still switches to that outcome, and a third press on it then cancels', () => {
      const { handle, status, step, onConnect } = mount();
      fireEvent.keyDown(handle(), { key: 'Enter' });
      const finding = handle(review, 'findings', 'close-wave');
      fireEvent.keyDown(finding, { key: 'Enter' });
      expect(finding.getAttribute('aria-pressed')).toBe('true');
      expect(handle().getAttribute('aria-pressed')).toBe('false');
      expect(status().textContent).toBe(flowConnectingWords('findings', review.title));
      fireEvent.keyDown(finding, { key: 'Enter' });
      expect(finding.getAttribute('aria-pressed')).toBe('false');
      expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
      fireEvent.keyDown(step(verify), { key: 'Enter' });
      expect(onConnect).not.toHaveBeenCalled();
    });

    it('a pointer drag from the active handle still drags and connects: only a press without a drag toggles', () => {
      const { handle, onConnect, status } = mount();
      fireEvent.keyDown(handle(), { key: 'Enter' });
      dragTo(handle(), 1, { x: 552, y: 128 });
      fireEvent.click(handle(), { detail: 1 });   // the click the drag ends with
      expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
      expect(status().textContent).toBe(flowConnectedWords('opened', open.title, verify.title));
    });

    it("a mouse press and release on the active handle, then its click, cancels once", () => {
      const { handle, status } = mount();
      fireEvent.click(handle(), { detail: 1 });
      press(handle(), 1, HANDLE.x, HANDLE.y);
      release(handle(), 1, HANDLE.x + 1, HANDLE.y + 1);
      fireEvent.click(handle(), { detail: 1 });
      expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
      expect(handle().getAttribute('aria-pressed')).toBe('false');
    });

    it("a finger's tap presses once even when a click follows it, and a second tap cancels", () => {
      const { handle, status } = mount();
      const touch = { pointerType: 'touch' };
      press(handle(), 1, HANDLE.x, HANDLE.y, touch);
      release(handle(), 1, HANDLE.x + 2, HANDLE.y + 2, touch);
      fireEvent.click(handle(), { detail: 1 });   // the click a tap may be followed by: the same press
      expect(handle().getAttribute('aria-pressed')).toBe('true');
      expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
      press(handle(), 2, HANDLE.x, HANDLE.y, touch);
      release(handle(), 2, HANDLE.x + 2, HANDLE.y + 2, touch);
      fireEvent.click(handle(), { detail: 1 });
      expect(handle().getAttribute('aria-pressed')).toBe('false');
      expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    });
  });

  it('a pointer drag from a handle draws a dashed accent line to the pointer and connects on release over a step', () => {
    const { container, handle, onConnect, onSelect, onMove, status } = mount();
    const h = handle();
    dragTo(h, 1, { x: 552, y: 128 }, false);
    const line = container.querySelector('.flow-link-line')!;
    expect(line, 'the line is drawn while the pointer is down').not.toBeNull();
    expect([line.getAttribute('x1'), line.getAttribute('y1'), line.getAttribute('x2'), line.getAttribute('y2')]).toEqual(['184', '160', '552', '128']);
    expect(line.getAttribute('stroke-dasharray')).toBe('5 4');
    expect(line.getAttribute('style')).toContain('var(--accent)');
    // Fix round 2 (F6): a pointer drag says a release connects, not "Press a step".
    expect(status().textContent).toBe(flowDraggingWords('opened', open.title));
    release(h, 1, 552, 128);
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
    expect(status().textContent).toBe(flowConnectedWords('opened', open.title, verify.title));
    expect(container.querySelector('.flow-link-line')).toBeNull();
    expect(handle()).toHaveFocus();
    // The click a drag ends with starts nothing, and neither the diagram's select nor its move was touched.
    fireEvent.click(h, { detail: 1 });
    expect(status().textContent).toBe(flowConnectedWords('opened', open.title, verify.title));
    expect([onSelect, onMove].map((f) => f.mock.calls.length)).toEqual([0, 0]);
  });

  it('a drag released over the gap calls nothing, says the missed words, and leaves no mode behind', () => {
    const { container, handle, step, onConnect, onSelect, status } = mount();
    dragTo(handle(), 1, { x: 442, y: 128 });
    expect(onConnect).not.toHaveBeenCalled();
    expect(status().textContent).toBe(FLOW_CONNECT_MISSED);
    expect(container.querySelector('.flow-link-line')).toBeNull();
    expect(handle()).toHaveFocus();
    fireEvent.click(handle(), { detail: 1 });   // the drag's own click: swallowed
    expect(status().textContent).toBe(FLOW_CONNECT_MISSED);
    fireEvent.click(step(verify), { detail: 1 });
    expect(onSelect, 'not connecting, so a press selects').toHaveBeenCalledWith('verify');
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('a drag released over empty canvas far from any step is a miss too, and a miss ends an earlier click-mode', () => {
    const { handle, step, onConnect, onSelect, status } = mount();
    fireEvent.click(handle(), { detail: 1 });
    dragTo(handle(review, 'findings', 'close-wave'), 2, { x: 700, y: 600 });
    expect(status().textContent).toBe(FLOW_CONNECT_MISSED);
    fireEvent.click(step(verify), { detail: 1 });
    expect(onConnect).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('verify');
  });

  it('a drag released over its own step connects it: the loop is the validator\'s to judge', () => {
    const { handle, onConnect } = mount();
    dragTo(handle(), 1, { x: 88, y: 128 });
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'open-wave');
  });

  it("a handle's pointer down never starts the step's move: no live drag, no onMove, whatever the release", () => {
    const { handle, step, onMove, onConnect } = mount();
    press(handle(), 1, 10, 10);
    moveTo(handle(), 1, 90, 60);
    expect(step().getAttribute('transform'), 'the step stays').toBe('translate(24,96)');
    release(handle(), 1, 90, 60);
    expect(onMove).not.toHaveBeenCalled();
    expect(onConnect).not.toHaveBeenCalled();
    // And the step's own press still moves it.
    press(step(), 2, 10, 10);
    moveTo(step(), 2, 50, 10);
    release(step(), 2, 50, 10);
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("a handle's pointer down does not bubble to anything above it", () => {
    const seen = vi.fn();
    render(<div onPointerDown={seen}><FlowDiagram doc={doc} selected={null} onConnect={() => {}} onMove={() => {}} /></div>);
    press(screen.getByRole('button', { name: flowHandleName('opened', open.title, dispatch.title) }), 1, 10, 10);
    expect(seen, 'a press on a handle is the handle\'s alone').not.toHaveBeenCalled();
    press(screen.getByRole('button', { name: stepButtonName(open) }), 2, 10, 10);
    expect(seen, 'control: a step press does bubble').toHaveBeenCalledTimes(1);
  });

  it('a press on a handle that stays inside its own hit circle is a click: it starts connecting', () => {
    const { handle, status } = mount();
    press(handle(), 1, HANDLE.x, HANDLE.y);
    release(handle(), 1, HANDLE.x + 2, HANDLE.y + 2);
    fireEvent.click(handle(), { detail: 1 });
    expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
  });

  it('a finger tap on a handle starts connecting on release, and a finger tap on a step then connects on release', () => {
    const { handle, step, onConnect, onSelect, status } = mount();
    const touch = { pointerType: 'touch' };
    press(handle(), 1, HANDLE.x, HANDLE.y, touch);
    release(handle(), 1, HANDLE.x + 6, HANDLE.y + 6, touch);   // 8.5 px of wobble, inside the circle: a tap
    expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
    press(step(verify), 2, 10, 10, touch);
    release(step(verify), 2, 14, 12, touch);
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
    // The click that may follow the tap connects nothing more and selects nothing.
    fireEvent.click(step(verify), { detail: 1 });
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('Escape during a pointer drag cancels it: the release connects nothing and the click it ends with starts nothing', () => {
    const { container, handle, step, onConnect, status } = mount();
    const h = handle();
    dragTo(h, 1, { x: 552, y: 128 }, false);
    fireEvent.keyDown(step(verify), { key: 'Escape' });
    expect(container.querySelector('.flow-link-line')).toBeNull();
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    release(h, 1, 552, 128);
    fireEvent.click(h, { detail: 1 });
    expect(onConnect).not.toHaveBeenCalled();
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
  });

  it('a cancelled pointer ends the drag with no line, no edit and no mode', () => {
    const { container, handle, step, onConnect, onSelect } = mount();
    dragTo(handle(), 1, { x: 552, y: 128 }, false);
    fireEvent.pointerCancel(handle(), { pointerId: 1 });
    expect(container.querySelector('.flow-link-line')).toBeNull();
    fireEvent.click(step(verify), { detail: 1 });
    expect(onConnect).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('verify');
  });

  it('a lost pointer capture ends the drag: no line, no connection, no mode, and the next press on a step selects', () => {
    const { container, handle, step, onConnect, onSelect, status } = mount();
    const h = handle();
    dragTo(h, 1, { x: 552, y: 128 }, false);
    expect(container.querySelector('.flow-link-line')).not.toBeNull();
    fireEvent.lostPointerCapture(h, { pointerId: 1 });
    expect(container.querySelector('.flow-link-line'), 'the line is gone').toBeNull();
    expect(onConnect).not.toHaveBeenCalled();
    expect(status().textContent, 'no waiting words either').toBe('');
    expect(h.getAttribute('aria-pressed')).toBe('false');
    // Clean end state: no wire stands (a drag never made one), so a press on a step selects, and a new drag may start.
    fireEvent.click(step(verify), { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith('verify');
    expect(onConnect).not.toHaveBeenCalled();
    dragTo(h, 2, { x: 552, y: 128 });
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
  });

  it("another pointer's lost capture leaves a drag standing", () => {
    const { container, handle } = mount();
    dragTo(handle(), 1, { x: 552, y: 128 }, false);
    fireEvent.lostPointerCapture(handle(), { pointerId: 9 });
    expect(container.querySelector('.flow-link-line')).not.toBeNull();
  });

  it('releases the pointer capture on every end of a handle drag', () => {
    const { handle } = mount();
    const h = handle();
    const set = vi.fn();
    const rel = vi.fn();
    Object.assign(h, { setPointerCapture: set, releasePointerCapture: rel });
    dragTo(h, 1, { x: 552, y: 128 });
    dragTo(h, 2, { x: 442, y: 128 });
    dragTo(h, 3, { x: 552, y: 128 }, false);
    fireEvent.pointerCancel(h, { pointerId: 3 });
    expect(set).toHaveBeenCalledTimes(3);
    expect(rel.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
  });

  it('follows only the drag\'s own pointer, one pointer at a time, the primary button only', () => {
    const { container, handle, onConnect } = mount();
    press(handle(), 1, HANDLE.x, HANDLE.y, { button: 2 });
    moveTo(handle(), 1, 800, 400);
    expect(container.querySelector('.flow-link-line'), 'a right button starts nothing').toBeNull();
    press(handle(), 2, HANDLE.x, HANDLE.y);
    press(handle(review, 'clean', 'close-wave'), 3, 0, 0);
    moveTo(handle(), 9, 800, 400);
    expect(container.querySelector('.flow-link-line')!.getAttribute('x2'), "another pointer's move").toBe('184');
    release(handle(), 9, 552, 128);
    expect(onConnect).not.toHaveBeenCalled();
    moveTo(handle(), 2, 552, 128);
    release(handle(), 2, 552, 128);
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
  });

  it('the touchmove hold covers a handle as it covers a step', () => {
    const { container, handle } = mount();
    const rect = handle().querySelector('circle')!;
    const one = { touches: [{ clientX: 1, clientY: 1 }] };
    expect(fireEvent.touchMove(rect, one), 'one finger dragging from a handle: held').toBe(false);
    expect(fireEvent.touchMove(container.querySelector('svg')!, one), 'the canvas pans').toBe(true);
  });

  it('holds the touchmove with onConnect alone, with no move handler', () => {
    const { handle } = mount({ move: false });
    expect(fireEvent.touchMove(handle().querySelector('circle')!, { touches: [{ clientX: 1, clientY: 1 }] })).toBe(false);
  });

  it('a mode whose outcome the draft no longer has is no mode: the wire clears with the cancel word, a press selects, and a late connect edits nothing', () => {
    const { handle, step, onConnect, onSelect, rerender, status, container } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    const gone = { ...doc, blocks: doc.blocks.map((b) => (b.id === 'open-wave' ? { ...b, outcomes: [] } : b)) };
    rerender(<FlowDiagram doc={gone} selected={null} onSelect={onSelect} onConnect={onConnect} onMove={() => {}} />);
    // Kit wave 18, fix round 1 (F9): the connection ends as its outcome goes, and the status line says so.
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    expect(container.querySelectorAll('[aria-pressed="true"].flow-handle')).toHaveLength(0);
    fireEvent.keyDown(step(verify), { key: 'Enter' });
    expect(onConnect).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('verify');
  });

  it('after its outcome is gone, Escape on the diagram is the browser\'s: not default-prevented, and the words stay', () => {
    const { handle, step, onConnect, onSelect, rerender, status, container } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    const gone = { ...doc, blocks: doc.blocks.map((b) => (b.id === 'open-wave' ? { ...b, outcomes: [] } : b)) };
    rerender(<FlowDiagram doc={gone} selected={null} onSelect={onSelect} onConnect={onConnect} onMove={() => {}} />);
    expect(container.querySelectorAll('[aria-pressed="true"].flow-handle')).toHaveLength(0);
    expect(fireEvent.keyDown(step(verify), { key: 'Escape' }), 'not prevented').toBe(true);
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    fireEvent.click(step(verify), { detail: 1 });
    expect(onSelect).toHaveBeenCalledWith('verify');
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('a pointer drag whose outcome leaves the draft ends with the cancel word, and Escape then is the browser\'s (Kit wave 18, fix round 2: F2)', () => {
    const { handle, step, onConnect, onSelect, rerender, status, container } = mount();
    const h = handle();
    press(h, 1, HANDLE.x, HANDLE.y);
    moveTo(h, 1, 300, 300);
    expect(container.querySelector('.flow-link-line'), 'the drag is live').not.toBeNull();
    const gone = { ...doc, blocks: doc.blocks.map((b) => (b.id === 'open-wave' ? { ...b, outcomes: [] } : b)) };
    rerender(<FlowDiagram doc={gone} selected={null} onSelect={onSelect} onConnect={onConnect} onMove={() => {}} />);
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    expect(container.querySelector('.flow-link-line')).toBeNull();
    // The effect has cleared the drag before this Escape, so a call-site mutant (`wire === null` in place of `escapeEnds`) passes
    // here too. Under `act()` that mutant is not distinguishable, which is not the same as equivalent: a promise-driven update
    // (the superseded-publish re-read) flushes its effects a task later, and a key in that window runs the old closure. So the
    // real guard, `escapeEnds` (pinned in flow-canvas.test.ts), is load-bearing, not cosmetic (review 6155, F3).
    expect(fireEvent.keyDown(step(verify), { key: 'Escape' }), 'not prevented').toBe(true);
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    expect(onConnect).not.toHaveBeenCalled();
  });

  it('a pointer drag that Escape cancelled and whose outcome then leaves the draft is cleared: a new pointer drag works (review 6155, F2)', () => {
    const { container, handle, step, onConnect, onSelect, rerender, status } = mount();
    const h = handle();
    press(h, 1, HANDLE.x, HANDLE.y);
    moveTo(h, 1, 300, 300);
    // The button stays held: Escape cancels the drag (the link is off, still set), then the outcome leaves the draft.
    fireEvent.keyDown(step(verify), { key: 'Escape' });
    expect(status().textContent).toBe(FLOW_CONNECT_CANCELLED);
    const gone = { ...doc, blocks: doc.blocks.map((b) => (b.id === 'open-wave' ? { ...b, outcomes: [] } : b)) };
    rerender(<FlowDiagram doc={gone} selected={null} onSelect={onSelect} onConnect={onConnect} onMove={() => {}} />);
    expect(status().textContent, 'the cancel word is not said twice or replaced').toBe(FLOW_CONNECT_CANCELLED);
    // The handle is gone, so none of its pointer events ever fire for pointer 1. A drag from another handle must still start.
    const d = handle(dispatch, 'dispatched', 'verify');
    press(d, 2, 404, 160);
    moveTo(d, 2, 552, 128);
    expect(container.querySelector('.flow-link-line'), 'the new drag is live').not.toBeNull();
    release(d, 2, 552, 128);
    expect(onConnect).toHaveBeenCalledWith('dispatch', 'dispatched', 'verify');
  });

  it("another pointer's cancel leaves a live drag standing, on a handle and on a step (review 6155, F7)", () => {
    const { container, handle, step } = mount();
    const h = handle();
    dragTo(h, 1, { x: 552, y: 128 }, false);
    fireEvent.pointerCancel(h, { pointerId: 9 });
    expect(container.querySelector('.flow-link-line'), 'the handle drag stands').not.toBeNull();
    fireEvent.pointerCancel(h, { pointerId: 1 });
    expect(container.querySelector('.flow-link-line')).toBeNull();
    press(step(verify), 1, 10, 10);
    moveTo(step(verify), 1, 30, 50);
    const moved = step(verify).getAttribute('transform');
    fireEvent.pointerCancel(step(verify), { pointerId: 9 });
    expect(step(verify).getAttribute('transform'), 'the step drag stands').toBe(moved);
    fireEvent.pointerCancel(step(verify), { pointerId: 1 });
    expect(step(verify).getAttribute('transform')).not.toBe(moved);
  });

  it('while a pointer drag is live the status line says a release connects; while a handle waits it says to press a step (Kit wave 18, fix round 2: F6)', () => {
    const { handle, status } = mount();
    const h = handle();
    press(h, 1, HANDLE.x, HANDLE.y);
    moveTo(h, 1, 300, 300);
    expect(status().textContent).toBe(flowDraggingWords('opened', open.title));
    release(h, 1, HANDLE.x, HANDLE.y);
    fireEvent.click(h, { detail: 1 });
    expect(status().textContent, 'a mouse press and its click: waiting').toBe(flowConnectingWords('opened', open.title));
  });

  describe('the drop is the pointer\'s own position, and a short slide is no drag (Kit wave 18, fix round 1: F1, F8)', () => {
    /** The svg's box at a non-zero origin: client (ox + x, oy + y) is the diagram's (x, y). */
    const OX = 40, OY = 70;
    const box = (container: HTMLElement): void => {
      const svgEl = container.querySelector('svg')!;
      svgEl.getBoundingClientRect = () => ({ left: OX, top: OY, right: OX + 900, bottom: OY + 500, width: 900, height: 500, x: OX, y: OY, toJSON: () => ({}) });
    };

    it('connects to the step under the pointer\'s own position, not the handle plus the displacement, and draws the line to it', () => {
      const { container, handle, onConnect } = mount();
      box(container);
      const h = handle();
      // Pressed 12 px right of the handle's centre (on the edge of its circle), then moved to the diagram point (470, 128), 6 px
      // inside the verify step's left edge (464). The old model drew to the handle's centre plus the displacement, (184 + 470 -
      // 196, 160 + 128 - 160) = (458, 128): in the gap, so it would have missed.
      press(h, 1, OX + HANDLE.x + 12, OY + HANDLE.y);
      moveTo(h, 1, OX + 470, OY + 128);
      const line = container.querySelector('.flow-link-line')!;
      expect([line.getAttribute('x1'), line.getAttribute('y1'), line.getAttribute('x2'), line.getAttribute('y2')]).toEqual(['184', '160', '470', '128']);
      release(h, 1, OX + 470, OY + 128);
      expect(onConnect).toHaveBeenCalledTimes(1);
      expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
    });

    it('a pointer over the gap is a miss even when the handle plus the displacement would be over a step', () => {
      const { container, handle, onConnect, status } = mount();
      box(container);
      const h = handle();
      // Pressed 12 px left of the centre, released at the diagram point (453, 128), in the gap between dispatch (to 420) and
      // verify (from 464). The old model's point was (184 + 453 - 172, 128 - 160 + 160) = (465, 128): inside verify.
      press(h, 1, OX + HANDLE.x - 12, OY + HANDLE.y);
      moveTo(h, 1, OX + 453, OY + 128);
      release(h, 1, OX + 453, OY + 128);
      expect(onConnect).not.toHaveBeenCalled();
      expect(status().textContent).toBe(FLOW_CONNECT_MISSED);
    });

    it('a mouse press that slides 8 px sideways (past the 4 px slop, inside the 12 px circle) writes no edge; its click then starts waiting', () => {
      const { handle, onConnect, status } = mount();
      const h = handle();
      press(h, 1, HANDLE.x, HANDLE.y);
      moveTo(h, 1, HANDLE.x - 8, HANDLE.y);
      release(h, 1, HANDLE.x - 8, HANDLE.y);
      expect(onConnect, 'no loop from a short slide').not.toHaveBeenCalled();
      fireEvent.click(h, { detail: 1 });
      expect(onConnect).not.toHaveBeenCalled();
      expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
      expect(handle().getAttribute('aria-pressed')).toBe('true');
    });

    it('a slide straight up into its own step, still inside the circle, writes no edge either', () => {
      const { handle, onConnect } = mount();
      const h = handle();
      press(h, 1, HANDLE.x, HANDLE.y);
      release(h, 1, HANDLE.x, HANDLE.y - 12);   // exactly on the circle's edge, over the step's own body
      expect(onConnect).not.toHaveBeenCalled();
    });

    // Kit wave 18, fix round 2 (F1): a release is also a press within the pointer's slop of where it went down. A press may land
    // anywhere in the 12 px circle, and its upper half is over the step's own body.
    it('a mouse press 10 px above the centre that slides 3 px further up into the step body writes no edge; its click then starts waiting', () => {
      const { container, handle, onConnect, status } = mount();
      // The svg's box is off the origin, so the press point must be converted to diagram pixels when it is stored: stored as
      // the client point, it would sit (OX, OY) from the release and the slop would never apply (review 6155, F1).
      box(container);
      const h = handle();
      press(h, 1, OX + HANDLE.x, OY + HANDLE.y - 10);
      moveTo(h, 1, OX + HANDLE.x, OY + HANDLE.y - 13);
      release(h, 1, OX + HANDLE.x, OY + HANDLE.y - 13);
      expect(onConnect, 'no loop from a slide inside the slop').not.toHaveBeenCalled();
      fireEvent.click(h, { detail: 1 });
      expect(onConnect).not.toHaveBeenCalled();
      expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
      expect(handle().getAttribute('aria-pressed')).toBe('true');
    });

    it('a finger press 10 px above the centre that wobbles 5 px further up writes no edge, waits on release, and its click does not toggle it back', () => {
      const { container, handle, onConnect } = mount();
      box(container);   // off the origin: the press point is converted when stored (review 6155, F1)
      const touch = { pointerType: 'touch' };
      const h = handle();
      press(h, 1, OX + HANDLE.x, OY + HANDLE.y - 10, touch);
      moveTo(h, 1, OX + HANDLE.x, OY + HANDLE.y - 15);
      release(h, 1, OX + HANDLE.x, OY + HANDLE.y - 15, touch);
      expect(onConnect, 'no loop from a wobble inside the slop').not.toHaveBeenCalled();
      expect(handle().getAttribute('aria-pressed'), 'the touch press toggles on release').toBe('true');
      fireEvent.click(handle(), { detail: 1 });
      expect(handle().getAttribute('aria-pressed'), 'the click within the tap window is the same press').toBe('true');
      expect(onConnect).not.toHaveBeenCalled();
    });

    it('holds: a mouse press at the centre that slides 11 px sideways writes no edge, and its click starts waiting', () => {
      const { handle, onConnect, status } = mount();
      const h = handle();
      press(h, 1, HANDLE.x, HANDLE.y);
      moveTo(h, 1, HANDLE.x + 11, HANDLE.y);
      release(h, 1, HANDLE.x + 11, HANDLE.y);
      expect(onConnect).not.toHaveBeenCalled();
      fireEvent.click(h, { detail: 1 });
      expect(onConnect).not.toHaveBeenCalled();
      expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
    });

    it('a deliberate release inside the body of its own step still connects it (a loop)', () => {
      const { handle, onConnect } = mount();
      dragTo(handle(), 1, { x: 88, y: 128 });
      expect(onConnect).toHaveBeenCalledTimes(1);
      expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'open-wave');
    });
  });

  it("a finger's tap on one handle, then at once a mouse press on another, leaves the other waiting (the tap window ends at a new press)", () => {
    const { handle } = mount();
    const touch = { pointerType: 'touch' };
    press(handle(), 1, HANDLE.x, HANDLE.y, touch);
    release(handle(), 1, HANDLE.x, HANDLE.y, touch);
    expect(handle().getAttribute('aria-pressed'), 'the tap pressed A').toBe('true');
    // B: the review step's handle `clean`; the mouse press, release and click of a person who has moved on to another handle.
    const b = handle(review, 'clean', 'close-wave');
    const hb = outcomeHandles(review).find((h) => h.outcome === 'clean')!;
    const bx = review.at.x + hb.x, by = review.at.y + hb.y;
    press(b, 2, bx, by);
    release(b, 2, bx, by);
    fireEvent.click(b, { detail: 1 });
    expect(b.getAttribute('aria-pressed'), 'B waits: its click was not taken for a tap\'s').toBe('true');
    expect(handle().getAttribute('aria-pressed')).toBe('false');
  });

  it('Tab away while connecting changes nothing: the mode and its words stay, and a press on the step then connects', () => {
    const { handle, step, status, onConnect } = mount();
    fireEvent.keyDown(handle(), { key: 'Enter' });
    fireEvent.keyDown(handle(), { key: 'Tab' });
    step(dispatch).focus();
    fireEvent.focus(step(dispatch));
    fireEvent.blur(handle());
    expect(status().textContent).toBe(flowConnectingWords('opened', open.title));
    expect(handle().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(step(verify), { detail: 1 });
    expect(onConnect).toHaveBeenCalledWith('open-wave', 'opened', 'verify');
  });

  it('moves a handle with its step while the step is dragged', () => {
    const { step, handle } = mount();
    press(step(), 1, 10, 10);
    moveTo(step(), 1, 50, 30);
    expect(handle().getAttribute('transform')).toBe('translate(64,116)');
  });
});
