import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { findOrCreateWebhookTicker, getMarketAssetBySlug } from "@/lib/db/queries/market";
import { ensureDefaultMarketCatalog } from "@/lib/market/catalog";
import { recordMarketQuote } from "@/lib/market/ingest";

const IngestSchema = z.object({
  slug: z.string().min(1).max(80),
  region: z.enum(["global", "cn", "us", "eu", "jp", "hk"]),
  currency: z.enum(["USD", "CNY", "EUR", "JPY", "HKD"]),
  price: z.number().positive(),
  label: z.string().min(1).max(120).optional(),
  sourceUrl: z.string().url().optional(),
  inStock: z.boolean().optional(),
});

function verifyBearerToken(req: Request): boolean {
  const configured = process.env.MARKET_INGEST_TOKEN;
  if (!configured) return false;
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7);
  const a = Buffer.from(token);
  const b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const authedByToken = verifyBearerToken(req);
  if (!authedByToken) {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, error: "未授权" }, { status: 401 });
    }
  }

  const parsed = IngestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "参数格式错误" }, { status: 400 });
  }

  await ensureDefaultMarketCatalog();
  const asset = await getMarketAssetBySlug(parsed.data.slug);
  if (!asset) {
    return NextResponse.json({ success: false, error: "标的不存在" }, { status: 404 });
  }

  const ticker = await findOrCreateWebhookTicker({
    assetId: asset.id,
    region: parsed.data.region,
    currency: parsed.data.currency,
    label: parsed.data.label ?? (parsed.data.region === "cn" ? "国内自定义报价" : "国际自定义报价"),
    externalId: `custom:${parsed.data.slug}:${parsed.data.region}`,
    sourceUrl: parsed.data.sourceUrl ?? null,
  });

  const point = await recordMarketQuote(ticker.id, {
    price: parsed.data.price,
    currency: parsed.data.currency,
    inStock: parsed.data.inStock ?? null,
    meta: { source: authedByToken ? "webhook" : "manual", url: parsed.data.sourceUrl ?? null },
  });

  return NextResponse.json({ success: true, data: { tickerId: ticker.id, point } });
}
