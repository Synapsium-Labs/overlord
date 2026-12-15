// The flow a programme pins (Flows wave 2, plan `2026-11-19-flows-w2.md`; the pin's history, Kit wave 17, D-9752). Ring: L1,
// context Coordination (C5): SQL text only, no I/O, so the flow tables' shape stays in this context while the programme row's
// one creator (`coord/programmeLifecycleStore.ts#mintInTx`) puts it in its INSERT. `programs.flowId`/`flowVersion` are the
// programme's FIRST pin: the default flow's newest published version, evaluated inside the INSERT itself, so the version is
// the one standing at the row's first write; `ON CONFLICT(slug) DO NOTHING` makes it write-once, and nothing ever updates
// it. No default, or a default with no version (which `setDefaultFlow` refuses anyway), leaves both columns NULL. The
// operator's later moves append to `flow_pin_moves`, and the CURRENT pin is `CURRENT_FLOW_VERSION_SQL`, this file's one
// spelling of it: the newest move's `toVersion`, else the first pin.

/** The two columns, in the order `PROGRAM_FLOW_PIN_VALUES` fills them. */
export const PROGRAM_FLOW_PIN_COLUMNS = 'flowId, flowVersion';

const LATEST = '(SELECT MAX(v.version) FROM flow_versions v JOIN flow_settings s ON v.flowId = s.defaultFlowId WHERE s.id = 1)';

/** Two SQL expressions for the VALUES list: the default flow's id when it has a version, then that version. */
export const PROGRAM_FLOW_PIN_VALUES =
  `(SELECT s.defaultFlowId FROM flow_settings s WHERE s.id = 1 AND ${LATEST} IS NOT NULL), ${LATEST}`;

/** The SQL expression of a programme row's CURRENT flow version, over `alias` (the `programs` row's alias): the newest
 *  `flow_pin_moves` row's `toVersion`, else the first pin the row carries. */
export const CURRENT_FLOW_VERSION_SQL = (alias: string): string =>
  `COALESCE((SELECT m.toVersion FROM flow_pin_moves m WHERE m.program = ${alias}.slug ORDER BY m.id DESC LIMIT 1), ${alias}.flowVersion)`;
