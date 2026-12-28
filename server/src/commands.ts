import type { Deps } from './deps.js';
import { readSessionRecord } from './registry.js';
import type { LiveState } from './livestate.js';
import { referenceSkillReader } from './transcript/referenceSkillReader.js';
import { configDirFor } from './configDir.js'; // D-5896: the pure join, not the config reader
import type { SlashCommand } from '../../shared/api.js';

export { parseSkillListing } from './transcript/referenceSkillReader.js';

/** Built-in slash commands, most-used first (compact / effort / model lead). */
export const BUILTINS: SlashCommand[] = [
  { name: 'compact', desc: 'Summarize the conversation to free up context', kind: 'builtin' },
  { name: 'effort', desc: 'Set reasoning effort — low / medium / high / xhigh / ultracode', kind: 'builtin' },
  { name: 'model', desc: 'Switch the model', kind: 'builtin' },
  { name: 'clear', desc: 'Start a fresh conversation (saves the current one)', kind: 'builtin' },
  { name: 'context', desc: 'Show context-window usage', kind: 'builtin' },
  { name: 'cost', desc: 'Show token cost for this session', kind: 'builtin' },
  { name: 'resume', desc: 'Resume a previous conversation', kind: 'builtin' },
];

export type LiveStateReader = (configDir: string, pid: number) => Promise<LiveState | null>;
export type SessionSkillReader = (scope: Readonly<{
  id: string;
  configDir: string;
  workdir: string;
  uuid: string;
}>) => Promise<SlashCommand[]>;

/** The server selects the reader. Its answer, including an empty list, is final. */
export async function sessionCommands(
  deps: Deps,
  id: string,
  readLive: LiveStateReader,
  readSkills: SessionSkillReader = referenceSkillReader(deps.io, deps.tmux, readLive),
): Promise<{ builtins: SlashCommand[]; skills: SlashCommand[] }> {
  const read = await readSessionRecord(deps.io, deps.cfg, id);
  if (read.kind !== 'found') return { builtins: BUILTINS, skills: [] };
  const { wrapper, workdir, uuid } = read.record;
  const configDir = configDirFor(deps.cfg, wrapper);
  const skills = configDir ? await readSkills({ id, configDir, workdir, uuid }) : [];
  return { builtins: BUILTINS, skills };
}
