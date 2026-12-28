"use client";

import { manualReadState } from "@/lib/reader/read-progress";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, CircleAlert, RefreshCw } from "lucide-react";
import { toast } from "@/lib/toast";
import type { ContentView } from "@/lib/db/schema-types";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CONTENT_VIEW_LABELS } from "@/components/layout/sidebar/content-view-meta";
import type { Folder, Subscription } from "@/components/layout/sidebar/types";
import { useChatPanel } from "@/components/ai-chat/chat-panel-state";
import { ArticleDrawer } from "@/components/article/article-drawer";
import {
  isWideList,
  ListToolButton,
  useArticleView,
  useReaderShortcuts,
} from "@/components/article/article-list-controls";
import { ArticleReader } from "@/components/article/article-reader";
import { HighlightList } from "@/components/article/highlight-list";
import { DatedArticleListPane } from "@/components/article/dated-article-list-pane";
import { FeedFetchErrorBanner } from "@/components/article/feed-fetch-error-banner";
import { ListReaderShell, ReaderPlaceholder } from "@/components/article/list-reader-shell";
import { ReaderSkeleton } from "@/components/article/reader-skeleton";
import { NewsDashboard } from "@/components/dashboard/news-dashboard";
import { Button } from "@/components/motion/button";
import { useArticleDetail } from "@/lib/hooks/use-article-detail";
import { useAutoSummarize } from "@/lib/hooks/use-auto-summarize";
import { useDailyPicks } from "@/lib/hooks/use-daily-picks";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { flattenArticlePages, parseContentView } from "@/lib/reader/article-cache";
import { shallowPushUrl, shallowReplaceUrl } from "@/lib/reader/shallow-nav";
import type { ArticleListFilter } from "@/lib/reader/types";
import {
  useArticlesInfinite,
  useArticleToggleMutation,
  useMarkAllReadMutation,
  useTagsQuery,
} from "@/lib/reader/use-articles";
import { cn } from "@/lib/utils";
import { SearchResultsPage } from "./_search-view/search-results-page";
import type { Article } from "./_search-view/types";

function ReaderContent() {
  const { open: chatOpen } = useChatPanel();
  const searchParams = useSearchParams();
  const feedId = searchParams.get("feedId") ?? undefined;
  const folderId = searchParams.get("folderId") ?? undefined;
  const tagId = searchParams.get("tag") ?? undefined;
  const rawView = searchParams.get("view");
  const navView = rawView === "unread" || rawView === "starred" ? rawView : "all";
  const contentView =
    parseContentView(searchParams.get("contentView")) ?? parseContentView(rawView);
  const search = searchParams.get("search") ?? undefined;
  const since = searchParams.get("since") ?? undefined;
  const articleId = searchParams.get("articleId") ?? undefined;
  const clips = navView === "starred" && searchParams.has("highlights");

  // True when the open article was launched via an in-app click so "Back" can pop
  // that history entry while still collapsing cleanly on deep links / refreshes.
  const openedInAppRef = useRef(false);
  const autoSummarize = useAutoSummarize();
  const [articleView] = useArticleView();

  // Per-view local search scoped to the current feed/folder/tag/view.
  const [paneSearch, setPaneSearch] = useState("");
  const [markAllConfirmOpen, setMarkAllConfirmOpen] = useState(false);
  const debouncedPaneSearch = useDebouncedValue(paneSearch.trim(), 250);
  const effectivePaneSearch = paneSearch.trim() === "" ? "" : debouncedPaneSearch;

  useEffect(() => {
    setPaneSearch("");
  }, [feedId, folderId, tagId, navView, contentView]);

  const hasSearchParam = searchParams.has("search");
  const showDashboard =
    navView === "all" && !contentView && !feedId && !folderId && !tagId && !hasSearchParam;
  const inSearchMode = hasSearchParam;

  const listFilter = useMemo<ArticleListFilter>(() => {
    const effectiveSearch = search || effectivePaneSearch;
    return {
      feedId,
      folderId,
      tagId,
      unread: navView === "unread" ? true : undefined,
      starred: navView === "starred" ? true : undefined,
      since,
      search: effectiveSearch || undefined,
      view: contentView,
    };
  }, [feedId, folderId, tagId, navView, since, search, effectivePaneSearch, contentView]);

  const listEnabled = !clips && !showDashboard && (!inSearchMode || Boolean(search?.trim()));
  const articlesQuery = useArticlesInfinite(listFilter, listEnabled);
  const picksQuery = useDailyPicks(showDashboard);
  const articleList = useMemo<Article[]>(() => {
    if (showDashboard) return picksQuery.data?.items ?? [];
    return listEnabled ? flattenArticlePages(articlesQuery.data) : [];
  }, [articlesQuery.data, listEnabled, picksQuery.data, showDashboard]);

  const tagsQuery = useTagsQuery(Boolean(tagId));
  const tagNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const tag of tagsQuery.data ?? []) map[tag.id] = tag.name;
    return map;
  }, [tagsQuery.data]);

  const feedsQuery = useQuery({
    queryKey: queryKeys.feeds.list(),
    queryFn: ({ signal }) => apiFetch<Subscription[]>("/api/feeds", { signal }),
    enabled: Boolean(feedId),
  });
  const foldersQuery = useQuery({
    queryKey: queryKeys.folders.all,
    queryFn: ({ signal }) => apiFetch<Folder[]>("/api/folders", { signal }),
    enabled: Boolean(folderId),
  });

  const matchedFeed = useMemo(
    () => (feedId ? feedsQuery.data?.find((sub) => sub.feedId === feedId) : undefined),
    [feedId, feedsQuery.data],
  );
  const matchedFolder = useMemo(
    () => (folderId ? foldersQuery.data?.find((folder) => folder.id === folderId) : undefined),
    [folderId, foldersQuery.data],
  );

  const {
    detail: activeArticle,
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
  const markAllReadMutation = useMarkAllReadMutation();

  const openArticle = useCallback(
    (id: string, opts?: { feedId?: string; highlight?: string }) => {
      const p = new URLSearchParams(searchParams.toString());
      if (opts?.highlight) p.set("highlight", opts.highlight);
      else p.delete("highlight");
      if (opts?.feedId) {
        p.set("feedId", opts.feedId);
        p.set("view", "all");
        p.delete("folderId");
        p.delete("tag");
      }
      const switching = searchParams.has("articleId");
      p.set("articleId", id);
      if (switching) {
        shallowReplaceUrl(`/reader?${p.toString()}`);
      } else {
        openedInAppRef.current = true;
        shallowPushUrl(`/reader?${p.toString()}`);
      }
    },
    [searchParams],
  );

  const closeArticle = useCallback(() => {
    if (openedInAppRef.current) {
      openedInAppRef.current = false;
      window.history.back();
      return;
    }
    const p = new URLSearchParams(searchParams.toString());
    p.delete("articleId");
    p.delete("highlight");
    const qs = p.toString();
    shallowReplaceUrl(qs ? `/reader?${qs}` : "/reader");
  }, [searchParams]);

  const handleContentViewChange = useCallback(
    (next: ContentView | undefined) => {
      const p = new URLSearchParams(searchParams.toString());
      if (next) {
        p.set("contentView", next);
      } else {
        p.delete("contentView");
      }
      if (parseContentView(p.get("view"))) {
        p.delete("view");
      }
      p.delete("articleId");
      const qs = p.toString();
      shallowReplaceUrl(qs ? `/reader?${qs}` : "/reader");
    },
    [searchParams],
  );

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
      const feedForArticle =
        articleList.find((a) => a.id === id)?.feedId ??
        (activeArticle?.id === id ? activeArticle.feedId : undefined);
      toggleMutation.mutate({ id, patch: { isStarred: starred }, feedId: feedForArticle });
    },
    [activeArticle, articleList, toggleMutation],
  );

  const handleMarkRead = useCallback(
    (id: string, finished: boolean) => {
      const item =
        activeArticle?.id === id ? activeArticle : articleList.find((article) => article.id === id);
      toggleMutation.mutate({
        id,
        patch: manualReadState(finished, item?.readProgress),
        feedId: item?.feedId,
      });
    },
    [activeArticle, articleList, toggleMutation],
  );

  const handleMarkAllRead = useCallback(() => {
    if (tagId || navView === "starred" || markAllReadMutation.isPending) return;
    markAllReadMutation.mutate(listFilter);
  }, [listFilter, markAllReadMutation, navView, tagId]);

  const hasActive = Boolean(articleId);
  const detailReady = activeArticle?.id === articleId;
  const activeIndex = articleId ? articleList.findIndex((a) => a.id === articleId) : -1;
  const prevArticleId = activeIndex > 0 ? articleList[activeIndex - 1]?.id : undefined;
  const nextArticleId =
    activeIndex >= 0 && activeIndex < articleList.length - 1
      ? articleList[activeIndex + 1]?.id
      : undefined;
  const showPrevNext = activeIndex >= 0 && articleList.length > 1;

  const handlePrevArticle = useCallback(() => {
    if (prevArticleId) openArticle(prevArticleId);
  }, [openArticle, prevArticleId]);

  const handleNextArticle = useCallback(() => {
    if (nextArticleId) openArticle(nextArticleId);
  }, [nextArticleId, openArticle]);

  useReaderShortcuts({
    article: detailReady && activeArticle ? activeArticle : null,
    onStar: handleStar,
    onMarkRead: handleMarkRead,
    onClose: closeArticle,
    onPrev: prevArticleId ? handlePrevArticle : undefined,
    onNext: nextArticleId ? handleNextArticle : undefined,
  });

  function renderActiveReader(contextLabel: string) {
    if (!articleId) return null;
    if (detailReady && activeArticle) {
      return (
        <ArticleReader
          article={activeArticle}
          highlightId={searchParams.get("highlight") ?? undefined}
          onMarkRead={handleMarkRead}
          onStar={handleStar}
          onBack={closeArticle}
          onPrev={prevArticleId ? handlePrevArticle : undefined}
          onNext={nextArticleId ? handleNextArticle : undefined}
          showPrevNext={showPrevNext}
          onSelectRelated={openArticle}
          contextLabel={contextLabel}
          autoSummarize={autoSummarize ?? false}
        />
      );
    }
    if (articleError) {
      return (
        <ArticleDetailError error={articleError} onRetry={retryArticle} onBack={closeArticle} />
      );
    }
    if (articleLoading) return <ReaderSkeleton />;
    return <ReaderSkeleton />;
  }

  if (inSearchMode) {
    return (
      <div className="flex h-full">
        <div className={cn("shrink-0", hasActive ? "hidden lg:block" : "w-full lg:w-auto")}>
          <SearchResultsPage
            search={search!}
            activeArticle={detailReady ? activeArticle : null}
            onSelect={openArticle}
            onStar={handleStar}
            articleList={articleList}
            hasMore={Boolean(articlesQuery.hasNextPage)}
            loadingMore={articlesQuery.isFetchingNextPage}
            onLoadMore={handleLoadMore}
          />
        </div>
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col overflow-hidden",
            !hasActive && "hidden lg:flex",
          )}
        >
          {hasActive ? renderActiveReader(`"${search}"`) : <ReaderPlaceholder />}
        </div>
      </div>
    );
  }

  if (showDashboard) {
    return (
      <>
        <div className="flex h-full flex-col">
          <div className="min-h-0 flex-1">
            <NewsDashboard onSelectArticle={openArticle} onStar={handleStar} />
          </div>
        </div>
        <ArticleDrawer open={hasActive} onClose={closeArticle} besideChat={chatOpen}>
          {renderActiveReader("今日资讯")}
        </ArticleDrawer>
      </>
    );
  }

  const viewTitle = tagId
    ? `#${tagNameById[tagId] ?? "标签"}`
    : feedId
      ? matchedFeed?.title || matchedFeed?.feedTitle || articleList[0]?.feedTitle || "订阅源"
      : folderId
        ? matchedFolder?.name || "分类"
        : navView === "unread"
          ? "未读"
          : navView === "starred"
            ? "收藏"
            : "全部文章";

  const markAllScope =
    `「${contentView ? `${viewTitle} · ${CONTENT_VIEW_LABELS[contentView]}` : viewTitle}」` +
    (effectivePaneSearch ? `中匹配“${effectivePaneSearch}”` : "下");

  const listError = articlesQuery.error
    ? articlesQuery.error instanceof Error
      ? articlesQuery.error.message
      : "请检查网络连接后重试。"
    : null;

  const headerActions = (
    <>
      {navView === "starred" && (
        <button
          type="button"
          className="rounded-md bg-muted px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
          onClick={() => shallowPushUrl("/reader?view=starred&highlights=1")}
        >
          收藏片段
        </button>
      )}
      {articlesQuery.isFetching && !articlesQuery.isPending && (
        <div className="size-3 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
      )}
      {!tagId && navView !== "starred" && articleList.some((a) => !a.isRead) && (
        <ListToolButton
          label="全部标为已读"
          onClick={() => setMarkAllConfirmOpen(true)}
          disabled={markAllReadMutation.isPending}
        >
          {markAllReadMutation.isPending ? (
            <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <CheckCheck className="size-4" />
          )}
        </ListToolButton>
      )}
    </>
  );

  return (
    <>
      <ListReaderShell
        hasActive={hasActive}
        wide={isWideList(articleView, contentView)}
        list={
          clips ? (
            <HighlightList
              selected={searchParams.get("highlight")}
              onOpen={(item) => openArticle(item.articleId, { highlight: item.id })}
            />
          ) : (
            <DatedArticleListPane
              title={viewTitle}
              headerActions={headerActions}
              notice={feedId ? <FeedFetchErrorBanner feedId={feedId} /> : undefined}
              search={paneSearch}
              onSearchChange={setPaneSearch}
              searchPlaceholder="在当前视图中筛选…"
              contentView={contentView}
              onContentViewChange={handleContentViewChange}
              articles={articleList}
              dateField="publishedAt"
              activeId={articleId}
              onSelect={openArticle}
              onStar={handleStar}
              onMarkRead={handleMarkRead}
              layout={hasActive ? "compact" : "grid"}
              loading={articlesQuery.isPending}
              error={listError}
              onRetry={() => void articlesQuery.refetch()}
              hasMore={Boolean(articlesQuery.hasNextPage)}
              loadingMore={articlesQuery.isFetchingNextPage}
              onLoadMore={handleLoadMore}
              emptyTitle={effectivePaneSearch ? "未找到匹配文章" : "暂无文章"}
              emptyHint={
                effectivePaneSearch ? "试试更换筛选关键词。" : "当前视图下的新文章会显示在这里。"
              }
            />
          )
        }
        reader={renderActiveReader(viewTitle)}
      />
      <ConfirmDialog
        open={markAllConfirmOpen}
        onOpenChange={setMarkAllConfirmOpen}
        title="全部标为已读"
        description={`确定将${markAllScope}的未读文章全部标为已读吗？`}
        confirmLabel="全部标为已读"
        loading={markAllReadMutation.isPending}
        onConfirm={() => {
          handleMarkAllRead();
          setMarkAllConfirmOpen(false);
        }}
      />
    </>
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

export default function ReaderPage() {
  return (
    <Suspense>
      <ReaderContent />
    </Suspense>
  );
}
