/**
 * TanStack Query keys for every client data domain. Invalidate by the root
 * key (e.g. `queryKeys.articles.all`) to refresh a whole domain.
 *
 * - `articles` = lists/history/daily picks (refreshed on new-article events)
 * - `article`  = single-article detail and its sub-resources
 */
export const queryKeys = {
  highlights: {
    all: ["highlights"] as const,
    article: (id: string) => ["highlights", id] as const,
  },
  articles: {
    all: ["articles"] as const,
    list: (filter: Record<string, unknown>) => ["articles", "list", filter] as const,
    history: (filter: Record<string, unknown>) => ["articles", "history", filter] as const,
    picks: () => ["articles", "picks"] as const,
  },
  article: {
    all: ["article"] as const,
    detail: (id: string) => ["article", id] as const,
    related: (id: string) => ["article", id, "related"] as const,
    tagSuggestions: (id: string) => ["article", id, "tag-suggestions"] as const,
  },
  feeds: {
    all: ["feeds"] as const,
    list: () => ["feeds", "list"] as const,
  },
  folders: {
    all: ["folders"] as const,
  },
  tags: {
    all: ["tags"] as const,
  },
  hot: {
    all: ["hot"] as const,
    boards: (category: string) => ["hot", "boards", category] as const,
    trending: () => ["hot", "trending"] as const,
    events: () => ["hot", "events"] as const,
    event: (id: string) => ["hot", "events", id] as const,
    radar: () => ["hot", "radar"] as const,
  },
  market: {
    all: ["market"] as const,
    overview: (category: string, region: string) =>
      ["market", "overview", category, region] as const,
    history: (slug: string, range: string) => ["market", "history", slug, range] as const,
    interest: (slug: string) => ["market", "interest", slug] as const,
  },
  search: {
    all: ["search"] as const,
    query: (params: Record<string, unknown>) => ["search", params] as const,
  },
  dashboard: {
    all: ["dashboard"] as const,
    stats: (params: Record<string, unknown>) => ["dashboard", "stats", params] as const,
    timeline: (params: Record<string, unknown>) => ["dashboard", "timeline", params] as const,
  },
  discover: {
    all: ["discover"] as const,
  },
  settings: {
    all: ["settings"] as const,
    general: () => ["settings", "general"] as const,
    reading: () => ["settings", "reading"] as const,
    account: () => ["settings", "account"] as const,
    email: () => ["settings", "email"] as const,
    emailHistory: () => ["settings", "email", "history"] as const,
    llm: () => ["settings", "llm"] as const,
    radar: () => ["settings", "radar"] as const,
    interests: () => ["settings", "interests"] as const,
    instant: () => ["settings", "instant"] as const,
    apiAccess: () => ["settings", "api-access"] as const,
  },
  notificationChannels: {
    all: ["notification-channels"] as const,
  },
  shareFeeds: {
    all: ["share-feeds"] as const,
  },
  aiChats: {
    all: ["ai-chats"] as const,
  },
  push: {
    vapidKey: () => ["push", "vapid-key"] as const,
    subscription: () => ["push", "browser-subscription"] as const,
    devices: () => ["push", "radar-devices"] as const,
  },
} as const;
