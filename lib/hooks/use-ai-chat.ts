"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ChatToolActivity, CitedArticle } from "@/lib/ai/chat-trace";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import {
  stopAiChat,
  streamAiChat,
  wait,
  type AiChatSource,
  type StoredAiChat,
  type StoredAiMessage,
} from "@/lib/query/ai-chat";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { toast } from "@/lib/toast";

/** How often to look for a reply that cannot be followed as it is written. */
const POLL_MS = 3_000;

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  articles?: CitedArticle[];
  activities?: ChatToolActivity[];
  isError?: boolean;
}

/** The reply being written. `turnId` is set once it can be stopped on the server. */
export interface PendingReply {
  text: string;
  /** Name of the tool that is running. */
  tool: string | null;
  turnId: string | null;
}

let messageSeq = 0;
function nextMessageId(): string {
  messageSeq += 1;
  return `msg-${Date.now()}-${messageSeq}`;
}

const fromStored = ({ id, role, status, content, trace }: StoredAiMessage): AiChatMessage => ({
  id,
  role,
  content,
  articles: trace?.articles,
  activities: trace?.activities,
  isError: status === "error",
});

export function useAiChat() {
  const queryClient = useQueryClient();
  const [chatId, setChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [pending, setPending] = useState<PendingReply | null>(null);
  const [loading, setLoading] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  /** Leaving a chat only stops watching it; its reply is still written and stored. */
  function watch(): AbortSignal {
    controller.current?.abort();
    controller.current = new AbortController();
    return controller.current.signal;
  }

  function finish(message: Omit<AiChatMessage, "id" | "role">) {
    setPending(null);
    setMessages((prev) => [...prev, { id: nextMessageId(), role: "assistant", ...message }]);
    void queryClient.invalidateQueries({ queryKey: queryKeys.aiChats.all });
  }

  function apply(event: ChatStreamEvent) {
    switch (event.type) {
      case "chat":
        setChatId(event.chatId);
        void queryClient.invalidateQueries({ queryKey: queryKeys.aiChats.all });
        return;
      case "started":
        setPending((prev) => prev && { ...prev, turnId: event.turnId });
        return;
      case "text":
        setPending(
          (prev) =>
            prev && {
              ...prev,
              tool: null,
              text: prev.text.slice(0, event.offset) + event.text,
            },
        );
        return;
      case "tool":
        setPending(
          (prev) => prev && { ...prev, tool: event.status === "running" ? event.name : null },
        );
        return;
      case "error":
        finish({ content: event.error, isError: true });
        return;
      case "done": {
        finish({ content: event.reply, articles: event.articles, activities: event.activities });
        for (const domain of event.mutatedDomains)
          void queryClient.invalidateQueries({ queryKey: queryKeys[domain].all });
        if (event.activities.some((a) => a.name === "subscribe_feed" && a.status === "ok"))
          toast.success("已更新订阅列表");
      }
    }
  }

  async function follow(source: AiChatSource, signal: AbortSignal) {
    try {
      await streamAiChat(source, signal, (event) => {
        if (!signal.aborted) apply(event);
      });
    } catch (error) {
      if (signal.aborted) return;
      finish({ content: error instanceof Error ? error.message : "AI 对话失败", isError: true });
    }
  }

  async function send(rawText: string) {
    const question = rawText.trim();
    if (!question || pending || loading) return;
    setMessages((prev) => {
      // Asking again after a failure replaces the failed attempt, as the server does.
      const failed = prev.at(-1)?.isError && prev.at(-2)?.content === question;
      return [
        ...(failed ? prev.slice(0, -2) : prev),
        { id: nextMessageId(), role: "user", content: question },
      ];
    });
    setPending({ text: "", tool: null, turnId: null });
    await follow({ chatId, question }, watch());
  }

  /** Returns the stored messages, or null when they could not be read. */
  async function openChat(id: string): Promise<StoredAiMessage[] | null> {
    const signal = watch();
    setChatId(id);
    setMessages([]);
    setPending(null);
    setLoading(true);
    try {
      while (true) {
        const chat = await apiFetch<StoredAiChat>(`/api/ai/chats/${id}`, { signal });
        if (signal.aborted) return null;
        const reply = chat.messages.at(-1);
        setMessages(chat.messages.filter((m) => m.status !== "pending").map(fromStored));
        setLoading(false);
        if (reply?.status !== "pending") {
          setPending(null);
          return chat.messages;
        }
        setPending({ text: "", tool: null, turnId: reply.turnId });
        if (reply.turnId) {
          await follow({ turnId: reply.turnId }, signal);
          return chat.messages;
        }
        await wait(POLL_MS, signal);
        if (signal.aborted) return null;
      }
    } catch (error) {
      if (signal.aborted) return null;
      setLoading(false);
      setPending(null);
      toast.error(error instanceof Error ? error.message : "无法打开对话");
      return null;
    }
  }

  function newChat() {
    watch();
    setChatId(null);
    setMessages([]);
    setPending(null);
    setLoading(false);
  }

  /** The reply may have arrived after this page lost it; only ask again if not. */
  async function retry() {
    const question = messages.findLast((m) => m.role === "user")?.content;
    if (!question || pending) return;
    if (chatId) {
      const stored = await openChat(chatId);
      if (!stored) return;
      const answered = stored.at(-1)?.status !== "error" && stored.at(-2)?.content === question;
      if (answered) return;
    }
    await send(question);
  }

  async function stop() {
    if (!pending?.turnId) return;
    try {
      await stopAiChat(pending.turnId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "停止失败，请重试");
    }
  }

  return { chatId, messages, pending, loading, send, stop, retry, openChat, newChat };
}
