// A local lookup can succeed even when the backend removes reasoning. Present the two stages separately.
import { useRef, useState } from 'react';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
  return value as Record<string, unknown>;
}

function count(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error();
  return value;
}

function rate(n: number, total: number) {
  return total ? (100 * n / total).toFixed(1) + '%' : 'unmeasured';
}

// A comparison is meaningful only when the backend returned an input transformation list.
function prefixRows(outcomes: Record<string, unknown>): [string, string][] {
  const rows: [string, string][] = [];
  const affected = count(outcomes['prefix-loss:responses']);
  const first = count(outcomes['prefix-loss:first']);
  const repeat = count(outcomes['prefix-loss:repeat']);
  const both = count(outcomes['prefix-loss:both-changed']);
  if (affected) rows.push(['Probed responses with prefix removals', String(affected)]);
  for (const group of ['ordinary', 'compact']) {
    const key = 'prefix-replay:' + group;
    const total = count(outcomes[key]);
    const losses = count(outcomes[key + ':affected']);
    if (losses > total) throw new Error();
    if (total) rows.push(['Replay responses with prefix removals · ' + (group === 'compact' ? 'compaction' : group),
      losses + ' of ' + total]);
  }
  if (first || repeat) rows.push(['Tracked prefix removals · first / repeat', first + ' / ' + repeat]);
  if (both) rows.push(['Removals with both instructions and tools changed', String(both)]);
  for (const field of ['instructions', 'tools', 'history', 'reasoning', 'stable', 'unknown']) {
    const removed = count(outcomes['prefix-probe:' + field]);
    const other = count(outcomes['prefix-control:' + field]);
    if (removed + other > 0) {
      rows.push(['Prefix removals · ' + field, removed + ' of ' + (removed + other)]);
    }
  }
  const unlinked = count(outcomes['prefix-probe:unlinked']);
  if (unlinked) rows.push(['Prefix removals without a matching item', String(unlinked)]);
  const errors = count(outcomes['prefix-probe:error']);
  if (errors) rows.push(['Prefix diagnostic errors', String(errors)]);
  return rows;
}

// Project only known aggregate fields. No file contents go into the store or onto the network.
export function bridgeSummary(raw: string, lane: string) {
  const doc = record(JSON.parse(raw));
  if (doc.version !== 1 || doc.lane !== lane || typeof doc.updatedAt !== 'string') throw new Error();
  const updated = new Date(doc.updatedAt).toISOString();
  const o = record(doc.outcomes);
  let input = 0, cached = 0, hits = 0, missing = 0, empty = 0, responses = 0;
  let transformed = 0, prefix = 0, model = 0, priority = 0, standard = 0;
  for (const value of Object.values(record(doc.parity))) {
    const row = record(value);
    const replay = record(row.replay);
    const changes = record(row.inputTransformations ?? {});
    const tiers = record(row.servedTier ?? {});
    transformed += count(row.responsesWithTransformations);
    prefix += count(changes['reasoning:removed:prefix_mismatch']);
    model += count(changes['reasoning:removed:model_mismatch']);
    priority += count(tiers.priority);
    standard += count(tiers.default);
    hits += count(replay['text-hit']) + count(replay['call-hit']);
    missing += count(replay['text-absent']) + count(replay['call-absent']);
    empty += count(replay['text-empty']);
    input += count(row.inputTokens);
    cached += count(row.cachedTokens);
    responses += count(row.responses);
  }
  if (cached > input) throw new Error();
  return [
    ['Snapshot', new Date(updated).toLocaleString()],
    ['Upstream responses', responses],
    ['Cached input', rate(cached, input)],
    ['Local reasoning lookups · found / absent / empty', [hits, missing, empty].join(' / ')],
    ['Responses with input changes', rate(transformed, responses)],
    ['Reasoning removals · prefix mismatch', prefix],
    ['Reasoning removals · model mismatch', model],
    ...prefixRows(o),
    ['Reported service tier · priority / default', [priority, standard].join(' / ')],
    ['Successful compactions', count(o.compactionRequests)],
    ['Unfinished turns at continuation limit', count(o['continuation-cap'])],
    ['Streams slowed by backpressure', count(o['feed-backpressure'])],
    ['Actual input over 120% of estimate', count(o['estimate-low-20pct'])],
  ] as const;
}

export function BridgeSnapshot({ lane }: { lane: string }) {
  const [summary, setSummary] = useState<ReturnType<typeof bridgeSummary> | null>();
  const request = useRef(0);
  async function load(file: File | undefined) {
    const id = ++request.current;
    setSummary(undefined);
    if (!file) return;
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error();
      const rows = bridgeSummary(await file.text(), lane);
      if (request.current === id) setSummary(rows);
    } catch {
      if (request.current === id) setSummary(null);
    }
  }
  return (
    <details>
      <summary>GPT lane diagnostics</summary>
      <p>Choose this lane’s bridge.stats.json to view cumulative metrics on this device. The file stays local.</p>
      <input type="file" accept=".json" aria-label={'Bridge snapshot for ' + lane}
        onChange={(event) => void load(event.currentTarget.files?.[0])} />
      {summary === null && <p role="alert">Choose a valid snapshot for this lane up to 16 MiB.</p>}
      {summary && <dl>{summary.map(([key, value]) => (
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
      ))}</dl>}
    </details>
  );
}
