import { withAuth } from "@/lib/api/with-auth";
import { getDailyPicks } from "@/lib/reading/picks";

export const GET = withAuth(async (_req, { user }) =>
  Response.json({ success: true, data: await getDailyPicks(user.id) }),
);
