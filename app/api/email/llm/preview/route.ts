import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { buildWeeklyDigest } from "@/lib/digest/weekly";
import { getArticlesForEmail } from "@/lib/email/digest-articles";
import { renderDigestHtml } from "@/lib/email/templates/digest-html";

export const POST = withAuth(async (_req, session) => {
  const now = new Date();
  const articles = await getArticlesForEmail(session.user.id, now);
  const digest = buildWeeklyDigest(articles, now);
  const articleCount = digest.articleIds.length;
  const html = articleCount
    ? await renderDigestHtml(digest)
    : "<p style='font-family:sans-serif;padding:24px;'>最近七天没有新的订阅文章，空周报不会发送。</p>";
  return NextResponse.json({
    success: true,
    data: { mode: articleCount ? "weekly" : "empty", html, articleCount },
  });
});
