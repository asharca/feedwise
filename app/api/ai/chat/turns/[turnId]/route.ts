import { NextResponse } from "next/server";
import { chatEventResponse } from "@/lib/ai/chat-response";
import { createToolPlaneClient, getToolPlaneConfig } from "@/lib/ai/toolplane";
import { resumeToolPlaneChat, toolPlaneErrorMessage } from "@/lib/ai/toolplane-chat";
import { withAuth } from "@/lib/api/with-auth";

export const runtime = "nodejs";
export const maxDuration = 900;

const notFound = () => NextResponse.json({ success: false, error: "对话不存在" }, { status: 404 });

/** Follow a turn again after the connection dropped. */
export const GET = withAuth(async (req, session, ctx) => {
  const config = getToolPlaneConfig();
  if (!config) return notFound();
  const { turnId } = await ctx.params;
  const userId = session.user.id;
  return chatEventResponse(
    resumeToolPlaneChat(createToolPlaneClient(config, userId), { userId, turnId }, req.signal),
    toolPlaneErrorMessage,
  );
});

/** Stop a running turn. Its stream then ends with what was written so far. */
export const DELETE = withAuth(async (_req, session, ctx) => {
  const config = getToolPlaneConfig();
  if (!config) return notFound();
  const { turnId } = await ctx.params;
  try {
    await createToolPlaneClient(config, session.user.id).responses.cancel(turnId);
  } catch (error) {
    return NextResponse.json(
      { success: false, error: toolPlaneErrorMessage(error) },
      { status: 502 },
    );
  }
  return NextResponse.json({ success: true, data: null });
});
