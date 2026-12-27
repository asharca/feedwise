import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { changeRadar, readRadar, readRadarRule } from "@/lib/db/queries/radar";
import { edition, feedback, publicFeed } from "@/lib/radar/state";

const input = z.strictObject({
  key: z.string().min(1).max(200),
  action: z.enum(["open", "dismiss", "reduce", "restore"]),
});

export const GET = withAuth(async (req, { user }) => {
  const batch = new URL(req.url).searchParams.get("batch");
  if (batch !== null) {
    const { state } = await readRadar(user.id);
    const data = edition(state, z.uuid().parse(batch), Date.now());
    if (!data)
      return Response.json({ success: false, error: "提醒已过期或不存在" }, { status: 404 });
    return Response.json({ success: true, data });
  }
  const rule = await readRadarRule(user.id);
  if (!rule) return Response.json({ success: true, data: { cards: [], recommendations: [] } });
  const { state, settings } = await readRadar(user.id);
  return Response.json({ success: true, data: publicFeed(state, settings.search) });
});

export const POST = withAuth(async (req, { user }) => {
  const { key, action } = input.parse(await req.json().catch(() => null));
  const saved = await changeRadar(user.id, (state) => feedback(state, key, action, Date.now()));
  if (!saved)
    return Response.json({ success: false, error: "该热点已不在推荐列表中" }, { status: 404 });
  return Response.json({ success: true, data: true });
});
