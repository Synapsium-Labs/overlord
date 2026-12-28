// Context C12 Kit, L1 (Kit W25, decision 8; shared with the Atlassian CLI's capture since Kit wave 23): how a step of the box's kit fetch
// refuses. `kitFetch.ts#runKitFetch` turns a `Refuse` into the state it answers; nothing else catches one.
import { isShowableName, type KitFetchRefusal } from '../../../shared/kitInstall.js';

export class Refuse extends Error {
  constructor(readonly refusal: KitFetchRefusal, readonly detail: string) { super(detail); }
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
/** A detail the frame reader takes: one line of at most 1000 characters, no control character. */
export const sayable = (s: string): string => s.replace(CONTROL, ' ').trim().slice(0, 1000);
/** A repository path the operator is shown in a detail: one that fails the shared showable rule (a bidi override, an invisible
 *  filler, an unassigned code point) is named by that fact, never echoed. */
export const showablePath = (p: string): string => (isShowableName(p) ? p : '(a path with an unshowable character)');
