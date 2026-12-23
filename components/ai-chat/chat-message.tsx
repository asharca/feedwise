"use client";

import { memo, useState } from "react";
import { Check, ChevronDown, CircleAlert, Copy, RotateCcw, Wrench, XCircle } from "lucide-react";
import type { ChatToolActivity, CitedArticle } from "@/lib/ai/chat-trace";
import { runningToolLabel } from "@/lib/ai/chat-trace";
import type { AiChatMessage, PendingReply } from "@/lib/hooks/use-ai-chat";
import { toast } from "@/lib/toast";
import { ChatMarkdown } from "./chat-markdown";

const COLLAPSED_ARTICLES = 3;

function ToolActivities({ activities }: { activities: ChatToolActivity[] }) {
  const failed = activities.filter((activity) => activity.status === "error").length;
  return (
    <details className="group w-full text-xs text-muted-foreground">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Wrench className="size-3.5" />
        使用了 {activities.length} 次工具
        {failed > 0 && <span className="text-destructive">· {failed} 次失败</span>}
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <ul className="mt-2 space-y-1.5 border-l border-border pl-3">
        {activities.map((activity, index) => (
          <li key={index} className="flex min-w-0 items-center gap-1.5">
            {activity.status === "ok" ? (
              <Check className="size-3 shrink-0 text-success" />
            ) : (
              <XCircle className="size-3 shrink-0 text-destructive" />
            )}
            <span className="shrink-0 text-foreground/90">{activity.label}</span>
            {activity.detail && (
              <span className="truncate" title={activity.detail}>
                {activity.detail}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function CitedArticles({
  articles,
  onSelect,
}: {
  articles: CitedArticle[];
  onSelect: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? articles : articles.slice(0, COLLAPSED_ARTICLES);
  return (
    <div className="w-full overflow-hidden rounded-xl border border-border">
      {shown.map((article) => (
        <button
          key={article.id}
          type="button"
          onClick={() => onSelect(article.id)}
          className="flex w-full items-baseline gap-3 border-b border-border/60 px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-muted/60"
        >
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
            {article.title}
          </span>
          {article.feedTitle && (
            <span className="max-w-[35%] shrink-0 truncate text-[11px] text-muted-foreground">
              {article.feedTitle}
            </span>
          )}
        </button>
      ))}
      {articles.length > COLLAPSED_ARTICLES && !expanded && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="w-full px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
        >
          查看全部 {articles.length} 篇文章
        </button>
      )}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    } catch {
      toast.error("复制失败");
    }
  }
  return (
    <button
      type="button"
      aria-label={copied ? "已复制" : "复制回复"}
      onClick={() => void copy()}
      className="-ml-1.5 inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export const ChatMessage = memo(function ChatMessage({
  message,
  onSelectArticle,
  onRetry,
}: {
  message: AiChatMessage;
  onSelectArticle: (id: string) => void;
  /** Set on a failed reply that can be asked for again. */
  onRetry?: () => void;
}) {
  if (message.role === "user")
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground">
          {message.content}
        </div>
      </div>
    );

  if (message.isError)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive">
        <CircleAlert className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 break-words">{message.content}</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium transition-colors hover:bg-destructive/10"
          >
            <RotateCcw className="size-3.5" />
            重试
          </button>
        )}
      </div>
    );

  return (
    <div className="flex flex-col items-start gap-2.5">
      {message.activities && message.activities.length > 0 && (
        <ToolActivities activities={message.activities} />
      )}
      <ChatMarkdown>{message.content}</ChatMarkdown>
      {message.articles && message.articles.length > 0 && (
        <CitedArticles articles={message.articles} onSelect={onSelectArticle} />
      )}
      <CopyButton text={message.content} />
    </div>
  );
});

export function PendingMessage({ pending }: { pending: PendingReply }) {
  return (
    <div className="flex flex-col items-start gap-2.5">
      {pending.text && <ChatMarkdown>{pending.text}</ChatMarkdown>}
      {(!pending.text || pending.tool) && (
        <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="size-2 animate-pulse rounded-full bg-primary" />
          {pending.tool ? runningToolLabel(pending.tool) : "正在思考"}…
        </div>
      )}
    </div>
  );
}
