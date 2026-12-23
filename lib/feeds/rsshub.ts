import { getDefaultTimeoutMs } from "@/lib/net/safe-fetch";

const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

export interface RsshubRouteEntry {
  path: string;
  name: string;
  namespace: string;
  url?: string;
  description?: string;
  example?: string;
  parameters?: Record<string, unknown>;
  categories?: string[];
}

export type FlatRsshubRouteMap = Record<string, RsshubRouteEntry>;

export interface RsshubCatalog {
  baseUrl: string;
  routes: FlatRsshubRouteMap;
}

interface NamespacePayload {
  routes?: Record<string, Omit<RsshubRouteEntry, "path" | "namespace">>;
  name?: string;
}

let cache: { data: RsshubCatalog; at: number } | null = null;

export function getRsshubBaseUrl(): string {
  return (process.env.RSSHUB_BASE_URL || "https://rsshub.app").replace(/\/+$/, "");
}

export function flattenNamespaceRoutes(json: Record<string, NamespacePayload>): FlatRsshubRouteMap {
  const result: FlatRsshubRouteMap = {};
  for (const [nsKey, ns] of Object.entries(json)) {
    if (!ns.routes) continue;
    const nsDisplayName = ns.name ?? nsKey;
    for (const [routeSuffix, route] of Object.entries(ns.routes)) {
      const fullPath = `/${nsKey}${routeSuffix}`;
      result[fullPath] = { ...route, path: fullPath, namespace: nsDisplayName };
    }
  }
  return result;
}

export function clearRsshubCache(): void {
  cache = null;
}

export async function getRsshubCatalog(fetchImpl: typeof fetch = fetch): Promise<RsshubCatalog> {
  const baseUrl = getRsshubBaseUrl();
  if (cache && cache.data.baseUrl === baseUrl && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.data;
  }

  const res = await fetchImpl(`${baseUrl}/api/namespace`, {
    signal: AbortSignal.timeout(getDefaultTimeoutMs()),
  });
  if (!res.ok) {
    throw new Error(`RSSHub responded ${res.status}`);
  }
  const json = (await res.json()) as Record<string, NamespacePayload>;
  const data: RsshubCatalog = { baseUrl, routes: flattenNamespaceRoutes(json) };
  cache = { data, at: Date.now() };
  return data;
}

function scoreRoute(entry: RsshubRouteEntry, terms: string[]): number {
  const path = entry.path.toLowerCase();
  const ns = entry.namespace.toLowerCase();
  const name = entry.name.toLowerCase();
  const desc = (entry.description ?? "").toLowerCase();
  const url = (entry.url ?? "").toLowerCase();
  const cats = (entry.categories ?? []).join(" ").toLowerCase();
  const haystack = `${ns} ${name} ${path} ${url} ${cats} ${desc}`;

  let score = 0;
  for (const term of terms) {
    if (!haystack.includes(term)) return 0;
    if (ns === term || path.startsWith(`/${term}/`) || path === `/${term}`) score += 10;
    else if (ns.includes(term)) score += 6;
    if (name.includes(term)) score += 5;
    if (path.includes(term) || url.includes(term)) score += 4;
    if (cats.includes(term)) score += 2;
    if (desc.includes(term)) score += 1;
  }
  return score;
}

export function filterRsshubRoutes(
  routes: FlatRsshubRouteMap,
  query: string,
  limit = 12,
): RsshubRouteEntry[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];

  const scored: Array<{ entry: RsshubRouteEntry; score: number }> = [];
  for (const entry of Object.values(routes)) {
    const score = scoreRoute(entry, terms);
    if (score > 0) scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.path.length - b.entry.path.length);
  return scored.slice(0, limit).map((s) => s.entry);
}

/** Route search shaped for an AI assistant: enough to build a path, bounded in size. */
export async function searchRsshubRoutes(
  query: string,
  limit: number,
  loadCatalog: () => Promise<RsshubCatalog> = getRsshubCatalog,
) {
  const catalog = await loadCatalog();
  const routes = filterRsshubRoutes(catalog.routes, query, limit).map((r) => ({
    path: r.path,
    name: r.name,
    namespace: r.namespace,
    example: r.example,
    description: r.description?.slice(0, 240),
    parameters: r.parameters,
    categories: r.categories,
  }));
  return { baseUrl: catalog.baseUrl, totalMatched: routes.length, routes };
}

/**
 * Turn a raw RSSHub path (e.g. "/github/trending/daily/any" or "github/trending/daily/any")
 * into a full URL against the configured RSSHub instance. Full http(s) URLs pass through.
 */
export function resolveRsshubUrl(pathOrUrl: string, baseUrl = getRsshubBaseUrl()): string {
  const trimmed = pathOrUrl.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${baseUrl.replace(/\/+$/, "")}${normalizedPath}`;
}
