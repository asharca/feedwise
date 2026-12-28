"use client";

import type * as React from "react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LayoutGrid, List } from "lucide-react";
import { AnimatedDropdown } from "@/components/motion/animated-dropdown";
import type { ContentView } from "@/lib/db/schema-types";
import { cn } from "@/lib/utils";
import { isFinished } from "@/lib/reader/read-progress";

const VIEW_KEY = "feedwise:article-view";
const VIEW_EVENT = "feedwise:article-view-change";
type ArticleView = "list" | "cards";

export const CONTENT_VIEW_OPTIONS: ReadonlyArray<{
  value: ContentView | undefined;
  label: string;
}> = [
  { value: undefined, label: "全部" },
  { value: "article", label: "文章" },
  { value: "picture", label: "图片" },
  { value: "video", label: "视频" },
  { value: "audio", label: "音频" },
];

function isEditableOrOverlayTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='dialog'], [role='alertdialog'], [role='menu'], [role='combobox']",
    ),
  );
}

function subscribeView(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(VIEW_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(VIEW_EVENT, onChange);
  };
}

function readView(): ArticleView {
  try {
    return localStorage.getItem(VIEW_KEY) === "cards" ? "cards" : "list";
  } catch {
    return "list";
  }
}

export function useArticleView() {
  const savedView = useSyncExternalStore(subscribeView, readView, () => "list" as const);
  const [temporaryView, setTemporaryView] = useState<ArticleView | null>(null);
  function setView(view: ArticleView) {
    try {
      localStorage.setItem(VIEW_KEY, view);
      setTemporaryView(null);
      window.dispatchEvent(new Event(VIEW_EVENT));
    } catch {
      // A blocked storage area must not prevent switching the current view.
      setTemporaryView(view);
    }
  }
  return [temporaryView ?? savedView, setView] as const;
}

const TOOL_BUTTON =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border-0 bg-transparent px-2 text-xs font-normal text-muted-foreground outline-none transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 max-md:min-w-11";

/** Icon button for the row of tools in a list header. */
export function ListToolButton({
  label,
  className,
  children,
  ...props
}: { label: string } & Omit<React.ComponentProps<"button">, "aria-label" | "title" | "type">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(TOOL_BUTTON, "disabled:pointer-events-none disabled:opacity-50", className)}
      {...props}
    >
      {children}
    </button>
  );
}

/** Cards and image or video grids are for browsing and want the full width. */
export function isWideList(view: ArticleView, contentView: ContentView | undefined): boolean {
  return view === "cards" || contentView === "video" || contentView === "picture";
}

export function ArticleViewToggle({
  view,
  onChange,
}: {
  view: ArticleView;
  onChange: (view: ArticleView) => void;
}) {
  const next = view === "list" ? "cards" : "list";
  const Icon = next === "list" ? List : LayoutGrid;
  return (
    <ListToolButton
      label={next === "list" ? "切换为列表" : "切换为卡片"}
      onClick={() => onChange(next)}
    >
      <Icon className="size-4" aria-hidden="true" />
    </ListToolButton>
  );
}

/** Content type filter. Emits `undefined` for 全部 so callers omit the `view` param. */
export function ContentViewSwitcher({
  value,
  onChange,
}: {
  value: ContentView | undefined;
  onChange: (next: ContentView | undefined) => void;
}) {
  const active = CONTENT_VIEW_OPTIONS.find((option) => option.value === value)!;
  return (
    <AnimatedDropdown
      ariaLabel={`内容类型：${active.label}`}
      align="end"
      menuWidth={160}
      value={value ?? "all"}
      onValueChange={(next) =>
        onChange(CONTENT_VIEW_OPTIONS.find((option) => option.value === next)?.value)
      }
      initialFocus="selected"
      indicatorPosition="end"
      triggerClassName={cn(TOOL_BUTTON, "[&>svg:last-child]:size-3", value && "text-primary")}
      trigger={active.label}
      items={CONTENT_VIEW_OPTIONS.map((option) => ({
        id: option.value ?? "all",
        kind: "option" as const,
        value: option.value ?? "all",
        label: option.label,
        textValue: option.label,
      }))}
    />
  );
}

/** Tracks an element's width via ResizeObserver for responsive virtualized grid columns. */
export function useContainerWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!element) {
      setWidth(0);
      return;
    }
    const update = () => {
      const next = element.clientWidth;
      setWidth((prev) => (prev === next ? prev : next));
    };
    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return width;
}

export interface ArticleSelectionShortcuts {
  onSelect?: (id: string) => void;
  onStar?: (id: string, starred: boolean) => void;
  onMarkRead?: (id: string, read: boolean) => void;
  onScrollToArticle?: (id: string) => void;
}

/**
 * j/k moves focus without marking articles read; Enter opens the focused row;
 * s/m/o operate on the currently focused item when no article reader is open.
 */
export function useArticleSelection(
  articles: readonly {
    id: string;
    url?: string | null;
    readProgress?: number;
    isStarred?: boolean;
  }[],
  activeId: string | undefined,
  root: HTMLElement | null,
  view: string,
  shortcuts: ArticleSelectionShortcuts = {},
) {
  const { onSelect, onStar, onMarkRead, onScrollToArticle } = shortcuts;
  const [focused, setFocused] = useState<{ id: string; activeId: string | undefined } | null>(null);
  const selectedId =
    focused && focused.activeId === activeId && articles.some((item) => item.id === focused.id)
      ? focused.id
      : activeId;

  useEffect(() => {
    if (!root || !selectedId) return;
    onScrollToArticle?.(selectedId);
    const frame = requestAnimationFrame(() => {
      const row = root.querySelector<HTMLElement>(`[data-article-id="${CSS.escape(selectedId)}"]`);
      row?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [articles, onScrollToArticle, root, selectedId, view]);

  useEffect(() => {
    if (!root) return;
    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (isEditableOrOverlayTarget(event.target)) return;
      if (!root || root.getClientRects().length === 0 || !articles.length) return;

      if (activeId) return;

      if (event.key === "j" || event.key === "k") {
        const current = articles.findIndex((item) => item.id === selectedId);
        const next =
          current < 0
            ? event.key === "j"
              ? 0
              : articles.length - 1
            : Math.max(0, Math.min(articles.length - 1, current + (event.key === "j" ? 1 : -1)));
        const id = articles[next].id;
        event.preventDefault();
        setFocused({ id, activeId });
        onScrollToArticle?.(id);
        requestAnimationFrame(() => {
          const row = root.querySelector<HTMLElement>(`[data-article-id="${CSS.escape(id)}"]`);
          row
            ?.querySelector<HTMLButtonElement>("[data-article-open]")
            ?.focus({ preventScroll: true });
          row?.scrollIntoView({ block: "nearest", behavior: "instant" });
        });
        return;
      }

      const targetArticle = selectedId
        ? articles.find((item) => item.id === selectedId)
        : undefined;
      if (!targetArticle) return;

      // s/m/o/Enter handled here when no reader is active (page-level
      // reader shortcuts handle them when an article is open so they never fire twice).

      if (event.key === "Enter" && onSelect) {
        const activeEl = document.activeElement;
        if (activeEl instanceof HTMLElement && activeEl.matches("button, a, audio, video")) {
          return;
        }
        event.preventDefault();
        onSelect(targetArticle.id);
      } else if (event.key === "s" && onStar) {
        event.preventDefault();
        onStar(targetArticle.id, !targetArticle.isStarred);
      } else if (event.key === "m" && onMarkRead) {
        event.preventDefault();
        onMarkRead(targetArticle.id, !isFinished(targetArticle.readProgress));
      } else if (event.key === "o" && targetArticle.url) {
        event.preventDefault();
        window.open(targetArticle.url, "_blank", "noopener,noreferrer");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [articles, activeId, onMarkRead, onScrollToArticle, onSelect, onStar, root, selectedId]);

  return selectedId;
}

/**
 * Page-level reader shortcuts when an article is open:
 * - `j` / `k`: next / previous article
 * - `s`: toggle star
 * - `m`: toggle finished/unfinished
 * - `o`: open original URL in a new tab
 * - `Escape`: close active article
 */
export function useReaderShortcuts({
  article,
  onStar,
  onMarkRead,
  onClose,
  onPrev,
  onNext,
}: {
  article: {
    id: string;
    url?: string | null;
    isRead: boolean;
    isStarred: boolean;
    readProgress?: number;
  } | null;
  onStar: (id: string, starred: boolean) => void;
  onMarkRead: (id: string, read: boolean) => void;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  useEffect(() => {
    if (!article) return;
    const current = article;

    function onKey(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey
      )
        return;
      if (isEditableOrOverlayTarget(event.target)) return;

      if (event.key === "j") {
        if (onNext) {
          event.preventDefault();
          onNext();
        }
      } else if (event.key === "k") {
        if (onPrev) {
          event.preventDefault();
          onPrev();
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "s") {
        event.preventDefault();
        onStar(current.id, !current.isStarred);
      } else if (event.key === "m") {
        event.preventDefault();
        onMarkRead(current.id, !isFinished(current.readProgress));
      } else if (event.key === "o" && current.url) {
        event.preventDefault();
        window.open(current.url, "_blank", "noopener,noreferrer");
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [article, onClose, onMarkRead, onNext, onPrev, onStar]);
}
