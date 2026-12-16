// Programme console C4 (plan 2026-12-16-programme-console-c4.md): the Runs & claims tab's folded Mail section. The read is a
// test's; the section reads only once opened, draws each delivery as subject, from → to and when, opening the Inbox.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MailSummary } from '../../shared/api';
import { ProgrammeMailSection, type ReadProgrammeMail } from '../src/ledgers/ProgrammeMailSection';
import { MAIL_TEXT, mailFailure, readProgrammeMail } from '../src/ledgers/programmeMailWords';
import { ApiError } from '../src/lib/apiError';

afterEach(cleanup);

// One instant for every row, read once: a row built twice must be equal, whatever millisecond each build lands in.
const AT = Date.now() - 120_000;
const row = (deliveryId: number, subject: string): MailSummary => ({ id: deliveryId, deliveryId, at: AT, fromId: 'lane-c',
  toId: 'lane-a', runId: 3, kind: 'status', subject, artifacts: [], state: 'acked', attempts: 0 } as unknown as MailSummary);
const answer = (mail: MailSummary[]) => ({ ok: true, program: 'prog-a', mail });

describe('programmeMailWords', () => {
  it('reads the programme\'s rows, leaves out a row it cannot read, refuses another programme\'s answer; a 404 is an older server', () => {
    expect(readProgrammeMail(answer([row(2, 'b')]), 'prog-a')).toEqual({ kind: 'rows', mail: [row(2, 'b')] });
    expect(readProgrammeMail({ ok: true, program: 'prog-a', mail: [{ deliveryId: 'x' }] }, 'prog-a')).toEqual({ kind: 'rows', mail: [] });
    expect(readProgrammeMail(answer([]), 'prog-b')).toEqual({ kind: 'unreadable' });
    expect(mailFailure(404)).toEqual({ kind: 'older-server' });
    expect(mailFailure(500)).toEqual({ kind: 'unreadable' });
  });
});

describe('ProgrammeMailSection', () => {
  it('is folded and reads nothing until opened; opened, it draws subject, from → to and when, each opening the Inbox', async () => {
    const read = vi.fn<ReadProgrammeMail>(async () => answer([row(2, 'second'), row(1, 'first')]));
    render(<ProgrammeMailSection slug="prog-a" epoch={0} read={read} />);
    const fold = screen.getByRole('button', { name: MAIL_TEXT.heading });
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(fold);
    const link = await screen.findByRole('link', { name: 'second' });
    expect(link.getAttribute('href')).toBe('/mail');
    expect([...document.querySelectorAll('.pmail-row')].map((r) => [r.querySelector('.pmail-subject')?.textContent,
      r.querySelector('.pmail-who')?.textContent, r.querySelector('.pmail-when')?.textContent !== ''])).toEqual(
      [['second', 'lane-c → lane-a', true], ['first', 'lane-c → lane-a', true]]);
    expect(screen.getByRole('button', { name: `${MAIL_TEXT.heading} · 2` })).toBeTruthy();
    expect(read).toHaveBeenCalledWith('prog-a');
  });

  it('says when the programme has no mail, when the server is older, and when the read failed (with Try again)', async () => {
    const open = () => fireEvent.click(screen.getByRole('button', { name: MAIL_TEXT.heading }));
    let v = render(<ProgrammeMailSection slug="prog-a" epoch={0} read={async () => answer([])} />);
    open();
    await screen.findByText(MAIL_TEXT.empty);
    v.unmount();
    v = render(<ProgrammeMailSection slug="prog-a" epoch={0} read={async () => { throw new ApiError(404, {}); }} />);
    open();
    await screen.findByText(MAIL_TEXT.olderServer);
    v.unmount();
    let n = 0;
    render(<ProgrammeMailSection slug="prog-a" epoch={0} read={async () => { n += 1; if (n === 1) throw new Error('down'); return answer([row(1, 'back')]); }} />);
    open();
    await screen.findByText(MAIL_TEXT.failed, { exact: false });
    fireEvent.click(screen.getByRole('button', { name: MAIL_TEXT.retry }));
    await screen.findByRole('link', { name: 'back' });
  });
});
