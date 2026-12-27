"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { AssetOverviewDto } from "@/lib/market/overview";
import type {
  MarketCategory,
  MarketCurrency,
  MarketProvider,
  MarketRegion,
} from "@/lib/db/schema-types";

export interface MarketOverviewResponse {
  fxRates: { USD: number; CNY: number; EUR: number; JPY: number; HKD?: number };
  assets: AssetOverviewDto[];
}

export interface MarketHistoryResponse {
  asset: {
    id: string;
    slug: string;
    category: MarketCategory;
    name: string;
    symbol: string | null;
    specs: Record<string, unknown>;
  };
  series: Array<{
    tickerId: string;
    region: MarketRegion;
    currency: MarketCurrency;
    provider: string;
    label: string;
    sourceUrl: string | null;
    points: Array<{ t: string; price: number; priceUsd: number; priceCny: number }>;
  }>;
}

interface MarketInterest {
  followed: boolean;
  excluded: boolean;
}

export function useMarketOverview(category: MarketCategory | "all", region: "all" | "cn" | "intl") {
  return useQuery({
    queryKey: queryKeys.market.overview(category, region),
    queryFn: ({ signal }) =>
      apiFetch<MarketOverviewResponse>(
        `/api/market/overview?category=${encodeURIComponent(category)}&region=${encodeURIComponent(region)}`,
        { signal },
      ),
    refetchInterval: 2 * 60 * 1000,
  });
}

export function useMarketHistory(slug: string | null, range: "24h" | "7d" | "30d" | "90d") {
  return useQuery({
    queryKey: queryKeys.market.history(slug ?? "", range),
    enabled: Boolean(slug),
    queryFn: ({ signal }) =>
      apiFetch<MarketHistoryResponse>(
        `/api/market/assets/${encodeURIComponent(slug!)}/history?range=${encodeURIComponent(range)}`,
        { signal },
      ),
  });
}

export function useMarketInterest(slug: string | null) {
  return useQuery({
    queryKey: queryKeys.market.interest(slug ?? ""),
    enabled: Boolean(slug),
    queryFn: ({ signal }) =>
      apiFetch<MarketInterest>(`/api/market/assets/${encodeURIComponent(slug!)}/interest`, {
        signal,
      }),
  });
}

export function useChangeMarketInterest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      slug,
      action,
    }: {
      slug: string;
      action: "follow" | "unfollow" | "dismiss" | "restore";
    }) =>
      apiFetch<MarketInterest>(`/api/market/assets/${encodeURIComponent(slug)}/interest`, {
        method: "POST",
        json: { action },
      }),
    onSuccess: (data, { slug }) => {
      qc.setQueryData(queryKeys.market.interest(slug), data);
      void qc.invalidateQueries({ queryKey: queryKeys.settings.interests() });
    },
  });
}

export function useRefreshMarket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slug?: string) =>
      apiFetch<{ total: number; succeeded: number; failed: number }>("/api/market/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(slug ? { slug } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.market.all });
    },
  });
}

export function useIngestQuote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      slug: string;
      region: MarketRegion;
      currency: MarketCurrency;
      price: number;
      label?: string;
    }) =>
      apiFetch("/api/market/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.market.all });
    },
  });
}

export function useCreateMarketAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      category: MarketCategory;
      name: string;
      symbol?: string;
      provider: MarketProvider;
      externalId?: string;
      region?: MarketRegion;
      currency?: MarketCurrency;
      label?: string;
      initialPrice?: number;
      subtitle?: string;
    }) =>
      apiFetch<{ backfilled?: number }>("/api/market/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.market.all });
    },
  });
}

export function useRemoveMarketAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) =>
      apiFetch<{ slug: string; outcome: "deleted" | "disabled" }>(
        `/api/market/assets/${encodeURIComponent(slug)}`,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.market.all });
    },
  });
}
