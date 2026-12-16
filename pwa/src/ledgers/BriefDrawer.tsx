// The brief drawer (programme console C5; spec 2026-12-15 §5.3a; D-9809). A ticket's name opens the ticket: the bound Linear
// issue in a new tab when its binding has an address (`ticketTargetWords.ts#ticketTargetOf`; C7 adds Jira and Keryx), else
// this drawer, with the brief its run was dispatched with. A brief is mail stored on the server, not a repository file, so it
// opens here rather than in the Docs reader (D-9809), drawn as plain text, never Markdown or HTML: it is a coordinator's text. A ticket no run has carried yet shows the plan's text
// for it. A binding that stands but cannot be opened says so above the brief, so the name is never a dead link.
//
// Ring L4: one read of the run's record per opening (`GET /api/runs/:id/record`'s `brief`); the words are `liveChipWords.ts`'.
import { useEffect, useState, type ReactNode } from 'react';
import { Sheet } from '@overlord/ui';
import type { RunRecordAnswer } from '../../../shared/api';
import { api } from '../lib/api';
import { BRIEF_WORDS as W } from './liveChipWords';
import { Fact } from './RunDrawer';

/** What the drawer opens on: the ticket's plan text, the run it names (or null), and the binding's note. */
export interface BriefTarget {
  readonly key: string;
  readonly title: string;
  readonly epic: string | null;
  readonly checkpoint: string | null;
  readonly runId: number | null;
  readonly note: string | null;
}

type BriefRead = { readonly kind: 'reading' } | { readonly kind: 'failed' } | { readonly kind: 'ok'; readonly brief: RunRecordAnswer['brief'] };

const readRecordDefault = (id: number): Promise<RunRecordAnswer> => api.runRecord(id);

export function BriefDrawer({ target, onClose, readRecord = readRecordDefault }: {
  target: BriefTarget | null; onClose: () => void; readRecord?: (id: number) => Promise<RunRecordAnswer>;
}): ReactNode {
  const runId = target?.runId ?? null;
  const [held, setHeld] = useState<{ runId: number; read: BriefRead } | null>(null);
  useEffect(() => {
    if (runId === null) return undefined;
    let live = true;
    setHeld({ runId, read: { kind: 'reading' } });
    readRecord(runId).then((a) => { if (live) setHeld({ runId, read: { kind: 'ok', brief: a.brief } }); },
      () => { if (live) setHeld({ runId, read: { kind: 'failed' } }); });
    return () => { live = false; };
  }, [runId, readRecord]);
  if (target === null) return null;
  const read: BriefRead = held !== null && held.runId === runId ? held.read : { kind: 'reading' };
  return (
    <Sheet open onClose={onClose} title={W.title(target.key)} size="md">
      <div className="brief-drawer" data-brief={target.key}>
        <p className="brief-title">{target.title}</p>
        {target.note !== null && <p className="wl-note" role="note">{target.note}</p>}
        {runId === null || (read.kind === 'ok' && (read.brief === null || read.brief === undefined))
          ? (
            <>
              <p className="wl-note">{runId === null ? W.noRun : W.noBrief(runId)}</p>
              <dl className="rdw-facts">
                {target.epic !== null && <Fact label={W.epic}>{target.epic}</Fact>}
                {target.checkpoint !== null && <Fact label={W.checkpoint}>{target.checkpoint}</Fact>}
              </dl>
            </>
          )
          : read.kind === 'ok' && read.brief !== null && read.brief !== undefined
            ? (
              <>
                <p className="wl-note">{W.from(runId)}</p>
                <pre className="brief-body">{read.brief.body}</pre>
              </>
            )
            : <p className="wl-note" role={read.kind === 'failed' ? 'alert' : 'status'}>{read.kind === 'failed' ? W.failed : W.reading}</p>}
      </div>
    </Sheet>
  );
}
