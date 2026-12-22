import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { getHotEvents } from "@/lib/hot/event-feed";

export const GET = withAuth(async (_req, { user }) => {
  return NextResponse.json({ success: true, data: { events: await getHotEvents(user.id) } });
});
