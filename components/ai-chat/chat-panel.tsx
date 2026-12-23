"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, History, Sparkles, SquarePen, X } from "lucide-react";
import { ChatComposer } from "@/components/ai-chat/chat-composer";
import { ChatHistory } from "@/components/ai-chat/chat-history";
import { ChatMessage, PendingMessage } from "@/components/ai-chat/chat-message";
import { useChatPanel } from "@/components/ai-chat/chat-panel-state";
import { useAnimatedSidebar } from "@/components/motion/animated-sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiChat } from "@/lib/hooks/use-ai-chat";

const SUGGESTIONS = [
  "总结一下我最近未读文章的重点",
  "今天全网有哪些热门趋势？",
  "帮我从 RSSHub 查找并订阅 GitHub 每日热门",
  "看看我现在订阅了哪些源",
] as const;

/** Closer to the end than this counts as reading along. */
const FOLLOW_DISTANCE = 80;

/** From here up the panel sits beside the page; below, it covers part or all of it. */
const DOCKED = "(min-width: 1280px)";
/** Docked, but too narrow for the full navigation, a list, an article and the chat. */
const TIGHT = "(min-width: 1280px) and (max-width: 1535px)";

const ICON_BUTTON =
  "inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

export function ChatPanel() {
  const { open, setOpen } = useChatPanel();
  const { open: navOpen, setOpen: setNavOpen } = useAnimatedSidebar();
  const router = useRouter();
  const pathname = usePathname();
  const chat = useAiChat();
  const { chatId, messages, pending, loading } = chat;
  // The history takes the place of the chat.
  const [showHistory, setShowHistory] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && following.current) element.scrollTop = element.scrollHeight;
  }, [messages, pending, open, showHistory]);

  const navOpenRef = useRef(navOpen);
  navOpenRef.current = navOpen;
  useEffect(() => {
    if (!open || !navOpenRef.current || !window.matchMedia(TIGHT).matches) return;
    setNavOpen(false);
    return () => setNavOpen(true);
  }, [open, setNavOpen]);

  function close() {
    setOpen(false);
    setShowHistory(false);
  }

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
    if (!window.matchMedia(DOCKED).matches) close();
    // Keep the list the reader is in.
    const params = new URLSearchParams(pathname === "/reader" ? window.location.search : "");
    params.set("articleId", id);
    router.push(`/reader?${params}`);
  }

  const empty = messages.length === 0 && !pending && !loading;

  if (!open) return null;
  return (
    <aside
      aria-label="AI 对话"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        // An article open beside the chat listens on the document, as React does.
        event.nativeEvent.stopImmediatePropagation();
        close();
      }}
      className="fixed inset-y-0 right-0 z-40 flex w-full animate-in flex-col border-border bg-background pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)] duration-200 slide-in-from-right-8 fade-in motion-reduce:animate-none sm:w-[25rem] sm:border-l sm:shadow-2xl xl:static xl:z-auto xl:shrink-0 xl:py-0 xl:shadow-none 2xl:w-[27rem]"
    >
      <header className="flex h-14 shrink-0 items-center gap-1 px-3">
        {showHistory ? (
          <button
            type="button"
            aria-label="返回对话"
            onClick={() => setShowHistory(false)}
            className={ICON_BUTTON}
          >
            <ArrowLeft className="size-4" />
          </button>
        ) : (
          <Sparkles className="mx-2 size-4 text-primary" />
        )}
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {showHistory ? "历史对话" : "AI 对话"}
        </h2>
        {!showHistory && (
          <button
            type="button"
            aria-label="历史对话"
            title="历史对话"
            onClick={() => setShowHistory(true)}
            className={ICON_BUTTON}
          >
            <History className="size-4" />
          </button>
        )}
        <button
          type="button"
          aria-label="新对话"
          title="新对话"
          onClick={newChat}
          className={ICON_BUTTON}
        >
          <SquarePen className="size-4" />
        </button>
        <button
          type="button"
          aria-label="关闭 AI 对话"
          title="关闭"
          onClick={close}
          className={ICON_BUTTON}
        >
          <X className="size-4" />
        </button>
      </header>

      {showHistory ? (
        <ChatHistory
          activeId={chatId}
          onOpen={openChat}
          onDeleted={(id) => {
            if (id === chatId) chat.newChat();
          }}
        />
      ) : (
        <>
          <div
            ref={scrollRef}
            onScroll={(event) => {
              const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
              following.current = scrollHeight - scrollTop - clientHeight < FOLLOW_DISTANCE;
            }}
            className="min-h-0 flex-1 overflow-y-auto px-4 py-2 scrollbar-thin"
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
                <div className="grid w-full gap-2">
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
              <div className="space-y-6 pb-4">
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
            focusKey={String(chatId)}
            onSend={send}
            onStop={() => void chat.stop()}
          />
        </>
      )}
    </aside>
  );
}
