import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getArticleById, markArticle } from "@/lib/db/queries/articles";
import { buildSignedImageProxyPath, rewriteHtmlImagesWithSignedProxy } from "@/lib/images/sign";

const PatchSchema = z.object({
  isRead: z.boolean().optional(),
  isStarred: z.boolean().optional(),
  readProgress: z.number().min(0).max(1).optional(),
});

export const GET = withAuth(async (req, session, ctx) => {
  const { id } = await ctx.params;
  const article = await getArticleById(session.user.id, id);
  if (!article) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }
  const signImages = new URL(req.url).searchParams.get("signImages") === "1";
  if (!signImages) {
    return NextResponse.json({ success: true, data: article });
  }
  const origin = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    new URL(req.url).origin
  ).replace(/\/+$/, "");
  const signedImagePath = buildSignedImageProxyPath(article.imageUrl, 640);
  return NextResponse.json({
    success: true,
    data: {
      ...article,
      contentHtml: article.contentHtml
        ? rewriteHtmlImagesWithSignedProxy(article.contentHtml, origin)
        : null,
      fullContentHtml: article.fullContentHtml
        ? rewriteHtmlImagesWithSignedProxy(article.fullContentHtml, origin)
        : null,
      signedImageUrl: signedImagePath?.startsWith("/")
        ? `${origin}${signedImagePath}`
        : article.imageUrl,
    },
  });
});

export const PATCH = withAuth(async (req, session, ctx) => {
  const { id } = await ctx.params;
  const body = await req.json();
  const data = PatchSchema.parse(body);
  await markArticle(session.user.id, id, data);
  return NextResponse.json({ success: true });
});
