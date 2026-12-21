// The templates ccrc ships (flows design §6). Ring: L1 (data, imports only L0), context Coordination (C5).
//
// `ccrc@1` is DESCRIPTIVE: its prompts summarise today's method in one line each and say so, because
// nothing reads them before the engine wave, and a word-for-word copy of the skills' pinned clauses would
// be a second copy of that text. The wave that moves the method out of the skills ships it as `ccrc@2`,
// and an operator's copy of v1 then shows "template moved to v2".
//
// A plugin's templates never live here: this repository is public (§6). They are read from the package's own tree
// (`flows/<stem>.json`, D-9839) through the `packageTemplateFiles` port of `FlowsRouteOpts`. Kit wave 19 builds the format, its one
// reader (`packageTemplatesOf`) and the catalogue the doors consult. Kit wave 25 wires the source: `kit/templateSource.ts` reads the
// texts an install recorded, and answers `unreadable` rather than an empty list when it cannot.
import { FLOW_SCHEMA, readFlowFile, validateFlow, type FlowDoc, type FlowTemplateView } from '../../../shared/flows.js';

export type FlowTemplate = FlowTemplateView;

const DESCRIPTIVE = '(Descriptive in ccrc@1 — the running method is still the ccrc skills.) ';

const ccrc1: FlowDoc = {
  schema: FLOW_SCHEMA,
  title: 'ccrc',
  start: 'brainstorm',
  blocks: [
    { id: 'brainstorm', kind: 'skill', title: 'Brainstorm the spec', role: 'coordinator', skill: 'superpowers:brainstorming',
      prompt: `${DESCRIPTIVE}Turn the operator's ask into a written spec, asking before deciding.`, outcomes: ['done'], at: { x: 24, y: 96 } },
    { id: 'spec-approved', kind: 'gate', title: 'Spec approved', role: 'operator', gate: { kind: 'approval' },
      outcomes: ['approved', 'changes'], at: { x: 264, y: 96 } },
    { id: 'write-plan', kind: 'skill', title: 'Write the plan', role: 'coordinator', skill: 'superpowers:writing-plans',
      prompt: `${DESCRIPTIVE}Write the plan the waves follow, with its deviation ledger.`, outcomes: ['done'], at: { x: 504, y: 96 } },
    { id: 'open-wave', kind: 'protocol', title: 'Open the wave', role: 'coordinator', step: 'open-wave', outcomes: ['opened'], at: { x: 744, y: 96 } },
    { id: 'dispatch', kind: 'protocol', title: 'Dispatch the wave', role: 'coordinator', step: 'dispatch', outcomes: ['dispatched'], at: { x: 744, y: 270 } },
    { id: 'build', kind: 'skill', title: 'Build, test first', role: 'worker', skill: 'superpowers:subagent-driven-development',
      prompt: `${DESCRIPTIVE}Implement the wave's tasks of {{plan.path}}, a failing test first, then report wave-done.`,
      outcomes: ['done'], at: { x: 504, y: 270 } },
    { id: 'verify', kind: 'protocol', title: 'Wave done, re-measured', role: 'coordinator', step: 'verify', outcomes: ['verified'], at: { x: 264, y: 270 } },
    { id: 'review', kind: 'protocol', title: 'Review run', role: 'reviewer', step: 'review', outcomes: ['clean', 'findings'], at: { x: 24, y: 270 } },
    { id: 'merged', kind: 'gate', title: 'PR merged', role: 'coordinator', gate: { kind: 'pr-state', prState: 'merged' },
      outcomes: ['merged'], at: { x: 24, y: 450 } },
    { id: 'close-wave', kind: 'protocol', title: 'Close the wave', role: 'coordinator', step: 'close-wave', outcomes: ['next-wave', 'last'], at: { x: 264, y: 450 } },
    { id: 'end', kind: 'protocol', title: 'Programme ends', role: 'coordinator', step: 'end', outcomes: [], at: { x: 504, y: 450 } },
  ],
  edges: [
    { from: 'brainstorm', outcome: 'done', to: 'spec-approved' },
    { from: 'spec-approved', outcome: 'approved', to: 'write-plan' },
    { from: 'spec-approved', outcome: 'changes', to: 'brainstorm' },
    { from: 'write-plan', outcome: 'done', to: 'open-wave' },
    { from: 'open-wave', outcome: 'opened', to: 'dispatch' },
    { from: 'dispatch', outcome: 'dispatched', to: 'build' },
    { from: 'build', outcome: 'done', to: 'verify' },
    { from: 'verify', outcome: 'verified', to: 'review' },
    { from: 'review', outcome: 'findings', to: 'build' },
    { from: 'review', outcome: 'clean', to: 'merged' },
    { from: 'merged', outcome: 'merged', to: 'close-wave' },
    { from: 'close-wave', outcome: 'next-wave', to: 'open-wave' },
    { from: 'close-wave', outcome: 'last', to: 'end' },
  ],
};

export const FLOW_TEMPLATES: readonly FlowTemplate[] = [
  { id: 'ccrc', version: 1, title: 'ccrc', note: 'ccrc\'s own method: spec, plan, waves, review, merge. Descriptive in v1.', doc: ccrc1 },
];

/** A package's `flows/<stem>.json`, as a port hands it over: the package's name and version, the path inside its tree and the
 *  file's text. The port is the caller's (`FlowsRouteOpts.packageTemplateFiles`); this reader never touches a disk. */
export interface PackageTemplateFile { package: string; version: string; path: string; text: string }

/** What the `packageTemplateFiles` port answers (Kit W25): the files, or why the source cannot be read. The two are never one value:
 *  an unreadable source is not "no packages". */
export type PackageTemplateRead = { kind: 'read'; files: readonly PackageTemplateFile[] } | { kind: 'unreadable'; detail: string };

/** What a door that names a template asks: the catalogue over a source that read, or the source's own failure, carried unchanged. */
export type CatalogueRead = { kind: 'read'; catalogue: TemplateCatalogue } | { kind: 'unreadable'; detail: string };

/** The templates the doors consult: what could be taken, and what could not with each reason (never dropped silently). */
export interface TemplateCatalogue { templates: readonly FlowTemplate[]; skipped: readonly { id: string; reason: string }[] }

const STEM_RE = /^[a-z0-9-]{1,40}$/;
const PATH_RE = /^flows\/([^/]*)\.json$/;
const NOTE_MAX = 200;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The optional `template` key of a package's flow file (D-9839): a positive integer `version` (default 1) and a `note` of up to
 *  200 characters (default none). Anything else in it is a reason, not a default. */
function templateKeyOf(v: unknown): { version: number; note: string } | string {
  if (v === undefined) return { version: 1, note: '' };
  if (!isObj(v)) return 'the template key is not an object';
  let version = 1;
  if (v.version !== undefined) {
    if (typeof v.version !== 'number' || !Number.isSafeInteger(v.version) || v.version < 1) return 'template.version is not a positive integer';
    version = v.version;
  }
  let note = '';
  if (v.note !== undefined) {
    if (typeof v.note !== 'string' || v.note.length > NOTE_MAX) return `template.note is not text of up to ${NOTE_MAX} characters`;
    note = v.note;
  }
  return { version, note };
}

/** The templates packages contribute (D-9839, spec §6). Pure: each file is read as untrusted input, by the shared file reader (the
 *  byte cap, JSON, the shape) and then the validator, and one that does not read or breaks a rule is listed as skipped with its
 *  reason. The id is `<package>:<stem>`, which no built-in id can equal (they hold no `:`), and a second file of one id is skipped. */
export function packageTemplatesOf(files: readonly PackageTemplateFile[]): TemplateCatalogue {
  const templates: FlowTemplate[] = [];
  const skipped: { id: string; reason: string }[] = [];
  const taken = new Set<string>();
  for (const f of files) {
    const stem = PATH_RE.exec(f.path)?.[1] ?? '';
    const id = `${f.package}:${stem === '' ? f.path : stem}`;
    const skip = (reason: string): void => { skipped.push({ id, reason }); };
    if (!PATH_RE.test(f.path) || !STEM_RE.test(stem)) { skip(`the file name is not flows/<stem>.json with a stem of a-z, 0-9 and - (1 to 40): ${f.path}`); continue; }
    if (taken.has(id)) { skip('a second file of the same id: the first one is kept'); continue; }
    const read = readFlowFile(f.text);
    if (!read.ok) { skip(read.reason); continue; }
    // The shared reader sets the extra key aside; this one reads it (the text passed the byte cap, so parsing it again is bounded).
    const key = templateKeyOf((JSON.parse(f.text) as Record<string, unknown>).template);
    if (typeof key === 'string') { skip(key); continue; }
    const problems = validateFlow(read.doc);
    if (problems.length > 0) {
      const rules = [...new Set(problems.map((p) => p.rule))].sort((a, b) => a - b);
      skip(`the file breaks the flow rules (${rules.length === 1 ? 'rule' : 'rules'} ${rules.join(', ')}; first: ${problems[0]!.message})`);
      continue;
    }
    taken.add(id);
    templates.push({ id, version: key.version, title: read.doc.title, note: key.note, doc: read.doc, package: { name: f.package, version: f.version } });
  }
  return { templates, skipped };
}

/** The catalogue: ccrc's own templates first, then the packages'. */
export function templateCatalogueOf(files: readonly PackageTemplateFile[]): TemplateCatalogue {
  const packages = packageTemplatesOf(files);
  return { templates: [...FLOW_TEMPLATES, ...packages.templates], skipped: packages.skipped };
}

/** The catalogue over a port's answer (Kit W25): a source that could not be read stays unreadable, never an empty package list. */
export function templateCatalogueReadOf(read: PackageTemplateRead): CatalogueRead {
  return read.kind === 'read' ? { kind: 'read', catalogue: templateCatalogueOf(read.files) } : { kind: 'unreadable', detail: read.detail };
}

/** The only finder: the newest version of `id` by default, or exactly `version`. */
export function findTemplate(catalogue: TemplateCatalogue, id: string, version?: number): FlowTemplate | undefined {
  const all = catalogue.templates.filter((t) => t.id === id);
  if (version !== undefined) return all.find((t) => t.version === version);
  return all.reduce<FlowTemplate | undefined>((best, t) => (best === undefined || t.version > best.version ? t : best), undefined);
}
