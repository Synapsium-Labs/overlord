import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BareRow, Button, Character, Icon, Popover, PopoverContent, PopoverTrigger, StatusDot } from '@overlord/ui';
import { mirrorAppearance } from '../lib/appearance';
import { useFleetChrome } from '../fleet/FleetChrome';
import { useHeardSessions } from '../fleet/useHeard';
import { sessionLabel } from '../fleet/sessionLabel';
import { rowStateWord } from '../fleet/sessionFacts';
import { operatorAsk } from '../fleet/rollup';
import { useAuthLost } from '../lib/auth';
import { useCharacter, useSavedName } from '../lib/character';
import { navigate } from '../lib/router';
import { sessionPath } from '../lib/routes';
import { FaceMark } from './FaceMark';
import { useMood } from './useMood';
import './companion.css';

interface Desktop {
  start(x: number, y: number): void;
  move(x: number, y: number): void;
  end(): void;
  shape?(rects: Array<{ x: number; y: number; width: number; height: number }>): void;
  mouse(ignore: boolean): void;
  focus(): void;
}
const desktop = (window as Window & { overlordDesktop?: Desktop }).overlordDesktop;

interface PictureWindow {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}
const picture = (window as Window & { documentPictureInPicture?: PictureWindow }).documentPictureInPicture;

// Render the same React tree and fleet subscription into a browser-owned window.
// Only the console's styles and theme attributes travel with it.
function prepareWindow(pip: Window): () => void {
  const doc = pip.document;
  doc.title = 'Overlord';
  for (const sheet of document.styleSheets) {
    if (sheet.disabled) continue;
    // The companion starts at about:blank. Copy loaded rules in cascade order
    // rather than resolving the console's relative asset links there.
    try {
      const style = doc.createElement('style');
      style.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
      doc.head.append(style);
    } catch {
      if (!sheet.href) continue;
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      doc.head.append(link);
    }
  }
  const stopAppearance = mirrorAppearance(doc.documentElement);
  if (desktop) doc.documentElement.classList.add('desktop-overlay');
  let ignoring = false;
  const mouse = (event: MouseEvent) => {
    if (event.buttons || !desktop) return;
    const ignore = !(event.target as Element).closest('button, .companion-tasks p');
    if (ignore !== ignoring) {
      desktop.mouse(ignore);
      ignoring = ignore;
    }
  };
  // Linux lacks forwarded mouse moves, so ignoring the entire window would
  // strand the character. Give X11 only the two visible regions instead.
  const shape = desktop?.shape;
  let regions: ResizeObserver | undefined;
  if (shape) {
    const update = () => {
      const rects = Array.from(doc.querySelectorAll('.companion-tasks, .companion-controls'), el => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      });
      shape(rects);
    };
    regions = new ResizeObserver(update);
    // The controls move when the list folds but keep their size. Observe the
    // content-sized wrapper so a fold or an incoming task updates both regions.
    const content = doc.querySelector('.companion-content');
    if (content) regions.observe(content);
    update();
  } else if (desktop) pip.addEventListener('mousemove', mouse);
  return () => {
    stopAppearance();
    regions?.disconnect();
    pip.removeEventListener('mousemove', mouse);
  };
}

function Activity({ choose, floating = false }: { choose: (id: string) => void; floating?: boolean }): ReactNode {
  const { store } = useFleetChrome();
  const sessions = useHeardSessions(store);
  const connected = store(s => s.conn === 'open' && !s.linkLost);
  const rows = sessions?.filter(s => operatorAsk(s) || s.bucket === 'working')
    .sort((a, b) => Number(operatorAsk(b)) - Number(operatorAsk(a)) || (b.bucketSince ?? 0) - (a.bucketSince ?? 0));
  return (
    <div className="companion-tasks">
      {!connected && <p role="status">Reconnecting… Activity may be out of date.</p>}
      {!rows ? <p>Waiting for activity…</p> : rows.length === 0 && !floating && <p>No active sessions.</p>}
      {rows?.map(s => {
        const detail = operatorAsk(s) ? s.askSummary || 'Needs your input' : s.tasks?.active || rowStateWord(s);
        return (
          <BareRow key={s.id} data-ask={operatorAsk(s)} className="companion-task bg-raised"
            title={sessionLabel(s) + " · " + s.project + " · " + detail} onClick={() => choose(s.id)}>
            <StatusDot status={s.bucket} />
            <span className="companion-copy">
              <strong>{sessionLabel(s)}</strong>
              {!floating && operatorAsk(s) && <span className="text-status-attention-text">Needs you</span>}
              <span className="text-ink-secondary" title={detail}>{floating && operatorAsk(s) ? 'Needs you' : s.project} · {detail}</span>
              {!floating && s.tasks && s.tasks.total > 0 && (
                <>
                  <span className="companion-progress bg-surface" aria-hidden="true">
                    <span className="bg-phosphor" style={{ width: `${Math.min(100, 100 * s.tasks.done / s.tasks.total)}%` }} />
                  </span>
                  <span className="text-ink-secondary">{s.tasks.done} of {s.tasks.total} tasks done</span>
                </>
              )}
            </span>
            <Icon name="corner-down-left" />
          </BareRow>
        );
      })}
    </div>
  );
}

function FloatingActivity({ close }: { close: () => void }): ReactNode {
  const origin = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  function release() {
    if (origin.current) desktop?.end();
    origin.current = null;
  }
  const [expanded, setExpanded] = useState(true);
  const character = useCharacter();
  const name = useSavedName() ?? 'Overlord';
  const { mood, cause } = useMood();
  return (
    <div className="companion-window" onKeyDown={event => {
      if (desktop && event.key === 'Escape') close();
    }}>
      <div className="companion-content">
        {expanded && <Activity floating={!!desktop} choose={id => {
          if (desktop) desktop.focus();
          else window.focus();
          navigate(sessionPath(id));
        }} />}
        {desktop ? (
          <div className="companion-controls">
            <BareRow className="companion-close bg-surface" aria-label="Close floating window" onClick={close}>
              <Icon name="x" />
            </BareRow>
            <BareRow className="companion-drag" aria-expanded={expanded}
              aria-label={`${name}, ${expanded ? 'Hide' : 'Show'} activity. Drag to move.`} title="Click for tasks or drag to move"
              onPointerDown={event => {
                if (event.button !== 0 || !event.isPrimary) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                moved.current = false;
                origin.current = { x: event.screenX, y: event.screenY };
                desktop.start(event.screenX, event.screenY);
              }}
              onPointerMove={event => {
                const from = origin.current;
                if (!from || !event.isPrimary) return;
                if (Math.hypot(event.screenX - from.x, event.screenY - from.y) >= 5) moved.current = true;
                if (moved.current) desktop.move(event.screenX, event.screenY);
              }}
              onLostPointerCapture={release} onPointerCancel={release} onPointerUp={release}
              onClick={event => {
                if (!event.detail || !moved.current) setExpanded(!expanded);
              }}>
              <Character character={character} mood={mood} scale={2} label={cause} />
            </BareRow>
          </div>
        ) : (
          <BareRow className="companion-avatar" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <span className="companion-copy">
              <strong>{name}</strong>
              <span className="text-ink-secondary">{expanded ? 'Hide activity' : 'Show activity'}</span>
            </span>
            <Character character={character} mood={mood} scale={2} label={cause} />
          </BareRow>
        )}
      </div>
    </div>
  );
}

function TaskPopover(): ReactNode {
  const [open, setOpen] = useState(false);
  const [pip, setPip] = useState<Window | null>(null);
  const [copied, setCopied] = useState(false);
  const copyServer = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
    } catch { setCopied(false); }
  };
  const [failed, setFailed] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!pip) return;
    const closed = () => setPip(null);
    pip.addEventListener('pagehide', closed);
    const cleanup = prepareWindow(pip);
    return () => {
      cleanup();
      pip.removeEventListener('pagehide', closed);
      pip.close();
    };
  }, [pip]);
  async function float(): Promise<void> {
    if (!picture && !desktop) return;
    try {
      const win = desktop
        ? window.open('about:blank', 'overlord-activity', 'popup,width=360,height=420')
        : await picture!.requestWindow({ width: 360, height: 420 });
      if (!win) throw new Error('Window unavailable');
      if (!mounted.current) { win.close(); return; }
      setPip(win);
      setFailed(false);
      setOpen(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <BareRow className="companion-trigger" aria-label="Ongoing tasks" title="Ongoing tasks">
            {null}
          </BareRow>
        </PopoverTrigger>
        <PopoverContent aria-label="Ongoing tasks" align="start" className="companion-panel">
          <h2>Ongoing tasks</h2>
          <Activity choose={id => { setOpen(false); navigate(sessionPath(id)); }} />
          {desktop || picture ? (
            <Button variant="ghost" className="companion-toggle" onClick={() => pip ? setPip(null) : void float()}>
              <Icon name="app-window" />{pip ? 'Close floating window' : desktop ? 'Float on desktop' : 'Picture-in-picture'}
            </Button>
          ) : <p>Desktop floating windows are unavailable in this browser.</p>}
          {!desktop && <>
            <p>For a transparent character, paste this address into the Overlord desktop launcher.</p>
            <Button variant="ghost" className="companion-toggle" onClick={() => void copyServer()}>
              <Icon name="copy" />{copied ? 'Address copied' : 'Copy server address'}
            </Button>
            <p className="break-all select-all">{window.location.origin}</p>
          </>}
          {failed && <p role="alert">Could not open the floating window. Try again from the main console tab.</p>}
        </PopoverContent>
      </Popover>
      {pip && createPortal(<FloatingActivity close={() => setPip(null)} />, pip.document.body)}
    </>
  );
}

// The button overlays the artwork so its image name and mood remain independently accessible.
export function DeskCompanion(): ReactNode {
  const { store } = useFleetChrome();
  const blocked = store(s => s.blocked);
  const { lost } = useAuthLost();
  return (
    <span className="companion-anchor">
      <FaceMark />
      {!lost && !blocked && <TaskPopover />}
    </span>
  );
}
