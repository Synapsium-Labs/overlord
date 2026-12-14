// Which way one settings change moves (settings plan 2026-12-13, wave S2, section 3; spec 2026-12-08 §5, Table 8). L1, context
// K: pure, no I/O. It answers `narrows`, `widens` or `unmeasured`; the planner turns that into the line's class.
//
// It restates no owner's rule. An `authority` entry builds the owner's move and asks the authority journal's own deciders:
// `authorityAgainstFold`, which reads the move from the journal's fold where the fold names the field, else
// `authorityDirection`; a decision row's move goes through `decisionRowDirection`'s six rules inside it (D-9653). A side
// neither the fold nor the decision model's own read can measure answers `unmeasured`, never a guessed default.
//
// An `order` entry reads its words narrowest first, a number larger or `true` over `false` as wider. A value the order cannot
// place, the derived `"auto"` among them, reads as widening: the conservative side, so an unknown move confirms.
import { SWITCHES, type SettingSwitchName } from '../../../shared/switches.js';
import { isDecisionRowId, type DecisionRowId, type DecisionRowSide } from '../../../shared/decisionModel.js';
import { wordsOf, type SettingEntry } from '../../../shared/settingsCatalogue.js';
import { isDecisionGate } from '../coord/decisionLines.js';
import {
  OVERLORD_AUTHORITY_MODEL_CLASSES, OVERLORD_AUTHORITY_RUNGS, authorityAgainstFold, authorityDirection,
  type AuthorityView, type OverlordAccountSet, type OverlordAuthorityModelClass, type OverlordAuthorityMove, type OverlordRungWord,
} from '../coord/overlordAuthority.js';

export type SettingMove = 'narrows' | 'widens' | 'unmeasured';
/** The decision model's own live read of a row's side, or null when it cannot be read (the Apply door binds
 *  `DecisionArmingReads.rowRead`). */
export type DecisionRowsView = (row: DecisionRowId) => DecisionRowSide | null;

/** The derived value's spelling in the document, and what `{clear: true}` is passed as. */
export const AUTO_WORD = 'auto';
/** The operation key a move built for a direction carries: no record is ever written from it. */
const PLAN_OP_KEY = 'settings-plan';

/** A document value with `null` read as the entry's default (spec Table 3); an `auto` entry's default is `"auto"`. */
function docValue(entry: SettingEntry, v: unknown): unknown {
  if (v !== null && v !== undefined) return v;
  const d = entry.default;
  if (d.kind === 'value') return d.value;
  if (d.kind === 'switch') return SWITCHES[entry.switch as SettingSwitchName].default;
  return AUTO_WORD;
}

function orderMove(entry: SettingEntry, from: unknown, to: unknown): SettingMove {
  if (typeof from === 'boolean' && typeof to === 'boolean') return to && !from ? 'widens' : 'narrows';
  if (typeof from === 'number' && typeof to === 'number') return to > from ? 'widens' : 'narrows';
  const words = wordsOf(entry);
  if (words !== null && typeof from === 'string' && typeof to === 'string') {
    const a = words.indexOf(from);
    const b = words.indexOf(to);
    if (a >= 0 && b >= 0) return b > a ? 'widens' : 'narrows';
  }
  return 'widens';
}

const isRung = (v: unknown): v is OverlordRungWord => typeof v === 'string' && (OVERLORD_AUTHORITY_RUNGS as readonly string[]).includes(v);
const isModelClass = (v: unknown): v is OverlordAuthorityModelClass =>
  typeof v === 'string' && (OVERLORD_AUTHORITY_MODEL_CLASSES as readonly string[]).includes(v);
const poolList = (v: unknown): string[] | null =>
  Array.isArray(v) && v.every((p) => typeof p === 'string') ? [...new Set(v as string[])].sort() : null;

/** The account set a document value names. `"auto"` is the derived set, untagged with no named pools (G25). A list leaves
 *  `untagged` as stored, which the document does not show: with no fold to read it from, it is taken as not untagged, so a
 *  move to `"auto"` reads as widening, the conservative side. */
function accountSetOf(v: unknown, untagged: boolean): OverlordAccountSet | null {
  if (v === AUTO_WORD) return { pools: [], untagged: true };
  const pools = poolList(v);
  return pools === null ? null : { pools, untagged };
}

/** The direction from the journal's fold where it names the field (`authorityAgainstFold`), else from the move itself. */
const viaJournal = (move: OverlordAuthorityMove, authority: AuthorityView): SettingMove =>
  authorityAgainstFold(move, authority)?.direction ?? authorityDirection(move);

/** The row a decision-model path names, and which field of its side it sets. */
function decisionField(path: string): { row: DecisionRowId; field: 'mode' | 'ceiling' } | null {
  for (const [prefix, field] of [['decisionModel.gates.', 'mode'], ['decisionModel.ceilings.', 'ceiling']] as const) {
    if (!path.startsWith(prefix)) continue;
    const row = path.slice(prefix.length);
    return isDecisionRowId(row) ? { row, field } : null;
  }
  return null;
}

/** A row's side after the pasted field, as its door writes it: the arm and off doors clear `held`, keep the ceiling and keep an
 *  armed gate's line (the document sends no line, G16); the ceiling door changes the ceiling alone (`decisionLines.ts`). */
function sideAfter(gate: boolean, base: DecisionRowSide, field: 'mode' | 'ceiling', to: unknown): DecisionRowSide | null {
  if (field === 'ceiling') return typeof to === 'number' ? { ...base, ceiling: to } : null;
  if (to === 'off') return { mode: 'off', ceiling: base.ceiling, armedLine: null, held: false };
  if (to === 'shadow' || to === 'armed') {
    return { mode: to, ceiling: base.ceiling, armedLine: gate && to === 'armed' ? base.armedLine : null, held: false };
  }
  return null;
}

/**
 * Which way one change moves. `from` is the live document's value (`null` the default) and `to` the resolved value, with
 * `{clear: true}` passed as `"auto"`. `path` is the change's concrete path, which names a decision row.
 */
export function settingDirection(entry: SettingEntry, path: string, from: unknown, to: unknown, authority: AuthorityView,
  decisionRows: DecisionRowsView): SettingMove {
  const d = entry.direction;
  const a = docValue(entry, from);
  const b = docValue(entry, to);
  switch (d.kind) {
    case 'fixed': return d.cls === 'narrowing' ? 'narrows' : 'widens';
    case 'order': return orderMove(entry, a, b);
    case 'designation': return b === true ? 'widens' : 'narrows';
    case 'authority': break;
  }
  switch (d.move) {
    case 'rung':
      if (!isRung(a) || !isRung(b)) return 'unmeasured';
      return viaJournal({ kind: 'authority-rung', opKey: PLAN_OP_KEY, from: a, to: b }, authority);
    case 'model-class':
      if (!isModelClass(a) || !isModelClass(b)) return 'unmeasured';
      return viaJournal({ kind: 'authority-model-class', opKey: PLAN_OP_KEY, from: a, to: b }, authority);
    case 'account-set': {
      const fromSet = authority.accountSet ?? accountSetOf(a, false);
      const toSet = fromSet === null ? null : accountSetOf(b, fromSet.untagged);
      if (fromSet === null || toSet === null) return 'unmeasured';
      return viaJournal({ kind: 'authority-account-set', opKey: PLAN_OP_KEY, from: fromSet, to: toSet }, authority);
    }
    case 'decision-row': {
      const f = decisionField(path);
      if (f === null) return 'unmeasured';
      // The side is the fold's where the fold names the row, as `authorityAgainstFold` reads it; else the decision model's own
      // live read; else nothing can say, and the line is refused `unmeasured`.
      const base = authority.decisionRows.get(f.row) ?? decisionRows(f.row) ?? null;
      if (base === null) return 'unmeasured';
      const gate = isDecisionGate(f.row);
      const after = sideAfter(gate, base, f.field, b);
      if (after === null) return 'unmeasured';
      return viaJournal({ kind: 'authority-decision-row', opKey: PLAN_OP_KEY, row: f.row, gate, from: base, to: after }, authority);
    }
  }
}
