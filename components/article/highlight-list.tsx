"use client";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Trash2 } from "lucide-react";
import { queryKeys } from "@/lib/query/keys";
import { apiFetch } from "@/lib/query/api";
import { shallowReplaceUrl } from "@/lib/reader/shallow-nav";
import type { HighlightPage, SavedHighlight } from "@/lib/reader/highlights";
import { toast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ListToolButton } from "./article-list-controls";

export function HighlightList({
  selected,
  onOpen,
}: {
  selected: string | null;
  onOpen: (item: SavedHighlight) => void;
}) {
  const client = useQueryClient();
  const [deleting, setDeleting] = useState<string | null>(null);
  const list = useInfiniteQuery({
    queryKey: queryKeys.highlights.all,
    initialPageParam: "",
    queryFn: ({ signal, pageParam }) =>
      apiFetch<HighlightPage>(
        `/api/highlights${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ""}`,
        { signal },
      ),
    getNextPageParam: (page) => page.nextCursor,
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch<boolean>(`/api/highlights/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleting(null);
      void client.invalidateQueries({ queryKey: queryKeys.highlights.all });
      toast.success("已删除片段");
    },
    onError: () => toast.error("删除失败，请重试"),
  });
  return (
    <section className="flex h-full flex-col bg-background">
      <header className="flex min-h-12 items-center gap-2 border-b border-border px-3">
        <ListToolButton
          label="返回收藏文章"
          onClick={() => shallowReplaceUrl("/reader?view=starred")}
        >
          <ArrowLeft className="size-4" />
        </ListToolButton>
        <h2 className="text-sm font-semibold">收藏片段</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {list.isPending && <p className="p-5 text-sm text-muted-foreground">正在读取片段…</p>}
        {list.isError && (
          <button className="p-5 text-sm" onClick={() => void list.refetch()}>
            读取失败，点击重试
          </button>
        )}
        {list.data?.pages[0].items.length === 0 && (
          <p className="px-6 py-12 text-center text-sm text-muted-foreground">
            阅读时选中一段文字，点「收藏片段」保存到这里。
          </p>
        )}
        {list.data?.pages.map((page) =>
          page.items.map((item) => (
            <div
              key={item.id}
              className="flex items-start gap-2 border-b border-border/60 p-4 aria-current:bg-accent"
              aria-current={selected === item.id}
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => onOpen(item)}
              >
                <span className="block border-l-2 border-amber-400 pl-3 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
                  {item.text}
                </span>
                <span className="mt-2 block truncate text-xs text-muted-foreground">
                  {item.title}
                </span>
              </button>
              <ListToolButton label="删除片段" onClick={() => setDeleting(item.id)}>
                <Trash2 className="size-4" />
              </ListToolButton>
            </div>
          )),
        )}
        {list.hasNextPage && (
          <button
            type="button"
            className="w-full py-4 text-sm"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            加载更多
          </button>
        )}
      </div>
      <ConfirmDialog
        variant="destructive"
        loading={remove.isPending}
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="删除收藏片段？"
        description="删除后将移除这段文字的高亮，整篇文章的收藏状态不变。"
        confirmLabel="删除"
        onConfirm={() => {
          if (deleting) remove.mutate(deleting);
        }}
      />
    </section>
  );
}
