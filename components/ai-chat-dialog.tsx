"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, History, Sparkles } from "lucide-react";
import { ChatComposer } from "@/components/ai-chat/chat-composer";
import { ChatHistory } from "@/components/ai-chat/chat-history";
import { ChatMessage, PendingMessage } from "@/components/ai-chat/chat-message";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiChat } from "@/lib/hooks/use-ai-chat";
import { cn } from "@/lib/utils";

interface AiChatDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SUGGESTIONS = [
  "总结一下我最近未读文章的重点",
  "今天全网有哪些热门趋势？",
  "帮我从 RSSHub 查找并订阅 GitHub 每日热门",
  "看看我现在订阅了哪些源",
] as const;

/** Closer to the end than this counts as reading along. */
const FOLLOW_DISTANCE = 80;

export function AiChatDialog({ open, onOpenChange }: AiChatDialogProps) {
  const router = useRouter();
  const chat = useAiChat();
  const { chatId, messages, pending, loading } = chat;
  // On a narrow screen the history takes the place of the chat.
  const [showHistory, setShowHistory] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [messages, pending]);

  useEffect(() => {
    if (open) setShowHistory(false);
  }, [open]);

  function send(text: string) {
    following.current = true;
    void chat.send(text);
  }

  function openChat(id: string) {
    setShowHistory(false);
    if (id === chatId) return;
    following.current = true;
    void chat.openChat(id);
  }

  function newChat() {
    setShowHistory(false);
    chat.newChat();
  }

  function selectArticle(id: string) {
    onOpenChange(false);
    router.push(`/reader?articleId=${id}`);
  }

  const empty = messages.length === 0 && !pending && !loading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ariaLabel="AI 对话"
        initialFocus="panel"
        className="flex h-[86dvh] max-h-[820px] w-full max-w-4xl flex-row gap-0 overflow-hidden p-0"
      >
        <aside
          className={cn(
            "w-full shrink-0 border-border bg-muted/30 pt-12 sm:block sm:w-56 sm:border-r sm:pt-0",
            !showHistory && "hidden",
          )}
        >
          <button
            type="button"
            onClick={() => setShowHistory(false)}
            className="absolute top-4 left-3 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:hidden"
          >
            <ArrowLeft className="size-4" />
            返回
          </button>
          <ChatHistory
            activeId={chatId}
            onOpen={openChat}
            onNew={newChat}
            onDeleted={(id) => {
              if (id === chatId) chat.newChat();
            }}
          />
        </aside>

        <div className={cn("min-w-0 flex-1 flex-col sm:flex", showHistory ? "hidden" : "flex")}>
          <header className="flex h-14 shrink-0 items-center gap-2 px-4 pr-14 sm:px-6">
            <button
              type="button"
              aria-label="历史对话"
              onClick={() => setShowHistory(true)}
              className="-ml-1 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:hidden"
            >
              <History className="size-4" />
            </button>
            <DialogTitle className="truncate text-sm">AI 对话</DialogTitle>
          </header>

          <div
            ref={scrollRef}
            onScroll={(event) => {
              const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
              following.current = scrollHeight - scrollTop - clientHeight < FOLLOW_DISTANCE;
            }}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-2 scrollbar-thin sm:px-6"
          >
            {empty ? (
              <div className="mx-auto flex min-h-full max-w-lg flex-col items-center justify-center gap-6 py-6 text-center">
                <div className="space-y-2">
                  <Sparkles className="mx-auto size-6 text-primary" />
                  <p className="text-lg font-semibold tracking-tight">想了解什么？</p>
                  <p className="text-sm text-muted-foreground">
                    可以总结订阅内容、查看全网热点，也可以添加新的订阅源。
                  </p>
                </div>
                <div className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => send(prompt)}
                      className="rounded-xl border border-border px-3.5 py-3 text-left text-xs leading-relaxed transition-colors hover:bg-muted"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-2xl space-y-6 pb-4">
                {loading && (
                  <div aria-label="正在加载对话" className="space-y-3 pt-2">
                    <Skeleton className="ml-auto h-10 w-1/2" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                )}
                {messages.map((message, index) => (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    onSelectArticle={selectArticle}
                    onRetry={
                      message.isError && index === messages.length - 1 && !pending
                        ? () => void chat.retry()
                        : undefined
                    }
                  />
                ))}
                {pending && <PendingMessage pending={pending} />}
              </div>
            )}
          </div>

          <ChatComposer
            busy={Boolean(pending) || loading}
            canStop={Boolean(pending?.turnId)}
            focusKey={`${open}:${chatId}:${showHistory}`}
            onSend={send}
            onStop={() => void chat.stop()}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
