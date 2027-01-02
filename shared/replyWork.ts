/** answerAt counts Unicode scalar values in the original joined reply, as jq does. */
export interface ReplyWork { readonly answerAt: number; readonly toolCount: number }

/** Ignore optional evidence if either side of the boundary is missing. Never search for a boundary. */
export function replyWork(text: string, value: unknown): ReplyWork | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { answerAt, toolCount } = value as Partial<ReplyWork>;
  if (typeof answerAt !== 'number' || !Number.isSafeInteger(answerAt) || answerAt < 3 || answerAt >= text.length
    || typeof toolCount !== 'number' || !Number.isSafeInteger(toolCount) || toolCount < 1 || toolCount > 65535) return;
  const chars = Array.from(text);
  if (chars[answerAt - 2] !== '\n' || chars[answerAt - 1] !== '\n'
    || !chars.slice(0, answerAt - 2).join('').trim() || !chars.slice(answerAt).join('').trim()) return;
  return { answerAt, toolCount };
}
