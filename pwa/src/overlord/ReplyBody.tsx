import { useState } from 'react';
import { Button, Icon } from '@overlord/ui';
import { replyWork, type ReplyWork } from '../../../shared/replyWork';
import { ReplyMarkdown } from '../lib/markdown';

/** The full row stays intact for copy, receipts and historical replay. */
export function ReplyBody({ text, work }: { text: string; work?: ReplyWork }) {
  const [expanded, setExpanded] = useState(false);
  const verified = replyWork(text, work);
  if (!verified) return <div className="oc-reply-text"><ReplyMarkdown text={text} /></div>;
  const { answerAt, toolCount } = verified;
  const chars = Array.from(text);
  return <>
    <Button variant="ghost" size="fit" className="oc-work" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <Icon name="chevron-right" />
      {toolCount} {toolCount === 1 ? 'tool call' : 'tool calls'}
    </Button>
    {expanded && <div className="oc-reply-text oc-steps"><ReplyMarkdown text={chars.slice(0, answerAt - 2).join('')} /></div>}
    <div className="oc-reply-text"><ReplyMarkdown text={chars.slice(answerAt).join('')} /></div>
  </>;
}
