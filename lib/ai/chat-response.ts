import type { ChatStreamEvent } from "@/lib/ai/chat-events";

const HEARTBEAT_MS = 15_000;

/** Closing the response stops observing; `onError` turns a failure into a safe message. */
export function chatEventResponse(
  events: AsyncGenerator<ChatStreamEvent>,
  onError: (error: unknown) => string,
): Response {
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      heartbeat = setInterval(() => {
        if ((controller.desiredSize ?? 0) > 0) controller.enqueue(encoder.encode(": ping\n\n"));
      }, HEARTBEAT_MS);
    },
    async pull(controller) {
      let next: ChatStreamEvent | null;
      try {
        const result = await events.next();
        next = result.done ? null : result.value;
      } catch (error) {
        next = { type: "error", error: onError(error) };
        void events.return(undefined);
      }
      if (closed) return;
      if (next) {
        const { type, ...data } = next;
        controller.enqueue(encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`));
      } else {
        clearInterval(heartbeat);
        controller.close();
      }
    },
    cancel() {
      closed = true;
      clearInterval(heartbeat);
      void events.return(undefined).catch(() => undefined);
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
