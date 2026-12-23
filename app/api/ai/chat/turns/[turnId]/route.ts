import { NextResponse } from "next/server";
import { recordReply } from "@/lib/ai/chat-record";
import { chatEventResponse } from "@/lib/ai/chat-response";
import { createToolPlaneClient, getToolPlaneConfig } from "@/lib/ai/toolplane";
import { resumeToolPlaneChat, toolPlaneErrorMessage } from "@/lib/ai/toolplane-chat";
import { withAuth, type RouteContext } from "@/lib/api/with-auth";
import { findReplyByTurn } from "@/lib/db/queries/ai-chats";

export const runtime = "nodejs";
export const maxDuration = 900;

const notFound = () => NextResponse.json({ success: false, error: "对话不存在" }, { status: 404 });

async function ownedTurn(userId: string, ctx: RouteContext) {
  const config = getToolPlaneConfig();
  if (!config) return null;
  const { turnId } = await ctx.params;
  const reply = await findReplyByTurn(userId, turnId);
  return reply && { client: createToolPlaneClient(config, userId), turnId, reply };
}

/** Follow a turn again after the connection dropped. */
export const GET = withAuth(async (req, session, ctx) => {
  const turn = await ownedTurn(session.user.id, ctx);
  if (!turn) return notFound();
  const { client, turnId, reply } = turn;
  return chatEventResponse(
    recordReply(
      resumeToolPlaneChat(client, { turnId, trace: reply.replyId }, req.signal),
      reply,
      toolPlaneErrorMessage,
    ),
    toolPlaneErrorMessage,
  );
});

/** Stop a running turn. Its stream then ends with what was written so far. */
export const DELETE = withAuth(async (_req, session, ctx) => {
  const turn = await ownedTurn(session.user.id, ctx);
  if (!turn) return notFound();
  try {
    await turn.client.responses.cancel(turn.turnId);
  } catch (error) {
    return NextResponse.json(
      { success: false, error: toolPlaneErrorMessage(error) },
      { status: 502 },
    );
  }
  return NextResponse.json({ success: true, data: null });
});
