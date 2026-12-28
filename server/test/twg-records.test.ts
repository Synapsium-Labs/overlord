// Kit wave 23 PR B, slice 1: what the server keeps about its Atlassian CLI (`server/src/kit/twgRecords.ts`), over a real coord.db. The
// three answers of a read stay apart, a write replaces its kind alone, and neither call throws or puts a value on a log line.
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openCoordDb } from '../src/coord/db.js';
import { twgRecordsOf } from '../src/kit/twgRecords.js';
import { mkTmp } from './tmpHelpers.js';

const closing: (() => void)[] = [];
afterEach(() => { for (const c of closing.splice(0)) c(); vi.restoreAllMocks(); });
const open = (file = path.join(mkTmp('ccrc-twg-records-'), 'coord.db')) => {
  const db = openCoordDb(file);
  closing.push(() => { try { db.close(); } catch { /* closed by the case */ } });
  return { db, file, records: twgRecordsOf(db) };
};

describe('twgRecordsOf over a real coord.db', () => {
  it('answers absent for a kind nobody wrote, and the newest value after two writes, leaving the other kinds alone', () => {
    const { records } = open();
    expect(records.read('staging')).toEqual({ kind: 'absent' });
    expect(records.write('staging', { v: 1, verdict: 'failed' })).toBe(true);
    expect(records.write('policy', { v: 1, at: 7 })).toBe(true);
    expect(records.write('staging', { v: 1, verdict: 'passed' })).toBe(true);
    expect(records.read('staging')).toEqual({ kind: 'read', value: { v: 1, verdict: 'passed' } });
    expect(records.read('policy')).toEqual({ kind: 'read', value: { v: 1, at: 7 } });
  });

  it('keeps a value past a restart', () => {
    const first = open();
    first.records.write('policy', { at: 7 });
    first.db.close();
    expect(open(first.file).records.read('policy')).toEqual({ kind: 'read', value: { at: 7 } });
  });

  it('a value that does not parse is not measured, never absent', () => {
    const { db, records } = open();
    db.prepare('INSERT INTO kit_twg_records (kind, value) VALUES (?, ?)').run('staging', '{"v":1');
    expect(records.read('staging')).toEqual({ kind: 'unmeasured', detail: 'the record does not parse' });
  });

  it('a store that fails is not measured on a read and false on a write, with a line that holds no value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db, records } = open();
    db.exec('DROP TABLE kit_twg_records');
    expect(records.read('policy')).toEqual({ kind: 'unmeasured', detail: 'the record could not be read' });
    expect(records.write('policy', { secret: 'fixture-value-7f3a' })).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain('the policy record was not kept');
    expect(String(warn.mock.calls[0]![0])).not.toContain('fixture-value-7f3a');
  });
});
