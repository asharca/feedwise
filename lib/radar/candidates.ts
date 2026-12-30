import { radarArticles, radarBoards } from "@/lib/db/queries/radar-candidates";
import { HOT_SOURCES, getHotSource } from "@/lib/hot/sources";
import { embedTexts } from "@/lib/hot/embeddings";
import { DAY, HOUR } from "./state";
import type { Candidate } from "./types";

export async function boardCandidates(now: Date) {
  const rows = await radarBoards(
    HOT_SOURCES.map((s) => s.key),
    new Date(+now - 6 * HOUR),
    new Date(+now - 3 * HOUR),
  );
  const candidates = new Map<string, Candidate>();
  for (const row of rows) {
    const source = getHotSource(row.source);
    if (!source) continue;
    const key = row.eventId ? `event:${row.eventId}` : `board:${row.id}`;
    let item = candidates.get(key);
    if (!item) {
      const heat = row.heat ?? (source.chronological ? 5 : (31 - row.rank) / 3);
      item = {
        key,
        title: row.eventTitle ?? row.title,
        kind: row.eventId ? "event" : "board",
        reports: [],
        lang: source.lang,
        vector: row.vector,
        vectors: [],
        createdAt: row.createdAt,
        heat,
        rising: row.previous !== null && heat - row.previous >= 10,
      };
      candidates.set(key, item);
    }
    if (item.createdAt < row.createdAt) item.createdAt = row.createdAt;
    if (row.title === item.title && row.vector) {
      item.vector = row.vector;
      item.lang = source.lang;
    }
    if (row.vector && item.vectors && item.vectors.length < 8) {
      item.vectors.push({ lang: source.lang, vector: row.vector });
    }
    item.reports.push({
      source: source.name,
      title: row.title,
      url: row.url,
      description: row.description,
    });
  }
  return [...candidates.values()];
}

export async function articleCandidates(userId: string, now: Date): Promise<Candidate[]> {
  const articles = await radarArticles(userId, new Date(+now - DAY), now);
  return articles.flatMap(({ id, title, url, source, description, createdAt, importance }) =>
    title && url
      ? [
          {
            key: `article:${id}`,
            kind: "article" as const,
            title,
            createdAt,
            reports: [{ title, url, source: source ?? "订阅文章", description }],
            heat: importance === "high" ? 20 : 0,
            rising: false,
          },
        ]
      : [],
  );
}

// Cache only vectors and only in this worker. Repeated scans usually have few new headlines.
const vectors = new Map<string, number[]>();
export async function embedLeads(candidates: Candidate[]) {
  const missing = new Set<string>();
  for (const item of candidates) {
    if (item.kind !== "article" && item.kind !== "search") continue;
    item.vector = vectors.get(item.title);
    if (!item.vector) missing.add(item.title);
  }
  if (!missing.size) return;
  const texts = [...missing];
  try {
    const encoded = await embedTexts(texts);
    texts.forEach((title, i) => vectors.set(title, encoded[i]));
    for (const item of candidates) item.vector ??= vectors.get(item.title);
    while (vectors.size > 2000) vectors.delete(vectors.keys().next().value!);
  } catch {
    console.warn("[radar] 订阅与检索向量不可用，仅使用关键词");
  }
}
