import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { getHotTrending } from "@/lib/hot/boards";

export const GET = withAuth(async () => {
  return NextResponse.json({ success: true, data: await getHotTrending() });
});
