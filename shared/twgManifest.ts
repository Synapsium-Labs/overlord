// Context C12 Kit, L0 vocabulary (Kit wave 23, plan `docs/superpowers/plans/2026-12-19-kit-w23-twg-arm.md` Point 1; spec
// 2026-11-27 §5.1, K17): the pinned manifest of the gateway's `twg` arm, Atlassian through its own CLI.
//
// THE MANIFEST IS CCRC'S, PINNED, AND IT DENIES BY DEFAULT. A session's `twg` command sends its argv; the server parses it
// against this table into one named operation and typed inputs (D-9982), checks the grant, and builds a fresh argv from the
// typed inputs alone. Nothing outside `TWG_MANIFEST.ops` runs. A widening is a pull request that edits this table and its
// tests, and the operator approves it.
//
// Every path and option name below is the one wave 22's catalogue suggests. The pinned release's own contract (recorded on
// the test box, PR B) is checked against them before the row can go Live (`twgContractHolds`, `twgArmOf`): an operation the
// contract does not hold is dropped and named in the task note, never replaced by a guess.
//
// Data and one type-only import: the PWA may bundle this file. The grammars are declared here once; the one parser is
// `server/src/kit/twgPolicy.ts`.

import type { FleetRole } from './fleetRoles.js';

// ─── The pinned release ─────────────────────────────────────────────────────────────────────────────────────────────

/** What the server and the test box need of a pinned release: which build, its bytes, the four addresses they read, and the bytes
 *  of the distribution file (the server reads the binary and the policy; the test box the binary, the checksums and the
 *  distribution file). */
export interface TwgRelease {
  readonly version: string;
  readonly platform: string;
  readonly sha256: string;
  readonly addresses: { readonly binary: string; readonly checksums: string; readonly policy: string; readonly distribution: string };
  readonly distributionSha256: string;
}

/** The one `twg` release this manifest is written against (wave 22's measurement): its version, platform and SHA-256, and its
 *  addresses. The first three addresses were read out of the text of the binary with this SHA-256, never guessed
 *  (`docs/superpowers/programs/kit/kit-w23b-twg-test-box.md`). The distribution file's is not in that text: it was measured once,
 *  with its SHA-256, for slice 3, and the check compares both (D-10076). A wrong pin refuses the release, never passes it.
 *  A new release is a pull request that moves this pin and the manifest together, after the test box has checked it. */
export const TWG_RELEASE = {
  version: '1.5.0',
  platform: 'linux-x64',
  sha256: 'e3e2c8df73cc8f94c6a30f640acc668e7e0a201e5ad75ce4b9150985fe1173be',
  addresses: {
    binary: 'https://teamwork-graph.atlassian.com/cli/twg-linux-x64-v1.5.0',
    checksums: 'https://teamwork-graph.atlassian.com/cli/SHA256SUMS-v1.5.0',
    policy: 'https://teamwork-graph.atlassian.com/cli/manifest.json',
    distribution: 'https://teamwork-graph.atlassian.com/cli/candidates/1.5.0/npm-distribution-v1.5.0.json',
  },
  distributionSha256: '22fdbf510ec6c114e52b42034ed5c501fe99916345071640dae98b1ec0ea2742',
} as const satisfies TwgRelease;

/** The npm registry's copy of the same release, and the registry's public signing key that both of its signatures name (its other
 *  published key expired in 2025 and is not pinned). The test box's release check (slice 3) reads them; nothing on the server asks
 *  the registry. */
export const TWG_REGISTRY = {
  package: '@atlassian/twg-cli-linux-x64',
  version: '1.5.0',
  key: {
    id: 'SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U',
    type: 'ecdsa-sha2-nistp256',
    spki: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEY6Ya7W++7aUPzvMTrezH6Ycx3c+HOKYCcNGybJZSCJq/fd7Qa8uuAKtdIkUQtQiEKERhAmE5lMMJhP8OkDOa2g==',
  },
} as const;

// ─── Input types ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** One input type's grammar. A `pattern` is matched whole; an `integer` is decimal digits in its range; a `text` is UTF-8 of at
 *  most `maxBytes`, with no NUL and no control byte (a newline only where `newlines`); a `list` is comma-separated items, each
 *  matching `item`, at most `maxItems`. */
export type TwgGrammar =
  | { readonly kind: 'pattern'; readonly re: RegExp }
  | { readonly kind: 'integer'; readonly min: number; readonly max: number }
  | { readonly kind: 'text'; readonly maxBytes: number; readonly newlines: boolean }
  | { readonly kind: 'list'; readonly item: RegExp; readonly maxItems: number };

/** The input types, one grammar each (plan Point 1). */
export const TWG_INPUT_TYPES = {
  'issue-key': { kind: 'pattern', re: /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]{0,8}$/ },
  'project-key': { kind: 'pattern', re: /^[A-Z][A-Z0-9_]{1,9}$/ },
  'page-id': { kind: 'pattern', re: /^[1-9][0-9]{0,19}$/ },
  'space-id': { kind: 'pattern', re: /^[1-9][0-9]{0,19}$/ },
  'space-key': { kind: 'pattern', re: /^[A-Za-z0-9~]{1,255}$/ },
  limit: { kind: 'integer', min: 1, max: 100 },
  // An opaque page token: base64-like, at most 512 bytes, never beginning with a path or option character. Staging (§4.4)
  // checks the real tokens against it; a narrower grammar than the service's refuses `twg-input-refused`, never runs. A value
  // that holds `://` anywhere, or begins with `https:`, `http:` or `file:` in any letter case, is refused.
  cursor: { kind: 'pattern', re: /^(?!.*:\/\/)(?!(?:https?|file):)[A-Za-z0-9][A-Za-z0-9+/=_.:~-]{0,511}$/i },
  query: { kind: 'text', maxBytes: 2000, newlines: false },
  text: { kind: 'text', maxBytes: 32 * 1024, newlines: true },
  name: { kind: 'text', maxBytes: 255, newlines: false },
  'field-list': { kind: 'list', item: /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/, maxItems: 50 },
} as const satisfies Record<string, TwgGrammar>;
export type TwgInputType = keyof typeof TWG_INPUT_TYPES;

/** One input of an operation: its name (the key it rides under in the typed inputs and the journal), its type, whether it is
 *  required, and where it sits on the command line: `flag` is the option's long name (`--jql`), or null for a positional, which
 *  sits after the path in the order the operation declares. */
export interface TwgInput {
  readonly name: string;
  readonly type: TwgInputType;
  readonly required: boolean;
  readonly flag: `--${string}` | null;
}

// ─── Roles ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The pin roles a read is granted to (plan Point 1: "every role"). A coordinator is minted `plain` (K12), so it is not listed;
 *  a role absent from an operation's grant is refused `twg-role-refused`. A hand run is no pin role: it reads and never writes
 *  (`hand-write-refused`), decided from `write`, not listed here. */
export const TWG_READ_ROLES = ['worker', 'reviewer', 'plain', 'overlord', 'auditor', 'replay'] as const satisfies readonly FleetRole[];
export type TwgGrantRole = (typeof TWG_READ_ROLES)[number];

// ─── Operations ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** One named operation: its `twg` path, whether it writes, the roles granted, and its typed inputs. */
export interface TwgOp {
  readonly path: readonly string[];
  readonly write: boolean;
  readonly roles: readonly TwgGrantRole[];
  readonly inputs: readonly TwgInput[];
}

const pos = (name: string, type: TwgInputType, required = true): TwgInput => ({ name, type, required, flag: null });
const opt = (name: string, type: TwgInputType, required = false): TwgInput => ({ name, type, required, flag: `--${name}` });
const PAGE = [opt('limit', 'limit'), opt('cursor', 'cursor')] as const;
const READ = TWG_READ_ROLES;

/** The first allow-list (plan Point 1's table): eleven reads and three writes. Every exclusion of wave 22's condition 4 is
 *  absent, and `TWG_EXCLUDED_WORDS` names each kind so a test can hold it absent. */
export const TWG_OPS = {
  'jira.workitem.get': { path: ['jira', 'workitem', 'get'], write: false, roles: READ, inputs: [pos('key', 'issue-key'), opt('fields', 'field-list')] },
  'jira.workitem.search': { path: ['jira', 'workitem', 'search'], write: false, roles: READ, inputs: [opt('jql', 'query', true), ...PAGE] },
  'jira.workitem.comments': { path: ['jira', 'workitem', 'comment', 'list'], write: false, roles: READ, inputs: [pos('key', 'issue-key'), ...PAGE] },
  'jira.workitem.transitions': { path: ['jira', 'workitem', 'transition', 'list'], write: false, roles: READ, inputs: [pos('key', 'issue-key')] },
  'jira.project.list': { path: ['jira', 'project', 'list'], write: false, roles: READ, inputs: [...PAGE] },
  'jira.project.get': { path: ['jira', 'project', 'get'], write: false, roles: READ, inputs: [pos('project', 'project-key')] },
  'confluence.page.get': { path: ['confluence', 'page', 'get'], write: false, roles: READ, inputs: [pos('page', 'page-id')] },
  'confluence.page.search': { path: ['confluence', 'page', 'search'], write: false, roles: READ, inputs: [opt('cql', 'query', true), ...PAGE] },
  'confluence.page.children': { path: ['confluence', 'page', 'children'], write: false, roles: READ, inputs: [pos('page', 'page-id'), ...PAGE] },
  'confluence.page.comments': { path: ['confluence', 'page', 'comment', 'list'], write: false, roles: READ, inputs: [pos('page', 'page-id'), ...PAGE] },
  'confluence.space.list': { path: ['confluence', 'space', 'list'], write: false, roles: READ, inputs: [...PAGE] },
  'jira.workitem.comment.add': {
    path: ['jira', 'workitem', 'comment', 'add'], write: true, roles: ['worker', 'plain'],
    inputs: [pos('key', 'issue-key'), opt('body', 'text', true)],
  },
  'jira.workitem.create': {
    path: ['jira', 'workitem', 'create'], write: true, roles: ['plain'],
    inputs: [opt('project', 'project-key', true), opt('type', 'name', true), opt('summary', 'name', true), opt('description', 'text')],
  },
  'jira.workitem.transition': {
    path: ['jira', 'workitem', 'transition'], write: true, roles: ['plain'],
    inputs: [pos('key', 'issue-key'), opt('to', 'name', true)],
  },
} as const satisfies Record<string, TwgOp>;
export type TwgOpName = keyof typeof TWG_OPS;
export const TWG_OP_NAMES = Object.keys(TWG_OPS) as TwgOpName[];

/** The guard over the table: a string is an operation when the table holds it as its own key. */
export const isTwgOpName = (v: unknown): v is TwgOpName => typeof v === 'string' && Object.hasOwn(TWG_OPS, v);

/** The services a path may head with: Jira and Confluence only. Every other service is refused by default. */
export const TWG_SERVICES = ['jira', 'confluence'] as const;

/** The manifest: its id (every journal row carries it, and the staging record is kept per id), the pinned release and the
 *  operations. A change to any operation, to an input's grammar or to the release is a new id. */
export const TWG_MANIFEST = { v: 1, id: 'twg-manifest-2', release: TWG_RELEASE, ops: TWG_OPS } as const;

// ─── What the server says to twg ────────────────────────────────────────────────────────────────────────────────────

/** The words the server adds to every operation's run, after the path and the inputs, and nothing else (plan Point 1): JSON on
 *  stdout and no output summary, so no read is written to a file. */
export const TWG_SERVER_ARGS = ['-o', 'json', '--output-summary', 'none'] as const;

/** The caller's output options the parser accepts and drops, because the server sets JSON itself. Any other global option is
 *  refused. Each form is the whole word or word pair. */
export const TWG_CALLER_OUTPUT_FORMS = [['-o', 'json'], ['--output', 'json'], ['-o=json'], ['--output=json']] as const;

/** The server's own acts, each a fixed argv: the sign-in (under the pty), the sign-out and the Check. With the manifest's
 *  operations they are the only heads `twgArgvOf` ever builds (plan Point 2). */
export const TWG_SERVER_ACTS = {
  login: ['login'],
  logout: ['logout'],
  refresh: ['auth', 'refresh'],
} as const;
export type TwgServerAct = keyof typeof TWG_SERVER_ACTS;

/** The help forms the server answers from the manifest, never by running the binary: `twg --help`, `twg help`, `twg -h`, and an
 *  operation's path followed by one of `TWG_HELP_FLAGS`. Every other help form (`help describe`, `help-map`) is refused. */
export const TWG_HELP_FLAGS = ['--help', '-h'] as const;

// ─── Excluded, named (wave 22's condition 4) ────────────────────────────────────────────────────────────────────────

/** First words no operation's path takes: the control plane, the hidden commands, organisation administration and every
 *  Bitbucket leaf. Named so a reviewer can check each is absent and stays absent; the parser refuses them as it refuses any
 *  word outside the table. */
export const TWG_EXCLUDED_HEADS = [
  'login', 'logout', 'auth', 'whoami', 'doctor', 'consent', 'setup', 'upkeep', 'upgrade', 'uninstall', 'skills', 'help-map',
  'help', 'env', 'completion', 'cache', 'submit-feedback', 'session-transcript', 'memory', 'memory-session', 'admin',
  'bitbucket', 'artifacts', 'loom',
] as const;

/** Words no operation's path holds anywhere: every resource delete, access grants and revocations, invitations and
 *  suspensions, a merge and a pipeline run. */
export const TWG_EXCLUDED_WORDS = ['delete', 'grant', 'revoke', 'invite', 'suspend', 'merge', 'pipeline', 'run', 'permission', 'role', 'group'] as const;

/** Every file-bearing option of wave 22's 6c. A word naming one is refused `twg-file-refused` before anything runs. */
export const TWG_FILE_OPTIONS = [
  '--variables-file', '--input-file', '--body-file', '--description-file', '--answers-file', '--attributes-file', '--text-file',
  '--edits-file', '--file', '--file-map', '--transcript', '--path', '--output-path', '--out', '--sqlite-file', '--filename',
  '--output-file',
] as const;

/** The value prefixes refused `twg-file-refused`: a value that reads as a path or as stdin. A value that is exactly `-` is stdin. */
export const TWG_PATH_PREFIXES = ['@', '/', '~', './', '../'] as const;

/** The environment names the runner never sets (call 3335 and wave 22's condition 1): the three token variables and every name
 *  that would change what `twg` does or where it reports. The runner builds its environment from nothing, so none can reach
 *  the binary; a test sets each in the server's own environment and proves it absent from the fixture's. */
export const TWG_FORBIDDEN_ENV = [
  'TWG_TOKEN', 'TWG_USER', 'TWG_OAUTH_ACCESS_TOKEN', 'TWG_AGENT_DEFAULTS', 'TWG_CUSTOM_HEADERS', 'TWG_SECRET_STORE', 'TWG_DEBUG',
  'TWG_UPDATE_MANIFEST_URL', 'TWG_COMMAND_SURFACE_RESTRICTION', 'TWG_SKILLS_DIR', 'TWG_BACKGROUND_UPDATE_CHECK',
] as const;

/** The environment's names, exactly (ruling A1: wave 22's condition 1, and nothing more). `twgEnvOf` builds these seven and no
 *  other; adding one is a widening the operator approves. */
export const TWG_ENV_NAMES = ['PATH', 'LANG', 'HOME', 'TMPDIR', 'DO_NOT_TRACK', 'TWG_CONFIG_DIR', 'TWG_CACHE_DIR'] as const;
export type TwgEnvName = (typeof TWG_ENV_NAMES)[number];
