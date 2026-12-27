import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { followEvent, unfollowEvent } from "@/lib/db/queries/hot-events";

export const PUT = withAuth(async (_req, { user }, ctx) => {
  const id = z.uuid().parse((await ctx.params).id);
  if (!(await followEvent(user.id, id, []))) {
    return NextResponse.json({ success: false, error: "事件已过期或已合并" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: { channelIds: [], followed: true } });
});

export const DELETE = withAuth(async (_req, { user }, ctx) => {
  await unfollowEvent(user.id, z.uuid().parse((await ctx.params).id));
  return NextResponse.json({ success: true, data: { followed: false } });
});
