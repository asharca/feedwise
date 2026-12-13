"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { AssetOverviewDto } from "@/lib/market/overview";
import type { MarketAlertKind, MarketCategory, MarketCurrency, MarketRegion } from "@/lib/db/schema-types";

export interface MarketOverviewResponse {
  fxRates: { USD: number; CNY: number; EUR: number; JPY: number };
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

export interface MarketAlertDto {
  id: string;
  assetId: string;
  assetSlug: string;
  assetName: string;
  assetCategory: MarketCategory;
  region: MarketRegion | null;
  kind: MarketAlertKind;
  threshold: number;
  currency: MarketCurrency;
  channelIds: string[];
  cooldownMinutes: number;
  lastTriggeredAt: string | null;
  enabled: boolean;
}

export function useMarketOverview(
  category: MarketCategory | "all",
  region: "all" | "cn" | "intl",
) {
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

export function useMarketAlerts() {
  return useQuery({
    queryKey: queryKeys.market.alerts(),
    queryFn: ({ signal }) => apiFetch<MarketAlertDto[]>("/api/market/alerts", { signal }),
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

export function useDeleteMarketAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/market/alerts/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.market.alerts() });
    },
  });
}
