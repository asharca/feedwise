import {
  alertableAssets,
  assetVisits,
  type AutoRule,
  dailyChanges,
  listAutoRules,
  pruneBrowseHistory,
  readTitles,
  recentHeadlines,
  saveInterests,
  usersWithStaleAutoRules,
} from "@/lib/db/queries/interests";
import type { AutoRuleKind } from "@/lib/db/schema-types";
import { HOT_SOURCES } from "@/lib/hot/sources";
import { matchAssets, unusualMovePct } from "./assets";
import { extractKeywords } from "./keywords";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Interests drift; older reading no longer counts. */
const HISTORY = 90 * DAY;
const HEADLINES = 10_000;
/** Boards whose entries matter without a second platform; included until removed. */
const BOARDS = HOT_SOURCES.filter((source) => source.standalone);

/** Derive the user's interests again and rewrite the rules built on them. */
export async function refreshAutoRules(userId: string, kinds: AutoRuleKind[] = ["hot", "market"]) {
  const since = new Date(Date.now() - HISTORY);
  const reads = await readTitles(userId, since);
  const refresh = {
    hot: async () => {
      const headlines = await recentHeadlines(HEADLINES);
      return saveInterests(
        userId,
        "hot",
        (excluded) => [
          // As a keyword, "CVE" would match every entry of the board and not just its top.
          ...extractKeywords(
            reads,
            headlines,
            new Set([...excluded, ...BOARDS.map(({ key }) => key)]),
          ),
          ...BOARDS.filter(({ key }) => !excluded.has(key)).map(({ key, name }) => ({
            value: key,
            label: name,
            reads: 0,
            board: true as const,
          })),
        ],
        new Map(),
      );
    },
    market: async () => {
      const [assets, visits] = await Promise.all([alertableAssets(), assetVisits(userId, since)]);
      const bySlug = new Map(assets.map((asset) => [asset.slug, asset]));
      const changes = await dailyChanges(assets.map((asset) => asset.tickerId));
      return saveInterests(
        userId,
        "market",
        (excluded) =>
          matchAssets(assets, reads, visits, excluded).map((interest) => ({
            ...interest,
            thresholdPct: unusualMovePct(changes.get(bySlug.get(interest.value)!.tickerId) ?? []),
          })),
        bySlug,
      );
    },
  };
  return Promise.all(kinds.map((kind) => refresh[kind]()));
}

/** For the settings page, which also shows what a disabled rule would do. */
export async function getAutoRules(userId: string): Promise<AutoRule[]> {
  const rows = await listAutoRules(userId);
  const fresh = rows.filter((row) => row.refreshedAt && Date.now() - +row.refreshedAt < HOUR);
  return fresh.length === 2 ? fresh : refreshAutoRules(userId);
}

/** Hourly: follow each user's reading once a day. */
export async function refreshStaleAutoRules() {
  await pruneBrowseHistory(new Date(Date.now() - HISTORY));
  for (const userId of await usersWithStaleAutoRules(new Date(Date.now() - DAY))) {
    try {
      await refreshAutoRules(userId);
    } catch (error) {
      console.error("[auto-rules] refresh failed", userId, error);
    }
  }
}
