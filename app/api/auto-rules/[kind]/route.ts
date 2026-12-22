import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { patchAutoRule } from "@/lib/db/queries/interests";
import { ownsNotificationChannels } from "@/lib/db/queries/market";
import { autoRuleDto } from "@/lib/interests/dto";
import { refreshAutoRules } from "@/lib/interests/refresh";

const kindSchema = z.enum(["hot", "market"]);
const patchSchema = z
  .strictObject({
    enabled: z.boolean(),
    channelIds: z.array(z.uuid()).max(50),
    minHeat: z.number().int().min(0).max(1000),
    excluded: z.array(z.string().min(1).max(80)).max(500),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, "没有要修改的内容");

export const PATCH = withAuth(async (req, { user }, ctx) => {
  const kind = kindSchema.parse((await ctx.params).kind);
  const patch = patchSchema.parse(await req.json().catch(() => null));
  if (patch.channelIds && !(await ownsNotificationChannels(user.id, patch.channelIds)))
    return Response.json({ success: false, error: "通知渠道不存在" }, { status: 400 });
  await patchAutoRule(user.id, kind, patch);
  const [row] = await refreshAutoRules(user.id, [kind]);
  return Response.json({ success: true, data: autoRuleDto(row) });
});
