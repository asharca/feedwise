import { dedupeByCanonicalUrl, dedupeByTitleSimilarity, importanceRank } from "./dedupe";
import type { DedupedArticle, DigestArticle, OrganizedDigest } from "./types";

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const HIGHLIGHTS = 12;
const DEFAULT_MAX_PER_FEED = 3;
const GROUP_LABELS = ["延伸阅读", "本周动态", "值得关注", "本周要闻"];

export interface WeeklyDigestOptions {
  maxItems?: number;
  maxPerFeed?: number;
}

function compareRanked({ primary: a }: DedupedArticle, { primary: b }: DedupedArticle): number {
  return (
    importanceRank(b) - importanceRank(a) ||
    (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) ||
    a.id.localeCompare(b.id)
  );
}

/** Cap each feed's slots so one prolific source cannot crowd out the digest, backfilling if sparse. */
function selectBalanced(
  items: DedupedArticle[],
  maxItems: number,
  maxPerFeed: number,
): DedupedArticle[] {
  if (items.length <= maxItems || maxPerFeed <= 0) return items.slice(0, maxItems);

  const counts = new Map<string, number>();
  const selected: DedupedArticle[] = [];
  const overflow: DedupedArticle[] = [];

  for (const item of items) {
    if (selected.length >= maxItems) break;
    const feedKey = item.primary.feedId;
    const count = counts.get(feedKey) ?? 0;
    if (count < maxPerFeed) {
      selected.push(item);
      counts.set(feedKey, count + 1);
    } else {
      overflow.push(item);
    }
  }

  for (const item of overflow) {
    if (selected.length >= maxItems) break;
    selected.push(item);
  }

  selected.sort(compareRanked);
  return selected;
}

/** Monday 08:00 in Shanghai is Monday 00:00 UTC, independent of the worker's timezone. */
export function weeklyCutoff(now: Date): Date {
  const cutoff = new Date(now);
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - ((cutoff.getUTCDay() + 6) % 7));
  return cutoff;
}

/** Use only existing summaries and importance scores. A missing model never blocks delivery. */
export function buildWeeklyDigest(
  articles: DigestArticle[],
  date: Date,
  options: WeeklyDigestOptions = {},
): OrganizedDigest {
  const maxItems = options.maxItems ?? HIGHLIGHTS;
  const maxPerFeed = options.maxPerFeed ?? DEFAULT_MAX_PER_FEED;

  const ranked = dedupeByCanonicalUrl(articles);
  ranked.sort(compareRanked);
  const unique = dedupeByTitleSimilarity(ranked, 0.85);
  const selected = selectBalanced(unique, maxItems, maxPerFeed);

  const groups: OrganizedDigest["groups"] = [];
  const articleIds: string[] = [];
  for (const { primary } of selected) {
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
