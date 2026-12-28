"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { BookOpen, CircleAlert, RefreshCw } from "lucide-react";
import { toast } from "@/lib/toast";
import type { ArticleMedia, ContentView, FullContentStatus } from "@/lib/db/schema-types";
import { queryKeys } from "@/lib/query/keys";
import {
  addArticleTag,
  patchArticle,
  removeArticleTag,
  suggestArticleTags,
  summarizeArticle,
} from "@/lib/reader/article-api";
import {
  calculateScrollProgress,
  READ_PROGRESS_COMPLETE_THRESHOLD,
  getInProgressPercent,
  isFinished,
  getResumeProgress,
  normalizeReadProgress,
} from "@/lib/reader/read-progress";
import { syncReadProgressInCache, useFetchFullContentMutation } from "@/lib/reader/use-articles";
import type { ReaderArticleDetail, TagSuggestion } from "@/lib/reader/types";
import { readerTypographyStyle, useReaderTypography } from "@/lib/reader/typography";
import { ArticleBody, prepareArticleBodyHtml } from "./article-body";
import { ArticleHighlights } from "./article-highlights";
import { ArticleMediaBlock } from "./article-media-block";
import { ArticleReaderHeader, type ContentDisplayMode } from "./article-reader-header";
import { ArticleRelatedPanel } from "./article-related-panel";
import { ArticleSummaryPanel } from "./article-summary-panel";
import type { TocHeadingItem } from "./article-toc";

export interface ArticleReaderItem {
  id: string;
  feedTitle: string | null;
  title: string | null;
  author: string | null;
  url: string | null;
  contentHtml: string | null;
  contentText?: string | null;
  media?: ArticleMedia[] | null;
  view?: ContentView;
  fullContentHtml?: string | null;
  fullContentStatus?: FullContentStatus | null;
  fetchFullText?: boolean;
  aiSummary?: string | null;
  importance?: "high" | "med" | "low" | null;
  tags?: Array<{ id: string; name: string; color?: string | null }>;
  publishedAt: Date | string | null;
  createdAt?: Date | string | null;
  isRead: boolean;
  isStarred: boolean;
  readProgress?: number;
}

interface ArticleReaderProps {
  highlightId?: string;
  article: ArticleReaderItem | null;
  onMarkRead: (id: string, read: boolean) => void;
  onStar: (id: string, starred: boolean) => void;
  onBack?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  showPrevNext?: boolean;
  onSelectRelated?: (articleId: string) => void;
  contextLabel?: string;
  /**
   * When true, automatically POST to /summarize on article open if there is
   * no cached aiSummary yet. Driven by user setting + LLM-enabled gate.
   */
  autoSummarize?: boolean;
}

function estimateReadingTime(text: string | null | undefined): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 1000));
}

export function ArticleReader({
  article,
  highlightId,
  onMarkRead,
  onStar,
  onBack,
  onPrev,
  onNext,
  showPrevNext = false,
  onSelectRelated,
  contextLabel,
  autoSummarize = false,
}: ArticleReaderProps) {
  const queryClient = useQueryClient();
  const [typography] = useReaderTypography();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [tocItems, setTocItems] = useState<TocHeadingItem[]>([]);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [resumeNotice, setResumeNotice] = useState<{ articleId: string; percent: number } | null>(
    null,
  );
  const progressSaveRef = useRef<number | undefined>(undefined);
  const resumeTimerRef = useRef<number | undefined>(undefined);
  const programmaticScrollRef = useRef<{ targetTop: number; expiresAt: number } | null>(null);
  const pendingRestoreRef = useRef<{ articleId: string; progress: number } | null>(null);
  const dirtyProgressRef = useRef<{ articleId: string; progress: number } | null>(null);
  const lastSavedProgressRef = useRef<{ articleId: string; progress: number } | null>(null);
  const autoTriggeredRef = useRef<Set<string>>(new Set());

  // Article-scoped local overrides so mutations reflect immediately even when
  // rendered standalone without a parent reading back from the query cache.
  const [summaryState, setSummaryState] = useState<{
    articleId: string;
    summary: string | null;
    importance: "high" | "med" | "low" | null;
  } | null>(null);
  const [tagSuggestionState, setTagSuggestionState] = useState<{
    articleId: string;
    suggestions: TagSuggestion[];
    accepted: Set<string>;
  } | null>(null);
  const [tagsOverride, setTagsOverride] = useState<{
    articleId: string;
    tags: Array<{ id: string; name: string }>;
  } | null>(null);
  const [fullContentOverride, setFullContentOverride] = useState<{
    articleId: string;
    html: string | null;
    status: FullContentStatus | null;
  } | null>(null);
  const [modePreference, setModePreference] = useState<{
    articleId: string;
    mode: ContentDisplayMode;
  } | null>(null);

  const articleId = article?.id;
  const currentIdRef = useRef<string | undefined>(articleId);
  currentIdRef.current = articleId;
  const latestArticleRef = useRef<ArticleReaderItem | null>(article);
  latestArticleRef.current = article;

  const effectiveFullHtml =
    fullContentOverride && fullContentOverride.articleId === articleId
      ? fullContentOverride.html
      : (article?.fullContentHtml ?? null);

  const effectiveFullStatus =
    fullContentOverride && fullContentOverride.articleId === articleId
      ? fullContentOverride.status
      : (article?.fullContentStatus ?? null);

  const hasFullContent = Boolean(effectiveFullHtml);
  const contentMode: ContentDisplayMode =
    modePreference && modePreference.articleId === articleId
      ? modePreference.mode
      : hasFullContent
        ? "full"
        : "original";

  const effectiveAiSummary =
    summaryState && summaryState.articleId === articleId
      ? summaryState.summary
      : (article?.aiSummary ?? null);

  const effectiveImportance =
    summaryState && summaryState.articleId === articleId
      ? summaryState.importance
      : (article?.importance ?? null);

  const effectiveTags = useMemo(() => {
    if (tagsOverride && tagsOverride.articleId === articleId) return tagsOverride.tags;
    return article?.tags?.map((t) => ({ id: t.id, name: t.name })) ?? [];
  }, [article?.tags, articleId, tagsOverride]);

  const activeSuggestions =
    tagSuggestionState && tagSuggestionState.articleId === articleId
      ? tagSuggestionState.suggestions
      : null;

  const acceptedTagNames = useMemo(
    () =>
      tagSuggestionState && tagSuggestionState.articleId === articleId
        ? tagSuggestionState.accepted
        : new Set<string>(),
    [articleId, tagSuggestionState],
  );

  // Sanitize + proxy body HTML once per active HTML source (NOT on scroll
  // re-renders) so memoized ArticleBody never recreates <img> nodes on iOS.
  const activeRawHtml =
    contentMode === "full" && effectiveFullHtml ? effectiveFullHtml : (article?.contentHtml ?? "");

  const bodyHtml = useMemo(() => prepareArticleBodyHtml(activeRawHtml), [activeRawHtml]);
  const bodyHasImages = useMemo(() => /<img\b/i.test(activeRawHtml), [activeRawHtml]);

  useEffect(() => {
    const container = contentRef.current?.querySelector(".article-content");
    if (!container || !articleId || !bodyHtml) {
      setTocItems([]);
      return;
    }
    const headings = Array.from(container.querySelectorAll<HTMLHeadingElement>("h1, h2, h3"));
    const extracted: TocHeadingItem[] = [];
    headings.forEach((heading, idx) => {
      const text = heading.textContent?.trim();
      if (!text) return;
      if (!heading.id) {
        heading.id = `fw-toc-${idx}`;
      }
      const level = Number(heading.tagName.slice(1)) || 2;
      extracted.push({ id: heading.id, text, level });
    });
    setTocItems(extracted);
  }, [articleId, bodyHtml]);

  const handleSelectTocItem = useCallback((headingId: string) => {
    const scroller = scrollRef.current;
    const target = contentRef.current?.querySelector<HTMLElement>(`#${CSS.escape(headingId)}`);
    if (!scroller || !target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const summarizeMutation = useMutation({
    mutationFn: ({ targetId }: { targetId: string; manual: boolean }) => summarizeArticle(targetId),
    onSuccess: (data, { targetId, manual }) => {
      if (data.skipped === "too-short") {
        if (manual && currentIdRef.current === targetId) {
          toast.info(`文章字数较少，无需摘要（${data.sourceChars} < ${data.minChars} 字）`);
        }
        return;
      }
      queryClient.setQueryData<ReaderArticleDetail>(queryKeys.article.detail(targetId), (prev) =>
        prev
          ? {
              ...prev,
              aiSummary: data.summary ?? prev.aiSummary,
              importance: data.importance ?? prev.importance,
            }
          : prev,
      );
      if (currentIdRef.current !== targetId) return;
      setSummaryState({
        articleId: targetId,
        summary: data.summary ?? null,
        importance: data.importance ?? effectiveImportance,
      });
    },
    onError: (err, { targetId }) => {
      if (currentIdRef.current === targetId) {
        toast.error(err instanceof Error ? err.message : "生成摘要失败");
      }
    },
  });

  const suggestTagsMutation = useMutation({
    mutationFn: (targetId: string) => suggestArticleTags(targetId),
    onSuccess: (data, targetId) => {
      if (currentIdRef.current !== targetId) return;
      setTagSuggestionState({
        articleId: targetId,
        suggestions: data.suggestions ?? [],
        accepted: new Set(),
      });
    },
    onError: (err, targetId) => {
      if (currentIdRef.current === targetId) {
        toast.error(err instanceof Error ? err.message : "推荐标签失败");
      }
    },
  });

  const acceptTagMutation = useMutation({
    mutationFn: ({ targetId, name }: { targetId: string; name: string }) =>
      addArticleTag(targetId, name),
    onSuccess: (data, { targetId, name }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags.all });
      queryClient.setQueryData<ReaderArticleDetail>(queryKeys.article.detail(targetId), (prev) => {
        if (!prev) return prev;
        const current = prev.tags ?? [];
        if (current.some((t) => t.id === data.tagId)) return prev;
        return { ...prev, tags: [...current, { id: data.tagId, name: data.name }] };
      });
      if (currentIdRef.current !== targetId) return;
      setTagSuggestionState((prev) => {
        if (!prev || prev.articleId !== targetId) return prev;
        const next = new Set(prev.accepted);
        next.add(name);
        return { ...prev, accepted: next };
      });
      setTagsOverride((prev) => {
        const base =
          prev && prev.articleId === targetId
            ? prev.tags
            : (article?.tags?.map((t) => ({ id: t.id, name: t.name })) ?? []);
        if (base.some((t) => t.id === data.tagId)) return { articleId: targetId, tags: base };
        return {
          articleId: targetId,
          tags: [...base, { id: data.tagId, name: data.name }],
        };
      });
      toast.success(`已添加标签：${name}`);
    },
    onError: (err, { targetId }) => {
      if (currentIdRef.current === targetId) {
        toast.error(err instanceof Error ? err.message : "添加标签失败");
      }
    },
  });

  const removeTagMutation = useMutation({
    mutationFn: ({ targetId, tagId }: { targetId: string; tagId: string }) =>
      removeArticleTag(targetId, tagId),
    onMutate: ({ targetId, tagId }) => {
      const prevTags = effectiveTags;
      setTagsOverride({
        articleId: targetId,
        tags: prevTags.filter((t) => t.id !== tagId),
      });
      return { prevTags };
    },
    onSuccess: (_data, { targetId, tagId }) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags.all });
      queryClient.setQueryData<ReaderArticleDetail>(queryKeys.article.detail(targetId), (prev) =>
        prev ? { ...prev, tags: (prev.tags ?? []).filter((t) => t.id !== tagId) } : prev,
      );
    },
    onError: (err, { targetId }, context) => {
      if (currentIdRef.current === targetId && context) {
        setTagsOverride({ articleId: targetId, tags: context.prevTags });
        toast.error(err instanceof Error ? err.message : "移除标签失败");
      }
    },
  });

  const fetchFullMutation = useFetchFullContentMutation();

  const applyScrollTop = useCallback((el: HTMLDivElement, targetTop: number) => {
    programmaticScrollRef.current = { targetTop, expiresAt: Date.now() + 150 };
    el.scrollTop = targetTop;
  }, []);

  const commitProgress = useCallback(
    (targetId: string, readProgress: number, opts?: { keepalive?: boolean; force?: boolean }) => {
      const normalized = normalizeReadProgress(readProgress);
      const last = lastSavedProgressRef.current;
      if (last?.articleId === targetId && last.progress >= READ_PROGRESS_COMPLETE_THRESHOLD) return;
      if (
        !opts?.force &&
        last &&
        last.articleId === targetId &&
        Math.abs(last.progress - normalized) < 0.005
      ) {
        return;
      }
      lastSavedProgressRef.current = { articleId: targetId, progress: normalized };
      syncReadProgressInCache(queryClient, targetId, normalized);
      void patchArticle(
        targetId,
        { readProgress: normalized },
        opts?.keepalive ? { keepalive: true } : undefined,
      ).catch(() => {
        // Ignore transient progress save errors.
      });
    },
    [queryClient],
  );

  const flushDirtyProgress = useCallback(
    (keepalive = false) => {
      if (progressSaveRef.current !== undefined) {
        window.clearTimeout(progressSaveRef.current);
        progressSaveRef.current = undefined;
      }
      const dirty = dirtyProgressRef.current;
      if (!dirty) return;
      dirtyProgressRef.current = null;
      commitProgress(dirty.articleId, dirty.progress, { keepalive });
    },
    [commitProgress],
  );

  const { mutate: runSummarize } = summarizeMutation;
  useEffect(() => {
    if (!autoSummarize || !article || article.aiSummary) return;
    if (autoTriggeredRef.current.has(article.id)) return;
    autoTriggeredRef.current.add(article.id);
    runSummarize({ targetId: article.id, manual: false });
  }, [article, autoSummarize, runSummarize]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !articleId) return;

    const programmatic = programmaticScrollRef.current;
    if (
      programmatic &&
      Date.now() <= programmatic.expiresAt &&
      Math.abs(el.scrollTop - programmatic.targetTop) <= 2
    ) {
      programmaticScrollRef.current = null;
      return;
    }

    programmaticScrollRef.current = null;
    pendingRestoreRef.current = null;

    const progress = calculateScrollProgress(el.scrollTop, el.scrollHeight, el.clientHeight);
    setScrollProgress(progress);

    const last = lastSavedProgressRef.current;
    if (last?.articleId === articleId && last.progress >= READ_PROGRESS_COMPLETE_THRESHOLD) return;
    const finished = progress >= READ_PROGRESS_COMPLETE_THRESHOLD;
    dirtyProgressRef.current = { articleId, progress: finished ? 1 : progress };
    if (finished) {
      setResumeNotice(null);
      flushDirtyProgress();
      return;
    }
    if (progressSaveRef.current !== undefined) {
      window.clearTimeout(progressSaveRef.current);
    }
    progressSaveRef.current = window.setTimeout(() => {
      flushDirtyProgress(false);
    }, 800);
  }, [articleId, flushDirtyProgress]);

  useEffect(() => {
    if (resumeTimerRef.current !== undefined) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = undefined;
    }
    pendingRestoreRef.current = null;

    if (!articleId) {
      setScrollProgress(0);
      setResumeNotice(null);
      lastSavedProgressRef.current = null;
      return;
    }

    const saved = latestArticleRef.current?.readProgress;
    lastSavedProgressRef.current = {
      articleId,
      progress: normalizeReadProgress(saved),
    };
    const resume = highlightId ? 0 : getResumeProgress(saved);
    const scrollEl = scrollRef.current;

    if (resume <= 0) {
      setScrollProgress(0);
      setResumeNotice(null);
      if (scrollEl) applyScrollTop(scrollEl, 0);
      return () => {
        flushDirtyProgress(false);
      };
    }

    setScrollProgress(resume);
    pendingRestoreRef.current = { articleId, progress: resume };
    let noticeShown = false;

    const restoreNow = () => {
      const pending = pendingRestoreRef.current;
      const el = scrollRef.current;
      if (!pending || pending.articleId !== articleId || !el) return;
      const max = el.scrollHeight - el.clientHeight;
      if (max <= 0) return;
      applyScrollTop(el, Math.round(pending.progress * max));
      if (!noticeShown) {
        noticeShown = true;
        const percent = getInProgressPercent(pending.progress);
        if (percent !== null) {
          setResumeNotice({ articleId, percent });
          resumeTimerRef.current = window.setTimeout(() => {
            setResumeNotice((prev) => (prev?.articleId === articleId ? null : prev));
            resumeTimerRef.current = undefined;
          }, 4500);
        }
      }
    };

    restoreNow();
    const rafId = window.requestAnimationFrame(() => {
      if (pendingRestoreRef.current?.articleId === articleId) {
        restoreNow();
      }
    });

    const cancelPendingRestore = () => {
      pendingRestoreRef.current = null;
    };

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && contentRef.current) {
      observer = new ResizeObserver(() => {
        if (pendingRestoreRef.current?.articleId === articleId) {
          restoreNow();
        }
      });
      observer.observe(contentRef.current);
    }

    if (scrollEl) {
      scrollEl.addEventListener("wheel", cancelPendingRestore, { passive: true });
      scrollEl.addEventListener("touchstart", cancelPendingRestore, { passive: true });
      scrollEl.addEventListener("pointerdown", cancelPendingRestore, { passive: true });
      scrollEl.addEventListener("keydown", cancelPendingRestore);
    }

    const settleTimer = window.setTimeout(() => {
      if (pendingRestoreRef.current?.articleId === articleId) {
        pendingRestoreRef.current = null;
      }
      observer?.disconnect();
    }, 2000);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      if (resumeTimerRef.current !== undefined) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = undefined;
      }
      observer?.disconnect();
      if (scrollEl) {
        scrollEl.removeEventListener("wheel", cancelPendingRestore);
        scrollEl.removeEventListener("touchstart", cancelPendingRestore);
        scrollEl.removeEventListener("pointerdown", cancelPendingRestore);
        scrollEl.removeEventListener("keydown", cancelPendingRestore);
      }
      flushDirtyProgress(false);
    };
  }, [articleId, applyScrollTop, flushDirtyProgress, highlightId]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushDirtyProgress(true);
      }
    };
    const handlePageHide = () => {
      flushDirtyProgress(true);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [flushDirtyProgress]);

  // A list action or a shortcut can change completion while this reader stays mounted.
  useEffect(() => {
    const last = lastSavedProgressRef.current;
    if (
      !articleId ||
      last?.articleId !== articleId ||
      isFinished(last.progress) === isFinished(article?.readProgress)
    )
      return;
    last.progress = normalizeReadProgress(article?.readProgress);
    dirtyProgressRef.current = null;
    pendingRestoreRef.current = null;
    setResumeNotice(null);
  }, [articleId, article?.readProgress]);

  const handleRestartFromTop = useCallback(() => {
    if (!articleId) return;
    pendingRestoreRef.current = null;
    dirtyProgressRef.current = null;
    if (progressSaveRef.current !== undefined) {
      window.clearTimeout(progressSaveRef.current);
      progressSaveRef.current = undefined;
    }
    if (resumeTimerRef.current !== undefined) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = undefined;
    }
    setResumeNotice(null);
    if (scrollRef.current) {
      applyScrollTop(scrollRef.current, 0);
    }
    setScrollProgress(0);
    commitProgress(articleId, 0, { force: true });
  }, [applyScrollTop, articleId, commitProgress]);

  function handleFetchFullContent() {
    if (!article) return;
    const targetId = article.id;
    fetchFullMutation.mutate(targetId, {
      onSuccess: (result) => {
        if (currentIdRef.current !== targetId) return;
        setFullContentOverride({
          articleId: targetId,
          html: result.html ?? effectiveFullHtml,
          status: result.status,
        });
        if (result.status === "ok" && result.html) {
          setModePreference({ articleId: targetId, mode: "full" });
        }
      },
    });
  }

  async function handleCopyUrl() {
    if (!article?.url) return;
    await navigator.clipboard.writeText(article.url);
    toast.success("已复制链接");
  }

  function handleOpenOriginal() {
    if (!article?.url) return;
    window.open(article.url, "_blank", "noopener,noreferrer");
  }

  if (!article) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-muted-foreground">
        <div className="flex size-14 items-center justify-center rounded-xl bg-muted">
          <BookOpen className="size-7 text-muted-foreground/30" />
        </div>
        <p className="text-sm">选择一篇文章开始阅读</p>
      </div>
    );
  }

  const summarizingForCurrent =
    summarizeMutation.isPending && summarizeMutation.variables?.targetId === article.id;
  const suggestingTagsForCurrent =
    suggestTagsMutation.isPending && suggestTagsMutation.variables === article.id;
  const fetchingFullForCurrent =
    fetchFullMutation.isPending && fetchFullMutation.variables === article.id;

  const readingTime = estimateReadingTime(article.contentText ?? activeRawHtml);
  const displayDate = article.publishedAt ?? article.createdAt;

  return (
    <div className="relative flex h-full flex-col overflow-hidden animate-in fade-in duration-200 ease-[var(--ease-out)] motion-reduce:animate-none">
      <ArticleReaderHeader
        articleId={article.id}
        url={article.url}
        isRead={article.isRead}
        finished={isFinished(article.readProgress)}
        isStarred={article.isStarred}
        scrollProgress={scrollProgress}
        contextLabel={contextLabel}
        hasFullContent={hasFullContent}
        contentMode={contentMode}
        onContentModeChange={(mode) => setModePreference({ articleId: article.id, mode })}
        fetchingFullContent={fetchingFullForCurrent}
        onFetchFullContent={handleFetchFullContent}
        hasAiSummary={Boolean(effectiveAiSummary)}
        summarizing={summarizingForCurrent}
        onSummarize={() => summarizeMutation.mutate({ targetId: article.id, manual: true })}
        suggestingTags={suggestingTagsForCurrent}
        onSuggestTags={() => suggestTagsMutation.mutate(article.id)}
        onMarkRead={onMarkRead}
        onStar={onStar}
        onBack={onBack}
        onPrev={onPrev}
        onNext={onNext}
        showPrevNext={showPrevNext}
        tocItems={tocItems}
        onSelectTocItem={handleSelectTocItem}
        onCopyUrl={handleCopyUrl}
        onOpenOriginal={handleOpenOriginal}
      />

      <div
        ref={scrollRef}
        data-article-scroll
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto scrollbar-thin"
      >
        <div
          ref={contentRef}
          style={readerTypographyStyle(typography)}
          className="mx-auto px-6 py-8 sm:px-8"
        >
          <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="max-w-full truncate font-medium">{article.feedTitle}</span>
            {article.author && (
              <>
                <span className="text-muted-foreground/40">&middot;</span>
                <span>{article.author}</span>
              </>
            )}
            {displayDate && (
              <>
                <span className="text-muted-foreground/40">&middot;</span>
                <span>
                  {formatDistanceToNow(new Date(displayDate), {
                    addSuffix: true,
                    locale: zhCN,
                  })}
                </span>
              </>
            )}
            {readingTime > 0 && (
              <>
                <span className="text-muted-foreground/40">&middot;</span>
                <span>约 {readingTime} 分钟</span>
              </>
            )}
          </div>

          <h1 className="mb-4 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
            {article.title}
          </h1>

          {effectiveFullStatus === "failed" && (
            <div
              role="status"
              className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
            >
              <div className="flex items-center gap-2">
                <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
                <span>全文抓取失败，当前显示 RSS 原始内容。</span>
              </div>
              {article.url && (
                <button
                  type="button"
                  onClick={handleFetchFullContent}
                  disabled={fetchingFullForCurrent}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium underline-offset-2 hover:underline disabled:opacity-50"
                >
                  <RefreshCw className="size-3" aria-hidden="true" />
                  重新抓取
                </button>
              )}
            </div>
          )}

          <ArticleSummaryPanel
            importance={effectiveImportance}
            aiSummary={effectiveAiSummary}
            summarizing={summarizingForCurrent}
            tags={effectiveTags}
            tagSuggestions={activeSuggestions}
            acceptedTagNames={acceptedTagNames}
            onAcceptTag={(suggestion) =>
              acceptTagMutation.mutate({ targetId: article.id, name: suggestion.name })
            }
            onRemoveTag={(tagId) => removeTagMutation.mutate({ targetId: article.id, tagId })}
          />

          <ArticleMediaBlock
            media={article.media}
            bodyHasImages={bodyHasImages}
            articleUrl={article.url}
            title={article.title}
          />

          {bodyHtml ? (
            <ArticleBody html={bodyHtml} />
          ) : (
            <p className="text-sm text-muted-foreground">暂无正文内容。</p>
          )}

          <ArticleHighlights
            key={article.id}
            articleId={article.id}
            highlightId={highlightId}
            container={contentRef}
            html={bodyHtml}
          />
          <ArticleRelatedPanel articleId={article.id} onSelectArticle={onSelectRelated} />

          <div className="h-16" />
        </div>
      </div>

      {resumeNotice && resumeNotice.articleId === article.id && (
        <div
          role="status"
          className="pointer-events-auto absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-border bg-background/95 px-3.5 py-1.5 text-xs text-foreground shadow-lg backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <span className="whitespace-nowrap tabular-nums text-muted-foreground">
            已恢复上次进度 {resumeNotice.percent}%
          </span>
          <span className="h-3 w-px bg-border" aria-hidden="true" />
          <button
            type="button"
            onClick={handleRestartFromTop}
            className="whitespace-nowrap font-medium text-primary hover:underline"
          >
            从头阅读
          </button>
        </div>
      )}
    </div>
  );
}
