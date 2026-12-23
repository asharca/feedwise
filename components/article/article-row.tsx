"use client";

import { type ReactNode, useState } from "react";
import { Star } from "lucide-react";
import { FeedIcon } from "@/components/layout/sidebar/feed-icon";
import { formatArticleTime } from "@/lib/reader/article-time";
import { getArticleImages } from "@/lib/reader/media";
import { getInProgressPercent } from "@/lib/reader/read-progress";
import { cn, htmlToText, proxyImg } from "@/lib/utils";
import { Highlight, type ArticleCardItem } from "./article-card";

/** Only article imagery belongs in a row; site icons and tracking pixels do not. */
export function articleImageUrl(article: ArticleCardItem): string | null {
  const url =
    article.imageUrl ||
    (article.view === "picture" && getArticleImages(article)[0]?.url) ||
    article.summary?.match(/<img[^>]+src=["'](https:\/\/[^"'>\s]+)["']/i)?.[1];
  if (!url || url === article.feedIconUrl) return null;
  try {
    const image = new URL(url);
    if (!/^https?:$/.test(image.protocol)) return null;
    if (/(?:^|[/_.-])(?:favicon|logo|avatar|spacer|pixel)(?:[/_.-]|$)/i.test(image.pathname))
      return null;
    return url;
  } catch {
    return null;
  }
}

export function ArticleThumbnail({
  url,
  className,
  width = 480,
}: {
  url: string | null;
  className: string;
  width?: 96 | 480 | 1280;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={proxyImg(url, width)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
      onLoad={(event) => {
        if (event.currentTarget.naturalWidth < 72 || event.currentTarget.naturalHeight < 48)
          setFailedUrl(url);
      }}
      className={cn("shrink-0 rounded-lg object-cover transform-gpu backface-hidden", className)}
    />
  );
}

export function ArticleRow({
  article,
  active = false,
  onSelect,
  onStar,
  searchQuery,
  displayedAt,
  note,
  titleNode,
  excerptNode,
}: {
  article: ArticleCardItem;
  active?: boolean;
  onSelect: (id: string) => void;
  onStar?: (id: string, starred: boolean) => void;
  searchQuery?: string;
  displayedAt?: Date | string | null;
  /** Why this article is in the list. */
  note?: string;
  /** Replace the title or excerpt, e.g. with a search result's marked passages. */
  titleNode?: ReactNode;
  excerptNode?: ReactNode;
}) {
  const timestamp = displayedAt ?? article.publishedAt ?? article.createdAt;
  const time = formatArticleTime(timestamp);
  const excerpt = article.summary ? htmlToText(article.summary) : undefined;
  const progressPct = getInProgressPercent(article.readProgress);
  return (
    <article
      data-article-id={article.id}
      className={cn(
        "group relative flex scroll-mt-8 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring",
        active ? "bg-muted" : "hover:bg-muted/60",
      )}
    >
      <button
        type="button"
        data-article-open
        aria-label={`阅读：${article.title ?? "无标题"}`}
        aria-current={active ? "true" : undefined}
        onClick={() => onSelect(article.id)}
        className="absolute inset-0 z-10 rounded-xl outline-none"
      />
      <div className="@container min-w-0 flex-1">
        <div className="mb-1 flex h-5 items-center gap-1.5 text-xs text-muted-foreground">
          <FeedIcon small url={article.feedIconUrl} name={article.feedTitle ?? "?"} />
          <span className="truncate">{article.feedTitle ?? "未知来源"}</span>
          {progressPct !== null && (
            <span
              aria-label={`阅读进度 ${progressPct}%`}
              className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium leading-none tabular-nums text-primary"
            >
              已读 {progressPct}%
            </span>
          )}
          <span className="relative ml-auto flex shrink-0 items-center gap-1 pl-2">
            {time && (
              <time
                dateTime={new Date(timestamp!).toISOString()}
                className={cn(
                  "tabular-nums",
                  onStar &&
                    !article.isStarred &&
                    "transition-opacity group-focus-within:opacity-0 group-hover:opacity-0 pointer-coarse:opacity-100!",
                )}
              >
                {time}
              </time>
            )}
            {onStar ? (
              <button
                type="button"
                onClick={() => onStar(article.id, !article.isStarred)}
                aria-label={article.isStarred ? "取消收藏" : "收藏文章"}
                aria-pressed={Boolean(article.isStarred)}
                className={cn(
                  "z-20 inline-flex items-center justify-center rounded-md hover:text-amber-400",
                  article.isStarred
                    ? "relative size-4 after:absolute after:-inset-2"
                    : // Takes the time's place on hover; touch users star from the open article.
                      "absolute -right-1 size-6 opacity-0 hover:bg-muted group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:hidden",
                )}
              >
                <Star
                  className={cn("size-3.5", article.isStarred && "fill-amber-400 text-amber-400")}
                />
              </button>
            ) : article.isStarred ? (
              <Star
                aria-label="已收藏"
                className="size-3.5 shrink-0 fill-amber-400 text-amber-400"
              />
            ) : null}
          </span>
        </div>
        <h3
          className={cn(
            "line-clamp-2 text-[15px] leading-[1.45]",
            article.isRead ? !active && "text-muted-foreground" : "font-semibold",
          )}
        >
          {!article.isRead && (
            <span
              aria-label="未读"
              className="mb-0.5 mr-1.5 inline-block size-1.5 rounded-full bg-primary"
            />
          )}
          {titleNode ?? <Highlight text={article.title ?? "无标题"} query={searchQuery} />}
        </h3>
        {excerptNode ? (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {excerptNode}
          </p>
        ) : excerpt ? (
          // A narrow list is for scanning titles.
          <div className="mt-1 hidden @lg:block">
            <p className="line-clamp-1 text-xs leading-relaxed text-muted-foreground">
              <Highlight text={excerpt} query={searchQuery} />
            </p>
          </div>
        ) : null}
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </div>
      <ArticleThumbnail url={articleImageUrl(article)} className="size-16 self-center" />
      {progressPct !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-border/60"
        >
          <div
            className="h-full bg-primary/75 transition-[width] duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      )}
    </article>
  );
}
