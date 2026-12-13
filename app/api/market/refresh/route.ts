import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getMarketAssetBySlug, listMarketTickers } from "@/lib/db/queries/market";
import { ensureDefaultMarketCatalog } from "@/lib/market/catalog";
import { refreshFxRates } from "@/lib/market/fx";
import { ingestMarketTicker } from "@/lib/market/ingest";

const BodySchema = z
  .object({
    slug: z.string().min(1).max(80).optional(),
  })
  .optional();

export const POST = withAuth(async (req) => {
  await ensureDefaultMarketCatalog();
  const body = BodySchema.parse(await req.json().catch(() => undefined));

  // Best-effort FX refresh first
  try {
    await refreshFxRates();
  } catch (err) {
    console.warn("[market/refresh] FX refresh failed:", err);
  }

  let assetIds: string[] | undefined;
  if (body?.slug) {
    const asset = await getMarketAssetBySlug(body.slug);
    if (!asset) {
      return NextResponse.json({ success: false, error: "标的不存在" }, { status: 404 });
    }
    assetIds = [asset.id];
  }

  const tickers = (await listMarketTickers(assetIds)).filter((t) => t.provider !== "webhook");
  const results = await Promise.allSettled(tickers.map((t) => ingestMarketTicker(t.id)));

  let succeeded = 0;
  const errors: Array<{ tickerId: string; label: string; error: string }> = [];
  results.forEach((res, idx) => {
    if (res.status === "fulfilled") {
      succeeded++;
    } else {
      errors.push({
        tickerId: tickers[idx].id,
        label: tickers[idx].label,
        error: res.reason instanceof Error ? res.reason.message : "抓取失败",
      });
    }
  });

  return NextResponse.json({
    success: true,
    data: { total: tickers.length, succeeded, failed: errors.length, errors },
  });
});
