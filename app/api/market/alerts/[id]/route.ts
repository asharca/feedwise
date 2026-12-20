import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import {
  deleteMarketAlert,
  ownsNotificationChannels,
  updateMarketAlert,
} from "@/lib/db/queries/market";

const PatchAlertSchema = z.object({
  enabled: z.boolean().optional(),
  threshold: z.number().finite().optional(),
  cooldownMinutes: z.number().int().min(5).max(10080).optional(),
  channelIds: z.array(z.string().uuid()).min(1).optional(),
});

export const PATCH = withAuth(async (req, session, ctx) => {
  const { id } = await ctx.params;
  const input = PatchAlertSchema.parse(await req.json().catch(() => null));
  if (input.channelIds && !(await ownsNotificationChannels(session.user.id, input.channelIds))) {
    return NextResponse.json({ success: false, error: "通知渠道不存在" }, { status: 400 });
  }
  const updated = await updateMarketAlert(session.user.id, id, input);
  if (!updated) {
    return NextResponse.json({ success: false, error: "告警不存在" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: updated });
});

export const DELETE = withAuth(async (_req, session, ctx) => {
  const { id } = await ctx.params;
  const deleted = await deleteMarketAlert(session.user.id, id);
  if (!deleted) {
    return NextResponse.json({ success: false, error: "告警不存在" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
});
