import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { getArticles } from "@/lib/db/queries/articles";
import { parsePageParams } from "@/lib/search/article-cursor";
import { parseArticleScope } from "@/lib/search/article-scope";

export const GET = withAuth(async (req, session) => {
  const { searchParams } = new URL(req.url);

  const articles = await getArticles(session.user.id, {
    ...parseArticleScope(searchParams),
    tagId: searchParams.get("tag") ?? undefined,
    unreadOnly: searchParams.get("unread") === "true",
    starredOnly: searchParams.get("starred") === "true",
    ...parsePageParams(searchParams),
  });

  return NextResponse.json({ success: true, data: articles });
});
