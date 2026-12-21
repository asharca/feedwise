"use client";

import {
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Ellipsis,
  ExternalLink,
  FileText,
  Loader2,
  Sparkles,
  Star,
  Tag,
} from "lucide-react";
import { SidebarToggle } from "@/components/layout/sidebar-toggle";
import { AnimatedDropdown, type AnimatedDropdownItem } from "@/components/motion/animated-dropdown";
import { Button, ButtonLink } from "@/components/motion/button";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";
import { ArticleTocPopover, type TocHeadingItem } from "./article-toc";
import { ReaderTypographyPopover } from "./reader-typography-popover";

export type ContentDisplayMode = "original" | "full";

function ActionButton({
  onClick,
  title,
  children,
  className,
  disabled,
  pressed,
}: {
  onClick?: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      disabled={disabled}
      className={cn("max-md:size-11", className)}
    >
      {children}
    </Button>
  );
}

export interface ArticleReaderHeaderProps {
  articleId: string;
  url: string | null;
  isRead: boolean;
  isStarred: boolean;
  scrollProgress: number;
  contextLabel?: string;
  hasFullContent: boolean;
  contentMode: ContentDisplayMode;
  onContentModeChange: (mode: ContentDisplayMode) => void;
  fetchingFullContent: boolean;
  onFetchFullContent: () => void;
  hasAiSummary: boolean;
  summarizing: boolean;
  onSummarize: () => void;
  suggestingTags: boolean;
  onSuggestTags: () => void;
  onMarkRead: (id: string, read: boolean) => void;
  onStar: (id: string, starred: boolean) => void;
  onBack?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  showPrevNext?: boolean;
  tocItems?: TocHeadingItem[];
  onSelectTocItem?: (id: string) => void;
  onCopyUrl: () => void;
  onOpenOriginal: () => void;
}

export function ArticleReaderHeader({
  articleId,
  url,
  isRead,
  isStarred,
  scrollProgress,
  contextLabel,
  hasFullContent,
  contentMode,
  onContentModeChange,
  fetchingFullContent,
  onFetchFullContent,
  hasAiSummary,
  summarizing,
  onSummarize,
  suggestingTags,
  onSuggestTags,
  onMarkRead,
  onStar,
  onBack,
  onPrev,
  onNext,
  showPrevNext = false,
  tocItems,
  onSelectTocItem,
  onCopyUrl,
  onOpenOriginal,
}: ArticleReaderHeaderProps) {
  const moreItems: AnimatedDropdownItem[] = [
    ...(url
      ? ([
          {
            id: "full",
            label: fetchingFullContent
              ? "正在抓取全文…"
              : hasFullContent
                ? "重新抓取全文"
                : "抓取全文",
            textValue: "抓取全文",
            icon: <FileText className="size-4" />,
            disabled: fetchingFullContent,
            onSelect: onFetchFullContent,
          },
          {
            id: "copy",
            label: "复制链接",
            textValue: "复制链接",
            icon: <Copy className="size-4" />,
            onSelect: onCopyUrl,
          },
          {
            id: "open",
            label: "打开原文",
            textValue: "打开原文",
            icon: <ExternalLink className="size-4" />,
            onSelect: onOpenOriginal,
          },
          { id: "sep", kind: "separator" },
        ] satisfies AnimatedDropdownItem[])
      : []),
    {
      id: "summary",
      label: summarizing ? "正在生成摘要…" : hasAiSummary ? "重新生成摘要" : "AI 摘要",
      textValue: "AI 摘要",
      icon: <Sparkles className="size-4" />,
      disabled: summarizing,
      onSelect: onSummarize,
    },
    {
      id: "tags",
      label: suggestingTags ? "正在推荐标签…" : "AI 推荐标签",
      textValue: "AI 推荐标签",
      icon: <Tag className="size-4" />,
      disabled: suggestingTags,
      onSelect: onSuggestTags,
    },
  ];

  const progressPercent =
    scrollProgress >= 0.01 ? Math.min(100, Math.round(scrollProgress * 100)) : null;

  return (
    <>
      <div className="scroll-progress" style={{ width: `${scrollProgress * 100}%` }} />

      <div className="flex min-h-11 shrink-0 items-center gap-0.5 border-b border-border px-2 py-1.5 md:px-3">
        <div className="flex min-w-0 items-center gap-0.5">
          <SidebarToggle className="md:hidden" />
          {onBack && (
            <ActionButton title="返回文章列表" onClick={onBack}>
              <ArrowLeft className="size-4 text-muted-foreground" />
            </ActionButton>
          )}
          {contextLabel && (
            <span className="ml-1 hidden max-w-[160px] truncate text-xs text-muted-foreground md:inline-block">
              {contextLabel}
            </span>
          )}
          {progressPercent !== null && (
            <span
              aria-label={`阅读进度 ${progressPercent}%`}
              className="ml-1.5 shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground"
            >
              {progressPercent}%
            </span>
          )}
          {showPrevNext && (
            <div className="ml-1 hidden items-center gap-0.5 sm:flex">
              <ActionButton title="上一篇文章" onClick={onPrev} disabled={!onPrev}>
                <ChevronUp className="size-4 text-muted-foreground" />
              </ActionButton>
              <ActionButton title="下一篇文章" onClick={onNext} disabled={!onNext}>
                <ChevronDown className="size-4 text-muted-foreground" />
              </ActionButton>
            </div>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1">
          {hasFullContent && (
            <Segmented
              aria-label="正文版本切换"
              value={contentMode}
              onChange={onContentModeChange}
              options={[
                { value: "original", label: "原文" },
                { value: "full", label: "全文" },
              ]}
            />
          )}

          {url && !hasFullContent && (
            <Button
              variant="outline"
              size="sm"
              onClick={onFetchFullContent}
              disabled={fetchingFullContent}
              title="抓取全文"
              aria-label="抓取全文"
              className="hidden md:inline-flex"
            >
              {fetchingFullContent ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileText className="size-3.5" aria-hidden="true" />
              )}
              <span>{fetchingFullContent ? "抓取中…" : "抓取全文"}</span>
            </Button>
          )}

          {tocItems && tocItems.length >= 3 && onSelectTocItem && (
            <ArticleTocPopover items={tocItems} onSelect={onSelectTocItem} />
          )}

          <ReaderTypographyPopover />

          <ActionButton
            title={isRead ? "标为未读" : "标为已读"}
            pressed={isRead}
            onClick={() => onMarkRead(articleId, !isRead)}
          >
            <CheckCheck
              className={cn("size-4", isRead ? "text-primary" : "text-muted-foreground")}
            />
          </ActionButton>

          <ActionButton
            title={isStarred ? "取消收藏" : "收藏文章"}
            pressed={isStarred}
            onClick={() => onStar(articleId, !isStarred)}
          >
            <Star
              className={cn(
                "size-4",
                isStarred ? "fill-amber-400 text-amber-400" : "text-muted-foreground",
              )}
            />
          </ActionButton>

          <div className="hidden items-center gap-0.5 md:flex">
            {url && (
              <>
                <ActionButton title="复制链接" onClick={onCopyUrl}>
                  <Copy className="size-4 text-muted-foreground" />
                </ActionButton>
                <ButtonLink
                  variant="ghost"
                  size="icon"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="打开原文"
                  aria-label="打开原文"
                >
                  <ExternalLink className="size-4" />
                </ButtonLink>
              </>
            )}
            <div className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
            <ActionButton
              title={hasAiSummary ? "重新生成摘要" : "AI 摘要"}
              onClick={onSummarize}
              disabled={summarizing}
            >
              <Sparkles
                className={cn(
                  "size-4",
                  summarizing
                    ? "animate-pulse text-primary"
                    : hasAiSummary
                      ? "text-primary"
                      : "text-muted-foreground",
                )}
              />
            </ActionButton>
            <ActionButton title="AI 推荐标签" onClick={onSuggestTags} disabled={suggestingTags}>
              <Tag
                className={cn(
                  "size-4",
                  suggestingTags ? "animate-pulse text-primary" : "text-muted-foreground",
                )}
              />
            </ActionButton>
          </div>

          <AnimatedDropdown
            ariaLabel="更多操作"
            align="end"
            menuWidth={220}
            triggerClassName="inline-flex size-8 max-md:size-11 items-center justify-center p-0 [&>svg:last-child]:hidden border-0 bg-transparent rounded-xl text-muted-foreground outline-none transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            trigger={<Ellipsis className="size-5 md:size-4" />}
            items={moreItems}
          />
        </div>
      </div>
    </>
  );
}
