// Whether the console's project listing can stand as the settings document's projects section (settings plan 2026-12-13,
// wave S4; review 6268's F1, call 6401). L1, context K: pure, no I/O. The composition root asks it of the walk
// `GET /api/projects` reads (`lifecycle.ts#listProjectsWalked`) and fills the readings' `ProjectsSource` port from its answer.
//
// The section is readable only when the registry was listed, the walk measured every slot, and no project folder went
// unread. A folder the walk could not list is a project the document cannot see, so a change to that project's keys must
// plan `unmeasured`, never "not in the live document: Add project". The whole section is unreadable then: the port names
// no project it could not read, so one unread folder makes every project line unmeasured until it can be read again.
export type ProjectsListingVerdict = { readonly readable: true } | { readonly readable: false; readonly why: string };

/** The listing as `listProjectsWalked` answers it, the three fields this verdict reads. */
export interface ProjectsListingRead {
  readonly registry: 'listed' | 'unlistable';
  readonly walk: 'measured' | 'unmeasured';
  readonly unreadable: readonly string[];
}

export function projectsListingVerdict(listed: ProjectsListingRead): ProjectsListingVerdict {
  if (listed.registry !== 'listed' || listed.walk !== 'measured') return { readable: false, why: 'the projects could not all be listed' };
  if (listed.unreadable.length > 0) {
    const n = listed.unreadable.length;
    return { readable: false, why: `${n} project folder${n === 1 ? '' : 's'} could not be read` };
  }
  return { readable: true };
}
