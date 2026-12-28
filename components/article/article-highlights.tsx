"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Highlighter } from "lucide-react";
import { queryKeys } from "@/lib/query/keys";
import { apiFetch } from "@/lib/query/api";
import {
  articleText,
  clipSelection,
  locateClip,
  type HighlightInput,
  type HighlightPage,
  type SavedHighlight,
} from "@/lib/reader/highlights";
import { toast } from "@/lib/toast";

interface Props {
  articleId: string;
  highlightId?: string;
  container: RefObject<HTMLDivElement | null>;
  html: string;
}

function reveal(range: Range) {
  const scroller =
    range.startContainer.parentElement?.closest<HTMLElement>("[data-article-scroll]");
  if (!scroller) return;
  scroller.scrollTop +=
    range.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top -
    scroller.clientHeight / 3;
}

export function ArticleHighlights({ articleId, highlightId, container, html }: Props) {
  const client = useQueryClient();
  const [selection, setSelection] = useState<{
    input: HighlightInput;
    x: number;
    y: number;
  } | null>(null);
  const ranges = useRef(new Map<string, Range>());
  const lastRevealed = useRef<string | undefined>(undefined);
  const { data } = useQuery({
    queryKey: queryKeys.highlights.article(articleId),
    queryFn: ({ signal }) =>
      apiFetch<HighlightPage>(`/api/highlights?articleId=${articleId}`, { signal }),
  });
  const save = useMutation({
    mutationFn: (input: HighlightInput) =>
      apiFetch<SavedHighlight>("/api/highlights", { method: "POST", json: input }),
    onSuccess: () => {
      document.getSelection()?.removeAllRanges();
      setSelection(null);
      toast.success("已保存到收藏片段");
      void client.invalidateQueries({ queryKey: queryKeys.highlights.all });
    },
    onError: () => toast.error("收藏失败，请重试"),
  });

  useEffect(() => {
    const root = container.current?.querySelector<HTMLElement>(".article-content");
    if (!root) return;
    const clear = () => setSelection(null);
    function update() {
      const selected = document.getSelection();
      if (!selected?.rangeCount || selected.isCollapsed) return clear();
      const range = selected.getRangeAt(0);
      const input = clipSelection(root!, range, articleId);
      if (!input) return clear();
      const rect = range.getBoundingClientRect();
      const x = Math.max(72, Math.min(window.innerWidth - 72, rect.left + rect.width / 2));
      const y = rect.top > 54 ? rect.top - 48 : Math.min(window.innerHeight - 46, rect.bottom + 8);
      setSelection({ input, x, y });
    }
    document.addEventListener("selectionchange", update);
    window.addEventListener("resize", clear);
    document.addEventListener("scroll", clear, true);
    return () => {
      document.removeEventListener("selectionchange", update);
      window.removeEventListener("resize", clear);
      document.removeEventListener("scroll", clear, true);
    };
  }, [articleId, container, html]);

  useEffect(() => {
    const root = container.current?.querySelector<HTMLElement>(".article-content");
    if (!root || !data?.items.length) return;
    const source = articleText(root);
    const current = ranges.current;
    for (const item of data.items) {
      const range = locateClip(source, item);
      if (range) current.set(item.id, range);
    }
    // Native CSS ranges leave links, code copy controls and image nodes intact.
    const paint = typeof Highlight !== "undefined" ? new Highlight(...current.values()) : null;
    if (paint) CSS.highlights.set("saved-clips", paint);
    const frame = requestAnimationFrame(() => {
      if (!highlightId || lastRevealed.current === highlightId) return;
      const target = current.get(highlightId);
      if (target) {
        reveal(target);
        lastRevealed.current = highlightId;
      } else if (data.items.some((item) => item.id === highlightId))
        toast.info("当前正文中未找到原句，可切换全文或查看文末收藏片段");
    });
    return () => {
      cancelAnimationFrame(frame);
      current.clear();
      if (paint && CSS.highlights.get("saved-clips") === paint)
        CSS.highlights.delete("saved-clips");
    };
  }, [container, data, html, highlightId]);

  return (
    <>
      {selection &&
        createPortal(
          <button
            type="button"
            className="fixed z-(--z-modal) inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg"
            style={{ top: selection.y, left: selection.x }}
            disabled={save.isPending}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (selection.input.text.length > 4000)
                return toast.error("一次最多收藏 4000 个字符");
              save.mutate(selection.input);
            }}
          >
            <Highlighter className="size-4" />
            收藏片段
          </button>,
          document.body,
        )}
      {!!data?.items.length && (
        <section className="mt-8 border-t border-border pt-4" aria-label="本文收藏片段">
          <style>{`::highlight(saved-clips) { background-color: rgb(251 191 36 / 42%); text-decoration: underline #d97706; }`}</style>
          <h3 className="mb-3 text-sm font-medium text-muted-foreground">
            收藏片段 · {data.items.length}
          </h3>
          {data.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="mb-3 block w-full border-l-2 border-amber-400 pl-3 text-left text-sm leading-6 whitespace-pre-wrap wrap-anywhere hover:text-primary"
              onClick={() => {
                const range = ranges.current.get(item.id);
                if (range) reveal(range);
                else toast.info("当前正文中未找到原句");
              }}
            >
              {item.text}
            </button>
          ))}
        </section>
      )}
    </>
  );
}
