import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  integer,
  real,
  bigint,
  serial,
  bigserial,
  doublePrecision,
  jsonb,
  unique,
  uniqueIndex,
  index,
  primaryKey,
  date,
  customType,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { ChatTrace } from "@/lib/ai/chat-trace";
import type { RadarSettings } from "@/lib/radar/types";
import type { RadarState } from "@/lib/radar/state";
import type {
  AiMessageStatus,
  ArticleMedia,
  AutoRuleInterest,
  AutoRuleKind,
  BrowseKind,
  ContentView,
  FeedSourceType,
  FullContentStatus,
  HtmlSourceConfig,
  NotificationChannelType,
  PickReason,
  RuleAction,
  RuleCondition,
  RuleMatchMode,
  RuleScope,
  ShareFeedFilter,
  MarketAlertKind,
  MarketAssetSpecs,
  MarketCategory,
  MarketCurrency,
  MarketProvider,
  MarketRegion,
} from "./schema-types";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

// ─── Users (id is text — Better Auth generates non-UUID string IDs) ──
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  passwordHash: text("password_hash"),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  settings: jsonb("settings").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ─── Sessions (better-auth) ───────────────────────────────────
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ─── Folders ──────────────────────────────────────────────────
export const folders = pgTable(
  "folders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stable integer id for client APIs (Fever groups). */
    seq: serial("seq").notNull().unique(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => folders.id),
    position: integer("position").default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.userId, t.name)],
);

// ─── Feeds (global) ───────────────────────────────────────────
export const feeds = pgTable(
  "feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stable integer id for client APIs (Fever feeds). */
    seq: serial("seq").notNull().unique(),
    url: text("url").notNull().unique(),
    title: varchar("title", { length: 500 }),
    description: text("description"),
    siteUrl: text("site_url"),
    iconUrl: text("icon_url"),
    feedType: varchar("feed_type", { length: 20 }).$type<"rss" | "atom" | "json">(),
    sourceType: varchar("source_type", { length: 10 })
      .$type<FeedSourceType>()
      .notNull()
      .default("rss"),
    /** Only for sourceType = "html". */
    sourceConfig: jsonb("source_config").$type<HtmlSourceConfig>(),
    /** Detected presentation; subscriptions.view overrides per user. */
    defaultView: varchar("default_view", { length: 10 }).$type<ContentView>(),
    lastFetchedAt: timestamp("last_fetched_at"),
    /** Scheduler polls feeds whose next_fetch_at is null or past. */
    nextFetchAt: timestamp("next_fetch_at"),
    lastFetchError: text("last_fetch_error"),
    errorCode: varchar("error_code", { length: 30 }),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    /** Current adaptive polling interval. */
    fetchIntervalMinutes: integer("fetch_interval_minutes").default(60),
    etag: varchar("etag", { length: 255 }),
    lastModified: varchar("last_modified", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("feeds_next_fetch_idx").on(t.nextFetchAt)],
);

// ─── Subscriptions (user ↔ feed) ──────────────────────────────
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    feedId: uuid("feed_id")
      .references(() => feeds.id, { onDelete: "cascade" })
      .notNull(),
    folderId: uuid("folder_id").references(() => folders.id, {
      onDelete: "set null",
    }),
    customTitle: varchar("custom_title", { length: 500 }),
    /** Null = use feeds.default_view (falls back to "article"). */
    view: varchar("view", { length: 10 }).$type<ContentView>(),
    /** Fetch the original page's readable content for new articles. */
    fetchFullText: boolean("fetch_full_text").notNull().default(false),

    position: integer("position").default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.userId, t.feedId)],
);

// ─── Articles ─────────────────────────────────────────────────
export const articles = pgTable(
  "articles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stable 64-bit item id for client APIs (Google Reader / Fever). */
    seq: bigserial("seq", { mode: "number" }).notNull().unique(),
    feedId: uuid("feed_id")
      .references(() => feeds.id, { onDelete: "cascade" })
      .notNull(),
    guid: text("guid").notNull(),
    url: text("url"),
    title: text("title"),
    author: varchar("author", { length: 255 }),
    contentHtml: text("content_html"),
    contentText: text("content_text"),
    summary: text("summary"),
    aiSummary: text("ai_summary"),
    importance: varchar("importance", { length: 6 }).$type<"high" | "med" | "low">(),
    imageUrl: text("image_url"),
    media: jsonb("media").$type<ArticleMedia[]>(),
    /** 64-bit SimHash of title + text for near-duplicate detection. Never serialize directly (BigInt). */
    simhash: bigint("simhash", { mode: "bigint" }),
    /** Readability-extracted content of the original page. */
    fullContentHtml: text("full_content_html"),
    fullContentStatus: varchar("full_content_status", { length: 10 }).$type<FullContentStatus>(),
    fullContentFetchedAt: timestamp("full_content_fetched_at"),
    publishedAt: timestamp("published_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    /** Keyset pagination key. */
    sortAt: timestamp("sort_at")
      .notNull()
      .generatedAlwaysAs(sql`coalesce(published_at, created_at)`),
    /** CJK-bigram aware full-text document; see feedwise_search_text() in migrations. */
    searchTsv: tsvector("search_tsv").generatedAlwaysAs(
      sql`setweight(to_tsvector('simple'::regconfig, feedwise_search_text(coalesce(title, ''))), 'A') || setweight(to_tsvector('simple'::regconfig, feedwise_search_text(coalesce(ai_summary, '') || ' ' || coalesce(summary, '') || ' ' || left(coalesce(content_text, ''), 20000))), 'B')`,
    ),
  },
  (t) => [
    unique().on(t.feedId, t.guid),
    index("articles_feed_published_idx").on(t.feedId, t.publishedAt),
    index("articles_feed_sort_idx").on(t.feedId, t.sortAt.desc(), t.id.desc()),
    index("articles_sort_idx").on(t.sortAt),
    index("articles_search_tsv_idx").using("gin", t.searchTsv),
  ],
);

// ─── User-Article State ───────────────────────────────────────
export const articleHighlights = pgTable(
  "article_highlights",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    start: integer("start_offset").notNull(),
    text: text("quote").notNull(),
    prefix: text("prefix").notNull(),
    suffix: text("suffix").notNull(),
    createdAt: timestamp("created_at", { precision: 3 }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("highlight_location_idx").on(t.userId, t.articleId, t.start, sql`md5(${t.text})`),
    index("highlight_latest_idx").on(t.userId, t.createdAt.desc(), t.id.desc()),
  ],
);

export const userArticles = pgTable(
  "user_articles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    articleId: uuid("article_id")
      .references(() => articles.id, { onDelete: "cascade" })
      .notNull(),
    isRead: boolean("is_read").default(false),
    isStarred: boolean("is_starred").default(false),
    readAt: timestamp("read_at"),
    readProgress: real("read_progress").default(0),
    /** Set by "hide" rule actions; hidden articles are excluded from lists and counts. */
    isHidden: boolean("is_hidden").notNull().default(false),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.userId, t.articleId),
    index("user_articles_unread_idx").on(t.userId, t.isRead),
    index("user_articles_user_updated_idx").on(t.userId, t.updatedAt),
  ],
);

// ─── Tags ─────────────────────────────────────────────────────
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    color: varchar("color", { length: 7 }),
  },
  (t) => [unique().on(t.userId, t.name)],
);

export const articleTags = pgTable(
  "article_tags",
  {
    articleId: uuid("article_id")
      .references(() => articles.id, { onDelete: "cascade" })
      .notNull(),
    tagId: uuid("tag_id")
      .references(() => tags.id, { onDelete: "cascade" })
      .notNull(),
    source: varchar("source", { length: 10 }).$type<"user">().default("user"),
  },
  (t) => [
    primaryKey({ columns: [t.articleId, t.tagId] }),
    index("article_tags_tag_idx").on(t.tagId, t.articleId),
  ],
);

// ─── Email Subscriptions ──────────────────────────────────────────
export const emailSubscriptions = pgTable("email_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  enabled: boolean("enabled").notNull().default(false),
  sendTime: varchar("send_time", { length: 5 }).default("08:00"),
  frequency: varchar("frequency", { length: 10 }).$type<"daily" | "weekly">().default("daily"),
  cronExpression: varchar("cron_expression", { length: 100 }),
  nextScheduledAt: timestamp("next_scheduled_at"),
  lastSentAt: timestamp("last_sent_at"),
  smtpHost: varchar("smtp_host", { length: 255 }),
  smtpPort: integer("smtp_port").default(587),
  smtpUser: varchar("smtp_user", { length: 255 }),
  smtpPass: text("smtp_pass"),
  smtpFrom: varchar("smtp_from", { length: 255 }),
  emailProvider: varchar("email_provider", { length: 20 }),
  emailApiKey: text("email_api_key"),
  llmEnabled: boolean("llm_enabled").notNull().default(false),
  llmBaseUrl: varchar("llm_base_url", { length: 500 }),
  llmApiKey: text("llm_api_key"),
  llmModel: varchar("llm_model", { length: 100 }),
  llmFormat: varchar("llm_format", { length: 20 }).default("openai"),
  autoSummarize: boolean("auto_summarize").notNull().default(true),
  autoTag: boolean("auto_tag").notNull().default(false),
  autoSaveOnClick: boolean("auto_save_on_click").notNull().default(false),
  markReadOnClick: boolean("mark_read_on_click").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// User's selected tags for email delivery
export const emailSubscriptionTags = pgTable(
  "email_subscription_tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .references(() => emailSubscriptions.id, { onDelete: "cascade" })
      .notNull(),
    tagId: uuid("tag_id")
      .references(() => tags.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.subscriptionId, t.tagId)],
);

// User's selected feeds for email delivery
export const emailSubscriptionFeeds = pgTable(
  "email_subscription_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .references(() => emailSubscriptions.id, { onDelete: "cascade" })
      .notNull(),
    feedId: uuid("feed_id")
      .references(() => feeds.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.subscriptionId, t.feedId)],
);

// Track which articles have been sent to each user (prevents duplicates)
export const emailSentArticles = pgTable(
  "email_sent_articles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    articleId: uuid("article_id")
      .references(() => articles.id, { onDelete: "cascade" })
      .notNull(),
    sentAt: timestamp("sent_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.userId, t.articleId)],
);

// Log each digest send attempt for history and catch-up
export const emailDigestLogs = pgTable("email_digest_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  sentAt: timestamp("sent_at").defaultNow().notNull(),
  articleCount: integer("article_count").default(0),
  status: varchar("status", { length: 20 }).$type<"success" | "failed">().default("success"),
  errorMessage: text("error_message"),
});

// Record the article set included in each digest send, so we can preview
// and resend past digests with the exact same content.
export const emailDigestLogArticles = pgTable(
  "email_digest_log_articles",
  {
    logId: uuid("log_id")
      .references(() => emailDigestLogs.id, { onDelete: "cascade" })
      .notNull(),
    articleId: uuid("article_id")
      .references(() => articles.id, { onDelete: "cascade" })
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.logId, t.articleId] })],
);

// Hot lists are independent of RSS articles and per-user unread state.
export const hotSources = pgTable("hot_sources", {
  key: varchar("key", { length: 80 }).primaryKey(),
  /** Last attempt, successful or not; drives scheduling. */
  lastFetchedAt: timestamp("last_fetched_at"),
  lastSuccessAt: timestamp("last_success_at"),
  lastError: text("last_error"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
});

export const hotItems = pgTable(
  "hot_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceKey: varchar("source_key", { length: 80 })
      .notNull()
      .references(() => hotSources.key, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    cover: text("cover"),
    desc: text("desc"),
    firstSeenAt: timestamp("first_seen_at").notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
    peakRank: integer("peak_rank").notNull(),
    /** Sentence vector of the entry's subject text, for cross-language matching. */
    embedding: real("embedding").array(),
    /** Hash of model + text the vector was made from; a mismatch means it is stale. */
    embeddingKey: varchar("embedding_key", { length: 40 }),
  },
  (t) => [
    unique().on(t.sourceKey, t.itemKey),
    index("hot_items_source_seen_idx").on(t.sourceKey, t.lastSeenAt),
  ],
);

/** A new row is written only when the ranking changes; heat is refreshed in place. */
export const hotSnapshots = pgTable(
  "hot_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceKey: varchar("source_key", { length: 80 })
      .notNull()
      .references(() => hotSources.key, { onDelete: "cascade" }),
    capturedAt: timestamp("captured_at").notNull().defaultNow(),
  },
  (t) => [index("hot_snapshots_source_captured_idx").on(t.sourceKey, t.capturedAt)],
);

export const hotRanks = pgTable(
  "hot_ranks",
  {
    snapshotId: uuid("snapshot_id")
      .notNull()
      .references(() => hotSnapshots.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => hotItems.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    heat: doublePrecision("heat"),
  },
  (t) => [
    primaryKey({ columns: [t.snapshotId, t.itemId] }),
    index("hot_ranks_item_idx").on(t.itemId),
  ],
);

/** Single row describing the worker's last clustering run. */
export const hotTrends = pgTable("hot_trends", {
  id: integer("id").primaryKey().default(1),
  /** Hash of the snapshots that run was based on. */
  fingerprint: varchar("fingerprint", { length: 40 }).notNull(),
  computedAt: timestamp("computed_at").notNull(),
});

/** One story covered by several sources, kept across clustering runs. */
export const hotEvents = pgTable("hot_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  /** Heat right now; 0 once fewer than two sources list it. See eventScore. */
  score: real("score").notNull(),
  peakScore: real("peak_score").notNull(),
  firstSeenAt: timestamp("first_seen_at").notNull(),
  lastSeenAt: timestamp("last_seen_at").notNull(),
});

/** An entry belongs to one event at a time and stays with it after leaving the boards. */
export const hotEventItems = pgTable(
  "hot_event_items",
  {
    itemId: uuid("item_id")
      .primaryKey()
      .references(() => hotItems.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => hotEvents.id, { onDelete: "cascade" }),
    /** Current position on its board; null when it is no longer part of the event's coverage. */
    rank: integer("rank"),
    joinedAt: timestamp("joined_at").notNull(),
  },
  (t) => [index("hot_event_items_event_idx").on(t.eventId)],
);

/** Heat curve, one point per event and ten-minute slot. */
export const hotEventPoints = pgTable(
  "hot_event_points",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => hotEvents.id, { onDelete: "cascade" }),
    capturedAt: timestamp("captured_at").notNull(),
    score: real("score").notNull(),
    sources: integer("sources").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.capturedAt] })],
);

export const hotEventFollows = pgTable(
  "hot_event_follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => hotEvents.id, { onDelete: "cascade" }),
    /** Where to push new coverage; empty = follow silently. */
    channelIds: jsonb("channel_ids").$type<string[]>().notNull().default([]),
    /** Coverage that joined after this moment has not been pushed yet. */
    notifiedAt: timestamp("notified_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.eventId] }),
    index("hot_event_follows_event_idx").on(t.eventId),
  ],
);

// ─── Rules (per-user automation over new articles / hot items) ──
export const rules = pgTable(
  "rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    enabled: boolean("enabled").notNull().default(true),
    scope: varchar("scope", { length: 10 }).$type<RuleScope>().notNull().default("article"),
    matchMode: varchar("match_mode", { length: 3 }).$type<RuleMatchMode>().notNull().default("all"),
    conditions: jsonb("conditions").$type<RuleCondition[]>().notNull().default([]),
    actions: jsonb("actions").$type<RuleAction[]>().notNull().default([]),
    /** Hot scope only: heat an event needs before it alerts. See eventScore. */
    minHeat: integer("min_heat").notNull().default(20),
    position: integer("position").notNull().default(0),
    /** Legacy generated rules are retained only for their delivery history. */
    auto: boolean("auto").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("rules_user_idx").on(t.userId),
    uniqueIndex("rules_auto_idx").on(t.userId).where(sql`${t.auto}`),
  ],
);

/** Opt-in rules derived from what the user reads; one row per kind. */
export const autoRules = pgTable(
  "auto_rules",
  {
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    kind: varchar("kind", { length: 10 }).$type<AutoRuleKind>().notNull(),
    enabled: boolean("enabled").notNull().default(false),
    channelIds: jsonb("channel_ids").$type<string[]>().notNull().default([]),
    /** Hot kind only. */
    minHeat: integer("min_heat").notNull().default(20),
    /** Keywords or asset slugs the user removed; never suggested again. */
    excluded: jsonb("excluded").$type<string[]>().notNull().default([]),
    interests: jsonb("interests").$type<AutoRuleInterest[]>().notNull().default([]),
    refreshedAt: timestamp("refreshed_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

/** The worker publishes a bounded snapshot, never overwriting concurrent user feedback. */
export const radar = pgTable("radar", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  settings: jsonb("settings").$type<RadarSettings>(),
  state: jsonb("state").$type<RadarState>(),
  revision: integer("revision").notNull().default(0),
});

/** Hot events and market assets the user opened; articles have user_articles. */
export const browseHistory = pgTable(
  "browse_history",
  {
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    kind: varchar("kind", { length: 12 }).$type<BrowseKind>().notNull(),
    /** Event ID or asset slug. */
    key: varchar("key", { length: 80 }).notNull(),
    /** Kept here because events expire sooner than history. */
    title: text("title").notNull(),
    visits: integer("visits").notNull().default(1),
    lastVisitedAt: timestamp("last_visited_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.key] })],
);

/** The day's reading list. Kept so that an article is never picked twice. */
export const dailyPicks = pgTable(
  "daily_picks",
  {
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    articleId: uuid("article_id")
      .references(() => articles.id, { onDelete: "cascade" })
      .notNull(),
    day: date("day").notNull(),
    position: integer("position").notNull(),
    reasons: jsonb("reasons").$type<PickReason[]>().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.articleId] }),
    index("daily_picks_user_day_idx").on(t.userId, t.day),
    index("daily_picks_article_idx").on(t.articleId),
  ],
);

/** Entries of events already notified per rule. Kept by entry so that merged and split events don't alert again. */
export const ruleHotHits = pgTable(
  "rule_hot_hits",
  {
    ruleId: uuid("rule_id")
      .references(() => rules.id, { onDelete: "cascade" })
      .notNull(),
    itemId: uuid("item_id")
      .references(() => hotItems.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.ruleId, t.itemId] }),
    index("rule_hot_hits_item_idx").on(t.itemId),
  ],
);

// ─── Notification channels ────────────────────────────────────
export const notificationChannels = pgTable(
  "notification_channels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    type: varchar("type", { length: 20 }).$type<NotificationChannelType>().notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    /** Channel-specific JSON, encrypted with lib/crypto/secrets. Null for webpush / apns. */
    config: text("config"),
    enabled: boolean("enabled").notNull().default(true),
    lastError: text("last_error"),
    lastSentAt: timestamp("last_sent_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("notification_channels_user_idx").on(t.userId)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

export const apnsDevices = pgTable(
  "apns_devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    deviceToken: varchar("device_token", { length: 256 }).notNull().unique(),
    environment: varchar("environment", { length: 16 })
      .$type<"production" | "sandbox">()
      .notNull()
      .default("production"),
    bundleId: varchar("bundle_id", { length: 128 }).notNull().default("top.ashark.feedwise"),
    deviceName: varchar("device_name", { length: 120 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("apns_devices_user_idx").on(t.userId)],
);

// ─── Third-party client access (Google Reader / Fever APIs) ────
export const apiCredentials = pgTable("api_credentials", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** scrypt hash of the dedicated API password (never the login password). */
  passwordHash: text("password_hash").notNull(),
  /** Fever api_key = md5("email:apiPassword"), hex. */
  feverKey: varchar("fever_key", { length: 32 }).notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Bearer tokens issued by Google Reader ClientLogin. Stored as sha256 hex. */
export const clientTokens = pgTable(
  "client_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    client: varchar("client", { length: 100 }),
    lastUsedAt: timestamp("last_used_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("client_tokens_user_idx").on(t.userId)],
);

// ─── Re-published RSS outputs ─────────────────────────────────
export const shareFeeds = pgTable(
  "share_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    /** Unguessable URL token (base64url, 32 bytes). */
    token: varchar("token", { length: 64 }).notNull().unique(),
    filter: jsonb("filter").$type<ShareFeedFilter>().notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("share_feeds_user_idx").on(t.userId)],
);

// ─── Market (Crypto / GPU / RAM price tracking) ───────────────
export const marketAssets = pgTable(
  "market_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 80 }).notNull().unique(),
    category: varchar("category", { length: 16 }).$type<MarketCategory>().notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    symbol: varchar("symbol", { length: 32 }),
    specs: jsonb("specs").$type<MarketAssetSpecs>().notNull().default({}),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("market_assets_category_idx").on(t.category, t.position)],
);

export const marketTickers = pgTable(
  "market_tickers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assetId: uuid("asset_id")
      .references(() => marketAssets.id, { onDelete: "cascade" })
      .notNull(),
    region: varchar("region", { length: 16 }).$type<MarketRegion>().notNull(),
    currency: varchar("currency", { length: 8 }).$type<MarketCurrency>().notNull(),
    provider: varchar("provider", { length: 24 }).$type<MarketProvider>().notNull(),
    /** Provider-specific identifier (e.g. BTC, rtx-5080, DDR5 16Gb (2Gx8) 4800/5600). */
    externalId: varchar("external_id", { length: 160 }).notNull(),
    label: varchar("label", { length: 120 }).notNull(),
    sourceUrl: text("source_url"),
    pollIntervalMinutes: integer("poll_interval_minutes").notNull().default(360),
    lastFetchedAt: timestamp("last_fetched_at"),
    nextFetchAt: timestamp("next_fetch_at"),
    lastError: text("last_error"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.assetId, t.region, t.provider, t.externalId),
    index("market_tickers_next_fetch_idx").on(t.nextFetchAt),
    index("market_tickers_asset_idx").on(t.assetId),
  ],
);

export const marketPoints = pgTable(
  "market_points",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tickerId: uuid("ticker_id")
      .references(() => marketTickers.id, { onDelete: "cascade" })
      .notNull(),
    capturedAt: timestamp("captured_at").notNull().defaultNow(),
    price: doublePrecision("price").notNull(),
    currency: varchar("currency", { length: 8 }).$type<MarketCurrency>().notNull(),
    priceUsd: doublePrecision("price_usd").notNull(),
    priceCny: doublePrecision("price_cny").notNull(),
    change24hPct: doublePrecision("change_24h_pct"),
    inStock: boolean("in_stock"),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
  },
  (t) => [index("market_points_ticker_captured_idx").on(t.tickerId, t.capturedAt.desc())],
);

export const fxRates = pgTable("fx_rates", {
  pair: varchar("pair", { length: 16 }).primaryKey(),
  rate: doublePrecision("rate").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const marketFollows = pgTable(
  "market_follows",
  {
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    assetId: uuid("asset_id")
      .references(() => marketAssets.id, { onDelete: "cascade" })
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.assetId] }),
    index("market_follows_asset_idx").on(t.assetId),
  ],
);

export const marketAlerts = pgTable(
  "market_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    assetId: uuid("asset_id")
      .references(() => marketAssets.id, { onDelete: "cascade" })
      .notNull(),
    region: varchar("region", { length: 16 }).$type<MarketRegion>(),
    kind: varchar("kind", { length: 24 }).$type<MarketAlertKind>().notNull(),
    threshold: doublePrecision("threshold").notNull(),
    currency: varchar("currency", { length: 8 }).$type<MarketCurrency>().notNull().default("CNY"),
    channelIds: jsonb("channel_ids").$type<string[]>().notNull().default([]),
    cooldownMinutes: integer("cooldown_minutes").notNull().default(360),
    lastTriggeredAt: timestamp("last_triggered_at"),
    enabled: boolean("enabled").notNull().default(true),
    /** Written from auto_rules; not editable on its own. */
    auto: boolean("auto").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("market_alerts_user_idx").on(t.userId),
    index("market_alerts_asset_idx").on(t.assetId),
    uniqueIndex("market_alerts_auto_idx").on(t.userId, t.assetId, t.kind).where(sql`${t.auto}`),
  ],
);

export const aiChats = pgTable(
  "ai_chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 80 }).notNull(),
    /** ToolPlane's copy of this chat, when it runs there. */
    conversationId: text("conversation_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [index("ai_chats_user_updated_idx").on(t.userId, t.updatedAt.desc())],
);

export const aiChatMessages = pgTable(
  "ai_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: uuid("chat_id")
      .references(() => aiChats.id, { onDelete: "cascade" })
      .notNull(),
    /** A question and its pending reply are inserted together, so time cannot order them. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    role: varchar("role", { length: 12 }).$type<"user" | "assistant">().notNull(),
    status: varchar("status", { length: 12 }).$type<AiMessageStatus>().notNull(),
    content: text("content").notNull(),
    trace: jsonb("trace").$type<ChatTrace>(),
    /** ToolPlane's response, which a pending reply is followed by. */
    turnId: text("turn_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("ai_chat_messages_chat_seq_idx").on(t.chatId, t.seq),
    index("ai_chat_messages_turn_idx").on(t.turnId).where(sql`${t.turnId} is not null`),
  ],
);
