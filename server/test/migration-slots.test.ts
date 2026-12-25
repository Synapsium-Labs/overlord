// Session helpers HF1, review 3080 F1: which migration holds each of the newest slots, pinned by its DDL.
//
// A slot is an index into `MIGRATIONS`: `db.ts` runs `MIGRATIONS[v]` for every `v` at or past a database's
// `user_version`, so a live database at version 117 has run indices 0 to 116 and never runs a migration moved into one of
// them. The slots are positional, and two branches that each append one are renumbered at landing (schema.ts' banners say
// so), so a swap of two neighbouring entries is the mistake a landing can make. Before this file nothing caught every
// form of it: review 3080 measured two swaps of the newest two entries (then the in-place bind and S1's end basis): one
// that moved the SQL alone, banners left in order, survived coord-db; one that moved each whole entry, banners included,
// was killed by coord-db's banner-order case alone and survived run-close-switch. This pins each newest slot to a DDL
// fragment no other entry carries, so a swap of either form is red here.
//
// A new migration appends a slot and changes no row here; add its row in the PR that adds it, if it wants one. A row is
// never edited: a slot that changed under a live database is the defect this file exists to catch.
import { describe, expect, it } from 'vitest';
import { MIGRATIONS } from '../src/coord/schema.js';

/** Slot -> a fragment of its DDL, whitespace collapsed. Measured on main at 841a8528f6 (2026-11-21). */
const NEWEST_SLOTS: ReadonlyArray<readonly [number, string]> = [
  [106, 'CREATE TABLE linear_drift_cursors'],
  [107, 'ALTER TABLE mail ADD COLUMN urgentAs'],
  [108, 'CREATE TABLE overlord_fence_refusals'],
  [109, 'CREATE TABLE continuity_hook_reports'],
  [110, "VALUES ('working-idle-sleep', 'shadow', 0)"],
  [111, "VALUES ('cap-counts-working', 'shadow', 0)"],
  [112, 'ALTER TABLE runs ADD COLUMN admissionWaitSince INTEGER'],
  [113, 'ALTER TABLE linear_migrations ADD COLUMN project TEXT'],
  [114, 'ALTER TABLE approvals ADD COLUMN parkWord TEXT'],
  [115, 'ALTER TABLE project_linking ADD COLUMN teamWorkspace TEXT'],
  [116, 'ALTER TABLE runs ADD COLUMN inPlace INTEGER'],
  [117, 'ALTER TABLE delegation_activities ADD COLUMN endBasis TEXT'],
  // The work state, the Flows engine's columns and the produced clock, three entries renumbered at landings
  // (review 5231 F2, call 3905).
  [164, 'CREATE TABLE work_state_entries'],
  [165, 'ALTER TABLE flow_outcomes ADD COLUMN clientKey TEXT'],
  [166, 'CREATE TABLE run_tip_seen'],
  [171, 'CREATE TABLE coord_plan_acts'],
  [173, 'CREATE TABLE coord_unattended_episodes'],
  [175, 'CREATE TABLE coord_start_scopes'],
  [178, 'ALTER TABLE coordinator_calls ADD COLUMN ticketKey TEXT'],
  [181, 'CREATE TABLE continuity_degrade_stays'],
  // Projects P1: the products tables and programs.product.
  [183, 'CREATE TABLE product_repositories'],
  // The hidden templates list (Kit wave 18, D-9801), banner slot 185 (renumbered from 181 when D-9770, D-9771, the
  // own-lists capture and then Projects P1 landed first).
  [184, 'CREATE TABLE flow_hidden_templates'],
  // Programme console C7: a project's tracker link and a ticket's tracker key (D-9816).
  [185, 'ALTER TABLE products ADD COLUMN trackerKind TEXT'],
  // Run notice provenance: the producer's word on a run notice's evidence row, banner slot 187 (renumbered from 185
  // when Kit wave 18 landed first, then from 186 when programme console C7 did).
  [186, 'ALTER TABLE admission_wake_mail ADD COLUMN notice'],
  // The run series' claimant index (D-9885).
  [187, 'CREATE INDEX runs_by_claimed ON runs (claimedBy)'],
  // The resumption record (coordinator unattended work A1).
  [188, 'CREATE TABLE coord_unattended_resumption'],
  // The own-lists unread bound (Overlord wave 400).
  [189, 'ALTER TABLE claude_build_own_lists ADD COLUMN unreads'],
  // The failed launch checks of an account hold (#5570).
  [191, 'ALTER TABLE overlord_account_holds ADD COLUMN checks TEXT'],
  // The gateway's record of a cli service's calls (Kit wave 23), renumbered from 191 when #5570's entry landed first.
  [192, 'CREATE TABLE kit_gateway_calls'],
  // What the server keeps about its own Atlassian CLI (Kit wave 23 PR B).
  [193, 'CREATE TABLE kit_twg_records'],
];

/** A migration's text with SQL line comments dropped and whitespace collapsed, so a banner's wording never matches. */
const ddl = (sql: string): string => sql.split('\n').map((l) => l.replace(/--.*$/, '')).join(' ').replace(/\s+/g, ' ').trim();

describe('the newest migration slots, pinned by their DDL (review 3080 F1)', () => {
  it('each slot holds its own migration', () => {
    expect(MIGRATIONS.length).toBeGreaterThan(NEWEST_SLOTS.at(-1)![0]);
    for (const [slot, fragment] of NEWEST_SLOTS) expect({ slot, holds: ddl(MIGRATIONS[slot]!).includes(fragment) }).toEqual({ slot, holds: true });
  });

  it('each fragment names one migration only, so a swap of any two of them is red', () => {
    for (const [slot, fragment] of NEWEST_SLOTS) {
      const holders = MIGRATIONS.flatMap((m, i) => (ddl(m).includes(fragment) ? [i] : []));
      expect({ fragment, holders }).toEqual({ fragment, holders: [slot] });
    }
  });
});
