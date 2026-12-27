"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/motion/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/motion/card";
import { Switch } from "@/components/motion/switch";
import { RadarSettings } from "@/components/settings/radar-settings";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import type { AutoRuleKind } from "@/lib/db/schema-types";
import { useNotificationChannels } from "@/lib/hooks/use-market";
import type { AutoRuleDto } from "@/lib/interests/dto";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const KINDS: Record<AutoRuleKind, { title: string; description: string; empty: string }> = {
  hot: {
    title: "热点",
    description: "在「热点 → 个性化」查看推荐，选好渠道后可接收简报。",
    empty: "还没有学到你的阅读兴趣，可以先填写关注方向。",
  },
  market: {
    title: "行情",
    description: "常看的标的出现异常涨跌时提醒你。",
    empty: "还没有常看的标的。",
  },
};

export function AutoRulesSection() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.rules.auto(),
    queryFn: ({ signal }) => apiFetch<AutoRuleDto[]>("/api/auto-rules", { signal }),
  });
  const channelsQuery = useNotificationChannels();
  const save = useMutation({
    mutationFn: ({ kind, ...patch }: Partial<AutoRuleDto> & { kind: AutoRuleKind }) =>
      apiFetch<AutoRuleDto>(`/api/auto-rules/${kind}`, { method: "PATCH", json: patch }),
    onSuccess: (updated) => {
      queryClient.setQueryData<AutoRuleDto[]>(queryKeys.rules.auto(), (rows) =>
        rows?.map((row) => (row.kind === updated.kind ? updated : row)),
      );
      void queryClient.invalidateQueries({
        queryKey: updated.kind === "market" ? queryKeys.market.alerts() : queryKeys.hot.radar(),
      });
    },
    onError: (error) => toast.error(`保存失败：${error.message}`),
  });

  if (query.isPending) return <SectionLoadingState label="自动规则" />;
  if (query.isError)
    return (
      <SectionErrorState
        label="自动规则"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  const channels = channelsQuery.data?.filter((channel) => channel.enabled) ?? [];

  return (
    <Card>
      <CardHeader className="space-y-1">
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" />
          自动规则
        </CardTitle>
        <CardDescription>根据最近的阅读、收藏和浏览记录推荐。</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        {(["hot", "market"] as const).map((kind) => {
          const rule = query.data.find((row) => row.kind === kind);
          if (!rule) return null;
          const { title, description, empty } = KINDS[kind];
          const selected = channels.filter((channel) => rule.channelIds.includes(channel.id));
          return (
            <section key={kind} aria-label={`${title}自动规则`} className="space-y-3 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <h3 className="text-sm font-medium">{title}</h3>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
                <Switch
                  checked={rule.enabled}
                  disabled={
                    save.isPending || (kind === "market" && !rule.enabled && channels.length === 0)
                  }
                  ariaLabel={`启用${title}自动规则`}
                  onCheckedChange={(enabled) =>
                    save.mutate({
                      kind,
                      enabled,
                      ...(kind === "market" && enabled && selected.length === 0
                        ? { channelIds: channels.map((channel) => channel.id) }
                        : {}),
                    })
                  }
                />
              </div>

              {kind === "hot" && !rule.enabled && (
                <p className="text-xs text-muted-foreground">
                  重新开启会沿用上次保存的 AI 和外部检索授权。
                  {selected.length > 0 &&
                    `已选通知渠道：${selected.map((channel) => channel.name).join("、")}。`}
                </p>
              )}
              {rule.enabled && (rule.interests.length > 0 || rule.excluded.length > 0) && (
                <details className="space-y-3 text-sm">
                  <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                    {kind === "hot" ? "管理推荐兴趣" : "关注的标的"}
                  </summary>
                  {kind === "hot" && rule.interests.length === 0 && (
                    <p className="text-xs text-muted-foreground">{empty}</p>
                  )}
                  {rule.interests.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5">
                      {rule.interests.map((interest) => (
                        <li
                          key={interest.value}
                          className="inline-flex items-center gap-1.5 rounded-lg border bg-background py-1 pl-2.5 pr-1 text-xs"
                        >
                          <span className="font-medium">{interest.label}</span>
                          {interest.thresholdPct !== undefined && (
                            <span className="text-muted-foreground">±{interest.thresholdPct}%</span>
                          )}
                          <button
                            type="button"
                            disabled={save.isPending}
                            aria-label={`移除 ${interest.label}`}
                            title="移除，以后不再加入"
                            onClick={() =>
                              save.mutate({ kind, excluded: [...rule.excluded, interest.value] })
                            }
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            <X className="size-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {rule.excluded.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={save.isPending}
                      onClick={() => save.mutate({ kind, excluded: [] })}
                    >
                      <RotateCcw className="size-3.5" />
                      恢复移除的 {rule.excluded.length} 项
                    </Button>
                  )}
                </details>
              )}
              {rule.enabled && kind === "market" && rule.interests.length === 0 && (
                <p className="text-xs text-muted-foreground">{empty}</p>
              )}
              {rule.enabled && channels.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5 text-xs text-muted-foreground">推送到</span>
                  {channels.map((channel) => {
                    const active = rule.channelIds.includes(channel.id);
                    return (
                      <button
                        key={channel.id}
                        type="button"
                        aria-pressed={active}
                        disabled={
                          save.isPending || (kind === "market" && active && selected.length === 1)
                        }
                        onClick={() =>
                          save.mutate({
                            kind,
                            channelIds: (active
                              ? selected.filter((item) => item.id !== channel.id)
                              : [...selected, channel]
                            ).map((item) => item.id),
                          })
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          active
                            ? "border-primary bg-primary/15 font-medium text-foreground"
                            : "border-border bg-background text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {channel.name}
                      </button>
                    );
                  })}
                </div>
              )}
              {channelsQuery.isSuccess && channels.length === 0 && kind === "market" && (
                <p className="text-xs text-muted-foreground">
                  先在「通知渠道」中添加一个渠道，才能开启推送。
                </p>
              )}
              {kind === "hot" && rule.enabled && (
                <>
                  {channelsQuery.isSuccess && selected.length === 0 && (
                    <p className="text-xs text-muted-foreground">未选择通知渠道，仅在站内展示。</p>
                  )}
                  {selected.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      所选渠道会收到标题、推荐理由或 AI 解读和链接。渠道变更立即生效。
                    </p>
                  )}
                  {channelsQuery.isError && (
                    <SectionErrorState
                      label="通知渠道"
                      error={channelsQuery.error}
                      onRetry={() => void channelsQuery.refetch()}
                    />
                  )}
                  <RadarSettings hasChannel={selected.length > 0} />
                </>
              )}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
