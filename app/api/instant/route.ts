import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getUserSettings, patchUserSettings } from "@/lib/db/queries/account";
import { listAutoRules } from "@/lib/db/queries/interests";
import { instantChannels } from "@/lib/db/queries/radar-devices";
import { setInstantChannels } from "@/lib/db/queries/radar";
import { refreshAutoRules } from "@/lib/interests/refresh";
import { enqueueRadar } from "@/lib/jobs/queues/radar";

const platform = z.enum(["android", "mac", "ios", "web"]);
const input = z.strictObject({
  platform,
  action: z.enum(["ignore", "enable", "disable"]),
  channelIds: z.array(z.uuid()).length(1).optional(),
});

async function status(userId: string, device: z.infer<typeof platform>) {
  const [settings, rules, { native, others }] = await Promise.all([
    getUserSettings(userId),
    listAutoRules(userId),
    instantChannels(userId, device),
  ]);
  const destinations =
    device === "web" ? (native ? [native, ...others] : others) : native ? [native] : [];
  const enabled = rules.some(
    (rule) => rule.enabled && destinations.some((c) => rule.channelIds.includes(c.id)),
  );
  return { enabled, ignored: settings.instantIgnored === true, available: destinations.length > 0 };
}
export const GET = withAuth(async (req, { user }) => {
  const device = platform.parse(new URL(req.url).searchParams.get("platform") ?? "web");
  return Response.json({ success: true, data: await status(user.id, device) });
});
export const POST = withAuth(async (req, { user }) => {
  const { platform: device, action, channelIds } = input.parse(await req.json().catch(() => null));
  if (action !== "ignore") {
    const { native, others } = await instantChannels(user.id, device);
    // Never opt the user into sharing recommendations with arbitrary external channels.
    const channel =
      channelIds && device === "web"
        ? [native, ...others].find((item) => item?.id === channelIds[0])
        : (native ?? (device === "web" && others.length === 1 ? others[0] : undefined));
    if (action === "enable" && !channel)
      return Response.json(
        { success: false, error: "请先启用设备通知，或在通知设置中选择接收渠道" },
        { status: 409 },
      );
    await setInstantChannels(user.id, action === "enable" ? channel!.id : null);
    if (action === "enable") {
      await refreshAutoRules(user.id);
      await enqueueRadar([user.id]);
    }
  }
  await patchUserSettings(user.id, { instantIgnored: action !== "enable" });
  return Response.json({ success: true, data: await status(user.id, device) });
});
