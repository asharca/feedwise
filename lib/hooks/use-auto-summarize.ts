"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query/keys";
import { fetchLlmJson } from "@/components/settings/api-helpers";
import type { LlmConfig } from "@/components/settings/types";

/**
 * The user's reader-level auto-summarize preference (LLM enabled AND opted
 * in). `null` until loaded — callers that auto-trigger summaries must treat
 * null as "don't trigger yet".
 *
 * Shares the settings page's LLM config query: the cache under
 * queryKeys.settings.llm() always holds the full LlmConfig, and the boolean is
 * derived with `select` so the two readers never overwrite each other's shape.
 */
export function useAutoSummarize(): boolean | null {
  const query = useQuery({
    queryKey: queryKeys.settings.llm(),
    queryFn: () => fetchLlmJson<LlmConfig>("/api/email/llm/config"),
    select: (config) => Boolean(config?.enabled && config.autoSummarize),
    retry: false,
  });

  if (query.isPending) return null;
  if (query.isError) return false;
  return query.data ?? false;
}
