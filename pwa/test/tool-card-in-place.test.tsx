// The in-place tool card (desktop polish wave 268, review 4857 F5 and F6). Drawn in place (`ToolCard`'s `inPlace`), a call
// draws no row of its own, so it must run no row clock either: a running one ticks once, the body's own clock (whose
// "running…" line shows no time, so that tick only re-renders the body), and a finished one ticks never. The count is a
// difference between two renders under fake timers, so a timer some other part of the card owns (motion) is in both
// counts and cancels out. The stories case reads the stories file as text: the two in-place cards have a story each, the
// file's way of showing a state.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ToolCard, type ToolResultEvent, type ToolUseEvent } from '@overlord/ui';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const TS = '2026-10-02T14:00:00.000Z';
const TS_LATER = '2026-10-02T14:00:04.200Z';

const use: ToolUseEvent = { kind: 'tool_use', uuid: 'u1', toolId: 'tu1', ts: TS, name: 'Bash', input: 'pwd' };
const done: ToolResultEvent = { kind: 'tool_result', toolId: 'tu1', ts: TS_LATER, text: '/work', isError: false };

/** The pending timers one render of the card leaves, the card unmounted again after. */
function timersOf(result: ToolResultEvent | undefined, inPlace: boolean): number {
  const view = render(<ToolCard use={use} result={result} inPlace={inPlace} />);
  const count = vi.getTimerCount();
  view.unmount();
  return count;
}

describe('the in-place tool card', () => {
  it('a running call drawn in place runs one clock (review 4857 F6)', () => {
    vi.useFakeTimers();
    const running = timersOf(undefined, true);
    const finished = timersOf(done, true);
    expect(running - finished).toBe(1);
  });

  it('a call drawn in place stops its clock when its result arrives', () => {
    vi.useFakeTimers();
    const finished = timersOf(done, true);
    const view = render(<ToolCard use={use} inPlace />);
    expect(vi.getTimerCount()).toBe(finished + 1);
    view.rerender(<ToolCard use={use} result={done} inPlace />);
    expect(vi.getTimerCount()).toBe(finished);
  });

  it('the ordinary card keeps its row clock', () => {
    vi.useFakeTimers();
    const running = timersOf(undefined, false);
    const finished = timersOf(done, false);
    expect(running - finished).toBe(1);
    const view = render(<ToolCard use={use} />);
    expect(view.container.querySelector('.tool-row .tool-dur')?.textContent ?? '').not.toBe('');
  });

  it('the stories draw both in-place cards (review 4857 F5)', () => {
    const text = readFileSync(path.join(import.meta.dirname, '../../ui/src/components/tool-card.stories.tsx'), 'utf8');
    const block = (name: string): string => {
      const start = text.indexOf(`export const ${name}: Story`);
      expect(start, `${name} has a story`).toBeGreaterThanOrEqual(0);
      const next = text.indexOf('\nexport const ', start + 1);
      return text.slice(start, next === -1 ? undefined : next);
    };
    expect(block('InPlace')).toContain('inPlace: true');
    const ask = block('AskNoAnswerInPlace');
    expect(ask).toContain('inPlace: true');
    expect(ask).toContain("name: 'AskUserQuestion'");
    expect(ask).toContain('result: result(');
  });
});
