import { createHash } from "node:crypto";
import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { titleTokens, wordsMatch } from "@/lib/hot/cluster";
import type { Candidate, Report } from "./types";
import { DAY, HOUR, type RadarState, type Story } from "./state";
import { matchCandidate, type Profile } from "./profile";

function fingerprint(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function validReport(report: Report) {
  const url = URL.parse(report.url);
  return (
    url &&
    (url.protocol === "https:" || url.protocol === "http:") &&
    !url.username &&
    !url.password &&
    report.url.length <= 2048
  );
}

/** Join syndication and single-source leads before spending any model tokens. */
export function combine(candidates: Candidate[]) {
  const byUrl = new Map<string, Candidate>();
  const byTitle = new Map<string, Candidate>();
  const groups: Candidate[] = [];
  for (const candidate of candidates) {
    const reports = candidate.reports.filter(validReport);
    if (!reports.length) continue;
    const title = candidate.title.trim().toLowerCase();
    const existing =
      byTitle.get(title) ?? reports.map((r) => byUrl.get(canonicalizeUrl(r.url))).find(Boolean);
    const group = existing ?? { ...candidate, reports: [] };
    if (!existing) groups.push(group);
    byTitle.set(title, group);
    for (const report of reports) {
      const url = canonicalizeUrl(report.url);
      if (byUrl.has(url) || group.reports.length >= 6) continue;
      byUrl.set(url, group);
      byTitle.set(report.title.trim().toLowerCase(), group);
      group.reports.push({
        ...report,
        title: report.title.slice(0, 300),
        description: report.description?.slice(0, 600),
      });
    }
  }
  return groups;
}

export function rankStories(
  candidates: Candidate[],
  profile: Profile,
  state: RadarState,
  known: Set<string>,
  minHeat: number,
  now: Date,
) {
  const prior = new Map(state.stories.map((story) => [story.card.key, story]));
  const past = state.history
    .filter((batch) => +now - batch.at >= DAY)
    .flatMap((batch) => batch.items);
  const ranked: Array<{ story: Story; candidate: Candidate }> = [];
  for (const candidate of candidates) {
    const { key, title, heat, kind, reports, rising, createdAt } = candidate;
    if (+createdAt > +now || +createdAt < +now - 2 * DAY) continue;
    const match = matchCandidate(profile, candidate);
    if (!match) continue;
    const { topic, reason, relevance } = match;
    const seen = reports.flatMap((r) => [
      fingerprint(canonicalizeUrl(r.url)),
      fingerprint(r.title.trim().toLowerCase()),
    ]);
    if (
      state.dismissed.some((item) => item.key === key || item.seen.some((id) => seen.includes(id)))
    )
      continue;
    const old =
      prior.get(key) ?? state.stories.find((item) => item.seen.some((id) => seen.includes(id)));
    const version = fingerprint(
      JSON.stringify([topic, ...reports.map((r) => `${r.title}\n${r.url}`).sort()]),
    );
    const cached = old?.version === version;
    // Keep citations in their original order when only board ranks changed.
    const insight = cached ? old.card.insight : null;
    const reduced = state.reduced.includes(topic);
    const exposures = past.filter((i) => i.topic === topic);
    const ignored = exposures.length >= 3 && exposures.every((i) => !i.opened);
    const read = known.has(key) || reports.some((r) => known.has(canonicalizeUrl(r.url)));
    const score = Math.round(
      relevance * 0.75 +
        Math.min(heat, 40) * 0.35 +
        (rising ? 7 : 0) +
        (reports.length >= 2 ? 5 : 0) +
        (now.getTime() - createdAt.getTime() < 6 * HOUR ? 5 : 0) -
        (reduced ? 35 : 0) -
        (ignored ? 20 : 0),
    );
    const silent =
      ignored || read || (kind === "event" ? heat < minHeat : relevance < 85 || minHeat >= 40);
    const story: Story = {
      card: {
        key,
        title: title.slice(0, 300),
        kind,
        heat,
        rising,
        reports: cached ? old.card.reports : reports,
        reason,
        topic,
        insight,
        reduced,
        updatedAt: cached ? old.card.updatedAt : now.toISOString(),
        opened: read || !!old?.card.opened,
      },
      version,
      seen,
      score,
      relevance,
      published: +createdAt,
      silent,
      analyzed: cached ? old.analyzed : undefined,
      attempted: cached ? old.attempted : undefined,
      previous: cached ? old.previous : (old?.card.insight ?? old?.previous),
      compared: cached && old.compared,
    };
    ranked.push({ story, candidate });
  }
  ranked.sort((a, b) => b.story.score - a.story.score || b.story.published - a.story.published);
  // Only compare shortlisted headlines. Similar stories share a single card, including across feeds.
  const selected: typeof ranked = [];
  const tokens: Set<string>[] = [];
  for (const row of ranked) {
    const words = titleTokens(row.story.card.title);
    const index = tokens.findIndex((other) => wordsMatch(words, other));
    if (index >= 0) continue;
    tokens.push(words);
    selected.push(row);
    if (selected.length === 30) break;
  }
  return selected;
}
