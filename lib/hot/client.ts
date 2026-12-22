import { dailyhot, type ProviderEntry } from "./providers/dailyhot";
import { fetchDirectHotSource, hasDirectHotSource } from "./providers/direct";
import { newsnow } from "./providers/newsnow";
import { fetchOverseasHotSource, isOverseasHotSource } from "./providers/overseas";
import { getHotSource, type HotSource } from "./sources";
import { canonicalizeUrl } from "@/lib/digest/normalize-url";
import { getDefaultTimeoutMs } from "@/lib/net/safe-fetch";
import type { NormalizedHotItem } from "./types";

function selectProvider(name = "dailyhot") {
  if (name === "dailyhot") return dailyhot;
  if (name === "newsnow") return newsnow;
  throw new Error(`未知的 HOT_API_PROVIDER：${name}`);
}

function webUrl(input: string | null | undefined): string | null {
  if (!input?.trim()) return null;
  try {
    const url = new URL(input);
    return url.protocol === "https:" || url.protocol === "http:"
      ? canonicalizeUrl(url.toString())
      : null;
  } catch {
    return null;
  }
}

export function normalizeHotResponse(input: unknown): NormalizedHotItem[] {
  return normalizeEntries(dailyhot.entries(input));
}

function titleKey(title: string): string {
  // Weibo wraps topics in #…# on some endpoints only.
  return title.normalize("NFKC").replace(/\s+/g, " ").trim().replace(/^#|#$/g, "");
}

function normalizeEntries(
  entries: ProviderEntry[],
  identity: HotSource["identity"] = "url",
): NormalizedHotItem[] {
  const seen = new Set<string>();
  const items: NormalizedHotItem[] = [];
  entries.forEach((entry, index) => {
    const url = webUrl(entry.url) ?? webUrl(entry.mobileUrl) ?? "";
    const itemKey = (identity === "url" && url) || titleKey(entry.title);
    if (seen.has(itemKey)) return;
    seen.add(itemKey);
    items.push({
      itemKey,
      title: entry.title,
      url,
      cover: webUrl(entry.cover),
      desc: entry.desc?.trim() || null,
      heat: entry.hot ?? null,
      rank: index + 1,
    });
  });
  return items;
}

export interface HotClientDeps {
  fetch: typeof fetch;
  baseUrl: string;
  provider?: string;
  directFallback?: boolean;
  timeoutMs?: number;
}

export async function fetchHotSource(
  key: string,
  deps: HotClientDeps = {
    fetch: globalThis.fetch,
    baseUrl: process.env.HOT_API_URL ?? "http://localhost:6688",
    provider: process.env.HOT_API_PROVIDER,
    directFallback: true,
  },
): Promise<NormalizedHotItem[]> {
  const timeoutMs = deps.timeoutMs ?? getDefaultTimeoutMs();
  const identity = getHotSource(key)?.identity;
  if (isOverseasHotSource(key)) {
    const items = normalizeEntries(
      await fetchOverseasHotSource(key, deps.fetch, timeoutMs),
      identity,
    );
    if (!items.length) throw new Error("热榜源返回为空");
    return items;
  }
  const provider = selectProvider(deps.provider);
  const canFallback = Boolean(deps.directFallback) && hasDirectHotSource(key);

  let primaryError: unknown = null;
  try {
    const response = await deps.fetch(`${deps.baseUrl.replace(/\/+$/, "")}${provider.path(key)}`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (response.status !== 200) throw new Error(`热榜源请求失败（HTTP ${response.status}）`);
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new Error("热榜源返回了无效的 JSON 数据");
    }
    let items: NormalizedHotItem[];
    try {
      items = normalizeEntries(provider.entries(payload, key), identity);
    } catch {
      throw new Error("热榜源返回了无效的数据格式");
    }
    if (items.length > 0 || !canFallback) return items;
  } catch (err) {
    if (!canFallback) throw err;
    primaryError = err;
  }

  try {
    const fallbackItems = normalizeEntries(
      await fetchDirectHotSource(key, deps.fetch, timeoutMs),
      identity,
    );
    if (fallbackItems.length > 0) return fallbackItems;
    throw new Error(`直连热榜源返回为空：${key}`);
  } catch (fallbackErr) {
    throw primaryError ?? fallbackErr;
  }
}
