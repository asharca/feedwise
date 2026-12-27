"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { Switch } from "@/components/motion/switch";
import { fetchLlmJson } from "@/components/settings/api-helpers";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import { SettingRow } from "@/components/settings/setting-row";
import type { LlmConfig } from "@/components/settings/types";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { defaults, radarSettings, type RadarSettings as Settings } from "@/lib/radar/types";
import { toast } from "@/lib/toast";

const limits = [0, 1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));
const editions = [
  ["morning", "早报"],
  ["evening", "晚报"],
] as const;

export function RadarSettings() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.settings.radar(),
    queryFn: ({ signal }) => apiFetch<Settings>("/api/radar/settings", { signal }),
  });
  const llm = useQuery({
    queryKey: queryKeys.settings.llm(),
    queryFn: () => fetchLlmJson<LlmConfig>("/api/email/llm/config"),
  });
  const [draft, setDraft] = useState<Partial<Settings>>({});
  const save = useMutation({
    mutationFn: (json: Settings) =>
      apiFetch<Settings>("/api/radar/settings", { method: "PUT", json }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.settings.radar(), saved);
      void queryClient.invalidateQueries({ queryKey: queryKeys.hot.radar() });
      setDraft({});
      toast.success("个性化热点设置已保存");
    },
    onError: (error) => toast.error(`保存失败：${error.message}`),
  });

  if (query.isPending) return <SectionLoadingState label="个性化热点" />;
  if (!query.data)
    return (
      <SectionErrorState
        label="个性化热点"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );

  const settings = { ...query.data, ...draft };
  const ready = llm.data?.enabled && llm.data.apiKeyMask && llm.data.model && llm.data.baseUrl;
  const change = (patch: Partial<Settings>) => setDraft((old) => ({ ...old, ...patch }));

  function submit() {
    const topics = [...new Set(settings.topics.map((topic) => topic.trim()).filter(Boolean))];
    const parsed = radarSettings.safeParse({
      ...settings,
      topics,
      timeZone: settings.timeZone.trim(),
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0].path[0];
      toast.error(
        field === "topics"
          ? "最多填写 12 个关注方向，每个不超过 80 个字符。"
          : field === "timeZone"
            ? "请填写有效的时区，例如 Asia/Shanghai。"
            : "请检查简报和免打扰时间。",
      );
      return;
    }
    save.mutate(parsed.data);
  }

  return (
    <form
      aria-label="个性化热点设置"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="rounded-xl border bg-muted/20 px-4 pb-4"
    >
      <fieldset disabled={save.isPending} className="min-w-0 divide-y divide-border/60">
        <SettingRow
          title="关注方向"
          description="每行一个，最多 12 个，每个不超过 80 个字符。留空时根据阅读兴趣筛选。"
          stacked
        >
          <Textarea
            aria-label="关注方向"
            placeholder={"例如：开源推理模型\n固态电池量产"}
            value={settings.topics.join("\n")}
            onChange={(event) => change({ topics: event.target.value.split("\n") })}
          />
        </SettingRow>
        <SettingRow
          title="外部检索与订阅源推荐"
          description="开启后，定期向 Google 新闻和 Hacker News Algolia 检索。只发送你在上方主动填写的方向，不发送阅读记录或推断出的兴趣。还会访问相关媒体网站，查找并验证可订阅的 RSS 源。"
          control={
            <Switch
              ariaLabel="外部检索与订阅源推荐"
              checked={settings.search}
              onCheckedChange={(search) => change({ search })}
            />
          }
        />
        <SettingRow
          title="AI 解读"
          description={
            <>
              开启后，系统会访问原文并提取正文。报道标题、来源、摘要或正文片段、匹配的兴趣话题和上次解读会发送给你配置的模型服务商。使用你的
              API Key，可能产生费用。
              {!ready && !llm.isPending && "请先在「智能摘要」中配置并启用自己的模型和 API Key。"}
            </>
          }
          control={
            <Switch
              ariaLabel="AI 解读"
              checked={settings.ai}
              disabled={!settings.ai && !ready}
              onCheckedChange={(ai) => change({ ai, instant: ai && settings.instant })}
            />
          }
        />
        {llm.isError && (
          <SectionErrorState label="AI 配置" error={llm.error} onRetry={() => void llm.refetch()} />
        )}
        <SettingRow
          title="每日通知上限"
          description="简报与即时提醒合计，间隔至少 90 分钟。设为 0 时仅在站内展示。关闭通知不会停用已授权的 AI 解读或外部检索。"
          control={
            <Segmented
              aria-label="每日通知上限"
              value={String(settings.dailyLimit)}
              options={limits}
              className="[&_[role=tab]]:px-2.5"
              onChange={(value) => change({ dailyLimit: Number(value) })}
            />
          }
        />
        <div className="space-y-3 py-4">
          <div className="flex flex-wrap items-end gap-2">
            <Input
              label="时区"
              placeholder="Asia/Shanghai"
              className="min-w-0 flex-1 basis-40"
              value={settings.timeZone}
              onChange={(timeZone) => change({ timeZone })}
              required
              maxLength={64}
            />
            <Button
              variant="outline"
              size="sm"
              className="mb-1.5"
              onClick={() => change({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
            >
              使用本机时区
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="免打扰开始"
              type="time"
              required
              value={settings.quietStart}
              onChange={(quietStart) => change({ quietStart })}
            />
            <Input
              label="免打扰结束"
              type="time"
              required
              value={settings.quietEnd}
              onChange={(quietEnd) => change({ quietEnd })}
            />
          </div>
          <p className="text-xs text-muted-foreground">免打扰可跨夜，起止相同表示全天允许通知。</p>
        </div>
        <SettingRow
          title="定时简报"
          description="每期最多 4 条，没有值得推送的新内容时跳过。"
          stacked
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {editions.map(([field, label]) => (
              <div key={field} className="min-w-0 space-y-2">
                <Switch
                  label={label}
                  checked={settings[field] !== null}
                  onCheckedChange={(enabled) =>
                    change({ [field]: enabled ? (query.data[field] ?? defaults[field]) : null })
                  }
                />
                {settings[field] !== null && (
                  <Input
                    type="time"
                    aria-label={`${label}时间`}
                    required
                    value={settings[field]}
                    onChange={(time) => change({ [field]: time })}
                  />
                )}
              </div>
            ))}
          </div>
        </SettingRow>
        <SettingRow
          title="即时提醒"
          description="需开启 AI 解读。仅当事件紧急、与你高度相关且有多个来源佐证时才即时提醒，仍受免打扰和每日上限约束。"
          control={
            <Switch
              ariaLabel="即时提醒"
              checked={settings.instant}
              disabled={!settings.instant && (!settings.ai || !ready)}
              onCheckedChange={(instant) => change({ instant })}
            />
          }
        />
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
          {settings.dailyLimit === 0 && (
            <span className="mr-auto text-xs text-muted-foreground">仅在站内展示</span>
          )}
          <Button type="submit" size="sm" disabled={!Object.keys(draft).length || save.isPending}>
            {save.isPending ? "正在保存…" : "保存个性化设置"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
