"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/motion/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/motion/card";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import { SettingRow } from "@/components/settings/setting-row";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Segmented } from "@/components/ui/segmented";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import {
  EXPIRY_DAYS,
  PICK_COUNTS,
  type ReadingOverview,
  type ReadingSettings,
} from "@/lib/reading/settings";
import { toast } from "@/lib/toast";

type ExpiryDays = (typeof EXPIRY_DAYS)[number];

const PICK_OPTIONS = PICK_COUNTS.map((count) => ({ value: String(count), label: `${count} 篇` }));
const EXPIRY_OPTIONS = [
  { value: "off", label: "关闭" },
  ...EXPIRY_DAYS.map((days) => ({ value: String(days), label: `${days} 天` })),
];

export function ReadingSection() {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<ExpiryDays | null>(null);
  const query = useQuery({
    queryKey: queryKeys.settings.reading(),
    queryFn: ({ signal }) => apiFetch<ReadingOverview>("/api/reading", { signal }),
  });

  function applied(overview: ReadingOverview) {
    queryClient.setQueryData(queryKeys.settings.reading(), overview);
    for (const queryKey of [queryKeys.articles.all, queryKeys.feeds.all, queryKeys.dashboard.all])
      void queryClient.invalidateQueries({ queryKey });
  }
  const save = useMutation({
    mutationFn: (patch: Partial<ReadingSettings>) =>
      apiFetch<ReadingOverview>("/api/reading", { method: "PATCH", json: patch }),
    onSuccess: applied,
    onError: (error) => toast.error(`保存失败：${error.message}`),
    onSettled: () => setConfirming(null),
  });
  const restore = useMutation({
    mutationFn: () => apiFetch<ReadingOverview>("/api/reading/restore", { method: "POST" }),
    onSuccess: (overview) => {
      applied(overview);
      toast.success("已恢复为未读");
    },
    onError: (error) => toast.error(`恢复失败：${error.message}`),
  });

  if (query.isPending) return <SectionLoadingState label="阅读设置" />;
  if (query.isError)
    return (
      <SectionErrorState
        label="阅读设置"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  const { picksPerDay, expireUnreadDays, archived, expirable } = query.data;
  const busy = save.isPending || restore.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>阅读</CardTitle>
        <CardDescription>控制每天要看的量</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <SettingRow
          title="今日精选"
          description="首页每天挑出的篇数。调多立即补足，调少从明天起生效"
          control={
            <Segmented
              value={String(picksPerDay)}
              options={PICK_OPTIONS}
              disabled={busy}
              onChange={(value) =>
                save.mutate({ picksPerDay: Number(value) as ReadingSettings["picksPerDay"] })
              }
              aria-label="今日精选篇数"
            />
          }
        />
        <SettingRow
          title="未读自动归档"
          description="超过期限仍未读的文章不再计入未读，仍可在列表和搜索中找到。收藏的不受影响"
          control={
            <Segmented
              value={expireUnreadDays === null ? "off" : String(expireUnreadDays)}
              options={EXPIRY_OPTIONS}
              disabled={busy}
              onChange={(value) =>
                value === "off"
                  ? save.mutate({ expireUnreadDays: null })
                  : setConfirming(Number(value) as ExpiryDays)
              }
              aria-label="未读自动归档期限"
            />
          }
        />
        {archived > 0 && (
          <SettingRow
            title={`已归档 ${archived.toLocaleString("zh-CN")} 篇`}
            description="恢复后全部变回未读，并关闭自动归档"
            control={
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => restore.mutate()}
              >
                <RotateCcw className="size-3.5" />
                {restore.isPending ? "恢复中…" : "恢复为未读"}
              </Button>
            }
          />
        )}
      </CardContent>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={`归档超过 ${confirming ?? ""} 天的未读？`}
        description={`现在会归档 ${(confirming ? expirable[confirming] : 0).toLocaleString("zh-CN")} 篇，之后每小时自动处理。收藏的文章不受影响，随时可以恢复。`}
        confirmLabel="开启"
        loading={save.isPending}
        onConfirm={() => confirming && save.mutate({ expireUnreadDays: confirming })}
      />
    </Card>
  );
}
