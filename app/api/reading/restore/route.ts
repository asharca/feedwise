import { withAuth } from "@/lib/api/with-auth";
import { patchUserSettings } from "@/lib/db/queries/account";
import { restoreArchived } from "@/lib/db/queries/unread-expiry";
import { getReadingOverview } from "@/lib/reading/expiry";

/** Make everything expiry archived unread again; it would be archived right back if left on. */
export const POST = withAuth(async (_req, { user }) => {
  await patchUserSettings(user.id, { expireUnreadDays: null });
  await restoreArchived(user.id);
  return Response.json({ success: true, data: await getReadingOverview(user.id) });
});
