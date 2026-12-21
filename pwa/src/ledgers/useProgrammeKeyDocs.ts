// A programme's key documents, read (desktop polish wave 239, moved here unchanged in wave 242; the Docs reader's hand-over for
// the programme card, design 2026-12-03 section 7). Ring L4: the one read hook. `programmeDocsWords.ts` decides the project, the
// ask again and what each read draws; this file reads. Two readers draw it: the programme screen's key documents panel
// (`ProgrammeDocsPanel.tsx`, under the Work map's goals) and the session Overview card's Docs section
// (`inspector/OverviewDocsSection.tsx`, wave 242). Each holds one read of its own, above whatever it folds.
//
// THE READ. The Docs reader's programme read, through its own client (`api.docs.programme`), always at the default view, shaped
// by the reader's helper (`programmeKeyDocs`, `shared/docs.ts`). One read when the holder mounts (or the programme or its
// project changes) and one more on each new `epoch`, and no polling. A `programme-elsewhere` failure that names a project is
// asked again once, in that project, and the second answer is shown whatever it is.
//
// DISPLAY ONLY. This is the one coordination-context file on the single-definition guard's display list for the Docs reader's
// ledger list: it reads the documents for display, and nothing decides a run, a gate, an ask or a mail from them.
import { useEffect, useState } from 'react';
import { programmeKeyDocs } from '../../../shared/docs';
import type { DocsProgrammeAnswer } from '../docs/failures';
import { programmeWordOf } from '../docs/programmeList';
import { api } from '../lib/api';
import { askAgainIn, type KeyDocsRead } from './programmeDocsWords';

/** One programme read in one project, at the default view. A test hands its own. */
export type KeyDocsReader = (project: string, slug: string) => Promise<DocsProgrammeAnswer>;
const readKeyDocs: KeyDocsReader = (project, slug) => api.docs.programme(project, slug, null);

const READING: KeyDocsRead = { s: 'reading' };
const NO_PROJECT: KeyDocsRead = { s: 'no-project' };
const MALFORMED: KeyDocsRead = { s: 'failed', word: programmeWordOf({ s: 'unexpected-response', status: 200, contentType: 'application/json' }) };

/** An answer as the panel holds it: the helper's shape for an ok answer, or the word of a not-ok one. */
function readOf(answer: DocsProgrammeAnswer): KeyDocsRead {
  if (answer.s !== 'ok') return { s: 'failed', word: programmeWordOf(answer) };
  const view = programmeKeyDocs(answer.value);
  return view.ok ? { s: 'shown', view } : { s: 'failed', word: view.failure.failure };
}

/** The programme's key documents. `ready` is false until the screen has heard everything the project choice reads: the runs,
 *  and with no home project the sessions and the programmes row (answered in any way), so the project is known or known to be
 *  missing, and the panel says reading until then; `epoch` is the screen's Refresh count. A Refresh keeps the last answer drawn until the new one arrives; an answer
 *  read for another programme or project is never drawn. */
export function useProgrammeKeyDocs({ slug, project, ready, epoch, reader = readKeyDocs }: {
  slug: string; project: string | null; ready: boolean; epoch: number; reader?: KeyDocsReader;
}): KeyDocsRead {
  const [held, setHeld] = useState<{ at: string; read: KeyDocsRead } | null>(null);
  const at = `${slug}\n${project ?? ''}`;
  useEffect(() => {
    if (!ready || project === null) return;
    let live = true;
    void (async () => {
      let answer: DocsProgrammeAnswer;
      try {
        answer = await reader(project, slug);
        const again = answer.s === 'failed' ? askAgainIn(answer.body, 1) : null;
        // Asked again only while this read is still the panel's: an unmounted panel, or one moved to another programme,
        // project or Refresh, sends nothing more.
        if (again !== null) {
          if (!live) return;
          answer = await reader(again, slug);
        }
      } catch {
        // The client never throws for a failure; a throw is the link's, and reads as one.
        answer = { s: 'unreachable' };
      }
      let read: KeyDocsRead;
      try {
        read = readOf(answer);
      } catch {
        // An ok answer the helper cannot shape (a malformed programme) is a failed read with the client's word for an answer
        // it cannot read, never a panel left reading for good.
        read = MALFORMED;
      }
      if (live) setHeld({ at, read });
    })();
    return () => { live = false; };
  }, [at, slug, project, ready, epoch, reader]);
  if (!ready) return READING;
  if (project === null) return NO_PROJECT;
  return held !== null && held.at === at ? held.read : READING;
}
