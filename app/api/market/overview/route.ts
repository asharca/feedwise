import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getMarketOverview } from "@/lib/market/overview";

const CategorySchema = z.enum(["all", "crypto", "gpu", "ram", "storage", "equity", "macro"]);
const RegionSchema = z.enum(["all", "cn", "intl"]);

export const GET = withAuth(async (req) => {
  const params = new URL(req.url).searchParams;
  const category = CategorySchema.parse(params.get("category") ?? "all");
  const region = RegionSchema.parse(params.get("region") ?? "all");
  const data = await getMarketOverview({ category, region });
  return NextResponse.json({ success: true, data });
});
