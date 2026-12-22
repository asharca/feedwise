import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { patchUserSettings } from "@/lib/db/queries/account";
import { expireUnread, getReadingOverview } from "@/lib/reading/expiry";
import { EXPIRY_DAYS, PICK_COUNTS } from "@/lib/reading/settings";

const patchSchema = z
  .strictObject({
    picksPerDay: z.literal(PICK_COUNTS),
    expireUnreadDays: z.literal(EXPIRY_DAYS).nullable(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, "没有要修改的内容");

export const GET = withAuth(async (_req, { user }) =>
  Response.json({ success: true, data: await getReadingOverview(user.id) }),
);

export const PATCH = withAuth(async (req, { user }) => {
  const patch = patchSchema.parse(await req.json().catch(() => null));
  await patchUserSettings(user.id, patch);
  if (patch.expireUnreadDays) await expireUnread(user.id, patch.expireUnreadDays);
  return Response.json({ success: true, data: await getReadingOverview(user.id) });
});
