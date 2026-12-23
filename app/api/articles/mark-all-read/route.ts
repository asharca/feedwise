import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { markAllRead } from "@/lib/db/queries/articles";
import { parseArticleScope } from "@/lib/search/article-scope";

export const POST = withAuth(async (req, session) => {
  await markAllRead(session.user.id, parseArticleScope(new URL(req.url).searchParams));
  return NextResponse.json({ success: true });
});
