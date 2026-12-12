import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { getRsshubCatalog } from "@/lib/feeds/rsshub";

export const GET = withAuth(async () => {
  try {
    const data = await getRsshubCatalog();
    return NextResponse.json({ success: true, data });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Failed to fetch routes" },
      { status: 502 },
    );
  }
});
