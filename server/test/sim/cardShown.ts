// What the card door records of a read (#5670): for a fixture that writes its card read to the store itself. The renewal checks ask
// only about rows a read showed, and a read with no such record is asked nothing, so a fixture whose session read its whole card
// records it as the door does (`routes.ts`, the card's last page).
import { FLEET_ROLES, type FleetRole } from '../../../shared/fleetRoles.js';
import { CARD_BUDGET_TOKENS, type CardShown } from '../../../shared/continuity-card.js';
import { keptSections, renderCard, snapshotFactsOf } from '../../src/continuity/card.js';

/** The record of a full read of `role`'s card over the snapshot `facts` (its stored JSON); facts that do not read keep nothing. */
export function cardShown(facts: string, role: FleetRole = 'coordinator'): CardShown {
  const card = FLEET_ROLES[role].cardRenderer;
  const read = snapshotFactsOf(facts, 0);
  return { card, kept: read === null ? [] : keptSections(renderCard(card, read), CARD_BUDGET_TOKENS) };
}
