// The terminal module of the box's own release (Kit wave 23 PR B, slice 3, task 9; spec
// docs/superpowers/specs/2026-12-23-kit-twg-test-box-design.md, section 5.1 "The terminal module"): `node-pty`'s compiled file, which the
// Atlassian CLI's sign-in needs and which the box's release lacks, because its dependencies are installed without install scripts.
//
// The install unit builds it from the release's own lockfile, as a pristine install is built, and its last step
// (`deploy/testbox/bin/install-post`) places it in the release tree with a note beside it. This file says where both stand, whether they
// are right for this release and this Node version, and when a build is due. The decision (`terminalDue`, `terminalEnded`) is pure; the
// service (`service.ts`) queues and runs the build.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { retryDelay, type InstallInput } from './pristine.js';

/** What the service is given to keep the module: the release tree it runs from, and whether the box holds a checked binary. */
export interface TerminalDeps {
  readonly tree: string;
  readonly held: () => boolean;
}

/** The package whose install builds the module. */
export const TERMINAL_PACKAGE = 'server';
/** The build's word in the queue and on the card. An install key is 64 hex characters, so it is never one. */
export const TERMINAL_KEY = 'terminal';
/** The build's inputs in the release tree: the package, its lockfile, the script its `postinstall` runs, and the folder the lockfile links. */
export const TERMINAL_INPUTS = [
  'server/package.json', 'server/package-lock.json', 'server/scripts/fix-node-pty-helper.mjs', 'agent/package.json',
] as const;

/** Where `node-pty` looks first, under the release tree. `install-post` holds the same path. */
export const terminalModuleOf = (tree: string): string => path.join(tree, 'server', 'node_modules', 'node-pty', 'build', 'Release', 'pty.node');
export const terminalNoteOf = (tree: string): string => `${terminalModuleOf(tree)}.json`;

/** The inputs' bytes, or null when one cannot be read. */
export function terminalInputs(tree: string): InstallInput[] | null {
  try { return TERMINAL_INPUTS.map((p) => ({ path: p, bytes: readFileSync(path.join(tree, p)) })); } catch { return null; }
}

/** Whether the module stands in the tree and its note names this release, this Node version and the file's own SHA-256. */
export function terminalStands(tree: string, release: string, node: string): boolean {
  try {
    const file = terminalModuleOf(tree);
    if (!lstatSync(file).isFile()) return false;
    const note = JSON.parse(readFileSync(terminalNoteOf(tree), 'utf8')) as Record<string, unknown>;
    return note['release'] === release && note['node'] === node && note['sha256'] === createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch { return false; }
}

/** A failed build: for which Node version, how it ended, and when it may be tried again. */
export interface TerminalFailure {
  readonly node: string;
  readonly exit: number;
  readonly attempts: number;
  readonly nextAttemptAt: number;
}

/** Whether a build is due: a binary is held, the module does not stand, and no failure under this Node version is still waiting. */
export function terminalDue(f: { held: boolean; stands: boolean; failure: TerminalFailure | null; node: string; now: number }): boolean {
  if (!f.held || f.stands) return false;
  return f.failure === null || f.failure.node !== f.node || f.failure.nextAttemptAt <= f.now;
}

/** What a build's end leaves: nothing after a success, one more attempt counted after a failure. */
export function terminalEnded(before: TerminalFailure | null, node: string, exit: number, now: number, retryMs: readonly number[]): TerminalFailure | null {
  if (exit === 0) return null;
  const attempts = (before?.node === node ? before.attempts : 0) + 1;
  return { node, exit, attempts, nextAttemptAt: now + retryDelay(retryMs, attempts) };
}
