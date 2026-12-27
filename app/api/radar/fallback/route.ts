import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { readRadar, readRadarRule } from "@/lib/db/queries/radar";
import { hasRemote } from "@/lib/db/queries/radar-devices";
import { canDeliver, radarMessage } from "@/lib/radar/delivery";

const input = z.strictObject({ platform: z.enum(["android", "ios", "mac"]) });

// Reuse a worker decision. Polling cannot create another alert or bypass a mute.
export const POST = withAuth(async (req, { user }) => {
  const { platform } = input.parse(await req.json().catch(() => null));
  const rule = await readRadarRule(user.id);
  if (rule?.channelIds.length) {
    const { settings, state } = await readRadar(user.id);
    const batch = state.history.at(-1);
    if (
      batch?.cards &&
      canDeliver(settings, state, batch.id, new Date()) &&
      !(await hasRemote(user.id, platform, batch.slot))
    ) {
      const { title, body, deepLink } = radarMessage(batch, state.stories);
      return Response.json({ success: true, data: { id: batch.id, title, body, deepLink } });
    }
  }
  return Response.json({ success: true, data: null });
});
