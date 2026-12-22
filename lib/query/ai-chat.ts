import { readServerSentEvents, type ChatStreamEvent } from "@/lib/ai/chat-events";
import { ApiError } from "@/lib/query/api";

const RECONNECT_DELAYS_MS = [500, 1_000, 2_000, 4_000, 8_000];

export interface AiChatRequest {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  conversationId: string | null;
}

const turnUrl = (conversationId: string, turnId: string) =>
  `/api/ai/chat/turns/${encodeURIComponent(turnId)}?conversationId=${encodeURIComponent(conversationId)}`;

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

function wait(ms: number, signal: AbortSignal) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => resolve(), { once: true });
  return promise.finally(() => clearTimeout(timer));
}

/**
 * Report one reply as it is written. A dropped connection does not stop the
 * turn, so it is followed again until its final event arrives.
 */
export async function streamAiChat(
  request: AiChatRequest,
  signal: AbortSignal,
  onEvent: (event: ChatStreamEvent) => void,
  delays: readonly number[] = RECONNECT_DELAYS_MS,
): Promise<void> {
  let turn: { conversationId: string; turnId: string } | null = null;
  let attempt = 0;
  while (true) {
    try {
      const body: ReadableStream<Uint8Array> = turn
        ? await open(turnUrl(turn.conversationId, turn.turnId), { signal })
        : await open("/api/ai/chat", {
            method: "POST",
            signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request),
          });
      for await (const { event, data } of readServerSentEvents(body)) {
        const next = { type: event, ...JSON.parse(data) } as ChatStreamEvent;
        if (next.type === "started") turn = next;
        else attempt = 0;
        onEvent(next);
        if (next.type === "done" || next.type === "error") return;
      }
    } catch (error) {
      // Before the turn exists there is nothing to follow; a refusal is final.
      if (signal.aborted || !turn || error instanceof ApiError) throw error;
    }
    if (!turn || attempt >= delays.length) throw new Error("连接已断开，请重试");
    await wait(delays[attempt], signal);
    signal.throwIfAborted();
    attempt += 1;
  }
}

export async function stopAiChat(conversationId: string, turnId: string): Promise<void> {
  const response = await fetch(turnUrl(conversationId, turnId), { method: "DELETE" });
  if (!response.ok) throw new Error("停止失败，请重试");
}
