import { randomUUID } from "node:crypto";
import type { ConversationTurn } from "@/lib/ai/chat";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { TURN_TTL_SECONDS, findTurnTrace, readTurnTrace, rememberTurn } from "@/lib/ai/chat-turns";
import { ToolPlaneError, type ToolPlaneClient, type ToolPlaneEvent } from "@/lib/ai/toolplane";
import { issueTurnToken } from "@/lib/oauth/store";

const MAX_INPUT_CHARS = 20_000;
/** Issued by this server to itself, never through client registration. */
const TURN_CLIENT_ID = "toolplane-chat";

export interface ToolPlaneChatDeps {
  issueTurnToken: typeof issueTurnToken;
  rememberTurn: typeof rememberTurn;
  findTurnTrace: typeof findTurnTrace;
  readTurnTrace: typeof readTurnTrace;
}
const defaultDeps: ToolPlaneChatDeps = {
  issueTurnToken,
  rememberTurn,
  findTurnTrace,
  readTurnTrace,
};

export function toolPlaneErrorMessage(error: unknown): string {
  if (error instanceof ToolPlaneError) {
    if (error.code === "conversation_busy") return "上一条消息还在处理，请稍后再试";
    if (["rate_limited", "concurrency_limited"].includes(error.code))
      return "AI 对话请求过多，请稍后再试";
  }
  return "AI 对话服务暂时不可用，请稍后再试";
}

/**
 * The new message, with earlier turns as text when the conversation does not
 * hold them. The oldest ones are dropped first when the text would be too long.
 */
export function turnInput(history: ConversationTurn[], includeHistory: boolean): string {
  const message = history.at(-1)?.content ?? "";
  let used = message.length + 40;
  const earlier: string[] = [];
  if (includeHistory)
    for (const { role, content } of history.slice(0, -1).reverse()) {
      const line = `${role === "user" ? "用户" : "助手"}：${content}`;
      used += line.length + 1;
      if (used > MAX_INPUT_CHARS) break;
      earlier.unshift(line);
    }
  return earlier.length
    ? `此前的对话：\n${earlier.join("\n")}\n\n用户的新消息：\n${message}`
    : message;
}

export interface ToolPlaneChatRequest {
  userId: string;
  /** This deployment's MCP address, which the turn's token is bound to. */
  resource: string;
  history: ConversationTurn[];
  /** Null starts a conversation to continue; undefined is a one-off request. */
  conversationId?: string | null;
}

export async function* runToolPlaneChat(
  client: ToolPlaneClient,
  request: ToolPlaneChatRequest,
  signal?: AbortSignal,
  deps: ToolPlaneChatDeps = defaultDeps,
): AsyncGenerator<ChatStreamEvent> {
  const trace = randomUUID();
  const idempotencyKey = randomUUID();
  const mcpToken = await deps.issueTurnToken(
    {
      userId: request.userId,
      clientId: TURN_CLIENT_ID,
      resource: request.resource,
      chatTurn: trace,
    },
    TURN_TTL_SECONDS,
  );
  const start = (id: string, includeHistory: boolean) =>
    client.startTurn(
      id,
      { text: turnInput(request.history, includeHistory), idempotencyKey, mcpToken },
      signal,
    );
  const startFresh = async () => {
    const id = await client.createConversation(signal);
    return { id, events: await start(id, true) };
  };

  const { conversationId } = request;
  const { id, events } = conversationId
    ? await start(conversationId, false).then(
        (events) => ({ id: conversationId, events }),
        (error: unknown) => {
          // Deleted there, or created by an app that was replaced since.
          if (error instanceof ToolPlaneError && error.code === "conversation_not_found")
            return startFresh();
          throw error;
        },
      )
    : await startFresh();

  let finished = false;
  for await (const event of events) {
    if (event.type === "started") await deps.rememberTurn(request.userId, event.turn_id, trace);
    for await (const next of toChatEvents(event, id, trace, deps)) {
      finished ||= next.type === "done" || next.type === "error";
      yield next;
    }
  }
  if (finished && conversationId === undefined)
    await client.deleteConversation(id).catch((cause: unknown) => {
      console.error("[ai-chat] Could not delete a one-off conversation", cause);
    });
}

/** Follow a turn again after the connection dropped; it replays from its start. */
export async function* resumeToolPlaneChat(
  client: ToolPlaneClient,
  turn: { userId: string; conversationId: string; turnId: string },
  signal?: AbortSignal,
  deps: ToolPlaneChatDeps = defaultDeps,
): AsyncGenerator<ChatStreamEvent> {
  const trace = await deps.findTurnTrace(turn.userId, turn.turnId);
  if (!trace) throw new ToolPlaneError("turn_not_found", 404);
  const events = await client.resumeTurn(turn.conversationId, turn.turnId, signal);
  for await (const event of events) yield* toChatEvents(event, turn.conversationId, trace, deps);
}

async function* toChatEvents(
  event: ToolPlaneEvent,
  conversationId: string,
  trace: string,
  deps: ToolPlaneChatDeps,
): AsyncGenerator<ChatStreamEvent> {
  switch (event.type) {
    case "started":
      yield { type: "started", conversationId, turnId: event.turn_id };
      return;
    case "text":
    case "tool":
      yield event;
      return;
    case "completed":
      if (event.status === "failed") {
        yield { type: "error", error: "AI 回复失败，请重试" };
        return;
      }
      yield {
        type: "done",
        reply: event.text || (event.status === "cancelled" ? "已停止。" : "已完成操作。"),
        conversationId,
        ...(event.status === "cancelled" ? { stopped: true } : {}),
        ...(await deps.readTurnTrace(trace)),
      };
  }
}
