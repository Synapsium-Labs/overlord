// An in-memory fake box behind `BoxSettingsNodes` (settings plan 2026-12-13, wave S6): it keeps a `ccrc.env`-like map and a sized
// layer, answers `show` with the version-2 box settings document the real verb writes (built so `parseBoxSettings` accepts it)
// and `set` with the verb's one line and exit code (`written: …`, `moved: …`), and records every call. Neutral names only: this
// repository is public.
import {
  BOX_SETTINGS_SHOWN, BOX_SETTING_REFUSAL_WORDS, BOX_SETTING_SPECS, type BoxSettingName, type BoxSettingRowV2, type BoxSettingSource,
} from '../../shared/api.js';
import type { SettingsWriteAsked } from '../../shared/settings-write.js';
import type { NodeRow } from '../src/coord/store.js';
import type { BoxSettingsNodes, SettingsWriteCall } from '../src/update/boxSettingsFresh.js';

export type FakeNode = Pick<NodeRow, 'nodeId' | 'role' | 'label' | 'os' | 'caps'>;
export const NODE_1: FakeNode = { nodeId: 'node-1', role: 'fleet', label: 'fleet', os: 'linux', caps: ['settings'] };
export const NODE_2: FakeNode = { nodeId: 'node-2', role: 'server', label: 'server', os: 'linux', caps: ['settings'] };

/** A value every `value` key's envelope admits, shown when neither layer names the key. */
export const BUILT_IN = '1';

export const exited = (code: number, stdout: string): SettingsWriteAsked => ({ kind: 'exited', code, stdout });

export class FakeBox implements BoxSettingsNodes {
  /** The box's `ccrc.env`, by key. */
  readonly env = new Map<string, string>();
  /** The sized layer (`sized.env`), by key. */
  readonly sized = new Map<string, string>();
  /** Keys whose value the box's own check refuses. */
  readonly refused = new Set<string>();
  readonly calls: { label: string; call: SettingsWriteCall }[] = [];
  nodes: FakeNode[] = [NODE_1];
  listFailure: string | null = null;
  /** A scripted answer for one call, tried before the fake's own; `undefined` falls through to the fake. */
  script: ((label: string, call: SettingsWriteCall) => SettingsWriteAsked | 'reject' | undefined) | null = null;
  /** Runs before every answered `set`, to move the box between a plan and its write. */
  beforeSet: (() => void) | null = null;
  /** Runs on every ask, to observe the caller's state. */
  onAsk: ((call: SettingsWriteCall) => void) | null = null;

  list(): ReturnType<BoxSettingsNodes['list']> {
    return this.listFailure === null ? { ok: true, nodes: this.nodes } : { ok: false, why: this.listFailure };
  }

  /** The value the box's view gives a key, and where it came from. */
  view(key: string): { value: string; from: BoxSettingSource } {
    if (this.env.has(key)) return { value: this.env.get(key)!, from: 'file' };
    if (this.sized.has(key)) return { value: this.sized.get(key)!, from: 'sized' };
    return { value: BUILT_IN, from: 'default' };
  }

  docJson(): string {
    const rows: BoxSettingRowV2[] = BOX_SETTINGS_SHOWN.map((key: BoxSettingName): BoxSettingRowV2 => {
      const cls = BOX_SETTING_SPECS[key].cls;
      const v = this.view(key);
      if (this.refused.has(key)) return { key, state: 'refused', from: 'file', why: BOX_SETTING_REFUSAL_WORDS[0] } as BoxSettingRowV2;
      if (cls === 'is-set') return { key, state: 'ok', from: v.from } as BoxSettingRowV2;
      if (cls === 'origin') return { key, state: 'ok', value: 'default', from: v.from } as BoxSettingRowV2;
      return { key, state: 'ok', value: v.value, from: v.from } as BoxSettingRowV2;
    });
    return JSON.stringify({
      v: 2, at: 1_700_000_000, reader: 'shell', settings: rows, deadline: { plainMs: 1, minMs: 1, maxMs: 1 },
      backups: { state: 'unmeasured', why: 'none' }, disk: { state: 'unmeasured', why: 'none' },
    });
  }

  private set(call: Extract<SettingsWriteCall, { sub: 'set' }>): SettingsWriteAsked {
    const { key } = call;
    const word = (w: string, s: string, code: number) => exited(code, `${w}: ${s}\n`);
    const spec = (BOX_SETTING_SPECS as Record<string, { cls: string } | undefined>)[key];
    if (spec === undefined || spec.cls !== 'value') return word('not-settable', `${key} is not a value setting; nothing was written`, 1);
    if (this.refused.has(key)) return word('unmeasured', `${key}: refused; nothing was written`, 1);
    this.beforeSet?.();
    if (this.view(key).value !== call.expect) return word('moved', `${key}: the box's settings files no longer give the value --expect names; nothing was written`, 1);
    if ('unset' in call) {
      if (!this.env.has(key)) return word('unchanged', `${key}: ccrc.env does not name it`, 0);
      this.env.delete(key);
      return word('removed', `${key}: the line is removed`, 0);
    }
    if (this.env.get(key) === call.value) return word('unchanged', `${key}: ccrc.env already says so`, 0);
    this.env.set(key, call.value);
    return word('written', `${key}: ${call.value}`, 0);
  }

  async ask(label: string, call: SettingsWriteCall): Promise<SettingsWriteAsked> {
    this.calls.push({ label, call });
    this.onAsk?.(call);
    const s = this.script?.(label, call);
    if (s === 'reject') throw new Error('the link dropped');
    if (s !== undefined) return s;
    return call.sub === 'show' ? exited(0, this.docJson()) : this.set(call);
  }

  /** Every `set` the box was asked. */
  sets(): Extract<SettingsWriteCall, { sub: 'set' }>[] {
    return this.calls.map((c) => c.call).filter((c): c is Extract<SettingsWriteCall, { sub: 'set' }> => c.sub === 'set');
  }
}
