"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/motion/button";
import { Switch } from "@/components/motion/switch";
import { fetchLlmJson } from "@/components/settings/api-helpers";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import { SettingRow } from "@/components/settings/setting-row";
import type { LlmConfig } from "@/components/settings/types";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { radarSettings, type RadarSettings as Settings } from "@/lib/radar/types";
import { toast } from "@/lib/toast";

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
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings.interests() });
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
    const parsed = radarSettings.safeParse({ ...settings, topics });
    if (!parsed.success) {
      toast.error("最多填写 12 个关注方向，每个不超过 80 个字符。");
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
        <SettingRow title="关注方向" description="每行一个，留空时根据阅读兴趣推荐。" stacked>
          <Textarea
            aria-label="关注方向"
            placeholder={"例如：开源推理模型\n固态电池量产"}
            value={settings.topics.join("\n")}
            onChange={(event) => change({ topics: event.target.value.split("\n") })}
          />
        </SettingRow>
        <SettingRow
          title="外部检索与订阅源推荐"
          description="仅将填写的方向发给 Google 新闻和 Hacker News（Algolia），并访问相关网站查找订阅源。不会发送阅读记录。"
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
              {ready || settings.ai
                ? "将报道标题、来源、原文片段或摘要、相关兴趣和上次解读发给你的模型服务商，可能产生费用。"
                : !llm.isPending && "请先在「摘要与 AI → 智能摘要」中启用模型。"}
            </>
          }
          control={
            <Switch
              ariaLabel="AI 解读"
              checked={settings.ai}
              disabled={!settings.ai && !ready}
              onCheckedChange={(ai) => change({ ai })}
            />
          }
        />
        {llm.isError && (
          <SectionErrorState label="AI 配置" error={llm.error} onRetry={() => void llm.refetch()} />
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3">
          <Button type="submit" size="sm" disabled={!Object.keys(draft).length || save.isPending}>
            {save.isPending ? "正在保存…" : "保存个性化设置"}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
