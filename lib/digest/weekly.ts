import { dedupeByCanonicalUrl, dedupeByTitleSimilarity, importanceRank } from "./dedupe";
import type { DigestArticle, OrganizedDigest } from "./types";

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const HIGHLIGHTS = 12;
const GROUP_LABELS = ["延伸阅读", "本周动态", "值得关注", "本周要闻"];

/** Monday 08:00 in Shanghai is Monday 00:00 UTC, independent of the worker's timezone. */
export function weeklyCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - ((cutoff.getUTCDay() + 6) % 7));
  return cutoff;
}

/** Use only existing summaries and importance scores. A missing model never blocks delivery. */
export function buildWeeklyDigest(articles: DigestArticle[], date: Date): OrganizedDigest {
  const ranked = dedupeByCanonicalUrl(articles);
  ranked.sort(
    ({ primary: a }, { primary: b }) =>
      importanceRank(b) - importanceRank(a) ||
      (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) ||
      a.id.localeCompare(b.id),
  );

  const groups: OrganizedDigest["groups"] = [];
  const articleIds: string[] = [];
  for (const { primary } of dedupeByTitleSimilarity(ranked, 0.85, HIGHLIGHTS)) {
    const label = GROUP_LABELS[importanceRank(primary)];
    let group = groups.at(-1);
    if (group?.label !== label) {
      group = { label, articles: [] };
      groups.push(group);
    }
    group.articles.push(primary);
    articleIds.push(primary.id);
  }
  return { date, groups, articleIds };
}
