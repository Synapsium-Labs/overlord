import { api } from '../../lib/api';
import { Button, Icon } from '@overlord/ui';
import { sessionGenerationOf, sessionNotVerifiedOf } from '../../../../shared/sessionGeneration';
import { heardSessions } from '../../fleet/useHeard';
import { useFleetStore } from '../../stores/fleet';
import { useLadder, useOverlordStore } from '../../stores/overlord';
import { overlordGateOf } from '../../overlord/overlordSettingsWords';
import { PROBES_SAFEGUARD_WORDS, causeWords, renewalHoldOf, renewalHoldWords, rungLabel } from '../../overlord/ladderWords';
import { generationLine, renewLine } from '../../session/generationWords';
import { requestRenewal } from '../../session/requestRenewal';
import { useRenewRow, useRenewWatch } from '../../session/renewRequestStore';
import { sessionMenu } from '../../session/sessionMenu';

function currentId() {
  const gate = overlordGateOf(useOverlordStore.getState().designation);
  return gate.kind === 'row' ? gate.row.bound?.sessionId : undefined;
}

export function OverlordRecovery({ id }: { id: string }) {
  const ladder = useLadder();
  const session = useFleetStore(s => heardSessions(s)?.find(row => row.id === id) ?? null);
  useRenewWatch(session);
  const row = useRenewRow(session);
  const action = sessionMenu(session, row).find(a => a.id === 'session-renew');
  const generation = session && sessionGenerationOf(session);
  const status = renewLine(generation && generationLine(generation), row);
  const level = ladder.state === 'answered' ? ladder.value : null;
  const causes = level?.binding ?? [];
  // One cause stands for a renewal that stopped, one under way and a session not verified yet (#5670): the frame says which.
  const hold = renewalHoldOf(generation, session !== null && sessionNotVerifiedOf(session) !== null);
  const cause = causes.some(c => c.cause === 'generation-degraded');
  const held = causes.some(c => c.cause === 'probes-failed-twice');
  const shadow = generation?.kind === 'live' && generation.lane === 'shadow';
  const request = () => {
    if (currentId() !== id) return;
    const live = heardSessions(useFleetStore.getState())?.find(s => s.id === id);
    if (live) requestRenewal(live, api.renewNow);
  };
  return <section className="ovs-recovery" aria-label="The Overlord recovery panel">
    <div>
      <div className="ovs-level" data-limited={hold === 'renewal-stopped' || cause || held}><Icon name="history" size={20} />Session status
        <span>{level ? level.effectiveRung === 'chat' ? 'Chat only' : rungLabel(level.effectiveRung) : 'Authority unavailable'}</span>
      </div>
      {causes.filter(c => c.cause !== 'probes-failed-twice').map(c =>
        <p key={c.cause}>{c.cause === 'generation-degraded' ? renewalHoldWords[hold] : causeWords(c.cause).text}</p>)}
      {/* The safeguard's own line, with its guidance: the next step below speaks of the renewal only, and never clears it. */}
      {held && <p>{PROBES_SAFEGUARD_WORDS}</p>}
      <p>{!action ? 'Renewal is unavailable until Fleet confirms a live session.'
        : !action.enabled && action.title ? action.title
        : hold === 'renewing' ? 'When the renewal ends, its result shows here.'
        : !action.enabled ? 'Waiting for Fleet to confirm the request.'
        : shadow ? 'Shadow mode records a request without starting a renewal.'
        : hold === 'renewal-stopped' ? 'Renew the session to repeat the checks. Existing safeguards stay in place.'
        : cause && hold === 'unverified' ? 'The session is checked again when it next reads its card. A renewal also starts a new check.'
        : cause ? 'If a live check is still owed, it runs when the session next reads its card.'
        : 'Renew to start a fresh session with a handover of the current work.'}</p>
      {status && <p role="status" className="ovs-generation" title={status.title ?? undefined}>{status.text}</p>}
    </div>
    {action && <Button size="fit" disabled={!action.enabled} onClick={request}>
      <Icon name="refresh-cw" />Renew now
    </Button>}
  </section>;
}
