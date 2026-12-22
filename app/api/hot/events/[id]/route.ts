import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getHotEvent } from "@/lib/hot/event-feed";

export const GET = withAuth(async (_req, { user }, ctx) => {
  const id = z.uuid().parse((await ctx.params).id);
  const event = await getHotEvent(user.id, id);
  if (!event) {
    return NextResponse.json({ success: false, error: "事件已过期或已合并" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: event });
});
