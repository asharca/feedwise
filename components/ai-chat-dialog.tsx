"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  CheckCircle2,
  Compass,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Wrench,
  XCircle,
} from "lucide-react";
import { useAiChat } from "@/lib/hooks/use-ai-chat";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface AiChatDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SUGGESTIONS = [
  "帮我从 RSSHub 查找并订阅 GitHub 每日热门",
  "总结一下我最近未读文章的重点",
  "今天全网有哪些热门趋势？",
  "看看我现在订阅了哪些源",
] as const;

export function AiChatDialog({ open, onOpenChange }: AiChatDialogProps) {
  const router = useRouter();
  const { messages, pending, send, stop, reset } = useAiChat();
  const [input, setInput] = useState("");
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending?.text]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  function sendMessage(text: string) {
    if (!text.trim() || pending) return;
    setInput("");
    void send(text);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  function handleReset() {
    reset();
    setInput("");
    inputRef.current?.focus();
  }

  function handleSelectArticle(id: string) {
    onOpenChange(false);
    router.push(`/reader?articleId=${id}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[82vh] max-h-[760px] w-[92vw] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="flex flex-row items-center justify-between border-b border-border/60 px-5 py-3.5 pr-12">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            AI 对话
          </DialogTitle>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleReset}
              disabled={Boolean(pending)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
            >
              <RotateCcw className="size-3.5" />
              新对话
            </button>
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 scrollbar-thin">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-5 py-6 text-center">
              <div className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Sparkles className="size-5" />
              </div>
              <div className="max-w-md space-y-1.5">
                <p className="text-sm font-medium text-foreground">你的订阅与阅读助手</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  可以聊近期订阅内容、查全网热点，也可以直接让我从 RSSHub 搜索并添加订阅。
                </p>
              </div>
              <div className="grid w-full max-w-lg grid-cols-1 gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5 text-left text-xs leading-relaxed text-foreground transition-colors hover:border-border hover:bg-muted/70"
                  >
                    <Compass className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((msg) =>
                msg.role === "user" ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-foreground px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-background">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex flex-col items-start gap-2">
                    {msg.activities && msg.activities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {msg.activities.map((act, idx) => (
                          <span
                            key={`${msg.id}-act-${idx}`}
                            title={act.detail}
                            className={cn(
                              "inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px]",
                              act.status === "ok"
                                ? "border-border/70 bg-muted/40 text-muted-foreground"
                                : "border-destructive/30 bg-destructive/5 text-destructive",
                            )}
                          >
                            {act.status === "ok" ? (
                              act.name === "subscribe_feed" ? (
                                <CheckCircle2 className="size-3 shrink-0 text-emerald-500" />
                              ) : (
                                <Wrench className="size-3 shrink-0" />
                              )
                            ) : (
                              <XCircle className="size-3 shrink-0" />
                            )}
                            <span className="truncate font-medium text-foreground/90">
                              {act.label}
                            </span>
                            {act.detail && (
                              <span className="max-w-[220px] truncate text-muted-foreground">
                                · {act.detail}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    <div
                      className={cn(
                        "max-w-[92%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
                        msg.isError
                          ? "border border-destructive/30 bg-destructive/5 text-destructive"
                          : "border border-border/60 bg-muted/40 text-foreground",
                      )}
                    >
                      {msg.content}
                    </div>

                    {msg.articles && msg.articles.length > 0 && (
                      <div className="w-full max-w-[92%] space-y-1.5 pt-0.5">
                        <p className="text-[11px] font-medium text-muted-foreground">相关文章</p>
                        <div className="space-y-1.5">
                          {msg.articles.map((article) => (
                            <button
                              key={article.id}
                              type="button"
                              onClick={() => handleSelectArticle(article.id)}
                              className="w-full rounded-xl border border-border/70 bg-background px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-muted/30"
                            >
                              {article.feedTitle && (
                                <div className="text-[11px] text-muted-foreground">
                                  {article.feedTitle}
                                </div>
                              )}
                              <div className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-foreground">
                                {article.title}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ),
              )}

              {pending && (
                <div className="flex flex-col items-start gap-2">
                  {pending.text && (
                    <div className="max-w-[92%] rounded-2xl rounded-bl-sm border border-border/60 bg-muted/40 px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                      {pending.text}
                    </div>
                  )}
                  {(!pending.text || pending.toolRunning) && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" />
                      <span>{pending.toolRunning ? "正在调用工具…" : "正在思考…"}</span>
                    </div>
                  )}
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-border/60 bg-background px-4 py-3">
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-muted/40 px-3 py-2 focus-within:border-ring">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入消息，例如：「帮我从 RSSHub 订阅阮一峰周刊」…"
              rows={1}
              disabled={Boolean(pending)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  sendMessage(input);
                }
              }}
              className="max-h-32 min-h-[24px] flex-1 resize-none bg-transparent text-sm leading-6 outline-none placeholder:text-muted-foreground disabled:opacity-50"
            />
            {pending?.turnId ? (
              <button
                type="button"
                aria-label="停止生成"
                onClick={() => void stop()}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-opacity hover:opacity-90"
              >
                <Square className="size-3 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="发送消息"
                disabled={Boolean(pending) || !input.trim()}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ArrowUp className="size-4" />
                )}
              </button>
            )}
          </div>
          <p className="mt-1.5 px-1 text-[11px] text-muted-foreground">
            Enter 发送 · Shift+Enter 换行
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
