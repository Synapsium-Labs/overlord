// The flow's diagram (flows design 2026-11-19 §9; mockup `docs/design/2026-11-19-flows-design/`). Ring L4: a
// component. Wave 1 draws it read-only: blocks at their stored places, every outcome an arrow drawn from the blocks' own
// geometry, a fix round (an arrow back to an earlier part of the wave) dashed in the attention hue. Wave 5a adds moving: with
// `onMove`, a step is dragged by the pointer or moved by the arrow keys, and a press selects it. Wave 5b (Kit wave 18) adds
// live positions: with `here`, a step carries a dot for the programmes standing on it. It adds connecting too: with
// `onConnect`, each outcome has a handle under its step, dragged to a step or pressed and then pointed at one; the diagram
// keeps no selection of its own (the editor's `selected` is the one owner) and decides no edit (the hit test and the handles'
// places are `flowCanvas.ts`'s).
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { flowPhases, type FlowBlock, type FlowDoc } from '../../../shared/flows';
import { KIND_WORD, gridStep, targetOf } from './flowEdits';
import { HANDLE_HIT_R, STEP_H as H, STEP_W as W, escapeEnds, linkRelease, outcomeHandles, pressMeans, toDiagram, wireLive, type LiveHere } from './flowCanvas';
import { FLOW_CONNECT_CANCELLED, FLOW_CONNECT_MISSED, flowConnectedWords, flowConnectingWords, flowDraggingWords, flowHandleName, flowHereWords, stepButtonName } from './flowWords';

/** How far apart the two arrows of a pair (a → b and b → a) run, and how far each label sits off its own arrow. */
const LANE = 10;
const LABEL_OFF = 14;
const PAD = 24;
/** The dash of a fix round's arrow, and of the line a connection draws to the pointer. */
const FIX_DASH = '5 4';

type Side = 'l' | 'r' | 't' | 'b';
const DIR: Record<Side, [number, number]> = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };

function port(b: FlowBlock, side: Side): [number, number] {
  const { x, y } = b.at;
  return side === 'l' ? [x, y + H / 2] : side === 'r' ? [x + W, y + H / 2] : side === 't' ? [x + W / 2, y] : [x + W / 2, y + H];
}

/** Which sides an arrow leaves and enters by: across when the blocks sit side by side, down or up otherwise. */
function sides(a: FlowBlock, b: FlowBlock): [Side, Side] {
  const dx = b.at.x - a.at.x;
  const dy = b.at.y - a.at.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? ['r', 'l'] : ['l', 'r'];
  return dy >= 0 ? ['b', 't'] : ['t', 'b'];
}

/** A press that travels less than this straight-line distance (pixels) is a click, not a drag: 4 for a mouse or a pen, 10 for
 *  a finger, whose tap wobbles. */
const DRAG_SLOP = 4;
const TOUCH_SLOP = 10;
/** How long after a finger's tap on a handle its own click, if the browser sends one, is still that tap. */
const TAP_CLICK_MS = 700;
const KEY_STEP: Readonly<Record<string, [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Drag { id: string; pointer: number; touch: boolean; x0: number; y0: number; dx: number; dy: number }
/** An outcome waiting to be pointed at a step. */
interface Wire { block: string; outcome: string }
/** A pointer drag from a handle, in the diagram's own pixels: the handle's centre (`sx`, `sy`), the point the pointer went down
 *  at (`ox`, `oy`, set once), and the pointer's own point now (`px`, `py`). `off`: Escape cancelled it; its release does
 *  nothing. */
interface LinkDrag extends Wire { pointer: number; touch: boolean; sx: number; sy: number; ox: number; oy: number; px: number; py: number; off: boolean }

/** The flow's diagram. With `onMove` (wave 5a) each step is a button: dragged by the pointer, or moved by the arrow keys a
 *  grid step at a time (five with Shift); a click, Enter or Space selects it. With any of `onSelect`, `onMove` and `onConnect`
 *  a step is a button, and only `onMove` adds the arrow keys. With `onConnect` each outcome has a handle. Without any it takes
 *  no input. */
export function FlowDiagram(p: {
  readonly doc: FlowDoc; readonly selected: string | null;
  readonly onMove?: (id: string, at: { x: number; y: number }) => void; readonly onSelect?: (id: string) => void;
  /** Kit wave 18: the outcome `outcome` of step `from` now leads to step `to`; the caller makes the edit and selects `from`. */
  readonly onConnect?: (from: string, outcome: string, to: string) => void;
  /** Kit wave 18: the programmes standing on each step, by the step's id (`livePositionsOf`); none draws no dot. */
  readonly here?: ReadonlyMap<string, LiveHere>;
}): ReactNode {
  const [drag, setDrag] = useState<Drag | null>(null);
  // The connection's own state, never the selection: a pointer drag from a handle, or a handle pressed and waiting for a step
  // (`wire`), and the status line's words once it is over.
  const [link, setLink] = useState<LinkDrag | null>(null);
  const [wire, setWire] = useState<Wire | null>(null);
  const [note, setNote] = useState('');
  // The click a drag ends with is not a selection (nor a connection's start or end).
  const dragged = useRef(false);
  const linkDragged = useRef(false);
  // When a finger's tap on a handle last pressed it on release; the click that follows within TAP_CLICK_MS is the same press.
  const tapAt = useRef<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const handleEls = useRef(new Map<string, SVGGElement>());
  const movable = p.onMove !== undefined;
  const connectable = p.onConnect !== undefined;
  const interactive = movable || connectable || p.onSelect !== undefined;
  // Chrome ignores `touch-action` on an svg's inner elements (measured 2026-12-01: a touch drag on a step panned and sent
  // pointercancel), so the diagram holds the pan itself (D-9216): a touchmove with one finger down, of a touch that started
  // on a step or a handle, is cancelled, which keeps the page and the diagram's box still while the step or the line drags.
  // Never the touchstart:
  // a pinch's first finger lands alone, and a cancelled touchstart stopped the pinch from zooming (measured in Chrome's
  // mobile emulation, fix round 1: scale 1 held at touchstart, 2.89 held at touchmove). A move with two fingers down is never
  // held, so a pinch zooms, and a touch on the empty canvas is left alone and pans. Non-passive, so a native listener.
  const holds = movable || connectable;
  useEffect(() => {
    const el = svg.current;
    if (!holds || el === null) return;
    const hold = (ev: TouchEvent): void => {
      if (ev.touches.length === 1 && ev.target instanceof Element && ev.target.closest('.flow-movable, .flow-handle') !== null) ev.preventDefault();
    };
    el.addEventListener('touchmove', hold, { passive: false });
    return () => el.removeEventListener('touchmove', hold);
  }, [holds]);
  const live = (b: FlowBlock): FlowBlock => (drag !== null && drag.id === b.id ? { ...b, at: { x: b.at.x + drag.dx, y: b.at.y + drag.dy } } : b);
  const doc: FlowDoc = drag === null ? p.doc : { ...p.doc, blocks: p.doc.blocks.map(live) };
  const byId = new Map(doc.blocks.map((b) => [b.id, b]));
  const phase = flowPhases(doc);
  const width = Math.max(320, ...doc.blocks.map((b) => b.at.x + W)) + PAD;
  const height = Math.max(160, ...doc.blocks.map((b) => b.at.y + H)) + PAD * 2;
  const move = p.onMove;
  // A wire whose outcome the draft no longer has (it was removed while the handle waited) is no wire: a press selects again,
  // and the effect below clears it and says so.
  const pending = wire !== null && wireLive(p.doc, wire) ? wire : null;
  const dragging = link !== null && !link.off && wireLive(p.doc, link) ? link : null;
  const current = dragging ?? pending;
  // A wire, or a pointer drag, whose outcome the draft no longer has ends here. A drag that Escape had already cancelled is
  // cleared too (its handle is gone, so no pointer event would ever clear it), but its cancel word was said by Escape.
  useEffect(() => {
    const deadWire = wire !== null && !wireLive(p.doc, wire);
    const deadLink = link !== null && !wireLive(p.doc, link);
    if (deadWire) setWire(null);
    if (deadLink) setLink(null);
    if (deadWire || (deadLink && !link.off)) setNote(FLOW_CONNECT_CANCELLED);
  }, [p.doc, wire, link]);
  const titleOf = (id: string): string => p.doc.blocks.find((b) => b.id === id)?.title ?? id;
  const focusHandle = (w: Wire): void => handleEls.current.get(`${w.block}/${w.outcome}`)?.focus();
  /** The pointer's own point in the diagram's pixels. The svg's box is read each time, so a scroll during a drag moves nothing. */
  const pointAt = (ev: { clientX: number; clientY: number }): { x: number; y: number } =>
    toDiagram(svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 }, { x: ev.clientX, y: ev.clientY });
  /** Points `w`'s outcome at `to`: the caller's edit, then the words, then focus back on the handle. */
  const connect = (w: Wire, to: string): void => {
    setWire(null);
    setLink(null);
    if (!wireLive(p.doc, w) || !p.doc.blocks.some((b) => b.id === to)) { setNote(FLOW_CONNECT_CANCELLED); return; }
    p.onConnect?.(w.block, w.outcome, to);
    setNote(flowConnectedWords(w.outcome, titleOf(w.block), titleOf(to)));
    focusHandle(w);
  };
  const start = (w: Wire): void => { setWire(w); setNote(''); };
  /** A press of a handle (Enter, Space, a click, a finger's tap): on the handle that is waiting it cancels, as Escape does (a
   *  toggle that reports `aria-pressed` turns off when pressed again); on any other it starts, or switches to, that outcome. */
  const toggle = (w: Wire): void => {
    if (pending !== null && pending.block === w.block && pending.outcome === w.outcome) {
      setWire(null);
      setNote(FLOW_CONNECT_CANCELLED);
      focusHandle(w);
      return;
    }
    start(w);
  };
  /** A step pressed: while a handle waits, that is its target; otherwise the step is selected. True when it connected. */
  const press = (id: string): boolean => {
    const means = pressMeans(pending, id);
    if (means.kind === 'connect') { connect(means.wire, means.to); return true; }
    p.onSelect?.(means.id);
    return false;
  };
  // A step's input: a button named for the step's own text and its keys, pressed when it is the selected step. With `onMove` it
  // is dragged and moved by the arrow keys too: the drag is shown live from `drag` and handed to `onMove` once, on release, from
  // the step's stored place; the edit (`moveBlock`) snaps it.
  const stepProps = (b: FlowBlock) => ({
    role: 'button', tabIndex: 0, 'aria-label': stepButtonName(b, p.here?.get(b.id), movable), 'aria-pressed': b.id === p.selected,
    className: movable ? 'flow-movable' : 'flow-pick',
    // The click a pointer drag ends with selects nothing and spends the flag. A click no pointer made (`detail` 0: assistive
    // tech activating the button) always selects, even right after a drag.
    onClick: (ev: MouseEvent<SVGGElement>) => {
      const endsDrag = dragged.current && ev.detail > 0;
      dragged.current = false;
      if (!endsDrag) press(b.id);
    },
    onKeyDown: (ev: KeyboardEvent<SVGGElement>) => {
      // A key with Alt, Ctrl or Meta held is the browser's (Alt+Left goes back), never a move.
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); press(b.id); return; }
      const k = KEY_STEP[ev.key];
      if (k === undefined || move === undefined) return;
      ev.preventDefault();
      const cells = ev.shiftKey ? 5 : 1;
      move(b.id, { x: gridStep(b.at.x, k[0], cells), y: gridStep(b.at.y, k[1], cells) });
    },
  });
  const moveProps = (b: FlowBlock, onMove: (id: string, at: { x: number; y: number }) => void) => ({
    onPointerDown: (ev: PointerEvent<SVGGElement>) => {
      // The primary button only, and one pointer at a time: a second finger or pointer never takes over a drag in progress.
      if (ev.button !== 0 || drag !== null || link !== null) return;
      ev.currentTarget.setPointerCapture?.(ev.pointerId);
      setDrag({ id: b.id, pointer: ev.pointerId, touch: ev.pointerType === 'touch', x0: ev.clientX, y0: ev.clientY, dx: 0, dy: 0 });
    },
    onPointerMove: (ev: PointerEvent<SVGGElement>) => {
      if (drag === null || drag.pointer !== ev.pointerId) return;
      setDrag({ ...drag, dx: ev.clientX - drag.x0, dy: ev.clientY - drag.y0 });
    },
    onPointerUp: (ev: PointerEvent<SVGGElement>) => {
      if (drag === null || drag.pointer !== ev.pointerId) return;
      const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
      setDrag(null);
      const base = p.doc.blocks.find((x) => x.id === drag.id);
      dragged.current = Math.hypot(dx, dy) >= (drag.touch ? TOUCH_SLOP : DRAG_SLOP);
      if (dragged.current && base !== undefined) onMove(drag.id, { x: base.at.x + dx, y: base.at.y + dy });
      // A touch tap selects here, on release: a tap that wobbled had its touchmove held (above) and may fire no click. When a
      // click does follow, it selects the same step again, which changes nothing; one that connected is spent by the flag, so
      // the click does not select the target.
      else if (!dragged.current && drag.touch) dragged.current = press(drag.id);
    },
    onPointerCancel: (ev: PointerEvent<SVGGElement>) => { if (drag !== null && drag.pointer === ev.pointerId) setDrag(null); },
  });
  // An outcome's handle: its own button beside its step (never inside it), a drag to a step or a press and then a step.
  const handleProps = (b: FlowBlock, outcome: string, x: number, y: number) => {
    const w: Wire = { block: b.id, outcome };
    const end = (ev: PointerEvent<SVGGElement>): void => ev.currentTarget.releasePointerCapture?.(ev.pointerId);
    return {
      role: 'button', tabIndex: 0, className: 'flow-handle', 'aria-pressed': current !== null && current.block === b.id && current.outcome === outcome,
      'aria-label': flowHandleName(outcome, b.title, ((t) => (t === undefined ? null : titleOf(t)))(targetOf(p.doc, b.id, outcome))),
      ref: (el: SVGGElement | null) => { if (el === null) handleEls.current.delete(`${b.id}/${outcome}`); else handleEls.current.set(`${b.id}/${outcome}`, el); },
      onKeyDown: (ev: KeyboardEvent<SVGGElement>) => {
        if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(w); }
      },
      // The click a drag ends with starts nothing; a click no pointer made (detail 0) always presses. The click that follows
      // a finger's tap, already pressed on release, is the same press: it must not toggle it back.
      onClick: (ev: MouseEvent<SVGGElement>) => {
        const endsDrag = linkDragged.current && ev.detail > 0;
        linkDragged.current = false;
        const tapped = tapAt.current !== null && ev.detail > 0 && Date.now() - tapAt.current < TAP_CLICK_MS;
        tapAt.current = null;
        if (!endsDrag && !tapped) toggle(w);
      },
      onPointerDown: (ev: PointerEvent<SVGGElement>) => {
        // A press on a handle belongs to the handle alone: nothing above it sees it.
        ev.stopPropagation();
        tapAt.current = null;
        if (ev.button !== 0 || drag !== null || link !== null) return;
        ev.currentTarget.setPointerCapture?.(ev.pointerId);
        const at = pointAt(ev);
        setLink({ ...w, pointer: ev.pointerId, touch: ev.pointerType === 'touch', sx: b.at.x + x, sy: b.at.y + y, ox: at.x, oy: at.y, px: at.x, py: at.y, off: false });
      },
      onPointerMove: (ev: PointerEvent<SVGGElement>) => {
        if (link === null || link.pointer !== ev.pointerId || link.off) return;
        const at = pointAt(ev);
        setLink({ ...link, px: at.x, py: at.y });
      },
      onPointerUp: (ev: PointerEvent<SVGGElement>) => {
        if (link === null || link.pointer !== ev.pointerId) return;
        const was = link;
        setLink(null);
        end(ev);
        // The click a mouse drag, or an Escaped one, ends with is not a press of the handle.
        if (was.off) { linkDragged.current = true; return; }
        const r = linkRelease(p.doc, { x: was.sx, y: was.sy }, { x: was.ox, y: was.oy }, pointAt(ev), was.touch ? TOUCH_SLOP : DRAG_SLOP);
        linkDragged.current = r.kind !== 'press';
        if (r.kind === 'press') {
          // A release inside the handle's own circle, or within the pointer's slop of its press, is no drag. A tap that
          // wobbled had its touchmove held and may fire no click: it presses here, and the click that may follow is spent
          // (`tapAt`), so one tap is one press. A mouse leaves it to the click that follows.
          if (was.touch) { tapAt.current = Date.now(); toggle(was); }
          return;
        }
        if (r.kind === 'missed') { setWire(null); setNote(FLOW_CONNECT_MISSED); focusHandle(was); return; }
        connect(was, r.to);
      },
      onPointerCancel: (ev: PointerEvent<SVGGElement>) => { if (link !== null && link.pointer === ev.pointerId) { setLink(null); end(ev); } },
      onLostPointerCapture: (ev: PointerEvent<SVGGElement>) => { if (link !== null && link.pointer === ev.pointerId) setLink(null); },
    };
  };
  // Escape, pressed anywhere in the diagram, ends a connection: a handle waiting, or a pointer drag from one. With none, it
  // is the browser's and changes nothing.
  const escape = (ev: KeyboardEvent<SVGSVGElement>): void => {
    if (ev.key !== 'Escape' || !escapeEnds(p.doc, wire, link)) return;
    ev.preventDefault();
    setWire(null);
    if (link !== null) setLink({ ...link, off: true });
    setNote(FLOW_CONNECT_CANCELLED);
  };
  const status = dragging !== null ? flowDraggingWords(dragging.outcome, titleOf(dragging.block))
    : current === null ? note : flowConnectingWords(current.outcome, titleOf(current.block));
  return (
    <>
    <div className="overflow-auto rounded-md border border-edge-subtle bg-page">
      {/* Read-only it is one picture; with input its steps are buttons, and an `img` would hide them from assistive tech. */}
      <svg ref={svg} width={width} height={height} role={interactive ? 'group' : 'img'} aria-label="The flow's diagram" className="block font-mono"
           {...(connectable ? { onKeyDown: escape } : {})}>
        <defs>
          <marker id="flow-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0L10,5L0,10z" style={{ fill: 'var(--edge-strong)' }} />
          </marker>
          <marker id="flow-ah-back" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0L10,5L0,10z" style={{ fill: 'var(--status-attention)' }} />
          </marker>
        </defs>
        {doc.edges.map((e) => {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (a === undefined || b === undefined) return null;
          const back = (phase.get(e.to) ?? 0) < (phase.get(e.from) ?? 0) && b.kind !== 'protocol';
          // A fix round between blocks in one row loops under them, never across the blocks between.
          const under = a === b || (back && Math.abs(a.at.y - b.at.y) < H);
          const [sa, sb] = under ? (['b', 'b'] as [Side, Side]) : sides(a, b);
          // A pair of opposite arrows would draw one line twice: each runs in its own lane, to the left of its direction.
          const paired = a !== b && doc.edges.some((x) => x.from === e.to && x.to === e.from);
          const perp: [number, number] = [DIR[sa][1], -DIR[sa][0]];
          const lane = (q: [number, number], d: number): [number, number] => (paired ? [q[0] + perp[0] * d, q[1] + perp[1] * d] : q);
          const A = lane(port(a, sa), LANE);
          const B = lane(port(b, sb), LANE);
          const k = back || a === b ? 60 : Math.max(30, Math.hypot(B[0] - A[0], B[1] - A[1]) / 2.5);
          const c1: [number, number] = [A[0] + DIR[sa][0] * k, A[1] + DIR[sa][1] * k];
          const c2: [number, number] = [B[0] + DIR[sb][0] * k, B[1] + DIR[sb][1] * k];
          const curve: [number, number] = [(A[0] + B[0] + c1[0] + c2[0]) / 4, (A[1] + B[1] + c1[1] + c2[1]) / 4];
          const mid: [number, number] = paired ? lane(curve, LABEL_OFF) : [curve[0], curve[1] - 4];
          // Hidden from assistive tech: an outcome word alone, read between the step buttons of the group, says nothing; the
          // outline names every outcome with where it leads.
          return (
            <g key={`${e.from}/${e.outcome}`} aria-hidden="true">
              <path d={`M${A} C${c1} ${c2} ${B}`} fill="none" strokeWidth={1.5} markerEnd={back ? 'url(#flow-ah-back)' : 'url(#flow-ah)'}
                    strokeDasharray={back ? FIX_DASH : undefined}
                    style={{ stroke: back ? 'var(--status-attention)' : 'var(--edge-strong)' }} />
              <text x={mid[0]} y={mid[1]} textAnchor="middle" dominantBaseline={paired ? 'middle' : undefined} fontSize={11}
                    style={{ fill: back ? 'var(--status-attention-text)' : 'var(--ink-tertiary)' }}>{e.outcome}</text>
            </g>
          );
        })}
        {doc.blocks.map((b) => {
          const on = b.id === p.selected;
          const locked = b.kind === 'protocol';
          const at = p.here?.get(b.id);
          const standing = at !== undefined && at.titles.length > 0 ? at : undefined;
          return (
            // The step, then its outcome handles, in document order: Tab reaches a step and then its handles.
            <Fragment key={b.id}>
            <g transform={`translate(${b.at.x},${b.at.y})`} {...(interactive ? stepProps(b) : {})} {...(move === undefined ? {} : moveProps(b, move))}>
              {standing !== undefined && <title>{flowHereWords(standing)}</title>}
              <rect width={W} height={H} rx={10} strokeWidth={on ? 2 : 1} strokeDasharray={locked ? '4 3' : undefined}
                    style={{ fill: locked ? 'var(--bg-raised)' : 'var(--bg-surface)', stroke: on ? 'var(--accent)' : 'var(--edge-strong)' }} />
              {/* Keyboard focus has its own cue, a ring inside the edge that a selected step never draws, so the step the arrow
                  keys will move stays visible beside the selected one, and on it (flows.css paints it on :focus-visible). */}
              {interactive && <rect className="flow-focus" x={4} y={4} width={W - 8} height={H - 8} rx={7} />}
              {/* The kind's own colour (Kit wave 18): decorative, the kind word beside it names the kind. */}
              <rect x={12} y={12} width={8} height={8} rx={2} aria-hidden="true" style={{ fill: `var(--kind-${b.kind})` }} />
              <text x={24} y={20} fontSize={10} style={{ fill: 'var(--ink-tertiary)', letterSpacing: '0.08em' }}>
                {`${KIND_WORD[b.kind].toUpperCase()}${locked ? ' · LOCKED' : ''}`}
              </text>
              {/* Kit wave 18: where programmes stand. A breathing dot in the busy hue, or a still one in the done hue on the
                  programme's end step, with the count to its left when more than one stand here; the step's name says who. */}
              {standing !== undefined && (
                <g aria-hidden="true">
                  {standing.titles.length > 1 && (
                    <text x={W - 22} y={18} fontSize={10} textAnchor="end" style={{ fill: 'var(--ink-tertiary)' }}>{standing.titles.length}</text>
                  )}
                  <circle className={standing.ended ? 'flow-live flow-live--ended' : 'flow-live'} cx={W - 14} cy={14} r={4}
                          style={{ fill: standing.ended ? 'var(--status-done)' : 'var(--status-busy)' }} />
                </g>
              )}
              <text x={12} y={40} fontSize={13} className="font-ui"
                    style={{ fill: locked ? 'var(--ink-secondary)' : 'var(--ink-primary)' }}>{b.title.length > 22 ? `${b.title.slice(0, 21)}…` : b.title}</text>
              <text x={12} y={56} fontSize={10} style={{ fill: 'var(--ink-tertiary)' }}>{b.role}</text>
            </g>
            {connectable && outcomeHandles(b).map((h) => {
              const lit = current !== null && current.block === b.id && current.outcome === h.outcome;
              return (
                // Never a child of the step's button (a button inside a button is an accessibility error, and a press on a
                // child would also start the step's move). A transparent 12 px circle makes the 24 px target.
                <g key={`${b.id}/${h.outcome}`} transform={`translate(${b.at.x},${b.at.y})`} {...handleProps(b, h.outcome, h.x, h.y)}>
                  <circle className="flow-handle-hit" cx={h.x} cy={h.y} r={HANDLE_HIT_R} style={{ fill: 'transparent' }} />
                  <circle cx={h.x} cy={h.y} r={5} style={{ fill: lit ? 'var(--accent)' : 'var(--edge-strong)', pointerEvents: 'none' }} />
                </g>
              );
            })}
            </Fragment>
          );
        })}
        {dragging !== null && (
          <line className="flow-link-line" x1={dragging.sx} y1={dragging.sy} x2={dragging.px} y2={dragging.py}
                strokeWidth={1.5} strokeDasharray={FIX_DASH} aria-hidden="true" style={{ stroke: 'var(--accent)', pointerEvents: 'none' }} />
        )}
      </svg>
    </div>
    {/* The connection's own words, under the picture: what it waits for, and what it did. Always there once a diagram can
        connect, so assistive tech announces the change. */}
    {connectable && <p role="status" className="m-0 mt-2 min-h-5 text-sm text-ink-secondary">{status}</p>}
    </>
  );
}
