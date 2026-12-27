import { canonicalizeUrl } from "./normalize-url";
import type { DigestArticle, DedupedArticle } from "./types";

export function importanceRank(article: DigestArticle): number {
  switch (article.importance) {
    case "high":
      return 3;
    case "med":
      return 2;
    case "low":
      return 0;
    default:
      return 1;
  }
}

function pickPrimary(articles: DigestArticle[]): DigestArticle {
  return articles.reduce((earliest, a) => {
    const rank = importanceRank(a) - importanceRank(earliest);
    if (rank !== 0) return rank > 0 ? a : earliest;
    const ea = earliest.publishedAt?.getTime() ?? Infinity;
    const aa = a.publishedAt?.getTime() ?? Infinity;
    return aa < ea ? a : earliest;
  });
}

export function dedupeByCanonicalUrl(articles: DigestArticle[]): DedupedArticle[] {
  const groups = new Map<string, DigestArticle[]>();
  const singletons: DigestArticle[] = [];

  for (const a of articles) {
    const canonical = canonicalizeUrl(a.url);
    if (!canonical) {
      singletons.push(a);
      continue;
    }
    const existing = groups.get(canonical);
    if (existing) existing.push(a);
    else groups.set(canonical, [a]);
  }

  const out: DedupedArticle[] = [];
  for (const grouped of groups.values()) {
    const primary = pickPrimary(grouped);
    const duplicates = grouped.filter((a) => a.id !== primary.id);
    out.push({ primary, duplicates });
  }
  for (const a of singletons) out.push({ primary: a, duplicates: [] });
  return out;
}

function tokenize(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function dedupeByTitleSimilarity(
  items: DedupedArticle[],
  threshold: number,
  limit = Infinity,
): DedupedArticle[] {
  const result: DedupedArticle[] = [];
  const titles: Set<string>[] = [];
  for (const item of items) {
    if (result.length >= limit) break;
    const tokens = tokenize(item.primary.title);
    const index = titles.findIndex((title) => jaccard(tokens, title) >= threshold);
    if (index === -1) {
      result.push(item);
      titles.push(tokens);
      continue;
    }
    const existing = result[index];
    const primary = pickPrimary([existing.primary, item.primary]);
    const other = primary === existing.primary ? item.primary : existing.primary;
    if (primary === item.primary) titles[index] = tokens;
    result[index] = {
      primary,
      duplicates: [...existing.duplicates, other, ...item.duplicates],
    };
  }
  return result;
}
