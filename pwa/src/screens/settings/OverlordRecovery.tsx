import { api } from '../../lib/api';
import { Button, Icon } from '@overlord/ui';
import { sessionGenerationOf } from '../../../../shared/sessionGeneration';
import { heardSessions } from '../../fleet/useHeard';
import { useFleetStore } from '../../stores/fleet';
import { useLadder, useOverlordStore } from '../../stores/overlord';
import { overlordGateOf } from '../../overlord/overlordSettingsWords';
import { causeWords, rungLabel } from '../../overlord/ladderWords';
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
  // One cause stands for a renewal that stopped and for a session that runs and is not verified yet (#5670). Null: no frame says.
  const stopped = generation?.kind === 'live' ? generation.phase === 'degraded' : null;
  const cause = causes.some(c => c.cause === 'generation-degraded');
  const unverified = cause && stopped === false;
  const degraded = stopped === true || cause && !unverified;
  const held = causes.some(c => c.cause === 'probes-failed-twice');
  const shadow = generation?.kind === 'live' && generation.lane === 'shadow';
  const request = () => {
    if (currentId() !== id) return;
    const live = heardSessions(useFleetStore.getState())?.find(s => s.id === id);
    if (live) requestRenewal(live, api.renewNow);
  };
  return <section className="ovs-recovery" aria-label="The Overlord recovery panel">
    <div>
      <div className="ovs-level" data-limited={degraded || unverified || held}><Icon name="history" size={20} />Session status
        <span>{level ? level.effectiveRung === 'chat' ? 'Chat only' : rungLabel(level.effectiveRung) : 'Authority unavailable'}</span>
      </div>
      {causes.map(c => <p key={c.cause}>{c.cause === 'generation-degraded' && stopped !== null ? stopped ? 'The last renewal stopped before the session was ready.'
          : 'The session is not verified yet. It has Chat only until a live check passes.'
        : c.cause === 'probes-failed-twice' ? 'Two renewal checks failed. A safeguard limits this session to chat.'
        : causeWords(c.cause).text}</p>)}
      <p>{!action ? 'Renewal is unavailable until Fleet confirms a live session.'
        : !action.enabled ? action.title || 'Waiting for Fleet to confirm the request.'
        : shadow ? 'Shadow mode records a request without starting a renewal.'
        : degraded ? 'Renew the session to repeat the checks. Existing safeguards stay in place.'
        : unverified ? 'The session is checked again when it next reads its card. A renewal also starts a new check.'
        : held ? 'Check the renewal result and review the safeguard under Authority before clearing it.'
        : 'Renew to start a fresh session with a handover of the current work.'}</p>
      {status && <p role="status" className="ovs-generation" title={status.title ?? undefined}>{status.text}</p>}
    </div>
    {action && <Button size="fit" disabled={!action.enabled} onClick={request}>
      <Icon name="refresh-cw" />Renew now
    </Button>}
  </section>;
}
