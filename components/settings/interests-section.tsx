"use client";

import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/motion/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/motion/card";
import { RadarSettings } from "@/components/settings/radar-settings";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import type { AutoRuleDto } from "@/lib/interests/dto";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { instantStatus, notificationChannels } from "@/lib/query/notifications";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

type PreferenceChange = Pick<AutoRuleDto, "kind"> &
  Partial<Pick<AutoRuleDto, "channelIds" | "enabled" | "excluded">>;

export function InterestsSection() {
  const client = useQueryClient();
  const preferences = useQuery({
    queryKey: queryKeys.settings.interests(),
    queryFn: ({ signal }) => apiFetch<AutoRuleDto[]>("/api/auto-rules", { signal }),
  });
  const status = useQuery(instantStatus);
  const delivering = !!status.data?.enabled;
  const channels = useQuery({ ...notificationChannels, enabled: delivering });
  const changingDelivery = useIsMutating({ mutationKey: queryKeys.settings.instant() }) > 0;
  const save = useMutation({
    mutationFn: ({ kind, ...json }: PreferenceChange) =>
      apiFetch<AutoRuleDto>(`/api/auto-rules/${kind}`, { method: "PATCH", json }),
    onSuccess: (updated, patch) => {
      client.setQueryData<AutoRuleDto[]>(queryKeys.settings.interests(), (rows) =>
        rows?.map((row) => (row.kind === updated.kind ? updated : row)),
      );
      if (patch.channelIds) void client.invalidateQueries({ queryKey: instantStatus.queryKey });
      void client.invalidateQueries({
        queryKey: updated.kind === "hot" ? queryKeys.hot.radar() : queryKeys.market.all,
      });
    },
    onError: (error) => toast.error(`保存失败：${error.message}`),
  });

  if (preferences.isPending) return <SectionLoadingState label="兴趣偏好" />;
  if (preferences.isError) {
    return (
      <SectionErrorState
        label="兴趣偏好"
        error={preferences.error}
        onRetry={() => void preferences.refetch()}
      />
    );
  }
  const targets = channels.data?.filter((channel) => channel.enabled) ?? [];
  const busy = changingDelivery || save.isPending || preferences.isFetching;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" />
          兴趣偏好
        </CardTitle>
        <CardDescription>
          根据阅读、收藏、关注和浏览记录自动推荐。移除不感兴趣的内容后，将不再推荐。
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {delivering && channels.isError && (
          <SectionErrorState
            label="通知渠道"
            error={channels.error}
            onRetry={() => void channels.refetch()}
          />
        )}
        {(["hot", "market"] as const).map((kind) => {
          const preference = preferences.data.find((row) => row.kind === kind);
          if (!preference) return null;
          const { enabled, channelIds, interests, excluded } = preference;
          const title = kind === "hot" ? "热点" : "行情";
          const selected = enabled ? targets.filter(({ id }) => channelIds.includes(id)) : [];
          return (
            <section key={kind} aria-label={`${title}偏好`} className="space-y-3 py-4">
              <h3 className="text-sm font-medium">{title}</h3>
              {delivering && targets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-xs text-muted-foreground">推送到</span>
                  {targets.map(({ id, name }) => {
                    const active = enabled && channelIds.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        disabled={busy}
                        onClick={() => {
                          const ids = selected.map((target) => target.id);
                          const next = active ? ids.filter((value) => value !== id) : [...ids, id];
                          save.mutate({
                            kind,
                            channelIds: next,
                            enabled: kind === "hot" || next.length > 0,
                          });
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                          active
                            ? "border-primary bg-primary/15 font-medium text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {name}
                      </button>
                    );
                  })}
                  {selected.length === 0 && (
                    <span className="text-xs text-muted-foreground">仅在站内展示</span>
                  )}
                </div>
              )}
              {interests.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {interests.map(({ value, label }) => (
                    <li
                      key={value}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border bg-background py-1 pl-2.5 pr-1 text-xs"
                    >
                      <span className="truncate font-medium">{label}</span>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`不感兴趣：${label}`}
                        title="不感兴趣"
                        onClick={() => save.mutate({ kind, excluded: [...excluded, value] })}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <X className="size-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {kind === "hot"
                    ? "还没有学到你的阅读兴趣，可以填写关注方向。"
                    : "还没有常看的标的。"}
                </p>
              )}
              {excluded.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => save.mutate({ kind, excluded: [] })}
                >
                  <RotateCcw className="size-3.5" />
                  恢复移除的 {excluded.length} 项
                </Button>
              )}
              {kind === "hot" && <RadarSettings />}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
