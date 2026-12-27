import { buildWeeklyDigest, weeklyCutoff, WEEK_MS } from "@/lib/digest/weekly";
import { buildEmailLinkFn } from "@/lib/email/click-link";
import { getArticlesForEmail } from "@/lib/email/digest-articles";
import { logDigestSendWithArticles, recordDigestSent } from "@/lib/email/digest-log";
import { sendDigest } from "@/lib/email/sender";
import {
  claimWeeklyDigest,
  getDueSubscriptions,
  getUserSMTPConfig,
} from "@/lib/email/subscription-settings";
import { renderDigestHtml } from "@/lib/email/templates/digest-html";

export async function processWeeklyDigests() {
  const now = new Date();
  const cutoff = weeklyCutoff(now);
  // The maintenance tick may be delayed. Only finish this Monday's issue, never replay a backlog.
  if (now.getTime() - cutoff.getTime() >= 16 * 60 * 60 * 1000) return;
  const next = new Date(cutoff.getTime() + WEEK_MS);
  const subscriptions = await getDueSubscriptions(cutoff, next);

  for (const { id, userId, email } of subscriptions) {
    try {
      const articles = await getArticlesForEmail(userId, cutoff);
      const digest = buildWeeklyDigest(articles, cutoff);
      const clickSettings = await claimWeeklyDigest(id, cutoff, next);
      const { articleIds } = digest;
      if (!clickSettings || !articleIds.length) continue;

      try {
        const smtpConfig = await getUserSMTPConfig(userId);
        const buildLink = buildEmailLinkFn(userId, process.env.NEXT_PUBLIC_APP_URL, clickSettings);
        const html = await renderDigestHtml(digest, buildLink);
        await sendDigest({
          to: email,
          subject: `Feedwise 每周精选 · ${articleIds.length} 篇订阅重点`,
          html,
          smtpConfig,
        });
      } catch (err) {
        await logDigestSendWithArticles(
          userId,
          articleIds,
          articleIds.length,
          "failed",
          err instanceof Error ? err.message : String(err),
        );
        continue;
      }
      await recordDigestSent(userId, articleIds, articleIds.length);
    } catch (err) {
      console.error(`[digest] Weekly issue failed for user ${userId}:`, err);
    }
  }
}
