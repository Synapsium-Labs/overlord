// TEMPORARY, test-only (host pairing, Refs #5568): the children's deny list a test expects from the installer it runs.
//
// The pair-step lands in order: this helper, then the installer's rows (ccd/install-session-hooks.sh), then the code
// that adds the same rows to `childDenyRules` (shared/api.ts). Between the second and the third, the installer writes
// three more verbs than `childDenyRules` names, so the cases that hold the deny file exactly equal to the list read
// their expected list here. The choice is made by the installer's digest alone, never by what the installer wrote:
// for the one reviewed next installer file the list is `childDenyRules` with the pair rows at their place, and for
// any other bytes it is `childDenyRules` unchanged. The code change deletes this file and restores every caller.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { CHILD_DENY_PATH_QUALIFIED, childDenyRules, commandNames } from '../../shared/api.js';

/** sha256 of the reviewed next installer file's bytes; any other bytes expect today's list. */
export const NEXT_INSTALLER_SHA256 = 'e7a87dbcc038248d4e829e635f3ddca08618ac22e3792e82369837574dc8fd87';

/** The installer writes the pair rows right after the ccrc verbs: 17 ccd verbs, 2 child-scope verbs, 7 ccrc verbs, x2 names. */
export const PAIR_INDEX = 52;

/** The rule the pair rows follow, checked so a moved list fails here rather than in a case. */
const PAIR_AFTER = 'Bash(overlord settings apply:*)';

/** The three pair sub-words, expanded as the installer's loop does: verb outer, name inner. */
export const PAIR_RULES: readonly string[] = ['pair preflight', 'pair status', 'pair connect']
  .flatMap((verb) => commandNames('ccrc').map((name) => `Bash(${name} ${verb}:*)`));

/** The exact deny list the installer at `installer` writes, for the roster's upstream id. */
export function expectedChildDeny(installer: string, upstreamId: string | null): readonly string[] {
  const base = childDenyRules(upstreamId);
  const digest = createHash('sha256').update(fs.readFileSync(installer)).digest('hex');
  if (digest !== NEXT_INSTALLER_SHA256) return base;
  if (base[PAIR_INDEX - 1] !== PAIR_AFTER) throw new Error(`childDenyNext: rule ${PAIR_INDEX - 1} is ${base[PAIR_INDEX - 1]}, not ${PAIR_AFTER}`);
  if (CHILD_DENY_PATH_QUALIFIED) throw new Error('childDenyNext: the path-qualified head forms are not expanded here');
  return [...base.slice(0, PAIR_INDEX), ...PAIR_RULES, ...base.slice(PAIR_INDEX)];
}
