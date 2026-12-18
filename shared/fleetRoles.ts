import type { SessionRole } from './api.js';
import type { CardRenderer } from './continuity-card.js';
import type { ProbeClass } from './continuity.js';

/** The fleet's role vocabulary and its one table (Overlord design spec §3.3.9, C49; the spec is
 *  `docs/superpowers/specs/2026-11-09-overlord-design.md`). Ring L0, context K: pure vocabulary, type-only
 *  imports of siblings, no runtime import. The L1 reader `roleOf` consumes this table.
 *
 *  Columns that ship with values now: `longLived` (Table 3.3.9a), `sessionRole`, the wire's view (`SessionRole`), a column
 *  read with one definition (`server/src/roleOf.ts#sessionRoleOfReading`): `coordinator` and `child`, and `overlord` for the
 *  Overlord's own row (Overlord wave 392, so its body never reads as a coordinator), `cardRenderer` (the card door piece of W1a,
 *  spec §3.3.3, C38 and C51): the renderer each role's card is drawn by; `auditor` and `replay` take `plain`,
 *  `probeSet` (the probe piece of W1a, spec §3.3.5, C41 and C52): the classes a role's probe rounds draw from, empty for
 *  a role that is not long-lived, and `launchProfile` (the launch-profile piece of W1a, spec §3.6 H1, §3.3.7 H14, §3.3.4 C39): the switches a
 *  role's sessions launch with. ccd reads it from `ccd/lib/launch-profiles.json`, a projection of this column held
 *  equal by `server/test/launch-profiles-file.test.ts`; a route field `profile` names the row a spawn applies.
 *
 *  `compactInstructions` (the compaction piece of W1a, spec §3.3.9 C51, §3.3.10 C53): the role's compaction text, read
 *  through `server/src/continuity/compaction.ts#compactInstructionsFor`. `auditor` and `replay` take `plain`'s. It
 *  reaches ccd and the hook as `compactText` in `ccd/lib/launch-profiles.json` (the same projection), so ccd types
 *  `/compact <text>` and history's PreCompact print carries it as a section, both only when the route carries
 *  `compactwindow` (decision compaction-text-follows-continuity). Each text is one line of printable ASCII, at most
 *  600 characters, with no quote character, backslash, `$` or `;` (tmux drops a trailing one), so it is typed as one
 *  literal send (instructions-one-line).
 *
 *  `timerCap` (the timers piece of W1a, spec Table 11.1b, C65): how many pending timers one session of the role may hold;
 *  the Overlord's 50 is used from W1.
 *
 *  Mail pace and the renewal triggers are not columns: they are L1 records keyed by role (spec
 *  §3.3.9, §11.1), built by their own pieces.
 *
 *  Derived-enumeration discipline (`SESSION_ROLE_MAP`'s idiom, `shared/api.ts#SessionRole`): the union
 *  first, the `Record` typed against it, so a missing row is TS2741 and a stray one TS2353. */
export type FleetRole = 'overlord' | 'auditor' | 'replay' | 'researcher' | 'worker' | 'reviewer' | 'coordinator' | 'plain';

/** One role's launch switches (spec §3.6, H1). Literals only: nothing here is a secret, and ccd puts them on an argv. */
export interface LaunchProfile {
  /** Environment set on the spawn line. Keys are `CLAUDE_CODE_*`; values are literals. */
  readonly env: Readonly<Record<string, string>>;
  /** Claude Code settings merged into the one `--settings` value after the fleet pins, so a profile pin wins. */
  readonly settings: Readonly<Record<string, boolean | string | number>>;
  /** Auto memory: `off` sets CLAUDE_CODE_DISABLE_AUTO_MEMORY=1; `switch` lets the Settings row decide (plain only, H14). */
  readonly autoMemory: 'off' | 'switch';
  /** Long-lived roles' compaction columns (C39), applied by ccd only when the route carries `compactwindow`, which
   *  the lane writes only while `continuity` is live. `settings` here merges after `settings` above. */
  readonly compaction: {
    readonly settings: Readonly<Record<string, boolean>>;
    /** The auto-compact point sits this many points of the window above the hard cap; negative: below it (a coordinator). */
    readonly aboveHardCapPts: number;
  } | null;
  /** The role's tool surface (spec §3.6 H1; index question 12, slug `launch-profile-gains-typed-surface`): `null` on
   *  every row but `overlord` and `researcher` (spec §3.9 C89). ccd renders it, whole or not at all, only when the route
   *  carries `profiledigest`. */
  readonly surface: LaunchSurface | null;
}

/** A surfaced role's tools (spec §3.6 H1, index question 12; §3.9 C89). Literals only; ccd puts them on an argv. ccd maps the
 *  `stagedSkills` and `memory` kinds to Claude Code's paths; this file names no path in Claude Code's layout. */
export interface LaunchSurface {
  /** `--tools`: the main thread's built-in tools. */
  readonly tools: readonly string[];
  /** `permissions.deny`, merged into the one `--settings`. */
  readonly deny: readonly string[];
  /** Built-ins a build offers whatever `--tools` names (`UNLISTED_BUILT_INS`), each also spread into `deny` (Overlord wave 402).
   *  The sandbox check holds one of them offered only while `deny` names that whole tool: offered, it can never run. Not
   *  rendered into the row, so the row's digest does not move with it. */
  readonly unlistedBuiltIns: readonly string[];
  /** `--agents`: the declared reader types, each with one tool and its model. Empty renders no `--agents` flag. */
  readonly readerTypes: Readonly<Record<string, { readonly description: string; readonly prompt: string;
    readonly model: 'sonnet'; readonly tools: readonly string[] }>>;
  /** The one tool server, under `--strict-mcp-config`. Its launch is the door process piece's. */
  readonly toolServer: 'door';
  /** `--setting-sources`. */
  readonly settingSources: readonly ('project' | 'local')[];
  /** The skills the session may list beside Claude Code's own. */
  readonly skills: readonly string[];
  /** Claude Code's own skills for a signed-in account (`SIGNED_IN_OWN_SKILLS`, Overlord wave 402): each held when loaded and never
   *  required, by exact name. The own-lists capture runs on an API-key account and never sees them. Not rendered into the row. */
  readonly signedInSkills: readonly string[];
  /** Skills ccd links into the workspace: the skill's name, and its target under `~/.cc-sessions`. */
  readonly stagedSkills: Readonly<Record<string, string>>;
  /** The workspace memory file ccd links: its target under `~/.cc-sessions`. */
  readonly memory: string;
  /** `claudeMdExcludes`, merged into the one `--settings` (#4932): globs of instruction files the start must not load, matched by
   *  Claude Code against absolute paths, an excluded file's `@` imports going with it. Workspace-independent, so the row stays one
   *  digest: each pattern names a file a directory above the workspace can hold and the workspace cannot (ccd refuses any
   *  `.claude` entry in it but the staged skills). Empty renders no key, so a row without a list keeps its digest. */
  readonly instructionExcludes: readonly string[];
  /** Built-in plugins kept off the start (D-9864): plugin id -> the tool server it registers. The row sets each id `false` in
   *  `enabledPlugins` and denies each server in `deniedMcpServers`, both merged into the one `--settings`. Empty renders neither
   *  key. */
  readonly pluginsOff: Readonly<Record<string, string>>;
  /** sha256 of the `memory` file (`ccd/lib/overlord-constitution.md`, `ccd/lib/researcher-constitution.md`), held equal to
   *  the file by `overlord-constitution.test.ts` and `researcher-surface.test.ts`. */
  readonly constitutionSha256: string;
  /** The constitution's one predecessor, or null for none (rebrand phase 3, slug `constitution-one-predecessor`). The launch row
   *  carries the constitution's path, not its sha, so a new constitution leaves the launch digest as it was, and a designated
   *  Overlord that started before an update still holds the old file. A start that loaded this sha reads engaged and
   *  install-behind, never unengaged: the soft `new-install` renewal restarts it on the new file at its next break, and the gate
   *  never refuses it at step 6 meanwhile. Any other sha still reads unengaged. */
  readonly constitutionPredecessorSha256: string | null;
}

/** The long-lived roles' compaction columns, idle compaction off in both. The Overlord's auto-compact point sits 10 points of
 *  the window above its hard cap (C39: renewal first). A coordinator's sits 10 points below it (coordinator unattended work
 *  C1-1, spec 2026-12-12 §9.1, D-9614: compaction first, the hard cap as the backstop), which amends C39 for that role. */
const LONG_LIVED_COMPACTION = {
  overlord: { settings: { idleCompaction: false }, aboveHardCapPts: 10 },
  coordinator: { settings: { idleCompaction: false }, aboveHardCapPts: -10 },
} as const;
/** Every compaction text ends with this sentence (C51: the summary ends with the history node). */
const COMPACT_TEXT_END = 'End the summary with the history node of this conversation and the line: check what you recall against ccrc history or the server before you act on it.';
/** What every role drops and follows (C51: tool output dropped, the operator's standing instructions followed). */
const COMPACT_DROP = 'Drop tool output, and follow any standing compaction instructions the operator gave.';
/** What a coordinator's summary keeps (C51); the overlord keeps the same and more. */
const COORDINATOR_KEEPS = 'every run id and its wave, each plan path and the step it is at, every claim id and path, every operator or Overlord ruling with its date, every open ask and item id';
/** What a worker's or a reviewer's summary keeps (C51). */
const WORKER_KEEPS = 'the plan path, the task and step, the failing test or command and its last output line, every deviation slug or number, and the branch tip sha';
const compactText = (label: string, keeps: string): string => `Compaction instructions (${label}): keep, verbatim, ${keeps}. ${COMPACT_DROP} ${COMPACT_TEXT_END}`;
/** `plain`'s text, which `auditor` and `replay` reuse. */
const PLAIN_COMPACT = compactText('plain', 'every id, path and sha you were given, and every instruction the operator gave, in its words');
/** File checkpointing off (D-9720), for every role nobody types into. Claude Code writes a `file-history-snapshot` record at
 *  each prompt carrying the session's whole tracked-file map, so a long-lived session's transcript grew without bound
 *  (measured: 2.19 GB in one transcript, 3,983 snapshots of about 278 KB), and every resume reads it back and every swap
 *  carries it. Its only use is `/rewind`, which no fleet session is given; ccrc reads no file history. `plain` keeps it,
 *  for an operator's own session; the Overlord and the research body edit nothing, so their rows stay as they are. */
const CHECKPOINTS_OFF = { CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING: '1' } as const;
/** Every short-lived role's profile: auto memory off and file checkpointing off (H14, D-9720). */
const MEMORY_OFF: LaunchProfile = { env: CHECKPOINTS_OFF, settings: {}, autoMemory: 'off', compaction: null, surface: null };
/** The instruction files of a directory above the workspace that the project source alone still loads (#4932): Claude Code walks
 *  the workspace's ancestors, so the account-level file in the home's `.claude` arrives as an ancestor's `.claude/CLAUDE.md`, with
 *  what it imports, and any ancestor's `.claude/rules/` with it. `.claude*` also takes an account's own config directory
 *  (`<home>/.claude<suffix>`), whose `CLAUDE.md` and `rules/` the project source drops today: the start never loads them if a
 *  source ever changes. A workspace's directory never starts with a dot, so neither can match its own `CLAUDE.md`. A plain
 *  `CLAUDE.md` or `CLAUDE.local.md` above the workspace is ccd's to refuse (its profile workspace check), since no
 *  workspace-independent pattern could take it without the workspace's own. */
const ANCESTOR_INSTRUCTION_EXCLUDES = ['**/.claude*/CLAUDE.md', '**/.claude*/rules/**'] as const;
/** Built-in tools Claude Code offers whatever `--tools` names, so only a deny rule keeps them off a surfaced role's list
 *  (D-9807): the fleet's current builds offer `EndConversation` to the Overlord's interactive start beside `--tools Agent,Skill`
 *  (every start report of 2026-12-15), and the sandbox check's closed tool list failed every Overlord start on it. A deny rule naming the whole tool takes it out
 *  of the offered list (measured on 2.1.348: `--tools Agent,Skill` with `Skill` denied offers `Task` alone). Claude Code has
 *  no deny-by-default rule for a built-in it adds later, so a new one fails the check closed until it is named here.
 *  NOT FOR `EndConversation` ON 2.1.351 (Overlord wave 402): the Overlord's start of 2026-12-17 on a signed-in account was still
 *  offered `EndConversation` while its settings denied it, so the deny keeps the tool from running but not off the offered list.
 *  Each name here is therefore also the surface's `unlistedBuiltIns`, which the sandbox check holds offered while the deny names
 *  it, and a built-in a later build adds still fails the check until it is named here. */
const UNLISTED_BUILT_INS = ['EndConversation'] as const;
/** Claude Code's own skills for a signed-in account (Overlord wave 402): the Overlord's start of 2026-12-17 on Claude Code 2.1.351
 *  listed these eight beside the own lists' twelve, under `--setting-sources project`, and the account's home supplied none of them
 *  (its enabled plugins hold none, and the user source is off). The own-lists capture runs on an API-key account, so it never
 *  lists them. The sandbox check holds each one when loaded and never requires it, by exact name, never a pattern; a skill a later
 *  build adds still fails the check until it is named here. `claude-approvals`, `eval-builder`, `schedule`, `ship-local` and
 *  `steward` are skills the build ships. The source of the three `artifact-*` names inside the build is UNMEASURED: the wave's read
 *  of the build was refused, and none of its built-in plugin ids is named for artifacts. */
const SIGNED_IN_OWN_SKILLS = ['artifact-capabilities', 'artifact-design', 'artifact-diagramming', 'claude-approvals', 'eval-builder',
  'schedule', 'ship-local', 'steward'] as const;
/** Built-in plugins kept off a surfaced start, each id with the tool server it registers (D-9864). The Overlord's last failed
 *  start (Claude Code 2.1.348) was offered `mcp__easel__chart` from a tool server `easel`, which the built-in plugin
 *  `cc-plugin-easel@builtin` (it ships inside the Claude Code binary and registers for a signed-in account) adds past
 *  `--setting-sources project` and `--strict-mcp-config`. Measured on 2.1.350 in the capture rig: `enabledPlugins` with the
 *  plugin's id set to `false` in `--settings` removes a built-in's registration (shown on `cc-plugin-diff@builtin`). The rig
 *  cannot make `easel` itself appear (its fixture is an API-key account), so proof on `easel` is owed to the first signed-in
 *  start. A row renders each id as `enabledPlugins: false` and each server as a `deniedMcpServers` entry. */
export const PLUGINS_OFF: Readonly<Record<string, string>> = { 'cc-plugin-easel@builtin': 'easel' };
/** The env switch beside `PLUGINS_OFF` (D-9864): `CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS=1` skips plugin tool-server discovery
 *  (measured on 2.1.350 in the capture rig, shown on a `--plugin-dir` plugin), so a plugin this table does not name yet
 *  registers no tool server on a surfaced start either. */
export const SKIP_PLUGIN_MCP_ENV = { CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS: '1' } as const;
/** The Overlord's surface (spec §3.6 H1, W0-15 to W0-19, the W0 results' proposals 1, 3 and 5): its doors' tools only,
 *  every other tool denied (the cron tools included, proposal 3), one reader type on `sonnet` with one read tool (C55),
 *  the project source alone, and the staged `ccrc-overlord` skill and the constitution, linked by ccd. */
const OVERLORD_SURFACE: LaunchSurface = {
  tools: ['Agent', 'Skill'],
  deny: ['Bash', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'WebSearch', 'SendMessage', 'ListAgents', 'Workflow',
    'CronCreate', 'CronList', 'CronDelete', ...UNLISTED_BUILT_INS],
  unlistedBuiltIns: UNLISTED_BUILT_INS,
  readerTypes: { 'overlord-reader': { description: 'Reads one record through the door and reports what it found',
    prompt: 'You read records through the door read tool and report what they say. You change nothing.',
    model: 'sonnet', tools: ['mcp__door__read'] } },
  toolServer: 'door',
  settingSources: ['project'],
  skills: ['ccrc-overlord'],
  signedInSkills: SIGNED_IN_OWN_SKILLS,
  stagedSkills: { 'ccrc-overlord': 'overlord-skill' },
  memory: 'lib/overlord-constitution.md',
  instructionExcludes: ANCESTOR_INSTRUCTION_EXCLUDES,
  pluginsOff: PLUGINS_OFF,
  constitutionSha256: '34b3082e41c247b9cf20c95142d182a87d8cdb9f6fe9a0b0d6789d3ace04ea18',
  // The constitution before the rebrand's phase 3 said ccrc where it now says Overlord. Drop this (null) once no start report
  // can carry it: once every designated Overlord has started again on the file above since the update that shipped it.
  constitutionPredecessorSha256: '18a4028e19ec73a4bfbe63917ad0288b093762c03f24a3aba0bee0187fea5ebb',
};
/** The Overlord's settings switches, which the research body shares (C89): workflows off, inbound peer messages refused,
 *  Remote Control off at start. */
const SURFACED_SETTINGS = { enableWorkflows: false, switchModelsOnFlag: true, skipDangerousModePermissionPrompt: true,
  crossSessionInbound: 'refuse', remoteControlAtStartup: false } as const;
/** The research body's surface (spec §3.9 C89; W2r PR 2, Task 10): the web search tool alone, and its three door tools
 *  (`question`, `fetch`, `submit`) through the one tool server; every other tool denied, the web fetch included, so a page
 *  is read only through the server's fetcher; no reader type, so no `--agents` flag; the project source alone; no skill;
 *  and the fixed researcher constitution as its workspace memory. It runs `sonnet`, never Fable: the profile has no model
 *  column, so the model is the lane's spawn route (PR 5). */
export const RESEARCHER_SURFACE: LaunchSurface = {
  tools: ['WebSearch'],
  deny: ['Bash', 'Read', 'Glob', 'Grep', 'Edit', 'Write', 'NotebookEdit', 'WebFetch', 'Agent', 'Skill', 'ToolSearch', 'Monitor',
    'Workflow', 'CronCreate', 'CronList', 'CronDelete', 'SendMessage', 'ListAgents', ...UNLISTED_BUILT_INS],
  unlistedBuiltIns: UNLISTED_BUILT_INS,
  readerTypes: {},
  toolServer: 'door',
  settingSources: ['project'],
  skills: [],
  signedInSkills: SIGNED_IN_OWN_SKILLS,
  stagedSkills: {},
  memory: 'lib/researcher-constitution.md',
  // None yet: the research body's start is measured on its own (the task note's follow-up), so this row renders no
  // `claudeMdExcludes` key. Its digest did change with `pluginsOff` below (D-9864), which every surfaced row carries.
  instructionExcludes: [],
  pluginsOff: PLUGINS_OFF,
  constitutionSha256: '02f0207f3d201ed1675f75aea304973fd401f7f2f57ec15033f6c245a9744f13',
  constitutionPredecessorSha256: null,
};

export interface FleetRoleRow {
  readonly longLived: boolean;
  /** The wire's view (`SessionRole`). */
  readonly sessionRole: SessionRole;
  /** The role's launch switches (`LaunchProfile`). */
  readonly launchProfile: LaunchProfile;
  /** The card's renderer (`server/src/continuity/card.ts#renderCard`). */
  readonly cardRenderer: CardRenderer;
  /** The role's compaction text (C51), read through `compactInstructionsFor`. */
  readonly compactInstructions: string;
  /** The classes a probe round draws from (`server/src/continuity/probes.ts#probeRound`). */
  readonly probeSet: readonly ProbeClass[];
  /** How many pending timers one session of the role may hold (the timers piece of W1a, spec Table 11.1b; slug
   *  timer-cap-is-a-role-column). A role that reads `undecided` is held to the least cap, 5. */
  readonly timerCap: number;
}

/** Keys in Table 3.3.9a's order. */
export const FLEET_ROLES: Readonly<Record<FleetRole, FleetRoleRow>> = {
  overlord: {
    longLived: true,
    sessionRole: 'overlord',
    launchProfile: {
      env: { CLAUDE_CODE_FORK_SUBAGENT: '0', CLAUDE_CODE_DISABLE_AGENT_VIEW: '1', CLAUDE_CODE_SUBAGENT_MODEL: 'sonnet',
        CLAUDE_CODE_SUBAGENT_MODEL_FORCE: '1', ...SKIP_PLUGIN_MCP_ENV },
      // `skipDangerousModePermissionPrompt`: Task 1's M3 measured no bypass dialog with it in `--settings` (proposal 5).
      // `crossSessionInbound`: the fleet pin carries it too, and the row says it itself (§3.6 H1).
      settings: SURFACED_SETTINGS,
      autoMemory: 'off', compaction: LONG_LIVED_COMPACTION.overlord, surface: OVERLORD_SURFACE,
    },
    cardRenderer: 'overlord',
    compactInstructions: compactText('overlord', `${COORDINATOR_KEEPS}, every mail you have not answered, every request id, and every operator message id you answered or owe an answer`),
    // Every class, spelled out rather than `PROBE_CLASSES`: this file takes only type imports of its siblings (the header).
    // `fleet-roles.test.ts` holds it equal to `PROBE_CLASSES`, and the `ProbeClass` type refuses a stray word (review 1999, F10).
    probeSet: ['fact', 'update', 'temporal', 'abstention', 'continuation', 'decision', 'contradiction', 'application', 'thread'],
    timerCap: 50,
  },
  auditor: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'plain',
    compactInstructions: PLAIN_COMPACT,
    probeSet: [],
    timerCap: 5,
  },
  replay: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'plain',
    compactInstructions: PLAIN_COMPACT,
    probeSet: [],
    timerCap: 5,
  },
  // The research body (spec §3.9 C89; W2r PR 2, Task 10): a child of the research lane, short-lived, with the null card, no
  // probes and the least timer cap. Nothing spawns one at this tip: the lane is PR 5's, and it stays dark until then. The
  // marketplace switch: without it the harness's start reaches Anthropic's downloads host, then GitHub over https and ssh, to
  // install the official plugin marketplace (measured in Task 14 on the capture rig; call 3258).
  researcher: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: { env: { CLAUDE_CODE_FORK_SUBAGENT: '0', CLAUDE_CODE_DISABLE_AGENT_VIEW: '1',
      CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1', ...SKIP_PLUGIN_MCP_ENV }, settings: SURFACED_SETTINGS,
      autoMemory: 'off', compaction: null, surface: RESEARCHER_SURFACE },
    cardRenderer: 'none',
    compactInstructions: compactText('researcher', 'the question id, every declared field and its type, and every source URL and span you have quoted'),
    probeSet: [],
    timerCap: 5,
  },
  worker: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'worker',
    compactInstructions: compactText('worker', WORKER_KEEPS),
    probeSet: [],
    timerCap: 5,
  },
  reviewer: {
    longLived: false,
    sessionRole: 'child',
    launchProfile: MEMORY_OFF,
    cardRenderer: 'reviewer',
    compactInstructions: compactText('reviewer', WORKER_KEEPS),
    probeSet: [],
    timerCap: 5,
  },
  coordinator: {
    longLived: true,
    sessionRole: 'coordinator',
    launchProfile: { env: CHECKPOINTS_OFF, settings: {}, autoMemory: 'off', compaction: LONG_LIVED_COMPACTION.coordinator, surface: null },
    cardRenderer: 'coordinator',
    // Coordinator unattended work M2-2 (spec §11.4): the act it was about to take and its ready steps survive a compaction, and
    // it takes that act next. In this argument, never in `COORDINATOR_KEEPS`, which the Overlord's text builds from too.
    compactInstructions: compactText('coordinator', `${COORDINATOR_KEEPS}, every mail you have not answered, the act you were about to take and every ready step, and take that act next`),
    probeSet: ['fact', 'temporal', 'abstention', 'continuation'],
    timerCap: 20,
  },
  plain: {
    longLived: false,
    sessionRole: 'coordinator',
    launchProfile: { env: {}, settings: {}, autoMemory: 'switch', compaction: null, surface: null },
    cardRenderer: 'plain',
    compactInstructions: PLAIN_COMPACT,
    probeSet: [],
    timerCap: 5,
  },
};

export const FLEET_ROLE_NAMES: readonly FleetRole[] = Object.keys(FLEET_ROLES) as FleetRole[];

/** The only way to narrow an untrusted value to a `FleetRole`, for a future reader of a persisted or wire value (Overlord W1a plan, open question 5). Derived from the table, so a new row is accepted with no edit here. */
export function isFleetRole(v: unknown): v is FleetRole { return typeof v === 'string' && (FLEET_ROLE_NAMES as readonly string[]).includes(v); }

/** The least `timerCap` of any role: the cap a session whose role reads `undecided` is held to (the timers piece of W1a,
 *  slug undecided-role-gets-the-least-cap). Derived from the table, so it follows a row's change. */
export const LEAST_TIMER_CAP: number = Math.min(...FLEET_ROLE_NAMES.map((r) => FLEET_ROLES[r].timerCap));
/** How many pending timers a session of `role` may hold: its row's `timerCap`, or `LEAST_TIMER_CAP` for `undecided`. */
export const timerCapOf = (role: FleetRole | 'undecided'): number => (role === 'undecided' ? LEAST_TIMER_CAP : FLEET_ROLES[role].timerCap);
