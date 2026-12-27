"use client";

import { useState } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { Button } from "@/components/motion/button";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import { ApiError, apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import {
  instantStatus,
  notificationChannels,
  registerBrowserPush,
  type InstantStatus,
} from "@/lib/query/notifications";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Action = "enable" | "disable" | "ignore";
const key = instantStatus.queryKey;

export function InstantAlerts({ banner = false }: { banner?: boolean }) {
  const client = useQueryClient();
  const status = useQuery(instantStatus);
  const hidden = banner && (!status.data || status.data.enabled || status.data.ignored);
  const chooseChannel = !hidden && !status.data?.enabled && !!status.data?.available;
  const channels = useQuery({ ...notificationChannels, enabled: chooseChannel });
  const [choice, setChoice] = useState<string>();
  const options = chooseChannel ? channels.data?.filter(({ enabled }) => enabled) : undefined;
  const multiple = options && options.length > 1;
  const selected = multiple ? options.find(({ id }) => id === choice) : undefined;
  const pending = useIsMutating({ mutationKey: key }) > 0;
  const change = useMutation({
    mutationKey: key,
    mutationFn: async (action: Action) => {
      if (action === "enable" && !status.data?.available) await registerBrowserPush(client);
      return apiFetch<InstantStatus>("/api/instant", {
        method: "POST",
        json: {
          action,
          platform: "web",
          ...(action === "enable" && selected ? { channelIds: [selected.id] } : {}),
        },
      });
    },
    onSuccess: async (updated, action) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, updated);
      setChoice(undefined);
      if (action === "ignore") return;
      void client.invalidateQueries({ queryKey: queryKeys.settings.interests() });
      void client.invalidateQueries({ queryKey: queryKeys.hot.radar() });
      void client.invalidateQueries({ queryKey: queryKeys.market.all });
      toast.success(updated.enabled ? "已开启即时提醒" : "已关闭即时提醒");
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError && error.status === 503
          ? "推送暂不可用，请在「通知渠道」中选择其他渠道。"
          : error.message,
      );
      void client.invalidateQueries({ queryKey: key });
    },
  });

  if (hidden) return null;
  if (status.isPending) return <SectionLoadingState label="即时提醒" />;
  if (!status.data) {
    return (
      <SectionErrorState
        label="即时提醒"
        error={status.error}
        onRetry={() => void status.refetch()}
      />
    );
  }
  const { enabled, available } = status.data;
  return (
    <section
      aria-label="即时提醒"
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-primary/25 bg-primary/10",
        banner ? "border-b px-3 py-2.5 sm:px-5" : "rounded-xl border p-4",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
          <BellRing aria-hidden="true" className="size-5" />
        </span>
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold">热点与行情即时提醒</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {enabled
              ? "正在按你的兴趣推送新动态。关闭后仍可在站内查看。"
              : multiple
                ? "选择一个通知渠道，接收你感兴趣的新动态。"
                : available
                  ? `通过${options?.[0]?.name ?? "已有通知渠道"}推送你感兴趣的新动态。`
                  : "有你关注的新动态时，通过浏览器即时推送。"}
          </p>
          {multiple && (
            <div role="group" aria-label="接收渠道" className="flex flex-wrap gap-1.5 pt-1">
              {options.map(({ id, name }) => (
                <Button
                  key={id}
                  size="sm"
                  variant={selected?.id === id ? "primary" : "secondary"}
                  aria-pressed={selected?.id === id}
                  disabled={pending}
                  className="max-w-full"
                  onClick={() => setChoice(id)}
                >
                  <span className="truncate">{name}</span>
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {banner && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => change.mutate("ignore")}
          >
            忽略
          </Button>
        )}
        <Button
          size="sm"
          variant={enabled ? "outline" : "primary"}
          disabled={pending || (chooseChannel && channels.isPending) || (multiple && !selected)}
          onClick={() => change.mutate(enabled ? "disable" : "enable")}
        >
          {pending ? "处理中…" : enabled ? "关闭即时提醒" : "开启即时提醒"}
        </Button>
      </div>
    </section>
  );
}
