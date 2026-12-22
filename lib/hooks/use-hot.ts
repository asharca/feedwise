"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type {
  HotBoard,
  HotCategory,
  HotEventDetail,
  HotEventSummary,
  HotItem,
  HotTrending,
} from "@/lib/hot/types";

export type { HotBoard, HotCategory, HotEventDetail, HotEventSummary, HotItem, HotTrending };

const polling = { refetchInterval: 5 * 60 * 1000, refetchOnWindowFocus: true };

export function useHotBoards(category: HotCategory | "all") {
  return useQuery({
    queryKey: queryKeys.hot.boards(category),
    queryFn: ({ signal }) =>
      apiFetch<{ boards: HotBoard[] }>(`/api/hot?category=${category}`, { signal }),
    // Keep the current boards on screen while another category loads.
    placeholderData: (previous) => previous,
    ...polling,
  });
}

export function useHotTrending() {
  return useQuery({
    queryKey: queryKeys.hot.trending(),
    queryFn: ({ signal }) => apiFetch<HotTrending>("/api/hot/trending", { signal }),
    ...polling,
  });
}

export function useHotEvents() {
  return useQuery({
    queryKey: queryKeys.hot.events(),
    queryFn: ({ signal }) => apiFetch<{ events: HotEventSummary[] }>("/api/hot/events", { signal }),
    ...polling,
  });
}

export function useHotEvent(id: string) {
  return useQuery({
    queryKey: queryKeys.hot.event(id),
    queryFn: ({ signal }) =>
      apiFetch<HotEventDetail>(`/api/hot/events/${encodeURIComponent(id)}`, { signal }),
    ...polling,
  });
}

/** `channelIds: null` unfollows. */
export function useFollowHotEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, channelIds }: { id: string; channelIds: string[] | null }) => {
      const url = `/api/hot/events/${encodeURIComponent(id)}/follow`;
      return channelIds
        ? apiFetch(url, { method: "PUT", json: { channelIds } })
        : apiFetch(url, { method: "DELETE" });
    },
    // Awaited, so the control stays pending until it shows the new state.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.hot.events() }),
  });
}

export function useRefreshHotSource() {
  return useMutation({
    mutationFn: (key: string) =>
      apiFetch<{ queued: boolean }>(`/api/hot/${encodeURIComponent(key)}/refresh`, {
        method: "POST",
      }),
  });
}
