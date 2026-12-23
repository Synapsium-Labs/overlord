import { useCallback, useEffect, useRef, useState } from 'react';
import { useFleetStore } from '../stores/fleet';
import { api } from '../lib/api';
import type { ActView } from '../../../shared/overlordActs';
import type { RequestListRow } from '../../../shared/overlordRequests';

export type Decision = RequestListRow & { escalation: NonNullable<RequestListRow['escalation']> };
type Read = { rows: Decision[]; owners: string[] };
export type Action = 'answer' | 'withdraw';

async function readQueue(): Promise<Read> {
  const result = await api.requests();
  if (!result.ok || !Array.isArray(result.requests)) throw new Error('Request list unavailable');
  const rows = result.requests.filter((r): r is Decision =>
    r.group === 'needs-you' && r.state === 'needs-you' && r.closedAt === null && r.takenFrom === null &&
    Number.isSafeInteger(r.id) && r.id > 0 && Number.isSafeInteger(r.revision) &&
    r.escalation != null && Number.isFinite(r.escalation.at));
  const owners = [...new Set(result.requests.flatMap(r => r.owner ? [r.owner] : []))];
  return { rows, owners };
}

export function useThroneInbox(enabled: boolean, journal: boolean, programmes: readonly string[]) {
  const waiting = useFleetStore(s => s.waiting);
  const [queue, setQueue] = useState<Read | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [acts, setActs] = useState<ActView[]>([]);
  const [partial, setPartial] = useState(false);
  const [result, setResult] = useState('');
  const epoch = useRef(0);
  const submitting = useRef(false);
  const refresh = useCallback(async () => {
    if (!enabled || submitting.current) return;
    const seq = ++epoch.current;
    try {
      const next = await readQueue();
      if (seq === epoch.current) { setQueue(next); setFailed(false); }
    } catch {
      if (seq === epoch.current) setFailed(true);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) { setQueue(null); setActs([]); return; }
    void refresh();
    const resume = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', resume);
    return () => { epoch.current++; document.removeEventListener('visibilitychange', resume); };
  }, [enabled, refresh]);

  // Reuse the portfolio read. Limit concurrent reads and drop late responses
  // when the designation or programme set changes. No interval or new stream.
  const sources = JSON.stringify([...new Set([...programmes, ...(queue?.owners ?? [])])].sort());
  useEffect(() => {
    if (!enabled || !journal) { setActs([]); return; }
    const todo: string[] = JSON.parse(sources);
    setActs([]);
    setPartial(false);
    let current = true;
    const byId = new Map<number, ActView>();
    let missing = false;
    const worker = async () => {
      while (current && todo.length) {
        const slug = todo.shift()!;
        try {
          const answer = await api.acts(slug);
          if (!answer.ok || !Array.isArray(answer.acts)) { missing = true; continue; }
          for (const act of answer.acts) {
            if (act.programme === slug && Number.isFinite(act.at)) byId.set(act.id, act);
          }
        } catch { missing = true; }
      }
    };
    void Promise.all([worker(), worker(), worker()]).then(() => {
      if (current) { setActs([...byId.values()]); setPartial(missing); }
    });
    return () => { current = false; };
  }, [enabled, journal, sources]);

  const confirm = async (preview: Decision, action: Action) => {
    if (submitting.current || !enabled || failed) return;
    submitting.current = true;
    setBusy(true);
    setResult('');
    const seq = ++epoch.current;
    let sent = false;
    try {
      const next = await readQueue();
      if (seq !== epoch.current) return;
      setQueue(next);
      const item = next.rows.find(r => r.id === preview.id);
      if (!item) { setResult('This request is no longer waiting. Nothing was sent.'); return; }
      if (item.revision !== preview.revision || item.owner !== preview.owner ||
        item.escalation.at !== preview.escalation.at || item.news !== preview.news) {
        setResult('This request changed. Review it again before confirming.');
        return;
      }
      sent = true;
      const answer = await api.requestTap(item.id, action, item.revision);
      if (seq !== epoch.current) return;
      if (!answer.ok || answer.request.id !== item.id) throw new Error('Unconfirmed response');
      const state = answer.request.state;
      const label = 'Request #' + item.id;
      const message = !answer.applied ? ' was already handled. No new change was applied.'
        : action === 'withdraw' && state === 'dropped' ? ' was withdrawn.'
        : action === 'answer' && state === 'in-progress' ? ' returned to work.'
        : ' was acknowledged. Completion is unconfirmed.';
      setResult(label + message + (answer.mailed === false ? ' The owner could not be notified.' : ''));
      setQueue({ ...next, rows: next.rows.filter(row => row.id !== item.id) });
    } catch {
      if (seq === epoch.current) {
        setFailed(true);
        setResult(sent ? 'Could not verify the outcome. Refresh before trying again.' : 'Could not check the request. Nothing was sent.');
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const calls = [...(waiting?.overlordCalls ?? []), ...(waiting?.overlordCallsCleared ?? [])];
  return { calls, journal, rows: queue?.rows ?? [], ready: enabled && queue !== null && !failed, failed, acts, partial, refresh, confirm, busy, result };
}
