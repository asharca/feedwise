"use client";

import { getArticleImages } from "@/lib/reader/media";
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
  searchQuery?: string;
  displayedAt?: Date | string | null;
}

/**
 * Renders an article according to its own `view` (`article` | `picture` |
 * `video` | `audio`), so mixed lists display each item natively.
 */
export function ArticleItemRenderer({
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
      if (getArticleImages(article).length > 0) {
        return (
          <PictureArticleItem
            article={article}
            active={active}
            onSelect={onSelect}
            onStar={onStar}
            searchQuery={searchQuery}
            displayedAt={displayedAt}
            compact={mode === "row"}
          />
        );
      }
      // Fall through to standard article row/card when a picture-view item has no image.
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
