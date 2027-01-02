import { createContext, useContext, useId, useState, type ReactNode, type Ref } from 'react';
import { Button, Icon } from '@overlord/ui';
import { replyWork } from '../../../shared/replyWork';
import type { ChatEntry } from '../../../shared/overlordChat';
import { ReplyMarkdown } from '../lib/markdown';

export const ReplyTools = createContext<ReadonlyMap<ChatEntry, ReactNode[]>>(new Map());

/** Only the prose is observed for a read receipt. An expanded result can fill the viewport. */
export function ReplyBody({ text, entry, proseRef }: { text: string; entry: ChatEntry; proseRef?: Ref<HTMLDivElement> }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const tools = useContext(ReplyTools).get(entry);
  const work = entry.kind === 'reply' && !entry.row.cut && !entry.row.offRecord ? entry.row.work : undefined;
  const count = tools?.length ?? replyWork(text, work)?.toolCount;
  const label = count === 1 ? '1 tool call' : count + ' tool calls';
  return <>
    {tools?.length ? <>
      <Button variant="ghost" size="fit" className="oc-work" aria-expanded={expanded} aria-controls={id}
        onClick={() => setExpanded(open => !open)}>
        <Icon name="chevron-right" />{label}
      </Button>
      <div id={id} className="oc-steps" hidden={!expanded}>{expanded && tools}</div>
    </> : count ? <p className="oc-quiet">{label} · Details unavailable</p> : null}
    <div ref={proseRef} className="oc-reply-text"><ReplyMarkdown text={text} /></div>
  </>;
}
