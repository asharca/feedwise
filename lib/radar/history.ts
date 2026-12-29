import { readHistoricalHotEvents } from "@/lib/db/queries/radar-history";
import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { DAY, HOUR, type RadarState } from "./state";
import type { Candidate } from "./types";

const LOOKBACK_DAYS = 90;
const MIN_AGE_GAP_MS = 6 * HOUR;
const MAX_HISTORY_RESULTS = 3;
const MAX_SUMMARY_CHARS = 300;

const STOP_WORDS: Record<string, true> = {
  a: true,
  an: true,
  and: true,
  are: true,
  as: true,
  at: true,
  be: true,
  by: true,
  for: true,
  from: true,
  in: true,
  is: true,
  it: true,
  of: true,
  on: true,
  or: true,
  the: true,
  to: true,
  was: true,
  with: true,
};

// Whole Latin/numeric tokens plus CJK bigrams so Chinese/Japanese/Korean match without a segmenter.
const TOKEN_REGEX =
  /([\u3005-\u3007\u3400-\u9fff]+|[\u3041-\u30fa\u30fc-\u30ff]+|[\uac00-\ud7a3]+)|[0-9a-z\u00e0-\u00f6\u00f8-\u02af]+(?:\.[0-9a-z\u00e0-\u00f6\u00f8-\u02af]+)*[+#]*/gi;

export interface HistoryCandidate {
  key: string;
  date: string;
  title: string;
  summary: string;
  url?: string | null;
  vector?: number[] | null;
}

export interface HistoryContext {
  id: string;
  date: string;
  title: string;
  summary: string;
}

export function tokenizeHistoryText(text: string): string[] {
  const normalized = text.normalize("NFC").toLowerCase();
  const terms: string[] = [];
  for (const match of normalized.matchAll(TOKEN_REGEX)) {
    const token = match[0];
    if (match[1] && token.length > 1) {
      for (let i = 0; i < token.length - 1; i++) terms.push(token.slice(i, i + 2));
    } else if (token.length > 1 && !Object.hasOwn(STOP_WORDS, token)) {
      terms.push(token);
    }
  }
  return terms;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA * normB);
  return denom > 0 ? dot / denom : 0;
}

function termCounts(terms: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const term of terms) counts.set(term, (counts.get(term) ?? 0) + 1);
  return counts;
}

/**
 * Hybrid semantic (cosine over local sentence embeddings) + lexical (BM25 with CJK bigrams)
 * ranking over past events and earlier radar summaries. Strictly filters weak matches so
 * unrelated background noise is never injected into analysis prompts.
 */
export function rankHistoryCandidates(
  query: {
    title: string;
    vector?: number[] | null;
    excludeKeys?: string[];
    excludeUrls?: string[];
  },
  entries: HistoryCandidate[],
  limit = MAX_HISTORY_RESULTS,
): HistoryContext[] {
  if (!entries.length) return [];

  const excludeKeys = new Set(query.excludeKeys ?? []);
  const excludeUrls = new Set(
    (query.excludeUrls ?? []).map((u) => canonicalizeUrl(u)).filter(Boolean),
  );

  const filtered = entries.filter((entry) => {
    if (excludeKeys.has(entry.key)) return false;
    if (entry.url) {
      const canonical = canonicalizeUrl(entry.url);
      if (canonical && excludeUrls.has(canonical)) return false;
    }
    return true;
  });
  if (!filtered.length) return [];

  const queryTerms = [...new Set(tokenizeHistoryText(query.title))];
  const docTokens = filtered.map((entry) => {
    // Double-weight titles just like Horizon's BM25 history search.
    const tokens = tokenizeHistoryText(`${entry.title} ${entry.title} ${entry.summary}`);
    return { counts: termCounts(tokens), length: tokens.length };
  });

  const avgLen =
    docTokens.reduce((sum, doc) => sum + doc.length, 0) / Math.max(docTokens.length, 1) || 1;
  const idf = new Map<string, number>();
  for (const term of queryTerms) {
    let df = 0;
    for (const doc of docTokens) if (doc.counts.has(term)) df++;
    idf.set(term, Math.log(1 + (filtered.length - df + 0.5) / (df + 0.5)));
  }

  const scored: Array<{ entry: HistoryCandidate; score: number }> = [];
  for (let i = 0; i < filtered.length; i++) {
    const entry = filtered[i];
    const doc = docTokens[i];
    const norm = 1.5 * (0.25 + (0.75 * doc.length) / avgLen);

    let bm25 = 0;
    let matchedTerms = 0;
    for (const term of queryTerms) {
      const tf = doc.counts.get(term) ?? 0;
      if (tf > 0) {
        matchedTerms++;
        bm25 += ((idf.get(term) ?? 0) * tf * 2.5) / (tf + norm);
      }
    }

    const cosine =
      query.vector && entry.vector ? cosineSimilarity(query.vector, entry.vector) : null;

    const accepted =
      (cosine !== null && (cosine >= 0.56 || (cosine >= 0.44 && matchedTerms >= 1))) ||
      (cosine === null && bm25 >= 2.5 && matchedTerms >= 2);
    if (!accepted) continue;

    const combinedScore = cosine !== null ? cosine * 10 + Math.min(bm25, 4) * 0.4 : bm25;
    scored.push({ entry, score: combinedScore });
  }

  scored.sort((a, b) => b.score - a.score || b.entry.date.localeCompare(a.entry.date));

  const seenTitle = new Set<string>();
  const seenUrl = new Set<string>();
  const results: HistoryContext[] = [];

  for (const { entry } of scored) {
    const titleKey = entry.title.trim().toLowerCase();
    if (seenTitle.has(titleKey)) continue;
    const urlKey = entry.url ? canonicalizeUrl(entry.url) : "";
    if (urlKey && seenUrl.has(urlKey)) continue;
    seenTitle.add(titleKey);
    if (urlKey) seenUrl.add(urlKey);

    results.push({
      id: `H${results.length + 1}`,
      date: entry.date,
      title: entry.title.slice(0, 140),
      summary: (entry.summary || entry.title).slice(0, MAX_SUMMARY_CHARS),
    });
    if (results.length >= limit) break;
  }

  return results;
}

/** Collect earlier analyzed radar cards (main summary only, never secondary background). */
export function extractRadarHistoryEntries(
  state: RadarState,
  beforeMs: number,
  sinceMs: number,
): HistoryCandidate[] {
  const entries: HistoryCandidate[] = [];
  const seen = new Set<string>();

  for (const batch of state.history) {
    if (batch.at >= beforeMs || batch.at < sinceMs || !batch.cards) continue;
    const date = new Date(batch.at).toISOString().slice(0, 10);
    for (const card of batch.cards) {
      if (!card.insight?.summary || seen.has(card.key)) continue;
      seen.add(card.key);
      entries.push({
        key: card.key,
        date,
        title: card.title,
        summary: card.insight.summary,
        url: card.reports[0]?.url,
      });
    }
  }
  return entries;
}

/**
 * Retrieve up to 3 relevant earlier events/summaries from the past 90 days, strictly older
 * than the current candidate so analysis can ground ongoing developments without hallucination.
 */
export async function findRadarHistory(
  candidate: Candidate,
  state: RadarState,
  now: Date,
): Promise<HistoryContext[]> {
  const beforeMs = Math.min(+candidate.createdAt, +now) - MIN_AGE_GAP_MS;
  const sinceMs = beforeMs - LOOKBACK_DAYS * DAY;
  if (beforeMs <= 0) return [];

  const excludeEventId = candidate.key.startsWith("event:")
    ? candidate.key.slice("event:".length)
    : undefined;

  let dbEntries: HistoryCandidate[] = [];
  try {
    const rows = await readHistoricalHotEvents(
      new Date(sinceMs),
      new Date(beforeMs),
      excludeEventId,
    );
    dbEntries = rows.map((row) => ({
      key: `event:${row.eventId}`,
      date: row.lastSeenAt.toISOString().slice(0, 10),
      title: row.title,
      summary: row.summary ?? row.title,
      url: row.url,
      vector: row.vector,
    }));
  } catch {
    // History retrieval is best-effort; never block radar analysis on a DB query error.
    dbEntries = [];
  }

  const archivedEntries = extractRadarHistoryEntries(state, beforeMs, sinceMs);
  return rankHistoryCandidates(
    {
      title: candidate.title,
      vector: candidate.vector,
      excludeKeys: [candidate.key],
      excludeUrls: candidate.reports.map((r) => r.url),
    },
    [...archivedEntries, ...dbEntries],
  );
}
