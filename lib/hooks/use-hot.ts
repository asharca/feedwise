"use client";

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { HotBoard, HotCategory, HotItem, HotTrending } from "@/lib/hot/types";

export type { HotBoard, HotCategory, HotItem, HotTrending };

const HOT_POLL_INTERVAL_MS = 5 * 60 * 1000;

export function useHot(category: HotCategory | "all") {
  const queryClient = useQueryClient();

  const boardsQuery = useQuery({
    queryKey: queryKeys.hot.boards(category),
    queryFn: ({ signal }) =>
      apiFetch<{ boards: HotBoard[] }>(`/api/hot?category=${category}`, { signal }),
    refetchInterval: HOT_POLL_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

  const trendingQuery = useQuery({
    queryKey: queryKeys.hot.trending(),
    queryFn: ({ signal }) => apiFetch<HotTrending>("/api/hot/trending", { signal }),
    refetchInterval: HOT_POLL_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

  const reloadBoards = useCallback(() => {
    void boardsQuery.refetch();
  }, [boardsQuery]);

  const reloadTrending = useCallback(() => {
    void trendingQuery.refetch();
  }, [trendingQuery]);

  const reload = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.hot.all });
  }, [queryClient]);

  return {
    boards: {
      data: boardsQuery.data ?? null,
      loading: boardsQuery.isFetching,
      error: boardsQuery.error
        ? boardsQuery.error instanceof Error
          ? boardsQuery.error.message
          : "加载失败，请稍后重试"
        : null,
      reload: reloadBoards,
    },
    trending: {
      data: trendingQuery.data ?? null,
      loading: trendingQuery.isFetching,
      error: trendingQuery.error
        ? trendingQuery.error instanceof Error
          ? trendingQuery.error.message
          : "加载失败，请稍后重试"
        : null,
      reload: reloadTrending,
    },
    reload,
  };
}

export function refreshHotSource(key: string, signal?: AbortSignal) {
  return apiFetch<{ queued: boolean }>(`/api/hot/${encodeURIComponent(key)}/refresh`, {
    method: "POST",
    signal,
  });
}

export function useRefreshHotSource() {
  return useMutation({
    mutationFn: (key: string) => refreshHotSource(key),
  });
}
