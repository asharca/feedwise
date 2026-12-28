import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { listHighlights, saveHighlight } from "@/lib/db/queries/highlights";
import { parsePageParams } from "@/lib/search/article-cursor";

const fragment = z.string().refine((value) => !value.includes("\0") && value.isWellFormed());
const schema = z.strictObject({
  articleId: z.uuid(),
  start: z.number().int().min(0).max(2147483647),
  text: fragment.max(4000).refine((value) => value.trim().length > 0),
  prefix: fragment.max(32),
  suffix: fragment.max(32),
});

export const GET = withAuth(async (req, { user }) => {
  const params = new URL(req.url).searchParams;
  const articleId = z
    .uuid()
    .optional()
    .parse(params.get("articleId") ?? undefined);
  const { limit, cursor } = parsePageParams(params);
  return Response.json({
    success: true,
    data: await listHighlights(user.id, articleId, limit, cursor),
  });
});

export const POST = withAuth(async (req, { user }) => {
  const input = schema.parse(await req.json().catch(() => null));
  const data = await saveHighlight(user.id, input);
  if (!data)
    return Response.json({ success: false, error: "文章不存在或已不可见" }, { status: 404 });
  return Response.json({ success: true, data });
});
