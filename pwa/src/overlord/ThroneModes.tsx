import { ReplyMarkdown } from '../lib/markdown';
import { ReplyBody } from './ReplyBody';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon } from '@overlord/ui';
import { useDesk } from '../lib/useMediaQuery';
import { useOverlordStore } from '../stores/overlord';
import type { OverlordChat } from './useOverlordChat';
import type { ChatEntry } from '../../../shared/overlordChat';
import { useThroneInbox, type Decision, type Action } from './useThroneInbox';
import type { FleetRead, useFleetReview } from './SincePart';
import { adviceContext, reviewEntries, type ReviewEntry } from './fleetReview';
import { causeWords } from './ladderWords';
import { useItemActs, LiftCapControl } from '../ledgers/ItemActs';
import { LimitWaitRow } from '../ledgers/LimitWaitRow';
import { sessionPath } from '../lib/routes';
import { itemPath } from '../ledgers/ledgerWords';
import { ParkedApprovals } from '../ledgers/ParkedApprovals';
import './throneModes.css';

function ModeHeader({ label, children }: { label: string; children: ReactNode }) {
  return <div className="tm-toolbar"><strong>{label}</strong>{children}</div>;
}

type Scope = ReturnType<typeof useFleetReview> & { context: HTMLElement | null; slugs: readonly string[]; activity: HTMLElement | null };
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
  const [groups, setGroups] = useState(new Set<string>());
  const [limit, setLimit] = useState(24);
  const list = useRef<HTMLDivElement>(null);
  const events: { key: string; title: string; detail: string; source: string; at: number; answer?: string }[] = inbox.acts.map(a => ({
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
    const plain = e.row.text.slice(0, 512)
      .replace(/^\s*(?:#{1,6}|>|[-+*]|\d+\.)\s+/gm, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__|~~|\x60+/g, '').replace(/\s+/g, ' ').trim();
    const prefix = Array.from(plain).slice(0, e.kind === 'message' ? 36 : 64).join('');
    const boundary = prefix.lastIndexOf(' ');
    const excerpt = plain.length > prefix.length && boundary > prefix.length / 2 ? prefix.slice(0, boundary) : prefix;
    events.push({ key, at: e.row.at, source: e.kind === 'message' ? 'You' : 'Overlord',
      title: plain.length > excerpt.length ? excerpt.trimEnd() + '…' : excerpt || 'View message',
      answer: e.kind === 'reply' ? e.row.text : undefined,
      detail: (selected === key && e.kind === 'message' ? e.row.text + '\n' : '') + (e.row.cut ? 'Excerpt · ' : '') + (e.kind === 'message' ? 'Message #' : 'Reply #') + e.row.id });
  }
  events.sort((a, b) => b.at - a.at);
  const visible = events.slice(0, limit);
  const repeats = new Map<string, number>();
  const hidden = new Set<string>();
  let first: typeof events[number] | undefined;
  for (const event of visible) {
    if (first && event.key.startsWith('reply') && first.key.startsWith('reply') && event.title === first.title &&
        new Date(event.at).toDateString() === new Date(first.at).toDateString()) {
      repeats.set(first.key, (repeats.get(first.key) ?? 0) + 1);
      if (!groups.has(first.key)) hidden.add(event.key);
    } else first = event;
  }
  return <>
    <ModeHeader label="Activity">
      <Button variant="ghost" size="fit" onClick={() => {
        select(''); live(); list.current?.scrollTo(0, 0); void inbox.refresh();
      }}>Return to live</Button>
    </ModeHeader>
    <div className="tm-list" ref={list}>
      {(chat.trouble || inbox.partial || inbox.failed) && <p role="status">Some history is unavailable.</p>}
      {!events.length && !chat.trouble && <p>{chat.thread ? 'No recorded activity in this history.' : 'Reading activity…'}</p>}
      {visible.map((e, index) => hidden.has(e.key) ? null : <div key={e.key}>
        {(index === 0 || new Date(e.at).toDateString() !== new Date(events[index - 1]!.at).toDateString()) &&
          <div className="tm-date">{new Date(e.at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>}
        <div className="tm-event">
        <span className="tm-glyph"><Icon name={e.key.startsWith('reply') ? 'bot' : e.key.startsWith('message') ? 'mail' : 'history'} /></span>
        <Button variant="ghost" size="fit" className="tm-row" aria-expanded={selected === e.key}
          onClick={() => select(selected === e.key ? '' : e.key)}>
          <span className="tm-byline tm-meta"><span>{e.source}</span>
            <time title={stamp(e.at)}>{new Date(e.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
          </span>
          <span className="tm-summary" dir="auto">{e.title}</span>
        </Button>
        {selected === e.key && <div className="tm-proof">{e.answer && <ReplyMarkdown text={e.answer} />}<span className="tm-meta">{e.detail}</span></div>}
        {repeats.has(e.key) && <Button variant="ghost" size="fit" aria-expanded={groups.has(e.key)} onClick={() => {
          const next = new Set(groups);
          if (!next.delete(e.key)) next.add(e.key);
          setGroups(next);
        }}>{groups.has(e.key) ? 'Collapse' : 'Show ' + repeats.get(e.key) + ' similar'}</Button>}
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

function NextStep({ children, ask }: { children: ReactNode; ask: () => void }) {
  return <div className="tm-callout tm-advice">
    <strong className="tm-suggestion">Suggested next step</strong>
    <p>{children}</p>
    <Button variant="ghost" size="fit" onClick={ask}>Ask about the trade-offs</Button>
  </div>;
}

function ReviewCap({ run }: { run: NonNullable<ReviewEntry['cap']> }) {
  const { acts, sheets } = useItemActs();
  return <><LiftCapControl run={run} acts={acts} />{sheets}</>;
}

export function DecisionAuthority() {
  const ladder = useOverlordStore(s => s.ladder);
  if (ladder.state !== 'answered') return <p className="tm-meta">Authority unavailable. Check the original request.</p>;
  const { effectiveRung, binding = [] } = ladder.value;
  const degraded = binding.some(b => b.cause === 'generation-degraded');
  const failed = binding.some(b => b.cause === 'probes-failed-twice');
  return <p className="tm-meta">
    {effectiveRung === 'chat' ? 'Chat only · Discuss here, then decide in the original control.'
      : effectiveRung === 'off' ? 'Overlord is off. Use the original control.'
      : 'Chat does not submit a decision.'}
    {degraded && ` ${causeWords('generation-degraded').text}.`}
    {failed && ' Renewal checks failed.'}
    {(failed || degraded) && <a className="tm-all" href="/settings/overlord">Review authority <Icon name="chevron-right" /></a>}
  </p>;
}

function FleetQuestion({ entry, later, ask }: { entry: ReviewEntry; later: () => void; ask: () => void }) {
  const [inspect, setInspect] = useState(false);
  const { item, approval, cap, limit, questionId } = entry;
  return <>
    <p className="tm-meta">{entry.source}{(item || approval) && ' #' + (item?.id ?? approval?.id)} · {entry.owner}{entry.at > 0 && ' · ' + stamp(entry.at)}</p>
    <h2 dir="auto">{entry.title}</h2>
    <div className="tm-callout">
      <strong>Why this needs you</strong>
      <p dir="auto">{entry.reason || 'Review the current details with the coordinator.'}</p>
      {item?.stale && <p>This item may be stale. Check its current state before deciding.</p>}
      {item?.options?.length ? <ul>{item.options.map((text, i) => <li key={i}>{text}</li>)}</ul> : null}
    </div>
    <DecisionAuthority />
    {limit && <ul className="tm-limit"><LimitWaitRow limit={limit} now={Date.now()} /></ul>}
    {cap && <ReviewCap run={cap} />}
    <NextStep ask={ask}>{!item && !approval ? 'Ask about the trade-offs before choosing your next step.' : approval ? 'Check the permission details before allowing access. Keep sensitive arguments out of chat.'
        : item?.kind === 'secret' ? 'Use the secure item form. Never paste credentials into chat.'
        : item?.how?.[0] || 'Ask the Overlord about the impact, then open the item to respond.'}</NextStep>
    <div className="tm-actions">
      {questionId && <a className="tm-all" href={sessionPath(questionId)}>Open session <Icon name="chevron-right" /></a>}
      {item && <a className="tm-all" href={itemPath(item.id)}>Open item #{item.id} <Icon name="chevron-right" /></a>}
      {approval && <Button aria-expanded={inspect} onClick={() => setInspect(!inspect)}>{inspect ? 'Hide permission' : 'Review permission'}</Button>}
      <Button variant="ghost" size="fit" onClick={later}>Later</Button>
    </div>
    {approval && inspect && <ParkedApprovals approvals={[approval]} />}
  </>;
}

function GuidedReview({ entry, entries, inbox, chat, later, back, choose, refresh, fleet }: {
  entry: ReviewEntry | undefined; entries: ReviewEntry[]; fleet: FleetRead; refresh: () => void; inbox: Inbox; chat: OverlordChat; later: () => void; back: () => void; choose: (row: ReviewEntry) => void;
}) {
  const scope = useContext(ThroneScope);
  const desk = useDesk();
  const index = entry ? entries.indexOf(entry) : -1;
  const item = entry?.request;
  const available = item ? inbox.ready : Boolean(entry?.questionId || entry?.limit || entry?.cap || fleet?.state === 'answered');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [drafts, setDrafts] = useState(new Map<string, Draft>());
  const [asking, setAsking] = useState(false);
  const reader = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const focused = entry?.key;
  useLayoutEffect(() => {
    if (reader.current && focused) reader.current.scrollTop = positions.current.get(focused) ?? 0;
    setPreview(null);
  }, [focused]);
  const question = useRef<HTMLTextAreaElement>(null);
  const update = (id: string, patch: Partial<Draft>) => setDrafts(old => {
    const next = new Map(old);
    next.set(id, { ...old.get(id) ?? empty, ...patch });
    return next;
  });
  const draft = (entry && drafts.get(entry.key)) ?? empty;
  const ask = async () => {
    if (!entry || inbox.busy || asking || !draft.text.trim() || !available) return;
    setAsking(true);
    try {
      const prompt = 'Advice only for ' + adviceContext(entry) +
        '. Explain the trade-offs and your recommendation. Do not take action.\n\n' + draft.text;
      await chat.send(prompt, draft.private, { id: entry.key, recorded: messageId =>
        update(entry.key, { text: '', private: false, messages: [...draft.messages, messageId] }) });
    } finally { setAsking(false); }
  };
  const confirm = preview?.item.id === item?.id && preview?.item.revision === item?.revision ? preview : null;
  const act = item && inbox.acts.find(a => a.id === item.escalation.actId && a.requestId === item.id);
  const replies = chat.entries.flatMap<{ key: string; who: string; text: string; entry: ChatEntry }>(e => {
    if (e.kind === 'message' && draft.messages.includes(e.row.id)) return [{ key: 'q' + e.row.id, who: 'You', entry: e, text: e.row.text.split('\n\n').slice(1).join('\n\n') }];
    if (e.kind === 'reply' && e.row.inReplyTo !== null && draft.messages.includes(e.row.inReplyTo))
      return [{ key: 'a' + e.row.id, who: 'Overlord', text: e.row.text, entry: e }];
    return [];
  });
  const lastReply = replies.at(-1)?.key;
  useLayoutEffect(() => {
    const el = reader.current;
    if (el && lastReply && el.clientHeight && (lastReply.startsWith('q') ||
      el.scrollHeight - el.scrollTop - el.clientHeight < 140)) el.scrollTop = el.scrollHeight;
  }, [lastReply]);
  return <section data-review="" className="tm-review" aria-label="Decision review">
    <div className="tm-reading" ref={reader} key={entry?.key ?? 'paused'}
      onScroll={event => { if (entry) positions.current.set(entry.key, event.currentTarget.scrollTop); }}>
      <ModeHeader label={entry ? 'Review ' + (index + 1) + ' of ' + entries.length : 'Waiting on you'}>
        {desk || !entry ? <Button variant="ghost" size="fit" onClick={back}>Chat with the Overlord</Button> :
          <div className="tm-step">
            <Button variant="ghost" size="fit" aria-label="Previous decision" disabled={index <= 0}
              onClick={() => choose(entries[index - 1]!)}><Icon name="chevron-right" /></Button>
            <Button variant="ghost" size="fit" aria-label="Next decision" disabled={index >= entries.length - 1}
              onClick={() => choose(entries[index + 1]!)}><Icon name="chevron-right" /></Button>
          </div>}
      </ModeHeader>
      {inbox.result && <p role="status" className="tm-proof">{inbox.result}</p>}
      {fleet?.state === 'failed' && <Button variant="ghost" onClick={refresh}>Fleet unavailable · Retry</Button>}
      {entry ? <>
        {item ? <>
        <p className="tm-meta">Request #{item.id} · {item.owner ?? 'Unassigned'} · {stamp(item.escalation.at)}</p>
        <h2 dir="auto">{item.news || act?.summary || why(item)}</h2>
        <div className="tm-callout">
          <strong>Why this needs you</strong>
          <p>{act?.why || why(item)}</p>
          {act && <small>Act #{act.id} · {act.programme}</small>}
        </div>
        <NextStep ask={() => {
            if (!draft.text) update(entry.key, { text: 'What are my options and what do you recommend?' });
            question.current?.focus();
          }}>{item.escalation.reason === 'needs-proposal' ? 'Ask for the proposal and its risks before deciding.'
            : 'Check the scope and impact with the Overlord before releasing this hold.'}</NextStep>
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
        </> : <FleetQuestion key={entry.key} entry={entry} later={later} ask={() => {
          if (!draft.text) update(entry.key, { text: 'What are my options and what do you recommend?' });
          question.current?.focus();
        }} />}
        {inbox.busy && <p role="status">Checking request…</p>}
        {replies.map(r => <div key={r.key} className="tm-reply"><strong>{r.who}</strong><ReplyBody text={r.text} entry={r.entry} /></div>)}
        {draft.messages.length > 0 && !lastReply?.startsWith('a') &&
          <p role="status">Question recorded. You can also follow the reply in Timeline.</p>}
        {chat.notice && <p role="status">{chat.notice}</p>}
      </> : <>
        <h2>{entries.length ? 'Review paused' : !fleet ? 'Checking fleet…' : fleet.state === 'failed' ? 'Could not read fleet decisions' : fleet.value.approvals === undefined ? 'No open items · permissions unavailable' : scope?.sessionsMissing || scope?.runsMissing ? 'Waiting for live fleet data' : 'No open fleet decisions'}</h2>
        {entries.length > 0 && <Button onClick={later}>Resume review</Button>}
        <p><a className="tm-all" href="/waiting">Open all fleet requests</a></p>
      </>}
    </div>
    {entry && <div className="tm-compose">
      <textarea ref={question} rows={2} value={draft.text} aria-label="Ask about this decision" placeholder="Ask about this decision"
        disabled={asking} onChange={e => update(entry.key, { text: e.currentTarget.value })} />
      <div className="tm-toolbar">
        <Button variant="ghost" size="fit" disabled={asking} aria-pressed={draft.private}
          onClick={() => update(entry.key, { private: !draft.private })} title="Off the record"><Icon name="shield" />Off the record</Button>
        <Button disabled={!draft.text.trim() || asking || !available || chat.thread?.designation !== 'designated'} onClick={() => void ask()} title="Ask Overlord"><Icon name="corner-down-left" />Ask Overlord</Button>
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
  const [active, setActive] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const caps = useOverlordStore(s => s.caps);
  const enabled = caps.state === 'answered' && caps.value.includes('overlord-v1');
  const journal = caps.state === 'answered' && caps.value.includes('overlord-route-v1');
  const inbox = useThroneInbox(enabled, journal, scope.slugs);
  const entries = [...reviewEntries(scope.waiting, inbox.ready ? inbox.rows : []), ...scope.live];
  const entry = paused ? undefined : entries.find(row => row.key === active) ?? entries[0];
  const measured = scope.waiting?.state === 'answered';
  const partial = scope.sessionsMissing || scope.runsMissing || !measured;
  const fleetCount = scope.total ?? (entries.length - (inbox.ready ? inbox.rows.length : 0));
  const count = fleetCount || (inbox.ready && inbox.rows.length ? inbox.rows.length : null) ||
    (!partial && scope.waiting?.state === 'answered' && scope.waiting.value.approvals !== undefined ? 0 : null);
  const refresh = () => { scope.refreshFleet(); void inbox.refresh(); };
  useLayoutEffect(() => { setMount(desk ? document.getElementById('throne-nav') : null); }, [desk]);
  const switchTo = (target: Mode) => {
    if (target === 'waiting' && mode !== target) refresh();
    setMode(target);
    drawer.current?.close();
  };
  const later = () => {
    const next = entry ? entries[entries.indexOf(entry) + 1] : entries[0];
    setPaused(!next); setActive(next?.key ?? null);
  };
  const choose = (row: ReviewEntry) => {
    setPaused(false);
    setActive(row.key);
    switchTo('waiting');
  };
  const modeButtons = (tabs: boolean) => (['timeline', 'waiting'] as const).map(key =>
    <Button key={key} variant="ghost" size="fit" role={tabs ? 'tab' : undefined}
      aria-selected={tabs ? mode === key : undefined} aria-pressed={tabs ? undefined : mode === key}
      onClick={() => switchTo(key)} onKeyDown={event => {
        if (tabs && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          event.preventDefault();
          const sibling = event.currentTarget.nextElementSibling ?? event.currentTarget.previousElementSibling;
          if (sibling instanceof HTMLElement) sibling.focus();
        }
      }}>
      <Icon name={key === 'timeline' ? 'history' : 'mail'} />
      {key === 'timeline' ? 'Timeline' : <>Waiting on you {count !== null && <span className="tm-count">{count}</span>}</>}
    </Button>);
  const rail = <div data-throne-rail="" className="tm-rail">
    <div className="tm-tabs" role="tablist" aria-label="Throne Room">
      {modeButtons(true)}
    </div>
    <div className="tm-panel" hidden={mode !== 'timeline'}>
      <Timeline chat={chat} inbox={inbox} showOlder={showOlder} live={() => { live(); drawer.current?.close(); }} />
    </div>
    <div className="tm-panel" hidden={mode !== 'waiting'}>
      <ModeHeader label="Review">
        {enabled && <Button variant="ghost" size="fit" disabled={inbox.busy} onClick={refresh}>Refresh</Button>}
      </ModeHeader>
      <div className="tm-list">
        {!scope.waiting && <p>Checking fleet…</p>}
        {scope.waiting?.state === 'failed' && <p>Fleet items unavailable</p>}
        {scope.waiting?.state === 'answered' && scope.waiting.value.approvals === undefined && <p>Permissions unavailable</p>}
        {scope.sessionsMissing && <p>Session questions and limits unavailable</p>}
        {scope.runsMissing && <p>Review caps unavailable</p>}
        {inbox.failed && <p>Flagged requests unavailable</p>}
        {inbox.ready && inbox.rows.length > 0 && <p>{inbox.rows.length} flagged by the Overlord{measured ? ' · ' + (entries.length - inbox.rows.length) + ' fleet' : ''}</p>}
        {count === 0 && <p>No open items</p>}
        {entries.map(row => <Button variant="ghost" size="fit" key={row.key} className="tm-row tm-decision"
          aria-current={entry?.key === row.key ? 'true' : undefined}
          onClick={() => choose(row)}>
          <span className="tm-glyph"><Icon name={row.approval ? 'shield' : row.request ? 'bot' : 'mail'} /></span>
          <span className="tm-summary" dir="auto">{row.title}</span>
          <span className="tm-meta">{row.request ? 'Flagged · ' : ''}{row.owner} · {row.questionId || row.limit || row.cap ? row.source : '#' + (row.request?.id ?? row.item?.id ?? row.approval?.id)}</span>
        </Button>)}
      </div>
      <a className="tm-all" href="/waiting">All fleet requests</a>
    </div>
  </div>;
  return <>
    {scope.context && createPortal(mode === 'waiting' && entry ? <section className="tm-facts">
      <h2>Decision context</h2>
      <dl>
        <dt>Source</dt><dd>{entry.source}</dd>
        <dt>{entry.approval ? 'Run' : 'Programme'}</dt><dd>{entry.owner}</dd>
        <dt>Raised</dt><dd>{entry.at > 0 ? stamp(entry.at) : 'Unknown'}</dd>
        <dt>Status</dt><dd>{entry.item?.stale ? 'Check freshness' : entry.approval?.ruled ? 'Ruled' : 'Needs you'}</dd>
      </dl>
    </section> : entries.length > 0 && <div className="tm-invite">
        <h2>Waiting on you</h2>
        {entries.slice(0, 3).map(row => <Button key={row.key} variant="ghost" size="fit" className="tm-preview" onClick={() => choose(row)}>
          <Icon name={row.approval ? 'shield' : row.request ? 'bot' : 'list-checks'} />
          <span><span className="tm-summary">{row.title}</span><span className="tm-meta">{row.owner}{(row.limit || row.questionId || row.cap) && ' · ' + row.source}</span></span>
          <Icon name="chevron-right" />
        </Button>)}
        <Button variant="ghost" size="fit" onClick={() => { setPaused(false); switchTo('waiting'); }}>
          <Icon name="mail" /> Review together · {entries.length} <Icon name="chevron-right" />
        </Button>
      </div>, scope.context)}
    {desk && mount && createPortal(rail, mount)}
    {!desk && scope.activity && createPortal(
      <div className="tm-mobile" role="group" aria-label="Throne Room views">
        {modeButtons(false)}
        <Button variant="ghost" size="fit" className="tm-open" aria-label="Activity list"
          aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <Icon name="layout-list" size={20} />
        </Button>
      </div>, scope.activity)}
    {!desk && <dialog ref={drawer} aria-label="Activity" className="tm-drawer"
      onClick={e => { if (e.target === drawer.current) drawer.current.close(); }}>
      <ModeHeader label="Activity">
        <Button variant="ghost" onClick={() => drawer.current?.close()}>Close</Button>
      </ModeHeader>
      {rail}
    </dialog>}
    <div className="tm-view" hidden={mode !== 'timeline'}>
      {children}
    </div>
    <div className="tm-view" hidden={mode !== 'waiting'}>
      <GuidedReview choose={choose} entry={entry} entries={entries} refresh={refresh} fleet={scope.waiting} inbox={inbox} chat={chat} later={later} back={() => switchTo('timeline')} />
    </div>
  </>;
}
