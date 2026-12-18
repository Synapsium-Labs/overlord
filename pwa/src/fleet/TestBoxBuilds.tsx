// D-8289 (plan docs/superpowers/plans/2026-11-11-new-build-capture.md): Settings › Automation › Test box's list of Claude Code
// builds and their capture verdicts. A build is trusted only when the test box captured its hook and status-file output and
// the replay tests passed; children on any other build are refused approvals. The list reads `GET /api/testbox/builds` through
// the one wire reader (`readClaudeBuildRecords`) once a minute, and a failed build carries the replay output behind a
// disclosure and the operator's one act, **Capture again** (`POST /api/testbox/builds/capture`), whose answer is the re-read
// list.
//
// NOTHING SENT IS SAID AS SUCH. A build the queue tried while no test box answered, or while the box had no capture runner,
// says it was not sent (the row's `notSent`), never "sent N times"; and when the queue's newest try at a build a session runs
// sent nothing (`captureBlockedBy`: a sent try that got its verdict counts as a try, so an old refusal is never named after it,
// and a build no session runs is never tried again, so its refusal is not read), the card
// says once, above the list, that no build can be captured yet and why, so the operator is not left waiting on it. A row whose reason is that one says only that it was not sent; a row not sent for another reason says
// its own.
//
// THE CARD IS A GLANCE. The list shows the builds that matter: every untrusted one (failed, waiting, not sent), the newest
// trusted one, and any build whose own-lists capture ccrc gave up on (it asks the operator for Capture again). Older trusted
// builds fold behind one disclosure (`Show N older trusted builds`), closed on every mount and remembered nowhere.
//
// A FAILURE CCRC RETRIES IS NOT THE OPERATOR'S (slug capture-retry-ceiling, the Overlord's "a new Claude Code release needs
// no operator"): a failed build ccrc captures again by itself (`captureStandingOf` answers `retrying`) says so, quietly, with
// its count; only one ccrc has stopped retrying is amber. A failed row with no count (an older server) says only that it
// failed. Capture again stays on every failed row, as a manual option; a row queued again by itself keeps its last output.
//
// A FAILED WRITE has one reader, the card's (`testboxFailure`): the server's refusal in the refusal tone, and no answer at
// all (the fetch rejected) as `No answer from the server` in the answer tone.
//
// ONE LAYOUT AT EVERY WIDTH. Each build is one short row that wraps: the build and its verdict on one line, where it came
// from under it, and for a failure the output (pre-wrapped, so a long line never pushes the card sideways) and the button
// (full width on a phone, its own width otherwise, the card's `data-band`).
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, elapsedWords, useNow } from '@overlord/ui';
import {
  BUILD_CAPTURE_FAIL_CEILING, captureBlockedBy, captureLoginRefusalTry, captureStandingOf, readClaudeBuildRecords, type BuildCaptureNotSent,
  type BuildLoginRefusalTry, type ClaudeBuildRecord,
} from '../../../shared/claudeBuildTrust';
import { compareClaudeVersions } from '../../../shared/claudeVersion';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { isCount, isRecord } from '../lib/wire';
import { ResultLine, SETTINGS_AMBER_NOTE, UNCONFIRMED_TEXT, useResultLine } from './settingsText';
import type { TestboxBand } from './TestBoxSection';
import { testboxFailure } from './testboxFailure';

/** How often the list is read again while the card is open: the queue's own pass is once a minute. */
export const TESTBOX_BUILDS_POLL_MS = 60_000;

export const TESTBOX_BUILDS_TEXT = {
  title: 'Claude Code builds',
  note: 'A build is trusted once the test box has captured its hooks and status files and the replay tests passed. '
    + 'Children on any other build are refused approvals, so their prompts come to you in the pane. Each new build the fleet '
    + 'runs is queued for its capture, and a failed capture is tried again by itself while a session runs the build.',
  trusted: 'Trusted',
  trustedNoCwd: 'Trusted, without the working directory check',
  queued: 'Waiting for its capture',
  queuedSent: (n: number) => `Waiting for its capture (sent ${n} ${n === 1 ? 'time' : 'times'})`,
  notSent: {
    'no-test-box': 'Waiting for its capture: not sent, no test box answers',
    'no-runner': 'Waiting for its capture: not sent, the test box has no capture runner',
    'build-absent': 'Waiting for its capture: not sent, the test box does not hold this build yet',
    'path-refused': 'Waiting for its capture: not sent, the test box refused a folder the capture would write',
    'not-started': 'Waiting for its capture: not sent, the link to the fleet host was down',
    'busy': 'Waiting for its capture: not sent, the fleet host was waiting on another capture',
    'copy-refused': 'Waiting for its capture: not sent, the fleet copy of this build is not one ccrc sends',
    'copy-failed': 'Waiting for its capture: not sent, the copy of this build to the test box failed',
    'no-admin-lane': 'Waiting for its capture: not sent, no test box is connected to copy this build to',
    'admin-login-refused': 'Waiting for its capture: not sent, the test box refused ccrc\'s admin login',
    'admin-host-key-changed': 'Waiting for its capture: not sent, the test box presented a different host key',
    'admin-host-key-unknown': 'Waiting for its capture: not sent, ccrc has no pinned host key for the test box',
  } satisfies Record<BuildCaptureNotSent, string>,
  /** A not-sent row whose reason the card already says above the list. */
  notSentSaid: 'Waiting for its capture: not sent',
  blocked: {
    'no-test-box': 'No test box answers, so no build can be captured: the builds waiting here stay untrusted until one does.',
    'no-runner': 'The test box has no capture runner yet, so no build can be captured: the builds waiting here stay untrusted until it has one.',
    'build-absent': 'The test box does not hold the build ccrc tried last, and copying it there did not help: the builds waiting here stay untrusted until it does.',
    'path-refused': 'The test box refused a folder a capture would write, so no build can be captured: the builds waiting here stay untrusted until it takes one.',
    'not-started': 'The link to the fleet host was down when ccrc tried last, so nothing was sent: ccrc tries again within the hour.',
    'busy': 'The fleet host was still waiting on another capture when ccrc tried last, so nothing was sent: ccrc tries again within the hour.',
    'copy-refused': 'The fleet copy of the build ccrc tried last is not one it sends to the test box (missing, not a plain file, or too large), so it cannot be captured yet.',
    'copy-failed': 'Copying the build ccrc tried last to the test box failed, so it cannot be captured yet: ccrc tries again within the hour.',
    'no-admin-lane': 'No test box is connected for ccrc to copy builds to, so no build can be captured: connect one above.',
    // Overlord wave 197: never "tries again within the hour". A retry cannot help until the box lets the lane in again, and each
    // refusal names the remedy that clears it (fix round 1 F4).
    'admin-login-refused': 'The test box refused ccrc\'s admin login when it tried to copy a build there, so no new build can be '
      + 'captured, and trying again does not help: add the access line the card above shows to the box again, or Disconnect '
      + 'the box and connect it again. The waiting builds are then captured with no other step.',
    'admin-host-key-changed': 'The test box presented a different host key than the pinned one when ccrc tried to copy a build '
      + 'there, so no new build can be captured, and trying again does not help: check the new fingerprint the card above shows '
      + 'and confirm it, or Disconnect the box. The waiting builds are then captured with no other step.',
    'admin-host-key-unknown': 'ccrc has no pinned host key for the test box, so the box refused its admin login when it tried to '
      + 'copy a build there, and trying again does not help: check the fingerprint the card above shows and confirm it, or '
      + 'Disconnect the box and connect it again. The waiting builds are then captured with no other step.',
  } satisfies Record<BuildCaptureNotSent, string>,
  failed: 'Capture failed, not trusted: ccrc has stopped retrying',
  failedRetrying: (n: number) => `Capture failed (${n} of ${BUILD_CAPTURE_FAIL_CEILING}): ccrc tries again by itself while a session runs it`,
  failedUncounted: 'Capture failed, not trusted',
  rig: 'From the rig record',
  seen: (ago: string) => `First seen on the fleet ${ago} ago`,
  output: 'Replay output',
  noOutput: 'The test box sent no output.',
  again: 'Capture again',
  sending: 'Sending',
  /** The queue sends only a build a session runs (slug capture-queue-sends-run-builds-only), so the words say when. */
  queuedAgain: 'Queued again: the test box gets it on the next pass while a session runs this build.',
  /** A build whose own-lists capture the lane gave up on (`shared/ownListsLane.ts#ownListsGivenUp`): the test box gave no answer to
   *  `n` tries. Capture again is the operator's reset of it. */
  ownListsGivenUp: (n: number) => `ccrc stopped asking the test box for the Overlord's own lists of this build after ${n} ${n === 1 ? 'try' : 'tries'} with no answer. Capture again asks again.`,
  unread: 'The build list could not be read.',
  empty: 'No build is recorded yet.',
  older: (n: number) => `Show ${n} older trusted ${n === 1 ? 'build' : 'builds'}`,
  olderList: 'Older trusted builds',
} as const;

const T = TESTBOX_BUILDS_TEXT;

/** A row's verdict in words, and whether it is the amber one. `said` is the not-sent reason the card already says above the
 *  list (`captureBlockedBy`): a row with that reason does not say it again. */
export function buildVerdict(r: ClaudeBuildRecord, said: BuildCaptureNotSent | null = null): { readonly text: string; readonly amber: boolean } {
  if (r.capture === 'pass') return { text: r.cwd ? T.trusted : T.trustedNoCwd, amber: false };
  if (r.capture === 'fail') {
    const s = captureStandingOf(r);
    if (s.kind === 'retrying') return { text: T.failedRetrying(s.fails), amber: false };
    return { text: r.fails < 1 ? T.failedUncounted : T.failed, amber: true };
  }
  if (r.notSent !== null) return { text: r.notSent === said ? T.notSentSaid : T.notSent[r.notSent], amber: true };
  return { text: r.attempts === 0 ? T.queued : T.queuedSent(r.attempts), amber: false };
}

/** The builds whose own-lists capture is given up, each with its fault count, from the builds answer's `ownLists` field (Overlord
 *  own lists: `shared/ownListsLane.ts#OwnListsView`). A guarded read: an answer with no such field (an older server), one that is
 *  not a list, and an entry that is not `{build, givenUp: true, faults}` add nothing, so an older server shows nothing new. */
export function readOwnListsGivenUp(raw: unknown): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  if (!Array.isArray(raw)) return out;
  for (const v of raw as unknown[]) {
    if (isRecord(v) && typeof v.build === 'string' && v.givenUp === true && isCount(v.faults)) out.set(v.build, v.faults);
  }
  return out;
}

/** What the card says after Capture again: the answer's `detail`, the server's own sentence of what moved and when it goes
 *  (`shared/ownListsLane.ts#captureAgainPlan`'s words), as a sentence (first letter raised, a full stop added when it has no end
 *  mark). An answer with no such detail (an older server, or one that is not a string of 1 to 512 characters with something
 *  besides spaces and no control character) says the trust sentence, {@link TESTBOX_BUILDS_TEXT}'s `queuedAgain` (review 6176 F4). */
export function captureAgainLine(answer: unknown): string {
  const d = isRecord(answer) ? answer.detail : undefined;
  if (typeof d !== 'string' || d.trim() === '' || d.length > 512 || /[\u0000-\u001f\u007f]/.test(d)) return T.queuedAgain;
  const s = d.trim();
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}`;
}

/** The same read off a whole builds answer (the poll's raw body, or the answer of Capture again). */
const givenUpOf = (body: unknown): ReadonlyMap<string, number> => readOwnListsGivenUp(isRecord(body) ? body.ownLists : undefined);

/** The builds the card shows at a glance (every untrusted one, the newest trusted one, and every build in `asks`, the builds
 *  that ask the operator for an act: a given-up own-lists capture), and the older trusted ones it folds, each in the list's own
 *  order. A given-up row always sits on a trusted build, and the lane also asks for an older trusted build a session runs, so a
 *  given-up older trusted build is lifted out of the fold rather than left behind a closed disclosure (review 6176 F1). */
export function foldBuilds(
  builds: readonly ClaudeBuildRecord[], asks: { has(build: string): boolean } = new Set<string>(),
): { readonly shown: ClaudeBuildRecord[]; readonly older: ClaudeBuildRecord[] } {
  const newestTrusted = builds.filter((r) => r.capture === 'pass')
    .reduce<ClaudeBuildRecord | null>((best, r) => (best === null || compareClaudeVersions(r.build, best.build) > 0 ? r : best), null);
  const atAGlance = (r: ClaudeBuildRecord): boolean => r.capture !== 'pass' || r === newestTrusted || asks.has(r.build);
  return { shown: builds.filter(atAGlance), older: builds.filter((r) => !atAGlance(r)) };
}

/** `versions` is each fleet session's build, the builds the queue sends: the newest try is read among them alone, so a refusal
 *  at a build no session runs is never named (overlord wave 197, fix round 1 F2). `onLoginRefusal` hears the queue's newest try
 *  when the box refused the admin lane's login there (`captureLoginRefusalTry`: its word, build and stamp), each time it
 *  changes, and null when there is none: the section hands it to the connected card, which shows the remedy its word names and
 *  tells it from a refusal the operator already cleared by its try (overlord wave 197, fix round 2 F1). */
export function TestBoxBuilds({ band, versions, onLoginRefusal }: {
  band: TestboxBand; versions: readonly (string | null)[]; onLoginRefusal?: (r: BuildLoginRefusalTry | null) => void;
}): ReactNode {
  const now = useNow(30_000);
  const [builds, setBuilds] = useState<readonly ClaudeBuildRecord[] | null>(null);
  const [givenUp, setGivenUp] = useState<ReadonlyMap<string, number>>(new Map());
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const line = useResultLine();
  const { reload, supersede } = usePoll({
    pollMs: TESTBOX_BUILDS_POLL_MS,
    request: (signal) => api.testboxBuilds({ signal }),
    onOutcome: (outcome) => {
      const read = outcome.ok && isRecord(outcome.raw) ? readClaudeBuildRecords(outcome.raw.claudeBuilds) : null;
      if (read === null) { setFailed(true); return; }
      setBuilds(read);
      setGivenUp(givenUpOf(outcome.ok ? outcome.raw : undefined));
      setFailed(false);
    },
  });

  const blocked = builds === null ? null : captureBlockedBy(builds, versions);
  const fold = builds === null ? null : foldBuilds(builds, givenUp);
  // Said once per try, not once per read: a re-read of the same try hands over the same refusal.
  const tried = builds === null ? null : captureLoginRefusalTry(builds, versions);
  const [tryWord, tryBuild, tryAt] = [tried?.word ?? null, tried?.build ?? null, tried?.at ?? null];
  const refusal = useMemo(
    () => (tryWord === null || tryBuild === null || tryAt === null ? null : { word: tryWord, build: tryBuild, at: tryAt }),
    [tryWord, tryBuild, tryAt],
  );
  useEffect(() => { onLoginRefusal?.(refusal); }, [refusal, onLoginRefusal]);

  const again = (build: string): void => {
    if (sending !== null) return;
    setSending(build);
    line.clear();
    void api.testboxBuildCapture(build)
      .then(
        (answer) => {
          const read = answer === 'unreadable' ? null : readClaudeBuildRecords(answer.claudeBuilds);
          if (read === null) { line.say(UNCONFIRMED_TEXT); reload(); return; }
          supersede();
          setBuilds(read);
          setGivenUp(givenUpOf(answer));
          setFailed(false);
          line.say(captureAgainLine(answer));
        },
        (err: unknown) => { const f = testboxFailure(err); line.say(f.text, f.tone); reload(); },
      )
      .finally(() => { setSending(null); });
  };

  const row = (r: ClaudeBuildRecord): ReactNode => {
    const v = buildVerdict(r, blocked);
    const ownFaults = givenUp.get(r.build);
    return (
      <li key={r.build} className="testbox-build" data-build={r.build} data-capture={r.capture}>
        <p className="testbox-build-head">
          <span className="testbox-build-name">{r.build}</span>
          {' '}
          <span className={v.amber ? 'testbox-build-verdict settings-catalogue--amber' : 'testbox-build-verdict'}>{v.text}</span>
        </p>
        <p className="settings-note">{r.source === 'rig' ? T.rig : T.seen(elapsedWords(Math.max(0, now - r.seenAt)))}</p>
        {(r.capture === 'fail' || (r.capture === 'queued' && r.output !== null)) && (
          <details className="testbox-build-output">
            <summary className="settings-note">{T.output}</summary>
            <pre className="testbox-build-log">{r.output === null || r.output === '' ? T.noOutput : r.output}</pre>
          </details>
        )}
        {ownFaults !== undefined && <p className={SETTINGS_AMBER_NOTE} data-testbox="own-lists-given-up">{T.ownListsGivenUp(ownFaults)}</p>}
        {(r.capture === 'fail' || ownFaults !== undefined) && (
          <Button variant="ghost" size={band === 'phone' ? 'full' : 'fit'} className="testbox-build-again" disabled={sending !== null}
            onClick={() => again(r.build)} data-testbox="capture-again">
            {sending === r.build ? T.sending : T.again}
          </Button>
        )}
      </li>
    );
  };

  return (
    <div className="testbox-builds" data-testbox="builds">
      <p className="testbox-builds-title">{T.title}</p>
      <p className="settings-note">{T.note}</p>
      {failed && <p className={SETTINGS_AMBER_NOTE} data-testbox="builds-unread">{T.unread}</p>}
      {blocked !== null && <p className={SETTINGS_AMBER_NOTE} data-testbox="builds-blocked">{T.blocked[blocked]}</p>}
      {builds !== null && builds.length === 0 && <p className="settings-note">{T.empty}</p>}
      {fold !== null && fold.shown.length > 0 && (
        <ul className="testbox-build-list" aria-label={T.title}>{fold.shown.map(row)}</ul>
      )}
      {fold !== null && fold.older.length > 0 && (
        <details className="testbox-builds-older" data-testbox="builds-older">
          <summary className="settings-note">{T.older(fold.older.length)}</summary>
          <ul className="testbox-build-list" aria-label={T.olderList}>{fold.older.map(row)}</ul>
        </details>
      )}
      <ResultLine line={line.line} />
    </div>
  );
}
