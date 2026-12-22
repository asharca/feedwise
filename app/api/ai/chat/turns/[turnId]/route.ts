import { NextResponse } from "next/server";
import { chatEventResponse } from "@/lib/ai/chat-response";
import { createToolPlaneClient, getToolPlaneConfig } from "@/lib/ai/toolplane";
import { resumeToolPlaneChat, toolPlaneErrorMessage } from "@/lib/ai/toolplane-chat";
import { withAuth, type RouteContext } from "@/lib/api/with-auth";

export const runtime = "nodejs";
export const maxDuration = 900;

async function target(req: Request, ctx: RouteContext) {
  const { turnId } = await ctx.params;
  const conversationId = new URL(req.url).searchParams.get("conversationId");
  const config = getToolPlaneConfig();
  return config && conversationId ? { config, conversationId, turnId } : null;
}
const notFound = () => NextResponse.json({ success: false, error: "对话不存在" }, { status: 404 });

/** Follow a turn again after the connection dropped. */
export const GET = withAuth(async (req, session, ctx) => {
  const turn = await target(req, ctx);
  if (!turn) return notFound();
  const userId = session.user.id;
  return chatEventResponse(
    resumeToolPlaneChat(
      createToolPlaneClient(turn.config, userId),
      { userId, conversationId: turn.conversationId, turnId: turn.turnId },
      req.signal,
    ),
    toolPlaneErrorMessage,
  );
});

/** Stop a running turn. Its stream then ends with what was written so far. */
export const DELETE = withAuth(async (req, session, ctx) => {
  const turn = await target(req, ctx);
  if (!turn) return notFound();
  try {
    await createToolPlaneClient(turn.config, session.user.id).cancelTurn(
      turn.conversationId,
      turn.turnId,
    );
  } catch (error) {
    return NextResponse.json(
      { success: false, error: toolPlaneErrorMessage(error) },
      { status: 502 },
    );
  }
  return NextResponse.json({ success: true, data: null });
});
