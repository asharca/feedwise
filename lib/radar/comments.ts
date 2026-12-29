import { readLimitedText, safeFetch } from "@/lib/net/safe-fetch";
import { htmlToText } from "@/lib/utils";
import type { Report } from "./types";

const COMMENT_TIMEOUT_MS = 4_000;
const COMMENT_MAX_BYTES = 256 * 1024;
const MAX_COMMENTS = 5;
const MAX_COMMENT_CHARS = 360;
const MIN_COMMENT_CHARS = 20;
const USER_AGENT = "Mozilla/5.0 (compatible; Feedwise/1.0)";

export interface CommunityComment {
  source: string;
  author: string;
  text: string;
  score?: number;
}

type FetchFn = typeof safeFetch;

async function fetchJson<T>(url: string, request: FetchFn): Promise<T | null> {
  try {
    const res = await request(url, {
      timeoutMs: COMMENT_TIMEOUT_MS,
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) {
      await res.body?.cancel();
      return null;
    }
    const text = await readLimitedText(res, COMMENT_MAX_BYTES);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function cleanCommentText(raw: string | null | undefined, isHtml: boolean): string {
  if (!raw) return "";
  const plain = (isHtml ? htmlToText(raw) : raw).replace(/\s+/g, " ").trim();
  if (plain.length < MIN_COMMENT_CHARS) return "";
  if (plain === "[deleted]" || plain === "[removed]") return "";
  return plain.length > MAX_COMMENT_CHARS ? `${plain.slice(0, MAX_COMMENT_CHARS - 1)}…` : plain;
}

interface HnAlgoliaSearch {
  hits?: Array<{ objectID?: string; num_comments?: number; url?: string | null }>;
}
interface HnAlgoliaItem {
  children?: Array<{ author?: string | null; text?: string | null; points?: number | null }>;
}

async function fetchHnCommentsByItemId(
  itemId: string,
  request: FetchFn,
): Promise<CommunityComment[]> {
  const item = await fetchJson<HnAlgoliaItem>(
    `https://hn.algolia.com/api/v1/items/${encodeURIComponent(itemId)}`,
    request,
  );
  const children = item?.children;
  if (!Array.isArray(children)) return [];

  const comments: CommunityComment[] = [];
  for (const child of children) {
    const text = cleanCommentText(child.text, true);
    if (!text) continue;
    comments.push({
      source: "Hacker News",
      author: (child.author ?? "anon").slice(0, 40),
      text,
      score: typeof child.points === "number" ? child.points : undefined,
    });
    if (comments.length >= MAX_COMMENTS) break;
  }
  return comments;
}

async function fetchHnComments(report: Report, request: FetchFn): Promise<CommunityComment[]> {
  const directMatch = report.url.match(/^https?:\/\/news\.ycombinator\.com\/item\?id=(\d+)/i);
  if (directMatch) {
    return fetchHnCommentsByItemId(directMatch[1], request);
  }
  if (report.source !== "Hacker News") return [];

  const search = await fetchJson<HnAlgoliaSearch>(
    `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(report.url)}&restrictSearchableAttributes=url&hitsPerPage=3`,
    request,
  );
  const best = search?.hits
    ?.filter((hit) => hit.objectID && (hit.num_comments ?? 0) > 0)
    .sort((a, b) => (b.num_comments ?? 0) - (a.num_comments ?? 0))[0];
  if (!best?.objectID) return [];

  return fetchHnCommentsByItemId(best.objectID, request);
}

interface LobstersDetail {
  comments?: Array<{
    comment?: string;
    comment_plain?: string;
    score?: number;
    commenting_user?: string;
  }>;
}

async function fetchLobstersComments(
  shortId: string,
  request: FetchFn,
): Promise<CommunityComment[]> {
  const detail = await fetchJson<LobstersDetail>(
    `https://lobste.rs/s/${encodeURIComponent(shortId)}.json`,
    request,
  );
  const raw = detail?.comments;
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((c) => (c.score ?? 1) > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .flatMap((c) => {
      const text = c.comment_plain
        ? cleanCommentText(c.comment_plain, false)
        : cleanCommentText(c.comment, true);
      if (!text) return [];
      return [
        {
          source: "Lobsters",
          author: (c.commenting_user ?? "anon").slice(0, 40),
          text,
          score: typeof c.score === "number" ? c.score : undefined,
        },
      ];
    })
    .slice(0, MAX_COMMENTS);
}

interface RedditListing {
  data?: {
    children?: Array<{
      kind?: string;
      data?: { author?: string; body?: string; score?: number; stickied?: boolean };
    }>;
  };
}

async function fetchRedditComments(
  threadPath: string,
  request: FetchFn,
): Promise<CommunityComment[]> {
  const listings = await fetchJson<RedditListing[]>(
    `https://www.reddit.com${threadPath}.json?limit=10&sort=top&raw_json=1`,
    request,
  );
  const children = listings?.[1]?.data?.children;
  if (!Array.isArray(children)) return [];

  const comments: CommunityComment[] = [];
  for (const child of children) {
    if (child.kind !== "t1" || !child.data || child.data.stickied) continue;
    const author = child.data.author ?? "anon";
    if (author === "AutoModerator" || author === "[deleted]") continue;
    const text = cleanCommentText(child.data.body, false);
    if (!text) continue;
    comments.push({
      source: "Reddit",
      author: author.slice(0, 40),
      text,
      score: typeof child.data.score === "number" ? child.data.score : undefined,
    });
    if (comments.length >= MAX_COMMENTS) break;
  }
  return comments;
}

interface V2exReply {
  content?: string;
  member?: { username?: string };
}

async function fetchV2exComments(topicId: string, request: FetchFn): Promise<CommunityComment[]> {
  const replies = await fetchJson<V2exReply[]>(
    `https://www.v2ex.com/api/replies/show.json?topic_id=${encodeURIComponent(topicId)}`,
    request,
  );
  if (!Array.isArray(replies)) return [];

  const comments: CommunityComment[] = [];
  for (const reply of replies) {
    const text = cleanCommentText(reply.content, false);
    if (!text) continue;
    comments.push({
      source: "V2EX",
      author: (reply.member?.username ?? "anon").slice(0, 40),
      text,
    });
    if (comments.length >= MAX_COMMENTS) break;
  }
  return comments;
}

async function fetchForReport(report: Report, request: FetchFn): Promise<CommunityComment[]> {
  const { url, source } = report;
  if (source === "Hacker News" || /^https?:\/\/news\.ycombinator\.com\/item\?id=\d+/i.test(url)) {
    return fetchHnComments(report, request);
  }
  const lobstersMatch = url.match(/^https?:\/\/lobste\.rs\/s\/([a-z0-9]+)/i);
  if (lobstersMatch) return fetchLobstersComments(lobstersMatch[1], request);

  const redditMatch = url.match(
    /^https?:\/\/(?:www\.|old\.)?reddit\.com(\/r\/[^/]+\/comments\/[^/?#]+)/i,
  );
  if (redditMatch) return fetchRedditComments(redditMatch[1], request);

  const v2exMatch = url.match(/^https?:\/\/(?:www\.)?v2ex\.com\/t\/(\d+)/i);
  if (v2exMatch) return fetchV2exComments(v2exMatch[1], request);

  return [];
}

/**
 * On-demand community comment lookup for high-signal discussion sources (HN, Lobsters,
 * Reddit, V2EX). Runs only during AI analysis of selected radar stories, never during
 * regular hot-list scraping. Always degrades silently on failure.
 */
export async function fetchCommunityComments(
  reports: Report[],
  request: FetchFn = safeFetch,
): Promise<CommunityComment[]> {
  const batches = await Promise.all(reports.slice(0, 4).map((r) => fetchForReport(r, request)));
  const seen = new Set<string>();
  const merged: CommunityComment[] = [];

  for (const list of batches) {
    for (const comment of list) {
      const identity = `${comment.source}|${comment.author}|${comment.text}`;
      if (seen.has(identity)) continue;
      seen.add(identity);
      merged.push(comment);
      if (merged.length >= MAX_COMMENTS) return merged;
    }
  }
  return merged;
}
