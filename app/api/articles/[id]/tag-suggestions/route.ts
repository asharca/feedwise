import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { getArticleById, getUserTagsWithCounts } from "@/lib/db/queries/articles";
import { getUserLlmConfig } from "@/lib/digest/llm-config";
import { generateTagsForArticle } from "@/lib/articles/enrichment";

export const POST = withAuth(async (_req, session, ctx) => {
  const { id } = await ctx.params;
  const article = await getArticleById(session.user.id, id);
  if (!article) {
    return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  }

  const llmConfig = await getUserLlmConfig(session.user.id);
  if (!llmConfig) {
    return NextResponse.json(
      { success: false, error: "No LLM configured — set one in Settings → Smart Digest" },
      { status: 400 },
    );
  }

  const rankedTags = await getUserTagsWithCounts(session.user.id);
  const userTags = rankedTags
    .filter((tag) => tag.articleCount > 0)
    .slice(0, 150)
    .map(({ id: tagId, name }) => ({ id: tagId, name }));

  try {
    const suggestions = await generateTagsForArticle(article, userTags, llmConfig);
    return NextResponse.json({ success: true, data: { suggestions } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "LLM call failed";
    return NextResponse.json({ success: false, error: message }, { status: 502 });
  }
});
