// The one reader of `GET /api/portfolio` (lifted out of `PortfolioStrip.tsx` by programme console C1, so the strip and the
// console index, `stores/projects.ts`, read the portfolio one way): L3, over `lib/api.ts`. It answers a `ReadOutcome`: the
// view, the read's own 404 (`absent`, an older server), or a failure with its words. A 2xx body that is not a portfolio is a
// failure, never an empty portfolio.
import type { PortfolioView } from '../../../shared/portfolio';
import { api, ApiError, ApiTimeout } from '../lib/api';
import type { ReadOutcome } from './readOutcome';

/** A failure's words, as the strip prints them: the 503's own detail, else its status. Never a value. */
export function failureWords(err: unknown): string {
  if (err instanceof ApiError) {
    const detail = typeof err.body === 'object' && err.body !== null ? (err.body as { detail?: unknown }).detail : undefined;
    return typeof detail === 'string' && detail.length > 0 ? detail : `HTTP ${err.status}`;
  }
  if (err instanceof ApiTimeout) return 'timeout';
  return err instanceof Error ? err.message : String(err);
}

export const isView = (v: unknown): v is PortfolioView =>
  typeof v === 'object' && v !== null && Array.isArray((v as { programmes?: unknown }).programmes)
  && typeof (v as { revision?: unknown }).revision === 'number';

export async function readPortfolio(): Promise<ReadOutcome<PortfolioView>> {
  try {
    const body = await api.portfolio();
    if ('absent' in body) return { kind: 'absent' };
    return isView(body.portfolio) ? { kind: 'value', value: body.portfolio } : { kind: 'failed', error: 'unreadable answer' };
  } catch (err) {
    return { kind: 'failed', error: failureWords(err) };
  }
}
