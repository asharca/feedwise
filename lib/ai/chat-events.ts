import type { ChatTrace } from "@/lib/ai/chat-trace";

/**
 * Server-sent events of one AI chat turn, shared by the route and the browser. A
 * stream that ends without `done` or `error` lost sight of a turn that still runs.
 */
export type ChatStreamEvent =
  /** The stored chat this turn belongs to; always first when there is one. */
  | { type: "chat"; chatId: string }
  | { type: "started"; conversationId: string; turnId: string }
  /** The reply equals its first `offset` characters followed by `text`. */
  | { type: "text"; offset: number; text: string }
  | { type: "tool"; id: string; name: string; status: "running" | "completed" | "failed" }
  | ({ type: "done"; reply: string; stopped?: boolean } & ChatTrace)
  | { type: "error"; error: string };

/** Decode a server-sent event stream; comments and unknown fields are skipped. */
export async function* readServerSentEvents(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<{ event: string; data: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let end = buffer.indexOf("\n\n");
      while (end >= 0) {
        const lines = buffer.slice(0, end).split("\n");
        buffer = buffer.slice(end + 2);
        const field = (name: string) =>
          lines
            .filter((line) => line.startsWith(`${name}:`))
            .map((line) => line.slice(name.length + 1).replace(/^ /, ""))
            .join("\n");
        const data = field("data");
        if (data) yield { event: field("event") || "message", data };
        end = buffer.indexOf("\n\n");
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
