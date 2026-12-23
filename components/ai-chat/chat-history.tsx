"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SquarePen, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { groupChatsByDay } from "@/lib/ai/chat-groups";
import type { AiChatSummary } from "@/lib/query/ai-chat";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

export function ChatHistory({
  activeId,
  onOpen,
  onNew,
  onDeleted,
}: {
  activeId: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDeleted: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<AiChatSummary | null>(null);
  const chats = useQuery({
    queryKey: queryKeys.aiChats.all,
    queryFn: () => apiFetch<AiChatSummary[]>("/api/ai/chats"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/ai/chats/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      setTarget(null);
      onDeleted(id);
      void queryClient.invalidateQueries({ queryKey: queryKeys.aiChats.all });
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <nav aria-label="历史对话" className="flex h-full min-h-0 flex-col">
      <div className="p-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
        >
          <SquarePen className="size-4" />
          新对话
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 scrollbar-thin">
        {chats.isError && (
          <button
            type="button"
            onClick={() => void chats.refetch()}
            className="px-2 py-1 text-xs text-destructive"
          >
            加载失败，点击重试
          </button>
        )}
        {chats.data?.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">还没有历史对话</p>
        )}
        {groupChatsByDay(chats.data ?? [], new Date()).map(({ label, chats: group }) => (
          <section key={label} className="mb-3">
            <h3 className="px-2 py-1 text-[11px] font-medium text-muted-foreground">{label}</h3>
            <ul className="space-y-0.5">
              {group.map((chat) => (
                <li
                  key={chat.id}
                  className={cn(
                    "group flex items-center rounded-lg transition-colors hover:bg-muted",
                    chat.id === activeId && "bg-muted font-medium",
                  )}
                >
                  <button
                    type="button"
                    aria-current={chat.id === activeId || undefined}
                    onClick={() => onOpen(chat.id)}
                    title={chat.title}
                    className="min-w-0 flex-1 truncate px-2 py-2 text-left text-xs"
                  >
                    {chat.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`删除对话「${chat.title}」`}
                    onClick={() => setTarget(chat)}
                    className="mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:text-destructive focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <ConfirmDialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setTarget(null);
        }}
        title="删除对话"
        description={target ? `确定删除「${target.title}」吗？删除后无法恢复。` : undefined}
        confirmLabel="删除"
        variant="destructive"
        loading={remove.isPending}
        onConfirm={() => target && remove.mutate(target.id)}
      />
    </nav>
  );
}
