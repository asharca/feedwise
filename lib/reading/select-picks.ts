import type { PickReason } from "@/lib/db/schema-types";
import { compileKeyword } from "@/lib/rules/evaluate";

export interface PickCandidate {
  id: string;
  feedId: string;
  title: string;
  importance: "high" | "med" | "low" | null;
  /** The hot event it reports on, if any. */
  event: { id: string; score: number; sources: number } | null;
  sortAt: Date;
}

export interface PickProfile {
  interests: Array<{ value: string; label: string }>;
  /** Per feed: articles that arrived, and how many of them were really read. */
  feeds: ReadonlyMap<string, { seen: number; read: number }>;
}

export interface SelectedPick {
  id: string;
  reasons: PickReason[];
}

/** Below this many reads, how often a feed is read says little. */
const PRIOR_READS = 2;

/** log2 of how much more often this feed is read than the average one; 0 when unknown. */
function feedAffinity({ feeds }: PickProfile): (feedId: string) => number {
  let seen = 0;
  let read = 0;
  for (const feed of feeds.values()) {
    seen += feed.seen;
    read += feed.read;
  }
  if (!read || !seen) return () => 0;
  const average = read / seen;
  return (feedId) => {
    const feed = feeds.get(feedId);
    if (!feed) return 0;
    const rate = (feed.read + PRIOR_READS) / (feed.seen + PRIOR_READS / average);
    return Math.max(-3, Math.min(3, Math.log2(rate / average)));
  };
}

/**
 * Fill `size` places from `candidates`, best first. About one in six goes to
 * something outside the user's habits, so that the selection does not narrow
 * with every round. `taken` is what the same edition already contains.
 */
export function selectPicks(
  candidates: PickCandidate[],
  profile: PickProfile,
  size: number,
  taken: Array<{ feedId: string; eventId: string | null }> = [],
): SelectedPick[] {
  const places = size - taken.length;
  if (places <= 0) return [];
  const affinityOf = feedAffinity(profile);
  const interests = profile.interests.map(({ value, label }) => ({
    label,
    test: compileKeyword(value),
  }));

  const scored = candidates.map((candidate) => {
    const labels = interests.filter(({ test }) => test(candidate.title)).map(({ label }) => label);
    const affinity = affinityOf(candidate.feedId);
    const buzz =
      (candidate.event ? Math.min(2, candidate.event.score / 20) : 0) +
      (candidate.importance === "high" ? 1 : candidate.importance === "low" ? -0.5 : 0);
    const reasons: PickReason[] = [];
    if (labels.length) reasons.push({ kind: "interest", label: labels[0] });
    if (affinity >= 1) reasons.push({ kind: "feed" });
    if (candidate.event) reasons.push({ kind: "hot", sources: candidate.event.sources });
    if (candidate.importance === "high") reasons.push({ kind: "important" });
    return {
      candidate,
      labels,
      affinity,
      buzz,
      reasons,
      score: affinity + buzz + (labels.length ? 1.5 + Math.min(1, (labels.length - 1) / 2) : 0),
    };
  });
  type Scored = (typeof scored)[number];

  const perFeed = new Map<string, number>();
  let topical = 0;
  const events = new Set<string>();
  const count = (feedId: string, eventId: string | null | undefined) => {
    perFeed.set(feedId, (perFeed.get(feedId) ?? 0) + 1);
    if (eventId) events.add(eventId);
  };
  for (const item of taken) count(item.feedId, item.eventId);

  const left = new Set(scored);
  const feedLimit = Math.ceil(size / 4);
  /**
   * Each further article from the same feed is worth less, and so is each on the
   * user's interests: their keywords are often facets of a single subject.
   */
  const take = (n: number, value: (item: Scored) => number, limit: number): Scored[] => {
    const chosen: Scored[] = [];
    while (chosen.length < n) {
      let best: Scored | undefined;
      let bestValue = -Infinity;
      for (const item of left) {
        const { candidate, labels } = item;
        const fromFeed = perFeed.get(candidate.feedId) ?? 0;
        if (fromFeed >= limit || (candidate.event && events.has(candidate.event.id))) continue;
        const repeats = labels.length ? topical : 0;
        const current = value(item) - fromFeed * 0.5 - repeats * 0.25;
        if (
          current > bestValue ||
          (current === bestValue && best && candidate.sortAt > best.candidate.sortAt)
        ) {
          best = item;
          bestValue = current;
        }
      }
      if (!best) break;
      left.delete(best);
      count(best.candidate.feedId, best.candidate.event?.id);
      if (best.labels.length) topical++;
      chosen.push(best);
    }
    return chosen;
  };

  const outside = ({ labels, affinity, buzz }: Scored) =>
    !labels.length && affinity < 1 && buzz > 0 ? buzz : -Infinity;
  const explore = take(Math.floor(places / 6), outside, feedLimit);
  const main = take(places - explore.length, (item) => item.score, feedLimit);
  // Few feeds: better a one-sided selection than a short one.
  main.push(...take(places - explore.length - main.length, (item) => item.score, Infinity));

  return [
    ...main.map(({ candidate, reasons }) => ({ id: candidate.id, reasons })),
    ...explore.map(({ candidate, reasons }) => ({
      id: candidate.id,
      reasons: [{ kind: "explore" as const }, ...reasons],
    })),
  ];
}
