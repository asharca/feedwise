import { format } from "date-fns";
import { getUserSettings } from "@/lib/db/queries/account";
import { readTitles } from "@/lib/db/queries/interests";
import {
  arrivalsByFeed,
  countPicks,
  currentEventReports,
  lastEditionBefore,
  listPicks,
  pickCandidates,
  savePicks,
} from "@/lib/db/queries/picks";
import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { getAutoRules } from "@/lib/interests/refresh";
import { type PickProfile, selectPicks } from "./select-picks";
import { readingSettingsSchema } from "./settings";

const DAY = 24 * 60 * 60_000;
const HISTORY = 90 * DAY;

async function readProfile(userId: string): Promise<PickProfile> {
  const since = new Date(Date.now() - HISTORY);
  const [rules, reads, arrivals] = await Promise.all([
    getAutoRules(userId),
    readTitles(userId, since),
    arrivalsByFeed(userId, since),
  ]);
  const readByFeed = new Map<string, number>();
  for (const { source } of reads) readByFeed.set(source, (readByFeed.get(source) ?? 0) + 1);
  return {
    interests: rules.find((rule) => rule.kind === "hot")?.interests ?? [],
    feeds: new Map(
      Array.from(arrivals, ([feedId, seen]) => [
        feedId,
        { seen, read: readByFeed.get(feedId) ?? 0 },
      ]),
    ),
  };
}

async function eventLookup() {
  type Event = { id: string; score: number; sources: number };
  const byReport = new Map<string, Event>();
  for (const { id, score, sources, title, url } of await currentEventReports()) {
    const event = { id, score, sources };
    byReport.set(title.trim(), event);
    const link = canonicalizeUrl(url);
    if (link) byReport.set(link, event);
  }
  return (article: { title: string; url: string | null }) =>
    byReport.get(canonicalizeUrl(article.url) ?? "") ?? byReport.get(article.title.trim()) ?? null;
}

/**
 * Today's edition. Chosen on the first visit of the day and then left alone, so
 * that it can be finished; only an edition with free places is topped up.
 */
export async function getDailyPicks(userId: string, now = new Date()) {
  const day = format(now, "yyyy-MM-dd");
  const { picksPerDay } = readingSettingsSchema.parse(await getUserSettings(userId));
  if ((await countPicks(userId, day)) < picksPerDay) {
    const last = await lastEditionBefore(userId, day);
    // Cover what arrived since the last edition, but don't hand out a week's backlog.
    const since = Math.max(+now - 3 * DAY, Math.min(+now - DAY, last ? +last : 0));
    const found = await pickCandidates(userId, new Date(since), new Date(+now - 7 * DAY));
    if (found.length) {
      const [profile, eventOf] = await Promise.all([readProfile(userId), eventLookup()]);
      const candidates = found.map((article) => ({ ...article, event: eventOf(article) }));
      await savePicks(userId, day, (taken) => {
        const ids = new Set(taken.map((pick) => pick.id));
        return selectPicks(
          candidates.filter(({ id }) => !ids.has(id)),
          profile,
          picksPerDay,
          taken.map((pick) => ({ feedId: pick.feedId, eventId: eventOf(pick)?.id ?? null })),
        );
      });
    }
  }
  return { day, items: await listPicks(userId, day) };
}
