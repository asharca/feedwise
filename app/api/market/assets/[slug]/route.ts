import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { disableMarketAssetOrDeleteCustom } from "@/lib/db/queries/market";
import { ensureDefaultMarketCatalog } from "@/lib/market/catalog";

export const DELETE = withAuth(async (_req, _session, ctx) => {
  await ensureDefaultMarketCatalog();
  const { slug } = await ctx.params;
  const outcome = await disableMarketAssetOrDeleteCustom(slug);
  if (outcome === "not_found") {
    return NextResponse.json({ success: false, error: "标的不存在" }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: { slug, outcome } });
});
