import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getAssetHistory } from "@/lib/market/overview";

const RangeSchema = z.enum(["24h", "7d", "30d", "90d"]);

export const GET = withAuth(async (req, _session, ctx) => {
  const { slug } = await ctx.params;
  const range = RangeSchema.parse(new URL(req.url).searchParams.get("range") ?? "30d");
  const data = await getAssetHistory(slug, range);
  if (!data) {
    return NextResponse.json({ success: false, error: "标的不存在" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data });
});
