import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { patchAutoRule } from "@/lib/db/queries/interests";
import { ownsNotificationChannels } from "@/lib/db/queries/market";
import { autoRuleDto } from "@/lib/interests/dto";
import { refreshAutoRules } from "@/lib/interests/refresh";
import { changeRadar } from "@/lib/db/queries/radar";
import { enqueueRadar } from "@/lib/jobs/queues/radar";

const kindSchema = z.enum(["hot", "market"]);
const patchSchema = z
  .strictObject({
    enabled: z.boolean(),
    channelIds: z.array(z.uuid()).max(50),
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
  if (kind === "hot") {
    await changeRadar(user.id, (state) => {
      if (patch.excluded || patch.enabled === false) state.stories = [];
      if (patch.enabled === false) {
        delete state.discovery;
        delete state.profile;
      }
      return true;
    });
    if (row.enabled) await enqueueRadar([user.id]);
  }
  return Response.json({ success: true, data: autoRuleDto(row) });
});
