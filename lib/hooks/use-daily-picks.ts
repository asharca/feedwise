import { useQuery } from "@tanstack/react-query";
import type { PickReason } from "@/lib/db/schema-types";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { ArticleListItem } from "@/lib/reader/types";

export interface DailyPick extends ArticleListItem {
  reasons: PickReason[];
}

export interface DailyPicks {
  day: string;
  items: DailyPick[];
}

export function useDailyPicks(enabled = true) {
  return useQuery({
    queryKey: queryKeys.articles.picks(),
    queryFn: ({ signal }) => apiFetch<DailyPicks>("/api/picks", { signal }),
    enabled,
  });
}
