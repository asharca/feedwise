import { z } from "zod";
import { createToolPlaneClient, getToolPlaneConfig } from "@/lib/ai/toolplane";
import { withAuth } from "@/lib/api/with-auth";
import { deleteChat, getChat } from "@/lib/db/queries/ai-chats";

const missing = () => Response.json({ success: false, error: "对话不存在" }, { status: 404 });

export const GET = withAuth(async (_req, { user }, ctx) => {
  const chat = await getChat(user.id, z.uuid().parse((await ctx.params).id));
  if (!chat) return missing();
  const messages = chat.messages.map(({ abandoned, ...message }) =>
    // A reply without a turn was written by a request that is gone by now.
    message.status === "pending" && !message.turnId && abandoned
      ? { ...message, status: "error" as const, content: "回复中断" }
      : message,
  );
  return Response.json({ success: true, data: { ...chat, messages } });
});

export const DELETE = withAuth(async (_req, { user }, ctx) => {
  const chat = await deleteChat(user.id, z.uuid().parse((await ctx.params).id));
  if (!chat) return missing();
  const config = getToolPlaneConfig();
  if (config && chat.conversationId)
    await createToolPlaneClient(config, user.id)
      .conversations.delete(chat.conversationId)
      .catch((cause: unknown) => {
        console.error("[ai-chat] Could not delete the ToolPlane conversation", cause);
      });
  return Response.json({ success: true, data: null });
});
