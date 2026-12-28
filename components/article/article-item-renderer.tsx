"use client";

import { getArticleImages } from "@/lib/reader/media";
import { CheckCheck, Circle, Ellipsis } from "lucide-react";
import { AnimatedDropdown } from "@/components/motion/animated-dropdown";
import { isFinished } from "@/lib/reader/read-progress";
import { cn } from "@/lib/utils";
import { ArticleCard, type ArticleCardItem } from "./article-card";
import { ArticleRow } from "./article-row";
import { AudioArticleItem } from "./audio-article-item";
import { PictureArticleItem } from "./picture-article-item";
import { VideoArticleItem } from "./video-article-item";

export interface ArticleItemRendererProps {
  article: ArticleCardItem;
  mode: "row" | "card";
  active?: boolean;
  onSelect: (id: string) => void;
  onStar?: (id: string, starred: boolean) => void;
  onMarkRead?: (id: string, finished: boolean) => void;
  searchQuery?: string;
  displayedAt?: Date | string | null;
}

/**
 * Renders an article according to its own `view` (`article` | `picture` |
 * `video` | `audio`), so mixed lists display each item natively.
 */
export function ArticleItemRenderer({ onMarkRead, ...props }: ArticleItemRendererProps) {
  const { article, mode } = props;
  const item = <ArticleItem {...props} />;
  if (!onMarkRead) return item;
  const finished = isFinished(article.readProgress);
  return (
    <div className="group/status relative">
      {item}
      <div
        className={cn(
          "absolute z-20 opacity-0 group-hover/status:opacity-100 group-focus-within/status:opacity-100 pointer-coarse:opacity-100 has-[[aria-expanded=true]]:opacity-100",
          mode === "card" ? "top-1.5 right-11" : "bottom-1 right-1",
        )}
      >
        <AnimatedDropdown
          ariaLabel={`阅读状态：${article.title ?? "无标题"}`}
          align="end"
          menuWidth={156}
          triggerClassName="inline-flex size-8 items-center justify-center rounded-lg border-0 bg-background/90 p-0 text-muted-foreground hover:text-foreground [&>svg:last-child]:hidden"
          trigger={<Ellipsis className="size-4" />}
          items={[
            {
              id: "finish",
              label: "标为读完",
              textValue: "标为读完",
              icon: <CheckCheck className="size-4" />,
              disabled: finished && article.isRead,
              onSelect: () => onMarkRead(article.id, true),
            },
            {
              id: "unfinished",
              label: "标为未读完",
              textValue: "标为未读完",
              icon: <Circle className="size-4" />,
              disabled: !finished && !article.isRead,
              onSelect: () => onMarkRead(article.id, false),
            },
          ]}
        />
      </div>
    </div>
  );
}

function ArticleItem({
  article,
  mode,
  active = false,
  onSelect,
  onStar,
  searchQuery,
  displayedAt,
}: ArticleItemRendererProps) {
  const view = article.view ?? "article";

  switch (view) {
    case "picture":
      if (mode === "card" && getArticleImages(article).length > 0) {
        return (
          <PictureArticleItem
            article={article}
            active={active}
            onSelect={onSelect}
            onStar={onStar}
            searchQuery={searchQuery}
            displayedAt={displayedAt}
          />
        );
      }
      // In a list of rows a poster would push everything else off the screen.
      return mode === "card" ? (
        <ArticleCard
          article={article}
          active={active}
          onSelect={onSelect}
          onStar={onStar}
          searchQuery={searchQuery}
          displayedAt={displayedAt}
        />
      ) : (
        <ArticleRow
          article={article}
          active={active}
          onSelect={onSelect}
          onStar={onStar}
          searchQuery={searchQuery}
          displayedAt={displayedAt}
        />
      );
    case "video":
      return (
        <VideoArticleItem
          article={article}
          mode={mode}
          active={active}
          onSelect={onSelect}
          onStar={onStar}
          searchQuery={searchQuery}
          displayedAt={displayedAt}
        />
      );
    case "audio":
      return (
        <AudioArticleItem
          article={article}
          active={active}
          onSelect={onSelect}
          onStar={onStar}
          searchQuery={searchQuery}
          displayedAt={displayedAt}
        />
      );
    case "article":
    default:
      return mode === "card" ? (
        <ArticleCard
          article={article}
          active={active}
          onSelect={onSelect}
          onStar={onStar}
          searchQuery={searchQuery}
          displayedAt={displayedAt}
        />
      ) : (
        <ArticleRow
          article={article}
          active={active}
          onSelect={onSelect}
          onStar={onStar}
          searchQuery={searchQuery}
          displayedAt={displayedAt}
        />
      );
  }
}
