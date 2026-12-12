import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getUserLlmConfig } from "@/lib/digest/llm-config";
import { runAiChat } from "@/lib/ai/chat";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
});

const ChatRequestSchema = z.object({
  messages: z.array(MessageSchema).min(1).max(30),
});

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

  const llmConfig = await getUserLlmConfig(session.user.id);
  if (!llmConfig) {
    return NextResponse.json(
      { success: false, error: "尚未配置 AI 模型，请先前往「设置 → 智能摘要」配置 API Key" },
      { status: 400 },
    );
  }

  try {
    const data = await runAiChat(session.user.id, parsed.data.messages, llmConfig);
    return NextResponse.json({ success: true, data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI 对话请求失败";
    return NextResponse.json({ success: false, error: message }, { status: 502 });
  }
});
