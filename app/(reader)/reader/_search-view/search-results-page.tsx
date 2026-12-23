"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, Rss, Hash, X } from "lucide-react";
import { ArticleRow } from "@/components/article/article-row";
import { ArticleList } from "@/components/article/article-list";
import { SearchFilterBar } from "@/components/search/search-filter-bar";
import { SearchSnippet } from "@/components/search/search-snippet";
import type { Article } from "./types";
import { usePageSearch } from "./use-page-search";
import { Input } from "@/components/motion/input";

interface Props {
  search: string;
  activeArticle: { id: string } | null;
  onSelect: (id: string) => void;
  onStar: (id: string, starred: boolean) => void;
  articleList: Article[];
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

/**
 * Search-results layout for `/reader?search=...`. Mirrors the ⌘K palette
 * (Feeds + Tags + Articles sections) and stacks them vertically inside a
 * single scroll column, so the user can browse the chronological article
 * tail alongside the relevance top-20 from `/api/search`.
 *
 * The right-side reader drawer (`activeArticle` panel) is mounted by the
 * parent (`ReaderContent`); this component only owns the left/search pane.
 */
export function SearchResultsPage({
  search,
  activeArticle,
  onSelect,
  onStar,
  articleList,
  hasMore,
  loadingMore,
  onLoadMore,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, loading, filters, setFilter, toggleFilter, clearFilters } = usePageSearch(search);

  const topArticles = data?.articles ?? [];
  const topArticleIds = new Set(topArticles.map((article) => article.id));
  const chronologicalArticles = articleList.filter((article) => {
    if (topArticleIds.has(article.id)) return false;
    topArticleIds.add(article.id);
    return true;
  });
  const articleCount = topArticleIds.size;
  const feedCount = data?.feeds.length ?? 0;
  const tagCount = data?.tags.length ?? 0;
  const hasAnyHit = articleCount + feedCount + tagCount > 0;

  const navigateToFeed = useCallback(
    (feedId: string) => {
      const p = new URLSearchParams(searchParams.toString());
      p.delete("search");
      p.set("feedId", feedId);
      router.replace(`/reader?${p.toString()}`);
    },
    [router, searchParams],
  );

  const navigateToTag = useCallback(
    (tagId: string) => {
      const p = new URLSearchParams(searchParams.toString());
      p.delete("search");
      p.set("tag", tagId);
      router.replace(`/reader?${p.toString()}`);
    },
    [router, searchParams],
  );

  // Editable query bar — keeps a local state for immediate input feedback,
  // debounce-pushes to URL so the parent re-runs the search. Syncs from prop
  // on back/forward nav or when the user picks a result that changes URL.
  const [query, setQuery] = useState(search);
  const [resultsScrollRoot, setResultsScrollRoot] = useState<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The value we most recently pushed to the URL (debounced or committed). The
  // parent feeds the URL back down as `search`; this lets the sync effect tell
  // an *external* nav (back/forward, result click, clear) from the echo of our
  // own push. Without it, a stale echo arriving mid-typing clobbers characters
  // typed during the round-trip — e.g. fast-typing "minimax" reverts to "mini".
  const lastPushedRef = useRef(search);
  useEffect(() => {
    if (search === lastPushedRef.current) return;
    lastPushedRef.current = search;
    setQuery(search);
  }, [search]);

  // Clicking the sidebar Search nav item while already on this page can't
  // navigate (same URL), so it dispatches this event to refocus the input.
  // Also fires on mount for the first arrival so the user can start typing.
  useEffect(() => {
    function focusInput() {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.select();
    }
    window.addEventListener("feedwise:focus-search", focusInput);
    // Auto-focus on first arrival when there's no query yet — common case
    // from clicking sidebar Search.
    if (!search) focusInput();
    return () => window.removeEventListener("feedwise:focus-search", focusInput);
    // Only depend on mount; subsequent search prop changes (URL updates from
    // typing) shouldn't yank focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === search) return;
    const id = setTimeout(() => {
      const p = new URLSearchParams(searchParams.toString());
      // Always keep the `search` param so the search page stays mounted —
      // emptying the input shouldn't bounce the user back to the dashboard.
      p.set("search", trimmed);
      // Pop the open article when the query changes — the active one likely
      // isn't relevant to the new query.
      p.delete("articleId");
      lastPushedRef.current = trimmed;
      router.replace(`/reader?${p.toString()}`);
    }, 300);
    return () => clearTimeout(id);
  }, [query, search, router, searchParams]);

  function commitQuery(value: string) {
    const trimmed = value.trim();
    const p = new URLSearchParams(searchParams.toString());
    p.set("search", trimmed);
    p.delete("articleId");
    lastPushedRef.current = trimmed;
    router.replace(`/reader?${p.toString()}`);
  }

  return (
    <div className="flex h-full w-full shrink-0 flex-col border-r border-border bg-background lg:w-[28rem]">
      <div className="flex shrink-0 items-center px-3 pt-3">
        <Input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(value) => setQuery(value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitQuery(query);
            } else if (e.key === "Escape" && query) {
              e.preventDefault();
              setQuery("");
              commitQuery("");
            }
          }}
          placeholder="搜索文章、订阅源和标签"
          aria-label="搜索"
          className="min-w-0 flex-1"
          classNames={{ field: "h-10", input: "text-sm" }}
          leftIcon={<Search aria-hidden="true" />}
          rightIcon={
            query ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => {
                  setQuery("");
                  commitQuery("");
                  inputRef.current?.focus();
                }}
              >
                <X />
              </button>
            ) : undefined
          }
        />
      </div>
      <SearchFilterBar
        filters={filters}
        onSetFilter={(key, value) => setFilter(key, value)}
        onToggleFilter={toggleFilter}
        onClearAll={clearFilters}
      />
      <div ref={setResultsScrollRoot} className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        {search.trim().length === 0 ? (
          <CenterHint>
            <Search className="size-8 text-muted-foreground/30" />
            <p className="text-sm font-medium">输入关键词开始搜索</p>
            <p className="text-xs text-muted-foreground/70 max-w-xs text-center">
              会查找文章标题与正文、订阅源和标签。
            </p>
          </CenterHint>
        ) : loading && !data ? (
          <CenterHint>正在搜索…</CenterHint>
        ) : !hasAnyHit ? (
          <CenterHint>
            <Search className="size-5 text-muted-foreground/40" />
            <p className="text-sm">没有找到「{search}」</p>
            {(filters.feedId ||
              filters.folderId ||
              filters.tagId ||
              filters.since ||
              filters.unread ||
              filters.starred) && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs text-primary hover:underline"
              >
                清除筛选
              </button>
            )}
          </CenterHint>
        ) : (
          <div className="flex flex-col">
            {/* Feeds — above Articles, only shown when there are hits. */}
            <RailSection label="订阅源" count={feedCount} empty={!loading && feedCount === 0}>
              {data?.feeds.map((f) => (
                <button
                  key={f.feedId}
                  type="button"
                  onClick={() => navigateToFeed(f.feedId)}
                  className="flex min-h-10 w-full items-center gap-2 rounded-none border-b border-border/50 px-3 py-1.5 text-left text-sm outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  {f.iconUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.iconUrl} alt="" className="size-4 rounded-md shrink-0" />
                  ) : (
                    <Rss className="size-4 text-muted-foreground shrink-0" />
                  )}
                  <span className="flex-1 truncate">{f.title ?? "未命名订阅源"}</span>
                  {f.unreadCount > 0 && (
                    <span className="text-[10px] text-muted-foreground/70 shrink-0">
                      {f.unreadCount}
                    </span>
                  )}
                </button>
              ))}
            </RailSection>

            {/* Tags — above Articles, only shown when there are hits. */}
            <RailSection label="标签" count={tagCount} empty={!loading && tagCount === 0}>
              {data?.tags.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigateToTag(t.id)}
                  className="flex min-h-10 w-full items-center gap-2 rounded-none border-b border-border/50 px-3 py-1.5 text-left text-sm outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span
                    className="size-2 rounded-full shrink-0"
                    style={{ backgroundColor: t.color ?? "var(--muted-foreground)" }}
                  />
                  <Hash className="size-3 text-muted-foreground shrink-0" />
                  <span className="flex-1 truncate">{t.name}</span>
                  <span className="text-[10px] text-muted-foreground/70 shrink-0">
                    {t.articleCount}
                  </span>
                </button>
              ))}
            </RailSection>

            {/* Relevance-ranked hits with marked passages come first, then the
                chronological tail; an article is only listed once. */}
            {articleCount > 0 && (
              <h3 className="px-4 pb-1 pt-3 text-xs font-medium text-muted-foreground">文章</h3>
            )}
            <div className="px-2 sm:px-3">
              {topArticles.map((hit) => (
                <ArticleRow
                  key={hit.id}
                  article={hit}
                  active={activeArticle?.id === hit.id}
                  onSelect={onSelect}
                  titleNode={
                    hit.titleParts.length > 0 ? <SearchSnippet parts={hit.titleParts} /> : undefined
                  }
                  excerptNode={
                    hit.snippetParts.length > 0 ? (
                      <SearchSnippet parts={hit.snippetParts} />
                    ) : undefined
                  }
                />
              ))}
            </div>

            {/* Chronological tail — remove every id already rendered in the
                relevance-ranked top hits, with the top-hit version winning. */}
            {chronologicalArticles.length > 0 && (
              <ArticleList
                articles={chronologicalArticles.map((a) => ({
                  ...a,
                  publishedAt: a.publishedAt ? new Date(a.publishedAt) : null,
                  createdAt: a.createdAt ? new Date(a.createdAt) : null,
                }))}
                activeId={activeArticle?.id}
                onSelect={onSelect}
                onStar={onStar}
                compact
                hasMore={hasMore}
                loadingMore={loadingMore}
                onLoadMore={onLoadMore}
                searchQuery={search}
                scrollRoot={resultsScrollRoot}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function RailSection({
  label,
  count,
  empty,
  children,
}: {
  label: string;
  count: number;
  empty: boolean;
  children: React.ReactNode;
}) {
  if (empty) return null;
  return (
    <section>
      <div className="flex items-baseline gap-2 px-3 pt-3 pb-1">
        <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
        <span className="text-[10px] text-muted-foreground/50">{count}</span>
      </div>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

function CenterHint({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3 p-8">
      {children}
    </div>
  );
}
