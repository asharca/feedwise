"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ChatToolActivity, CitedArticle } from "@/lib/ai/chat-trace";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { stopAiChat, streamAiChat } from "@/lib/query/ai-chat";
import { queryKeys } from "@/lib/query/keys";
import { toast } from "@/lib/toast";

const MAX_HISTORY_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 20_000;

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
  toolRunning: boolean;
  turnId: string | null;
}

let messageSeq = 0;
function nextMessageId(): string {
  messageSeq += 1;
  return `msg-${Date.now()}-${messageSeq}`;
}

export function useAiChat() {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [pending, setPending] = useState<PendingReply | null>(null);
  const conversationId = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  function finish(message: Omit<AiChatMessage, "id" | "role">) {
    setPending(null);
    setMessages((prev) => [...prev, { id: nextMessageId(), role: "assistant", ...message }]);
  }

  function apply(event: ChatStreamEvent) {
    switch (event.type) {
      case "started":
        conversationId.current = event.conversationId;
        setPending((prev) => prev && { ...prev, turnId: event.turnId });
        return;
      case "text":
        setPending(
          (prev) =>
            prev && {
              ...prev,
              toolRunning: false,
              text: prev.text.slice(0, event.offset) + event.text,
            },
        );
        return;
      case "tool":
        setPending((prev) => prev && { ...prev, toolRunning: event.status === "running" });
        return;
      case "error":
        toast.error(event.error);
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

  async function send(rawText: string) {
    const content = rawText.trim();
    if (!content || pending) return;
    const message: AiChatMessage = { id: nextMessageId(), role: "user", content };
    const history = [...messages, message]
      .filter((m) => !m.isError)
      .slice(-MAX_HISTORY_MESSAGES)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));
    setMessages((prev) => [...prev, message]);
    setPending({ text: "", toolRunning: false, turnId: null });
    const current = new AbortController();
    controller.current = current;
    try {
      await streamAiChat(
        { messages: history, conversationId: conversationId.current },
        current.signal,
        apply,
      );
    } catch (error) {
      if (current.signal.aborted) return;
      const failure = error instanceof Error ? error.message : "AI 对话失败";
      toast.error(failure);
      finish({ content: failure, isError: true });
    }
  }

  async function stop() {
    if (!pending?.turnId || !conversationId.current) return;
    try {
      await stopAiChat(conversationId.current, pending.turnId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "停止失败，请重试");
    }
  }

  function reset() {
    if (pending) return;
    conversationId.current = null;
    setMessages([]);
  }

  return { messages, pending, send, stop, reset };
}
