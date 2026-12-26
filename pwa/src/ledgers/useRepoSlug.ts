// The programme's repository, read once from the project list (D-9977; moved from `EpicBody`, which drew the epic page's pull
// request evidence alone until the item page's references asked it too). Ring L4: a hook, it decides nothing; the per-row
// decision is `ledgerLinks.ts`'s (`repoSlugOf`, `measuredSlugsOf`).
import { useEffect, useMemo, useState } from 'react';
import type { ProjectRow } from '../../../shared/api';
import { loadProjects } from '../fleet/useProjectRows';
import { measuredSlugsOf, repoSlugOf } from './ledgerLinks';

/** What the project list says about repositories: `repoOf` answers a project's `owner/repo`, `measured` is every measured one. */
export interface RepoSlugs {
  readonly repoOf: (project: string | null) => string | null;
  readonly measured: readonly string[];
}

const NONE: readonly ProjectRow[] = [];

/** The project list read once per mount while `active` (an uncached `GET /api/projects`, never retried). Until a read has
 *  answered, and after one that failed, `repoOf` is null for every project and `measured` is empty. The answer is stable
 *  between reads, so a memo that depends on it recomputes only when the list arrives. */
export function useRepoSlugs(active: boolean): RepoSlugs {
  const [read, setRead] = useState<readonly ProjectRow[]>(NONE);
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    loadProjects().then(
      (answer) => { if (live) setRead(answer.projects); },
      () => { if (live) setRead(NONE); },
    );
    return () => { live = false; };
  }, [active]);
  return useMemo(() => ({ repoOf: (project) => repoSlugOf(read, project), measured: measuredSlugsOf(read) }), [read]);
}

/** `owner/repo` of the project's repository, from the project list's measured linking cell; null when none is known (the list
 *  unread, the project unknown, or its repository unmeasured). The list is read once per mount, once a project is named. */
export function useRepoSlug(project: string | null): string | null {
  return useRepoSlugs(project !== null).repoOf(project);
}
