import type { ChatTrace } from "@/lib/ai/chat-trace";
import { readServerSentEvents, type ChatStreamEvent } from "@/lib/ai/chat-events";
import type { AiMessageStatus } from "@/lib/db/schema-types";
import { ApiError } from "@/lib/query/api";

const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000];

export interface AiChatSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface StoredAiMessage {
  id: string;
  role: "user" | "assistant";
  status: AiMessageStatus;
  content: string;
  trace: ChatTrace | null;
  turnId: string | null;
}

export interface StoredAiChat {
  id: string;
  title: string;
  messages: StoredAiMessage[];
}

/** A new question, or a turn that is already running. */
export type AiChatSource = { chatId: string | null; question: string } | { turnId: string };

const turnUrl = (turnId: string) => `/api/ai/chat/turns/${encodeURIComponent(turnId)}`;

async function open(url: string, init: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: { ...init.headers, Accept: "text/event-stream" },
  });
  if (response.ok && response.body) return response.body;
  const payload = (await response.json().catch(() => null)) as { error?: unknown } | null;
  throw new ApiError(
    typeof payload?.error === "string" ? payload.error : `请求失败（HTTP ${response.status}）`,
    response.status,
  );
}

/** Resolves early when aborted. */
export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Report one reply as it is written. A dropped connection does not stop the
 * turn, so it is followed again until its final event arrives.
 */
export async function streamAiChat(
  source: AiChatSource,
  signal: AbortSignal,
  onEvent: (event: ChatStreamEvent) => void,
  delays: readonly number[] = RECONNECT_DELAYS_MS,
): Promise<void> {
  let turnId = "turnId" in source ? source.turnId : null;
  let attempt = 0;
  // Each reconnection replays the turn, so only text beyond this is progress.
  let received = 0;
  while (true) {
    try {
      const body: ReadableStream<Uint8Array> =
        turnId || "turnId" in source
          ? await open(turnUrl(turnId!), { signal })
          : await open("/api/ai/chat", {
              method: "POST",
              signal,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chatId: source.chatId,
                messages: [{ role: "user", content: source.question }],
              }),
            });
      for await (const { event, data } of readServerSentEvents(body)) {
        const next = { type: event, ...JSON.parse(data) } as ChatStreamEvent;
        if (next.type === "started") turnId = next.turnId;
        if (next.type === "text" && next.offset + next.text.length > received) {
          received = next.offset + next.text.length;
          attempt = 0;
        }
        onEvent(next);
        if (next.type === "done" || next.type === "error") return;
      }
    } catch (error) {
      // Before the turn exists there is nothing to follow. After that only a
      // refusal is final; a proxy answers 5xx while the server restarts.
      if (signal.aborted || !turnId || (error instanceof ApiError && error.status < 500))
        throw error;
    }
    if (!turnId || attempt >= delays.length) throw new Error("连接已断开，请重试");
    await wait(delays[attempt], signal);
    signal.throwIfAborted();
    attempt += 1;
  }
}

export async function stopAiChat(turnId: string): Promise<void> {
  const response = await fetch(turnUrl(turnId), { method: "DELETE" });
  if (!response.ok) throw new Error("停止失败，请重试");
}
