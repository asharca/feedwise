import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { followEvent, unfollowEvent } from "@/lib/db/queries/hot-events";
import { ownsNotificationChannels } from "@/lib/db/queries/market";

const FollowSchema = z.strictObject({ channelIds: z.array(z.uuid()).max(20) });

/** Follow, or change where an already followed event is pushed to. */
export const PUT = withAuth(async (req, { user }, ctx) => {
  const id = z.uuid().parse((await ctx.params).id);
  const { channelIds } = FollowSchema.parse(await req.json().catch(() => null));
  if (!(await ownsNotificationChannels(user.id, channelIds))) {
    return NextResponse.json({ success: false, error: "通知渠道不存在" }, { status: 400 });
  }
  if (!(await followEvent(user.id, id, [...new Set(channelIds)]))) {
    return NextResponse.json({ success: false, error: "事件已过期或已合并" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: { channelIds } });
});

export const DELETE = withAuth(async (_req, { user }, ctx) => {
  await unfollowEvent(user.id, z.uuid().parse((await ctx.params).id));
  return NextResponse.json({ success: true, data: { followed: false } });
});
