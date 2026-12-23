import { randomUUID } from "node:crypto";
import OpenAI from "openai";
import type { ResponseStreamEvent } from "openai/resources/responses/responses";
import type { ConversationTurn } from "@/lib/ai/chat";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { TURN_TTL_SECONDS, readTurnTrace } from "@/lib/ai/chat-turns";
import { issueTurnToken } from "@/lib/oauth/store";

/** Leaves room for what ToolPlane adds around the messages. */
const MAX_INPUT_CHARS = 19_000;
/** Issued by this server to itself, never through client registration. */
const TURN_CLIENT_ID = "toolplane-chat";

export interface ToolPlaneChatDeps {
  issueTurnToken: typeof issueTurnToken;
  readTurnTrace: typeof readTurnTrace;
}
const defaultDeps: ToolPlaneChatDeps = { issueTurnToken, readTurnTrace };

export function toolPlaneErrorMessage(error: unknown): string {
  if (error instanceof OpenAI.APIError) {
    if (error.code === "conversation_busy") return "上一条消息还在处理，请稍后再试";
    if (error.status === 429) return "AI 对话请求过多，请稍后再试";
  }
  return "AI 对话服务暂时不可用，请稍后再试";
}

/** ToolPlane answered that this turn cannot be followed; other failures pass. */
function isRefusal(error: unknown): boolean {
  if (!(error instanceof OpenAI.APIError) || error.status === undefined) return false;
  return error.status < 500 && ![408, 409, 429].includes(error.status);
}

/** The latest messages that fit; the oldest ones are dropped first. */
export function recentMessages(history: ConversationTurn[]): ConversationTurn[] {
  let used = 0;
  const first = history.findLastIndex((message) => {
    used += message.content.length;
    return used > MAX_INPUT_CHARS;
  });
  return history.slice(Math.min(first + 1, history.length - 1));
}

export interface ToolPlaneChatRequest {
  userId: string;
  /** This deployment's MCP address, which the turn's token is bound to. */
  resource: string;
  history: ConversationTurn[];
  /** Where the turn's tool calls are recorded. */
  trace: string;
  /** The conversation to continue, if ToolPlane has one. */
  conversationId: string | null;
  /** A one-off request leaves nothing behind in ToolPlane. */
  keep: boolean;
}

/** Once the turn has started, losing the connection ends the events without an error. */
export async function* runToolPlaneChat(
  client: OpenAI,
  request: ToolPlaneChatRequest,
  deps: ToolPlaneChatDeps = defaultDeps,
): AsyncGenerator<ChatStreamEvent> {
  const { trace, conversationId } = request;
  const authorization = await deps.issueTurnToken(
    {
      userId: request.userId,
      clientId: TURN_CLIENT_ID,
      resource: request.resource,
      chatTurn: trace,
    },
    TURN_TTL_SECONDS,
  );
  const mcpTool = {
    type: "mcp",
    server_label: "feedwise",
    server_url: request.resource,
    authorization,
  } as const;
  const start = (conversation: string | null, attachTool: boolean) =>
    client.responses.create(
      {
        model: "default",
        // ToolPlane holds the earlier messages of a conversation it continues.
        input: conversation ? request.history.slice(-1) : recentMessages(request.history),
        conversation: conversation ?? undefined,
        ...(attachTool ? { tools: [mcpTool] } : {}),
        // A dropped connection must not stop the reply; it is followed again.
        background: true,
        stream: true,
      },
      // Lets the SDK retry without running the message twice.
      { headers: { "Idempotency-Key": randomUUID() } },
    );

  let attachTool = true;
  const openStream = async (conversation: string | null) => {
    try {
      return await start(conversation, attachTool);
    } catch (error) {
      // If the bound Assistant does not attach Feedwise's MCP at `request.resource`,
      // ToolPlane rejects `tools` with `mcp_server_not_found`; retry without `tools`.
      if (attachTool && error instanceof OpenAI.APIError && error.code === "mcp_server_not_found") {
        attachTool = false;
        return start(conversation, false);
      }
      throw error;
    }
  };

  const events = await openStream(conversationId).catch((error: unknown) => {
    // Deleted there, or created by an app that was replaced since.
    if (
      conversationId &&
      error instanceof OpenAI.APIError &&
      error.code === "conversation_not_found"
    )
      return openStream(null);
    throw error;
  });

  let used: string | undefined;
  let finished = false;
  try {
    for await (const event of toChatEvents(events, trace, deps)) {
      yield event;
      if (event.type === "started") used = event.conversationId;
      finished ||= event.type === "done" || event.type === "error";
    }
  } catch (error) {
    if (!used || isRefusal(error)) throw error;
    console.error("[ai-chat] Lost the ToolPlane stream", error);
  }
  if (finished && used && !request.keep)
    await client.conversations.delete(used).catch((cause: unknown) => {
      console.error("[ai-chat] Could not delete a one-off conversation", cause);
    });
}

/** Follow a turn again after the connection dropped; it replays from its start. */
export async function* resumeToolPlaneChat(
  client: OpenAI,
  turn: { turnId: string; trace: string },
  signal?: AbortSignal,
  deps: ToolPlaneChatDeps = defaultDeps,
): AsyncGenerator<ChatStreamEvent> {
  try {
    yield* toChatEvents(
      await client.responses.retrieve(turn.turnId, { stream: true }, { signal }),
      turn.trace,
      deps,
    );
  } catch (error) {
    if (isRefusal(error)) throw error;
    if (!signal?.aborted) console.error("[ai-chat] Lost the ToolPlane stream", error);
  }
}

async function* toChatEvents(
  events: AsyncIterable<ResponseStreamEvent>,
  trace: string,
  deps: ToolPlaneChatDeps,
): AsyncGenerator<ChatStreamEvent> {
  let offset = 0;
  for await (const event of events) {
    switch (event.type) {
      case "response.created":
        yield {
          type: "started",
          conversationId: event.response.conversation?.id ?? "",
          turnId: event.response.id,
        };
        break;
      case "response.output_text.delta":
        yield { type: "text", offset, text: event.delta };
        offset += event.delta.length;
        break;
      case "response.output_item.added":
      case "response.output_item.done": {
        const { item } = event;
        if (item.type !== "mcp_call") break;
        yield {
          type: "tool",
          id: item.id,
          name: item.name,
          status:
            event.type === "response.output_item.added"
              ? "running"
              : item.status === "completed"
                ? "completed"
                : "failed",
        };
        break;
      }
      case "response.failed":
        yield { type: "error", error: "AI 回复失败，请重试" };
        break;
      case "response.completed":
      case "response.incomplete": {
        const { output, status } = event.response;
        const reply = output
          .flatMap((item) => (item.type === "message" ? item.content : []))
          .map((part) => (part.type === "output_text" ? part.text : ""))
          .join("");
        const stopped = status === "cancelled";
        yield {
          type: "done",
          reply: reply || (stopped ? "已停止。" : "已完成操作。"),
          ...(stopped ? { stopped } : {}),
          ...(await deps.readTurnTrace(trace)),
        };
      }
    }
  }
}
