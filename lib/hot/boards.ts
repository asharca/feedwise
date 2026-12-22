import { readHotBoards, readHotTrends } from "@/lib/db/queries/hot";
import { getHotSource, HOT_SOURCES, sourceInfo } from "./sources";
import { computeHotItems, type StoredHotRank } from "./ranks";
import type { HotBoard, HotCategory, HotTrending } from "./types";

/** Snapshots only move when a ranking changes, so old movement has to expire. */
const MOVEMENT_TTL_MS = 3 * 60 * 60_000;

export async function getHotBoards(
  category: HotCategory | "all" = "all",
  now = new Date(),
): Promise<HotBoard[]> {
  const sources = HOT_SOURCES.filter(
    (source) => category === "all" || source.category === category,
  );
  const data = await readHotBoards(sources.map((source) => source.key));
  const states = new Map(data.states.map((state) => [state.key, state]));
  const ranks = new Map<string, StoredHotRank[]>();
  for (const item of data.ranks) {
    const members = ranks.get(item.snapshotId) ?? [];
    members.push(item);
    ranks.set(item.snapshotId, members);
  }
  return sources.map((source) => {
    const state = states.get(source.key);
    const [latest, previous] = data.snapshots.filter(
      (snapshot) => snapshot.sourceKey === source.key,
    );
    const moving = latest && now.getTime() - latest.capturedAt.getTime() < MOVEMENT_TTL_MS;
    const items = latest
      ? computeHotItems(
          latest,
          ranks.get(latest.id) ?? [],
          previous && moving ? (ranks.get(previous.id) ?? []) : null,
        )
      : [];
    return {
      source: sourceInfo(source),
      status: state?.lastError ? "error" : items.length > 0 ? "ok" : "empty",
      error: state?.lastError ?? null,
      fetchedAt: (state?.lastSuccessAt ?? latest?.capturedAt)?.toISOString() ?? null,
      items,
    };
  });
}

export function computeRising(boards: HotBoard[]): HotTrending["rising"] {
  return boards
    .filter((board) => !getHotSource(board.source.key)?.chronological)
    .flatMap((board) =>
      board.items
        .filter((item) => item.rank <= 30 && ((item.rankDelta ?? 0) > 0 || item.isNew))
        .map((item) => ({ ...item, source: board.source })),
    )
    .sort(
      (a, b) =>
        (b.rankDelta ?? 0) - (a.rankDelta ?? 0) ||
        Number(b.isNew) - Number(a.isNew) ||
        a.rank - b.rank ||
        a.source.key.localeCompare(b.source.key),
    )
    .slice(0, 20);
}

/** Clusters come precomputed from the worker; see refreshHotTrends. */
export async function getHotTrending(): Promise<HotTrending> {
  const [boards, trends] = await Promise.all([getHotBoards(), readHotTrends()]);
  const crossPlatform = (trends?.clusters ?? []).map(({ title, members }) => ({
    title,
    sources: members.flatMap(({ sourceKey, ...member }) => {
      const source = getHotSource(sourceKey);
      return source ? [{ source: sourceInfo(source), ...member }] : [];
    }),
  }));
  return {
    rising: computeRising(boards),
    crossPlatform: crossPlatform.filter((cluster) => cluster.sources.length >= 2),
  };
}
