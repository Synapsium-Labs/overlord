import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon } from '@overlord/ui';
import { useDesk } from '../lib/useMediaQuery';
import { useOverlordStore } from '../stores/overlord';
import type { OverlordChat } from './useOverlordChat';
import { useThroneInbox, type Decision, type Action } from './useThroneInbox';
import './throneModes.css';

function ModeHeader({ label, children }: { label: string; children: ReactNode }) {
  return <div className="tm-toolbar"><strong>{label}</strong>{children}</div>;
}

type Scope = { slugs: readonly string[]; activity: HTMLElement | null };
export const ThroneScope = createContext<Scope | null>(null);
type Props = { chat: OverlordChat; children: ReactNode; showOlder: () => void; live: () => void };
type Inbox = ReturnType<typeof useThroneInbox>;
type Mode = 'timeline' | 'waiting';
const stamp = (ms: number) => new Date(ms).toLocaleString(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
});
const label = (r: Decision) => r.news?.trim() || 'Request #' + r.id;
const why = (r: Decision) => {
  switch (r.escalation.reason) {
    case 'needs-start': return 'Starting this work needs your approval.';
    case 'needs-proposal': return 'A proposal is needed before work can proceed.';
    case 'unnamed-widening': return 'The proposed scope goes beyond the named programme.';
    default: return 'The Overlord asked you to review this request.';
  }
};

function Timeline({ chat, inbox, showOlder, live }: Omit<Props, 'children'> & { inbox: Inbox }) {
  const [selected, select] = useState('');
  const [limit, setLimit] = useState(24);
  const list = useRef<HTMLDivElement>(null);
  const events = inbox.acts.map(a => ({
    key: 'act-' + a.id, at: a.at, source: a.programme || a.actor.kind,
    title: a.summary || a.kind, detail: [a.actor.kind, a.why, a.outcome || a.state, a.overturnedAt ? 'Overturned' : null, 'Act #' + a.id].filter(Boolean).join(' · '),
  }));
  const seen = new Set(inbox.acts.map(a => a.id));
  for (const call of inbox.calls) {
    if (seen.has(call.id)) continue;
    seen.add(call.id);
    const programme = call.targets.find(t => t.kind === 'programme')?.id;
    events.push({ key: 'act-' + call.id, at: call.at, source: programme || 'Overlord',
      title: call.summary || call.kind, detail: [call.why, call.outcome || call.state, 'Act #' + call.id].filter(Boolean).join(' · ') });
  }
  for (const r of inbox.rows) {
    if (r.escalation.actId !== null && seen.has(r.escalation.actId)) continue;
    events.push({ key: 'request-' + r.id, at: r.escalation.at, source: r.owner || 'Overlord',
      title: label(r), detail: 'Overlord · Request #' + r.id + ' · ' + why(r) });
  }
  for (const e of chat.entries) {
    if (e.kind !== 'message' && e.kind !== 'reply') continue;
    if (e.row.offRecord || !e.row.text) continue;
    const key = e.kind + e.row.id;
    // Keep the rail to a short preview. Only disclose the complete evidence on demand.
    const words = e.row.text.trim().split(/\s+/, 7);
    const excerpt = words.slice(0, 6).join(' ').slice(0, 36);
    events.push({ key, at: e.row.at, source: e.kind === 'message' ? 'You' : 'Overlord',
      title: selected === key || e.row.text.length <= excerpt.length ? e.row.text : excerpt + '…',
      detail: (e.row.cut ? 'Excerpt · ' : '') + (e.kind === 'message' ? 'Message #' : 'Reply #') + e.row.id });
  }
  events.sort((a, b) => b.at - a.at);
  return <>
    <ModeHeader label="Activity">
      <Button variant="ghost" size="fit" onClick={() => {
        select(''); live(); list.current?.scrollTo(0, 0); void inbox.refresh();
      }}>Return to live</Button>
    </ModeHeader>
    <div className="tm-list" ref={list}>
      {(chat.trouble || inbox.partial || inbox.failed) && <p role="status">Some history is unavailable.</p>}
      {!events.length && !chat.trouble && <p>{chat.thread ? 'No recorded activity in this history.' : 'Reading activity…'}</p>}
      {events.slice(0, limit).map((e, index) => <div key={e.key}>
        {(index === 0 || new Date(e.at).toDateString() !== new Date(events[index - 1]!.at).toDateString()) &&
          <div className="tm-date">{new Date(e.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>}
        <div className="tm-event">
        <Button variant="ghost" size="fit" className="tm-row" aria-expanded={selected === e.key}
          onClick={() => select(selected === e.key ? '' : e.key)}>
          <span className="tm-byline tm-meta"><span>{e.source}</span>
            <time title={stamp(e.at)}>{new Date(e.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
          </span>
          <span className="tm-summary" dir="auto">{e.title}</span>
        </Button>
        {selected === e.key && <p className="tm-proof">{e.detail}</p>}
        </div>
      </div>)}
      {!inbox.journal && <p className="tm-meta">Programme journal unavailable. Showing recorded conversations and calls.</p>}
      {(limit < events.length || chat.older) && <Button variant="ghost" size="fit" disabled={chat.olderLoad === 'loading'}
        onClick={() => { if (limit >= events.length) showOlder(); setLimit(limit + 24); }}>Show older</Button>}
      {chat.olderLoad === 'failed' && <p>Older conversations could not be read. Try again.</p>}
    </div>
  </>;
}

type Draft = { text: string; private: boolean; messages: number[] };
const empty: Draft = { text: '', private: false, messages: [] };
type Preview = { item: Decision; action: Action };

function GuidedReview({ item, inbox, chat, later, back }: {
  item: Decision | undefined; inbox: Inbox; chat: OverlordChat; later: () => void; back: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [drafts, setDrafts] = useState(new Map<number, Draft>());
  const [asking, setAsking] = useState(false);
  const reader = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<number, number>());
  const focused = item?.id;
  useLayoutEffect(() => {
    if (reader.current && focused) reader.current.scrollTop = positions.current.get(focused) ?? 0;
    setPreview(null);
  }, [focused]);
  const question = useRef<HTMLTextAreaElement>(null);
  const update = (id: number, patch: Partial<Draft>) => setDrafts(old => {
    const next = new Map(old);
    next.set(id, { ...old.get(id) ?? empty, ...patch });
    return next;
  });
  const draft = (item && drafts.get(item.id)) ?? empty;
  const ask = async () => {
    if (!item || inbox.busy || asking || !draft.text.trim() || !inbox.ready) return;
    setAsking(true);
    try {
      const prompt = 'Advice only for request #' + item.id + ' (revision ' + item.revision +
        '). Explain the trade-offs and your recommendation. Do not take action.\n\n' + draft.text;
      await chat.send(prompt, draft.private, { id: item.id, recorded: messageId =>
        update(item.id, { text: '', private: false, messages: [...draft.messages, messageId] }) });
    } finally { setAsking(false); }
  };
  const confirm = preview?.item.id === item?.id && preview?.item.revision === item?.revision ? preview : null;
  const act = item && inbox.acts.find(a => a.id === item.escalation.actId && a.requestId === item.id);
  const replies = chat.entries.flatMap(e => {
    if (e.kind === 'message' && draft.messages.includes(e.row.id)) return [{ key: 'q' + e.row.id, who: 'You', text: e.row.text.split('\n\n').slice(1).join('\n\n') }];
    if (e.kind === 'reply' && e.row.inReplyTo !== null && draft.messages.includes(e.row.inReplyTo))
      return [{ key: 'a' + e.row.id, who: 'Overlord', text: e.row.text }];
    return [];
  });
  const lastReply = replies.at(-1)?.key;
  useLayoutEffect(() => {
    const el = reader.current;
    if (el && lastReply && el.clientHeight && (lastReply.startsWith('q') ||
      el.scrollHeight - el.scrollTop - el.clientHeight < 140)) el.scrollTop = el.scrollHeight;
  }, [lastReply]);
  return <section data-review="" className="tm-review" aria-label="Decision review">
    <div className="tm-reading" ref={reader} key={item?.id ?? 'paused'}
      onScroll={event => { if (item) positions.current.set(item.id, event.currentTarget.scrollTop); }}>
      <ModeHeader label={item ? 'Review ' + (inbox.rows.indexOf(item) + 1) + ' of ' + inbox.rows.length : 'Waiting on you'}>
        <Button variant="ghost" size="fit" onClick={back}>Chat with the Overlord</Button>
      </ModeHeader>
      {inbox.result && <p role="status" className="tm-proof">{inbox.result}</p>}
      {inbox.failed && <Button variant="ghost" onClick={() => void inbox.refresh()}>Retry inbox</Button>}
      {item ? <>
        <p className="tm-meta">Request #{item.id} · {item.owner ?? 'Unassigned'} · {stamp(item.escalation.at)}</p>
        <h2 dir="auto">{item.news || act?.summary || why(item)}</h2>
        <div className="tm-callout">
          <strong>Why this needs you</strong>
          <p>{act?.why || why(item)}</p>
          {act && <small>Act #{act.id} · {act.programme}</small>}
        </div>
        <div className="tm-callout tm-advice">
          <strong className="tm-suggestion">Suggested next step</strong>
          <p>{item.escalation.reason === 'needs-proposal' ? 'Ask for the proposal and its risks before deciding.'
            : 'Check the scope and impact with the Overlord before releasing this hold.'}</p>
          <Button variant="ghost" size="fit" onClick={() => {
            if (!draft.text) update(item.id, { text: 'What are my options and what do you recommend?' });
            question.current?.focus();
          }}>Ask about the trade-offs</Button>
        </div>
        {confirm ? <div className="tm-callout" role="group" aria-label="Confirm decision">
          <strong>{confirm.action === 'withdraw' ? 'Withdraw' : 'Record an answer for'} request #{item.id}?</strong>
          <p>{item.owner ?? 'Unassigned'} · Revision {item.revision}</p>
          <p>{confirm.action === 'withdraw' ? 'This closes the request. It does not stop any running session.'
            : 'Mark this request answered. An acknowledged request can resume. No draft text will be sent.'}</p>
          <div className="tm-actions">
            <Button disabled={!inbox.ready || inbox.busy} onClick={() => {
              setPreview(null); void inbox.confirm(confirm.item, confirm.action);
            }}>{confirm.action === 'withdraw' ? 'Confirm withdrawal' : 'Confirm answer'}</Button>
            <Button variant="ghost" onClick={() => setPreview(null)}>Cancel</Button>
          </div>
        </div> : <div className="tm-actions">
          <Button disabled={!inbox.ready || inbox.busy} onClick={() => setPreview({ item, action: 'answer' })}>Preview answer</Button>
          <Button variant="ghost" disabled={!inbox.ready || inbox.busy} onClick={() => setPreview({ item, action: 'withdraw' })}>Preview withdrawal</Button>
          <Button variant="ghost" disabled={inbox.busy} onClick={later}>Later</Button>
        </div>}
        {inbox.busy && <p role="status">Checking request…</p>}
        {replies.map(r => <div key={r.key} className="tm-reply"><strong>{r.who}</strong><p>{r.text}</p></div>)}
        {draft.messages.length > 0 && !lastReply?.startsWith('a') &&
          <p role="status">Question recorded. You can also follow the reply in Timeline.</p>}
        {chat.notice && <p role="status">{chat.notice}</p>}
      </> : <>
        <h2>{inbox.rows.length ? 'Review paused' : inbox.ready ? 'No requests flagged by the Overlord' : 'No verified requests available'}</h2>
        {inbox.rows.length > 0 && <Button onClick={later}>Resume review</Button>}
        <p><a className="tm-all" href="/waiting">Open all fleet requests</a></p>
      </>}
    </div>
    {item && <div className="tm-compose">
      <textarea ref={question} rows={2} value={draft.text} aria-label="Ask about this decision" placeholder="Ask about this decision"
        disabled={asking} onChange={e => update(item.id, { text: e.currentTarget.value })} />
      <div className="tm-toolbar">
        <Button variant="ghost" size="fit" disabled={asking} aria-pressed={draft.private}
          onClick={() => update(item.id, { private: !draft.private })}>Off the record</Button>
        <Button disabled={!draft.text.trim() || asking || !inbox.ready || chat.thread?.designation !== 'designated'} onClick={() => void ask()}>Ask Overlord</Button>
      </div>
    </div>}
  </section>;
}

export function ThroneModes(props: Props) {
  const scope = useContext(ThroneScope);
  return scope ? <Room {...props} scope={scope} /> : props.children;
}

function Room({ children, chat, showOlder, live, scope }: Props & { scope: Scope }) {
  const desk = useDesk();
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [mode, setMode] = useState<Mode>('timeline');
  const [active, setActive] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const caps = useOverlordStore(s => s.caps);
  const enabled = caps.state === 'answered' && caps.value.includes('overlord-v1');
  const journal = caps.state === 'answered' && caps.value.includes('overlord-route-v1');
  const inbox = useThroneInbox(enabled, journal, scope.slugs);
  const item = paused ? undefined : inbox.rows.find(row => row.id === active) ?? inbox.rows[0];
  const count = inbox.ready ? inbox.rows.length : null;
  useLayoutEffect(() => { setMount(desk ? document.getElementById('throne-nav') : null); }, [desk]);
  const switchTo = (target: Mode) => {
    if (target === 'waiting') void inbox.refresh();
    setMode(target);
    drawer.current?.close();
  };
  const later = () => {
    const next = item ? inbox.rows[inbox.rows.indexOf(item) + 1] : inbox.rows[0];
    setPaused(!next); setActive(next?.id ?? null);
  };
  const rail = <div data-throne-rail="" className="tm-rail">
    <div className="tm-tabs" role="tablist" aria-label="Throne Room">
      {(['timeline', 'waiting'] as const).map(key =>
        <Button key={key} variant="ghost" size="fit" role="tab" aria-selected={mode === key}
          onClick={() => switchTo(key)} onKeyDown={event => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault();
              const sibling = event.currentTarget.nextElementSibling ?? event.currentTarget.previousElementSibling;
              if (sibling instanceof HTMLElement) sibling.focus();
            }
          }}>
          {key === 'timeline' ? 'Timeline' : <>Waiting on you {count !== null && <span className="tm-count">{count}</span>}</>}
        </Button>)}
    </div>
    <div className="tm-panel" hidden={mode !== 'timeline'}>
      <Timeline chat={chat} inbox={inbox} showOlder={showOlder} live={() => { live(); drawer.current?.close(); }} />
    </div>
    <div className="tm-panel" hidden={mode !== 'waiting'}>
      <ModeHeader label="Review">
        {enabled && <Button variant="ghost" size="fit" disabled={inbox.busy} onClick={() => void inbox.refresh()}>Refresh</Button>}
      </ModeHeader>
      <div className="tm-list">
        {!inbox.ready && <p>{inbox.failed || !enabled ? 'Request history unavailable.' : 'Checking requests…'}</p>}
        {count === 0 && <p>No open escalations</p>}
        {inbox.rows.map(row => <Button variant="ghost" size="fit" key={row.id} className="tm-row"
          aria-current={item?.id === row.id ? 'true' : undefined}
          onClick={() => { setPaused(false); setActive(row.id); switchTo('waiting'); }}>
          <span className="tm-meta">{row.owner ?? 'Unassigned'} · #{row.id}</span>
          <span className="tm-summary" dir="auto">{label(row)}</span>
          <time className="tm-meta">{stamp(row.escalation.at)}</time>
        </Button>)}
      </div>
      <a className="tm-all" href="/waiting">All fleet requests</a>
    </div>
  </div>;
  return <>
    {desk && mount && createPortal(rail, mount)}
    {!desk && scope.activity && createPortal(<Button variant="ghost" size="fit" className="tm-open"
      aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
      <Icon name="mail" />Activity {count !== null && <span className="tm-count">{count}</span>}
    </Button>, scope.activity)}
    {!desk && <dialog ref={drawer} aria-label="Activity" className="tm-drawer"
      onClick={e => { if (e.target === drawer.current) drawer.current.close(); }}>
      <ModeHeader label="Activity">
        <Button variant="ghost" onClick={() => drawer.current?.close()}>Close</Button>
      </ModeHeader>
      {rail}
    </dialog>}
    <div className="tm-view" hidden={mode !== 'timeline'}>{children}</div>
    <div className="tm-view" hidden={mode !== 'waiting'}>
      <GuidedReview item={item} inbox={inbox} chat={chat} later={later} back={() => switchTo('timeline')} />
    </div>
  </>;
}
