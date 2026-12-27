import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { changeMarketInterest, getMarketInterest } from "@/lib/db/queries/market";

const feedback = z.strictObject({ action: z.enum(["follow", "unfollow", "dismiss", "restore"]) });

function response(data: { followed: boolean; excluded: boolean } | null) {
  return data
    ? Response.json({ success: true, data })
    : Response.json({ success: false, error: "标的不存在" }, { status: 404 });
}

export const GET = withAuth(async (_req, { user }, ctx) => {
  const { slug } = await ctx.params;
  return response(await getMarketInterest(user.id, slug));
});

export const POST = withAuth(async (req, { user }, ctx) => {
  const { slug } = await ctx.params;
  const { action } = feedback.parse(await req.json().catch(() => null));
  return response(await changeMarketInterest(user.id, slug, action));
});
