import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { runAiChat } from "@/lib/ai/chat";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { recordReply } from "@/lib/ai/chat-record";
import { chatEventResponse } from "@/lib/ai/chat-response";
import { createToolPlaneClient, getToolPlaneConfig } from "@/lib/ai/toolplane";
import { runToolPlaneChat, toolPlaneErrorMessage } from "@/lib/ai/toolplane-chat";
import { withAuth } from "@/lib/api/with-auth";
import { startReply } from "@/lib/db/queries/ai-chats";
import { getUserLlmConfig } from "@/lib/digest/llm-config";
import { oauthOrigin } from "@/lib/oauth/metadata";

export const runtime = "nodejs";
export const maxDuration = 900;

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(20_000),
});

const ChatRequestSchema = z.object({
  messages: z
    .array(MessageSchema)
    .min(1)
    .max(30)
    .refine((messages) => messages.at(-1)?.role === "user", "最后一条必须是用户消息"),
  /** A stored chat to continue, or null to start one. Without it nothing is kept. */
  chatId: z.uuid().nullish(),
});

/**
 * Answers with server-sent events when asked for them, otherwise with one JSON
 * result. ToolPlane runs the chat when this deployment is configured for it;
 * otherwise the user's own model key does. A stored chat supplies its own history,
 * so only the last message is read.
 */
export const POST = withAuth(async (req, session) => {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.message }, { status: 400 });
  }
  const { messages, chatId } = parsed.data;
  const userId = session.user.id;
  const toolPlane = getToolPlaneConfig();
  const llmConfig = toolPlane ? null : await getUserLlmConfig(userId);
  if (!toolPlane && !llmConfig) {
    return NextResponse.json(
      { success: false, error: "尚未配置 AI 模型，请先前往「设置 → 智能摘要」配置 API Key" },
      { status: 400 },
    );
  }

  const reply =
    chatId === undefined
      ? null
      : await startReply(userId, chatId, messages[messages.length - 1].content);
  if (reply === "missing")
    return NextResponse.json({ success: false, error: "对话不存在" }, { status: 404 });
  if (reply === "busy")
    return NextResponse.json(
      { success: false, error: "上一条消息还在处理，请稍后再试" },
      { status: 409 },
    );
  const history = reply?.history ?? messages;

  let events: AsyncGenerator<ChatStreamEvent>;
  let describeError: (error: unknown) => string;
  if (toolPlane) {
    events = runToolPlaneChat(createToolPlaneClient(toolPlane, userId), toolPlane.mcpId, {
      userId,
      resource: `${oauthOrigin(req)}/api/mcp`,
      history,
      trace: reply?.replyId ?? randomUUID(),
      conversationId: reply?.conversationId ?? null,
      keep: reply !== null,
    });
    describeError = (error) => {
      console.error("[ai-chat] ToolPlane chat failed", error);
      return toolPlaneErrorMessage(error);
    };
  } else {
    events = (async function* () {
      yield { type: "done", ...(await runAiChat(userId, history, llmConfig!)) };
    })();
    describeError = (error) => (error instanceof Error ? error.message : "AI 对话请求失败");
  }
  if (reply) events = recordReply(events, reply, describeError);

  if (req.headers.get("accept")?.includes("text/event-stream"))
    return chatEventResponse(events, describeError);
  let failure = "AI 对话请求失败";
  try {
    for await (const event of events) {
      if (event.type === "done") {
        const { type: _type, stopped: _stopped, ...data } = event;
        // Let the generator finish its cleanup before answering.
        for await (const _rest of events);
        return NextResponse.json({
          success: true,
          data: reply ? { ...data, chatId: reply.chatId } : data,
        });
      }
      if (event.type === "error") failure = event.error;
    }
  } catch (error) {
    failure = describeError(error);
  }
  return NextResponse.json({ success: false, error: failure }, { status: 502 });
});
