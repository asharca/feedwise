import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import {
  readArticlesSince,
  readCurrentEvents,
  readEvent,
  readEventPoints,
  readFollows,
} from "@/lib/db/queries/hot-events";
import { titleTokens, wordsMatch } from "./cluster";
import { getHotSource, sourceInfo } from "./sources";
import type { HotCluster, HotEventDetail, HotEventSummary } from "./types";

const MAX_EVENTS = 100;
const HOUR_MS = 60 * 60_000;
const DELTA_WINDOW_MS = 3 * HOUR_MS;
const TREND_WINDOW_MS = 24 * HOUR_MS;
/** Subscribed feeds often report a story well before it reaches a board. */
const ARTICLE_LEAD_MS = 48 * HOUR_MS;
const MAX_ARTICLES_SCANNED = 5000;
const MAX_ARTICLES = 10;

async function currentClusters(limit: number) {
  const { events, reports } = await readCurrentEvents(limit);
  const sources = new Map<string, HotCluster["sources"]>();
  for (const { eventId, sourceKey, title, url, rank } of reports) {
    const source = getHotSource(sourceKey);
    if (!source || rank === null) continue;
    const members = sources.get(eventId) ?? [];
    members.push({ source: sourceInfo(source), title, url, rank });
    sources.set(eventId, members);
  }
  return events.flatMap((event) => {
    const members = sources.get(event.id) ?? [];
    // A source removed from the config can leave an event with a single report.
    return members.length >= 2 ? [{ event, sources: members }] : [];
  });
}

export async function getHotClusters(limit: number): Promise<HotCluster[]> {
  const clusters = await currentClusters(limit);
  return clusters.map(({ event, sources }) => ({ id: event.id, title: event.title, sources }));
}

export async function getHotEvents(userId: string, now = new Date()): Promise<HotEventSummary[]> {
  const [clusters, follows] = await Promise.all([currentClusters(MAX_EVENTS), readFollows(userId)]);
  const points = await readEventPoints(
    clusters.map(({ event }) => event.id),
    new Date(now.getTime() - TREND_WINDOW_MS),
  );
  const followed = new Set(follows.map((follow) => follow.eventId));
  return clusters.map(({ event, sources }) => {
    const history = points.filter((point) => point.eventId === event.id);
    const baseline = history.findLast(
      (point) => point.capturedAt.getTime() <= now.getTime() - DELTA_WINDOW_MS,
    );
    return {
      id: event.id,
      title: event.title,
      sources,
      score: event.score,
      // An event that wasn't there three hours ago rose from nothing.
      delta: Math.round((event.score - (baseline?.score ?? 0)) * 10) / 10,
      firstSeenAt: event.firstSeenAt.toISOString(),
      lastSeenAt: event.lastSeenAt.toISOString(),
      trend: history.map((point) => point.score),
      followed: followed.has(event.id),
    };
  });
}

export async function getHotEvent(userId: string, id: string): Promise<HotEventDetail | null> {
  const found = await readEvent(id);
  if (!found) return null;
  const { event, reports } = found;
  const [points, follows, candidates] = await Promise.all([
    readEventPoints([id], new Date(0)),
    readFollows(userId),
    readArticlesSince(
      userId,
      new Date(event.firstSeenAt.getTime() - ARTICLE_LEAD_MS),
      MAX_ARTICLES_SCANNED,
    ),
  ]);

  const urls = new Set(reports.flatMap((report) => (report.url ? [report.url] : [])));
  const headlines = reports.map((report) => titleTokens(report.title));
  const articles = candidates.filter((article) => {
    if (article.url && urls.has(canonicalizeUrl(article.url))) return true;
    const tokens = titleTokens(article.title ?? "");
    return (
      tokens.size > 0 && headlines.some((words) => words.size > 0 && wordsMatch(tokens, words))
    );
  });

  const follow = follows.find((row) => row.eventId === id);
  return {
    id,
    title: event.title,
    score: event.score,
    peakScore: event.peakScore,
    firstSeenAt: event.firstSeenAt.toISOString(),
    lastSeenAt: event.lastSeenAt.toISOString(),
    points: points.map(({ capturedAt, score, sources }) => ({
      at: capturedAt.toISOString(),
      score,
      sources,
    })),
    reports: reports.flatMap(({ sourceKey, eventId: _eventId, firstSeenAt, ...report }) => {
      const source = getHotSource(sourceKey);
      return source
        ? [{ ...report, source: sourceInfo(source), firstSeenAt: firstSeenAt.toISOString() }]
        : [];
    }),
    articles: articles.slice(0, MAX_ARTICLES).map((article) => ({
      id: article.id,
      title: article.title ?? "",
      feedTitle: article.feedTitle,
      publishedAt: article.publishedAt.toISOString(),
    })),
    follow: follow ? { channelIds: follow.channelIds } : null,
  };
}
