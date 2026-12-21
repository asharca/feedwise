"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowLeft,
  CircleAlert,
  Inbox,
  RefreshCw,
  Search as SearchIcon,
  Tag as TagIcon,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "@/lib/toast";
import type { ContentView } from "@/lib/db/schema-types";
import { useReaderShortcuts } from "@/components/article/article-list-controls";
import { ArticleReader } from "@/components/article/article-reader";
import { DatedArticleListPane } from "@/components/article/dated-article-list-pane";
import { ReaderSkeleton } from "@/components/article/reader-skeleton";
import { FALLBACK_VIEWPORT_RECT, observeScrollRect } from "@/components/article/virtual-rows";
import { Button } from "@/components/motion/button";
import { SidebarToggle } from "@/components/layout/sidebar-toggle";
import { useArticleDetail } from "@/lib/hooks/use-article-detail";
import { useAutoSummarize } from "@/lib/hooks/use-auto-summarize";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { flattenArticlePages, parseContentView } from "@/lib/reader/article-cache";
import { shallowReplaceUrl } from "@/lib/reader/shallow-nav";
import type { ArticleListFilter } from "@/lib/reader/types";
import {
  useArticlesInfinite,
  useArticleToggleMutation,
  useTagsQuery,
} from "@/lib/reader/use-articles";
import { cn } from "@/lib/utils";

const spring = { type: "spring" as const, duration: 0.3, bounce: 0 };

function TagsPageInner() {
  const searchParams = useSearchParams();
  const tagId = searchParams.get("tag") ?? undefined;
  const articleId = searchParams.get("articleId") ?? undefined;
  const contentView = parseContentView(searchParams.get("contentView"));
  const autoSummarize = useAutoSummarize();

  const [paneSearch, setPaneSearch] = useState("");
  const debouncedPaneSearch = useDebouncedValue(paneSearch.trim(), 250);
  const effectivePaneSearch = paneSearch.trim() === "" ? "" : debouncedPaneSearch;

  const [tagSearch, setTagSearch] = useState("");
  const [tagSort, setTagSort] = useState<"count" | "name">("count");
  const [tagListScrollEl, setTagListScrollEl] = useState<HTMLDivElement | null>(null);
  const scrolledInitialTagRef = useRef(false);

  useEffect(() => {
    setPaneSearch("");
  }, [tagId, contentView]);

  const tagsQuery = useTagsQuery();
  const tags = useMemo(() => tagsQuery.data ?? [], [tagsQuery.data]);

  const filteredTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    const list = q
      ? tags.filter((t) => t.name.toLowerCase().includes(q))
      : tags.filter((t) => t.articleCount > 0 || t.id === tagId);
    const sorted = [...list];
    if (tagSort === "count") {
      sorted.sort((a, b) => b.articleCount - a.articleCount || a.name.localeCompare(b.name));
    } else {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    }
    return sorted;
  }, [tags, tagSearch, tagSort, tagId]);

  // eslint-disable-next-line react-hooks/incompatible-library
  const tagVirtualizer = useVirtualizer({
    count: filteredTags.length,
    getScrollElement: () => tagListScrollEl,
    observeElementRect: observeScrollRect,
    estimateSize: () => 38,
    getItemKey: (index) => filteredTags[index]?.id ?? index,
    overscan: 10,
    initialRect: FALLBACK_VIEWPORT_RECT,
  });

  useEffect(() => {
    if (scrolledInitialTagRef.current || !tagId || filteredTags.length === 0) return;
    const idx = filteredTags.findIndex((t) => t.id === tagId);
    if (idx >= 0) {
      scrolledInitialTagRef.current = true;
      tagVirtualizer.scrollToIndex(idx, { align: "auto" });
    }
  }, [filteredTags, tagId, tagVirtualizer]);

  const listFilter = useMemo<ArticleListFilter>(
    () => ({
      tagId,
      search: effectivePaneSearch || undefined,
      view: contentView,
    }),
    [tagId, effectivePaneSearch, contentView],
  );

  const articlesQuery = useArticlesInfinite(listFilter, Boolean(tagId));
  const articles = useMemo(
    () => (tagId ? flattenArticlePages(articlesQuery.data) : []),
    [articlesQuery.data, tagId],
  );

  const {
    detail: active,
    loading: articleLoading,
    error: articleError,
    retry: retryArticle,
  } = useArticleDetail(articleId, {
    markReadOnOpen: true,
    onMarkReadFailed: () => {
      toast.error("自动标记已读失败");
    },
  });

  const toggleMutation = useArticleToggleMutation();

  const selectTag = useCallback(
    (id: string) => {
      if (id === tagId) {
        void articlesQuery.refetch();
        return;
      }
      const p = new URLSearchParams(searchParams.toString());
      p.set("tag", id);
      p.delete("articleId");
      shallowReplaceUrl(`/reader/tags?${p.toString()}`);
    },
    [articlesQuery, searchParams, tagId],
  );

  const clearTag = useCallback(() => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("tag");
    p.delete("articleId");
    p.delete("contentView");
    const qs = p.toString();
    shallowReplaceUrl(qs ? `/reader/tags?${qs}` : "/reader/tags");
  }, [searchParams]);

  const handleContentViewChange = useCallback(
    (next: ContentView | undefined) => {
      const p = new URLSearchParams(searchParams.toString());
      if (next) p.set("contentView", next);
      else p.delete("contentView");
      p.delete("articleId");
      shallowReplaceUrl(`/reader/tags?${p.toString()}`);
    },
    [searchParams],
  );

  const selectArticle = useCallback(
    (id: string) => {
      const p = new URLSearchParams(searchParams.toString());
      p.set("articleId", id);
      shallowReplaceUrl(`/reader/tags?${p.toString()}`);
    },
    [searchParams],
  );

  const closeArticle = useCallback(() => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("articleId");
    const qs = p.toString();
    shallowReplaceUrl(qs ? `/reader/tags?${qs}` : "/reader/tags");
  }, [searchParams]);

  const {
    hasNextPage: articlesHasNextPage,
    isFetchingNextPage: articlesIsFetchingNextPage,
    fetchNextPage: articlesFetchNextPage,
  } = articlesQuery;
  const handleLoadMore = useCallback(() => {
    if (articlesHasNextPage && !articlesIsFetchingNextPage) {
      void articlesFetchNextPage();
    }
  }, [articlesFetchNextPage, articlesHasNextPage, articlesIsFetchingNextPage]);

  const handleStar = useCallback(
    (id: string, starred: boolean) => {
      const feedId =
        articles.find((a) => a.id === id)?.feedId ??
        (active?.id === id ? active.feedId : undefined);
      toggleMutation.mutate({ id, patch: { isStarred: starred }, feedId });
    },
    [active, articles, toggleMutation],
  );

  const handleMarkRead = useCallback(
    (id: string, read: boolean) => {
      const feedId =
        articles.find((a) => a.id === id)?.feedId ??
        (active?.id === id ? active.feedId : undefined);
      toggleMutation.mutate({ id, patch: { isRead: read }, feedId });
    },
    [active, articles, toggleMutation],
  );

  useReaderShortcuts({
    article: active?.id === articleId ? active : null,
    onStar: handleStar,
    onMarkRead: handleMarkRead,
    onClose: closeArticle,
  });

  const selectedTag = tags.find((t) => t.id === tagId);
  const articlesError = articlesQuery.error
    ? articlesQuery.error instanceof Error
      ? articlesQuery.error.message
      : "文章加载失败"
    : null;

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      {/* Tag list — left column */}
      <aside
        className={cn(
          "flex w-full shrink-0 flex-col border-r border-border bg-background xl:w-64",
          tagId && "hidden xl:flex",
        )}
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
          <SidebarToggle className="md:hidden" />
          <TagIcon className="size-4" />
          <h2 className="truncate text-sm font-semibold tracking-tight">标签</h2>
          {!tagsQuery.isPending && (
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
              {filteredTags.length}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 border-b border-border/60 p-2">
          <div className="relative min-w-0 flex-1">
            <SearchIcon className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder="搜索标签…"
              aria-label="搜索标签"
              className="h-8 w-full rounded-lg border border-border/70 bg-background pl-7 pr-7 text-xs outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
            {tagSearch && (
              <button
                type="button"
                onClick={() => setTagSearch("")}
                aria-label="清空标签搜索"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setTagSort((prev) => (prev === "count" ? "name" : "count"))}
            title={
              tagSort === "count"
                ? "当前按文章数排序，点击切换为按名称排序"
                : "当前按名称排序，点击切换为按文章数排序"
            }
            className="h-8 shrink-0 rounded-lg border border-border/70 bg-background px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          >
            {tagSort === "count" ? "按数量" : "A-Z"}
          </button>
        </div>

        <div ref={setTagListScrollEl} className="flex-1 overflow-y-auto p-2 scrollbar-thin">
          {tagsQuery.isPending ? (
            <div className="space-y-1.5 p-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-8 animate-pulse rounded-md bg-muted" />
              ))}
            </div>
          ) : filteredTags.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-16 text-center text-muted-foreground">
              <Inbox className="size-8 text-muted-foreground/30" />
              <p className="text-sm font-medium">
                {tagSearch.trim() ? "未找到匹配标签" : "暂无标签"}
              </p>
              <p className="text-xs text-muted-foreground/70">
                {tagSearch.trim()
                  ? "试试更换关键词。"
                  : "在阅读器中为文章添加标签或配置自动标签规则后，标签会显示在这里。"}
              </p>
            </div>
          ) : (
            <ul
              className="relative w-full"
              style={{ height: `${tagVirtualizer.getTotalSize()}px` }}
            >
              {tagVirtualizer.getVirtualItems().map((virtualItem) => {
                const tag = filteredTags[virtualItem.index];
                if (!tag) return null;
                const isSelected = tag.id === tagId;
                return (
                  <li
                    key={tag.id}
                    data-index={virtualItem.index}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${virtualItem.size}px`,
                      transform: `translateY(${virtualItem.start}px)`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => selectTag(tag.id)}
                      className={cn(
                        "flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors",
                        isSelected
                          ? "bg-primary/10 font-medium text-primary"
                          : "text-foreground hover:bg-muted/60",
                      )}
                    >
                      <TagIcon className="size-3.5 shrink-0 opacity-70" />
                      <span className="flex-1 truncate">{tag.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {tag.articleCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Articles for selected tag — middle pane */}
      <div
        className={cn(
          "h-full min-w-0 shrink-0 border-r border-border",
          !tagId ? "hidden flex-1 xl:block" : articleId ? "hidden xl:block xl:w-96" : "flex-1",
        )}
      >
        {!tagId ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <TagIcon className="size-8 text-muted-foreground/30" />
            <p className="text-sm">选择一个标签查看文章</p>
          </div>
        ) : (
          <DatedArticleListPane
            title={selectedTag ? `#${selectedTag.name}` : "标签"}
            headerActions={
              <>
                <button
                  type="button"
                  onClick={clearTag}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground xl:hidden"
                  aria-label="返回标签列表"
                >
                  <ArrowLeft className="size-3.5" />
                  标签
                </button>
                {selectedTag && !articlesError && (
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {selectedTag.articleCount}
                  </span>
                )}
              </>
            }
            search={paneSearch}
            onSearchChange={setPaneSearch}
            searchPlaceholder="在当前标签中筛选…"
            contentView={contentView}
            onContentViewChange={handleContentViewChange}
            articles={articles}
            dateField="publishedAt"
            activeId={articleId}
            onSelect={selectArticle}
            onStar={handleStar}
            onMarkRead={handleMarkRead}
            layout={articleId ? "compact" : "grid"}
            loading={articlesQuery.isPending}
            error={articlesError}
            onRetry={() => void articlesQuery.refetch()}
            hasMore={Boolean(articlesQuery.hasNextPage)}
            loadingMore={articlesQuery.isFetchingNextPage}
            onLoadMore={handleLoadMore}
            emptyTitle={effectivePaneSearch ? "未找到匹配文章" : "暂无文章"}
            emptyHint={effectivePaneSearch ? "试试更换搜索关键词。" : undefined}
          />
        )}
      </div>

      {/* Reader — right pane */}
      <AnimatePresence initial={false}>
        {articleId && (
          <motion.div
            key="tags-reader"
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 40 }}
            transition={spring}
            className="min-w-0 flex-1 overflow-hidden"
          >
            {active?.id === articleId ? (
              <ArticleReader
                article={active}
                onMarkRead={handleMarkRead}
                onStar={handleStar}
                onBack={closeArticle}
                onSelectRelated={selectArticle}
                contextLabel={selectedTag ? `#${selectedTag.name}` : "标签"}
                autoSummarize={autoSummarize ?? false}
              />
            ) : articleError ? (
              <ArticleDetailError
                error={articleError}
                onRetry={retryArticle}
                onBack={closeArticle}
              />
            ) : articleLoading ? (
              <ReaderSkeleton />
            ) : (
              <ReaderSkeleton />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ArticleDetailError({
  error,
  onRetry,
  onBack,
}: {
  error: string;
  onRetry: () => void;
  onBack: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
    >
      <div className="flex size-14 items-center justify-center rounded-xl bg-destructive/10">
        <CircleAlert className="size-6 text-destructive" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium">无法打开这篇文章</p>
        <p className="text-xs text-muted-foreground">{error}</p>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" onClick={onRetry}>
          <RefreshCw className="size-4" />
          重试
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onBack}>
          返回列表
        </Button>
      </div>
    </div>
  );
}

export default function TagsPage() {
  return (
    <Suspense>
      <TagsPageInner />
    </Suspense>
  );
}
