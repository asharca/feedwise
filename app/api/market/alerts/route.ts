import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import {
  createMarketAlert,
  getMarketAssetBySlug,
  listUserMarketAlerts,
  ownsNotificationChannels,
} from "@/lib/db/queries/market";
import { ensureDefaultMarketCatalog } from "@/lib/market/catalog";

const CreateAlertSchema = z.object({
  assetSlug: z.string().min(1).max(80),
  region: z.enum(["global", "cn", "us", "eu", "jp", "hk"]).nullable().optional(),
  kind: z.enum([
    "price_below",
    "price_above",
    "pct_drop_24h",
    "pct_rise_24h",
    "pct_drop_7d",
    "msrp_premium_below",
    "cn_us_spread_above",
  ]),
  threshold: z.number().finite(),
  currency: z.enum(["USD", "CNY", "EUR", "JPY", "HKD"]).default("CNY"),
  channelIds: z.array(z.string().uuid()).min(1),
  cooldownMinutes: z.number().int().min(5).max(10080).default(360),
});

export const GET = withAuth(async (_req, { user }) => {
  await ensureDefaultMarketCatalog();
  const rows = await listUserMarketAlerts(user.id);
  return NextResponse.json({
    success: true,
    data: rows.map(({ alert, assetSlug, assetName, assetCategory }) => ({
      ...alert,
      assetSlug,
      assetName,
      assetCategory,
    })),
  });
});

export const POST = withAuth(async (req, { user }) => {
  await ensureDefaultMarketCatalog();
  const input = CreateAlertSchema.parse(await req.json().catch(() => null));
  const asset = await getMarketAssetBySlug(input.assetSlug);
  if (!asset) {
    return NextResponse.json({ success: false, error: "标的不存在" }, { status: 404 });
  }
  if (!(await ownsNotificationChannels(user.id, input.channelIds))) {
    return NextResponse.json({ success: false, error: "通知渠道不存在" }, { status: 400 });
  }
  const row = await createMarketAlert({
    userId: user.id,
    assetId: asset.id,
    region: input.region ?? null,
    kind: input.kind,
    threshold: input.threshold,
    currency: input.currency,
    channelIds: input.channelIds,
    cooldownMinutes: input.cooldownMinutes,
  });
  return NextResponse.json({ success: true, data: row });
});
