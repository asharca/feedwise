"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/motion/card";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { Switch } from "@/components/motion/switch";
import { Segmented } from "@/components/ui/segmented";
import { AnimatedDropdown } from "@/components/motion/animated-dropdown";
import { SettingRow } from "@/components/settings/setting-row";
import { SectionErrorState, SectionLoadingState } from "@/components/settings/section-state";
import { fetchLlmJson } from "@/components/settings/api-helpers";
import type { LlmConfig, LlmModelItem } from "@/components/settings/types";
import { queryKeys } from "@/lib/query/keys";

interface LlmDraft {
  enabled?: boolean;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  format?: "openai" | "anthropic";
  autoSummarize?: boolean;
  autoTag?: boolean;
}

export function SmartDigestSection() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<LlmDraft>({});

  const llmQuery = useQuery({
    queryKey: queryKeys.settings.llm(),
    queryFn: () => fetchLlmJson<LlmConfig>("/api/email/llm/config"),
  });

  const modelsMutation = useMutation({
    mutationFn: (payload: { baseUrl: string; apiKey?: string; format: "openai" | "anthropic" }) =>
      fetchLlmJson<{ ok?: boolean; models?: LlmModelItem[] }>("/api/email/llm/models", {
        method: "POST",
        json: payload,
      }),
    onSuccess: (res) => {
      const count = res.models?.length ?? 0;
      if (count === 0) {
        toast.warning("接口未返回可用模型");
      } else {
        toast.success(`已加载 ${count} 个模型`);
      }
    },
    onError: (err) => {
      toast.error(err instanceof Error ? `加载模型失败：${err.message}` : "加载模型失败");
    },
  });

  const saveMutation = useMutation({
    mutationFn: (payload: {
      enabled: boolean;
      baseUrl: string;
      apiKey?: string;
      model: string;
      format: "openai" | "anthropic";
      autoSummarize: boolean;
      autoTag: boolean;
    }) => fetchLlmJson<{ ok: boolean }>("/api/email/llm/config", { method: "PUT", json: payload }),
    onSuccess: (_res, vars) => {
      toast.success("AI 配置已保存");
      setDraft({});
      queryClient.setQueryData<LlmConfig>(queryKeys.settings.llm(), (prev) => ({
        enabled: vars.enabled,
        baseUrl: vars.baseUrl,
        model: vars.model,
        format: vars.format,
        autoSummarize: vars.autoSummarize,
        autoTag: vars.autoTag,
        apiKeyMask: vars.apiKey
          ? vars.apiKey.length >= 8
            ? `${vars.apiKey.slice(0, 4)}…${vars.apiKey.slice(-4)}`
            : "•••"
          : (prev?.apiKeyMask ?? ""),
      }));
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "保存 AI 配置失败");
    },
  });

  const testMutation = useMutation({
    mutationFn: (payload: {
      baseUrl: string;
      apiKey?: string;
      model: string;
      format: "openai" | "anthropic";
    }) => fetchLlmJson<{ ok: boolean }>("/api/email/llm/test", { method: "POST", json: payload }),
    onSuccess: () => {
      toast.success("LLM 连接测试成功");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? `连接测试失败：${err.message}` : "连接测试失败");
    },
  });

  if (llmQuery.isPending) {
    return <SectionLoadingState label="AI / 智能摘要设置" />;
  }

  if (llmQuery.isError || !llmQuery.data) {
    return (
      <SectionErrorState
        label="AI / 智能摘要设置"
        error={llmQuery.error ?? new Error("未返回配置数据")}
        onRetry={() => void llmQuery.refetch()}
      />
    );
  }

  const config = llmQuery.data;
  const enabled = draft.enabled ?? config.enabled;
  const baseUrl = draft.baseUrl ?? config.baseUrl;
  const apiKey = draft.apiKey ?? "";
  const model = draft.model ?? config.model;
  const format = draft.format ?? config.format;
  const autoSummarize = draft.autoSummarize ?? config.autoSummarize;
  const autoTag = draft.autoTag ?? config.autoTag;
  const keyMask = config.apiKeyMask;

  const models = modelsMutation.data?.models ?? [];
  const modelsLoaded = modelsMutation.isSuccess;

  function handleSave() {
    saveMutation.mutate({
      enabled,
      baseUrl,
      apiKey: apiKey || undefined,
      model,
      format,
      autoSummarize,
      autoTag,
    });
  }

  function handleTest() {
    testMutation.mutate({
      baseUrl,
      apiKey: apiKey || undefined,
      model,
      format,
    });
  }

  function handleLoadModels() {
    if (!baseUrl.trim()) {
      toast.error("请先填写 API Base URL");
      return;
    }
    modelsMutation.mutate({
      baseUrl,
      apiKey: apiKey || undefined,
      format,
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>智能摘要与 AI（Beta）</CardTitle>
        <CardDescription>
          启用后可使用你自己的模型接口进行摘要聚类、文章自动总结、自动打标和智能分组。默认关闭。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="divide-y divide-border">
          <SettingRow
            title="启用 AI 摘要聚类"
            description="发送邮件摘要前按主题分组并排序"
            control={
              <Switch
                checked={enabled}
                onCheckedChange={(v) => setDraft((prev) => ({ ...prev, enabled: v }))}
                ariaLabel="启用 AI 摘要聚类"
              />
            }
          />
          <SettingRow
            title="打开文章时自动生成总结"
            description="阅读文章时自动运行 AI 总结；关闭后仍可手动触发"
            control={
              <Switch
                checked={autoSummarize}
                onCheckedChange={(v) => setDraft((prev) => ({ ...prev, autoSummarize: v }))}
                disabled={!enabled}
                ariaLabel="打开文章时自动生成总结"
              />
            }
          />
          <SettingRow
            title="后台自动为文章打标签"
            description="后台任务每 5 分钟为最近未打标的文章自动归类（每次最多 20 篇）"
            control={
              <Switch
                checked={autoTag}
                onCheckedChange={(v) => setDraft((prev) => ({ ...prev, autoTag: v }))}
                disabled={!enabled}
                ariaLabel="后台自动为文章打标签"
              />
            }
          />
        </div>
        <div className="space-y-3">
          <label className="block">
            <span className="block text-xs text-muted-foreground mb-1">API 格式</span>
            <Segmented
              options={[
                { value: "openai", label: "OpenAI 兼容" },
                { value: "anthropic", label: "Anthropic" },
              ]}
              value={format}
              onChange={(v) => {
                setDraft((prev) => ({ ...prev, format: v }));
                modelsMutation.reset();
              }}
              aria-label="API 格式"
            />
          </label>
          <label className="block">
            <span className="block text-xs text-muted-foreground mb-1">API Base URL</span>
            <Input
              type="url"
              value={baseUrl}
              onChange={(value) => {
                setDraft((prev) => ({ ...prev, baseUrl: value }));
                modelsMutation.reset();
              }}
              placeholder={
                format === "anthropic"
                  ? "https://api.anthropic.com/v1"
                  : "https://api.openai.com/v1"
              }
            />
          </label>
          <label className="block">
            <span className="block text-xs text-muted-foreground mb-1">
              API Key {keyMask && <span>· 已保存：{keyMask}</span>}
            </span>
            <Input
              type="password"
              value={apiKey}
              onChange={(value) => setDraft((prev) => ({ ...prev, apiKey: value }))}
              placeholder={
                keyMask ? "已设置，留空保持不变" : format === "anthropic" ? "sk-ant-..." : "sk-..."
              }
              autoComplete="off"
            />
          </label>
          <label className="block">
            <span className="block text-xs text-muted-foreground mb-1">模型名称</span>
            <div className="flex gap-1.5">
              <Input
                type="text"
                value={model}
                onChange={(value) => setDraft((prev) => ({ ...prev, model: value }))}
                placeholder={format === "anthropic" ? "claude-3-5-sonnet-20241022" : "gpt-4o-mini"}
                list={modelsLoaded ? "llm-models-datalist" : undefined}
                className="flex-1"
              />
              {modelsLoaded ? (
                <AnimatedDropdown
                  ariaLabel="选择模型"
                  align="end"
                  menuWidth={280}
                  value={draft.model ?? llmQuery.data?.model ?? ""}
                  onValueChange={(model) => setDraft((prev) => ({ ...prev, model }))}
                  initialFocus="selected"
                  indicatorPosition="end"
                  contentClassName="max-h-72 overflow-y-auto"
                  triggerClassName="press h-10 shrink-0 gap-1 rounded-full px-3.5 text-xs transition-colors hover:border-border-strong"
                  trigger="选择"
                  items={
                    models.length === 0
                      ? [
                          {
                            id: "none",
                            label: "暂无模型",
                            textValue: "暂无模型",
                            disabled: true,
                            onSelect: () => {},
                          },
                        ]
                      : models.map((m) => ({
                          id: m.id,
                          kind: "option" as const,
                          value: m.id,
                          label: <span className="font-mono text-xs">{m.id}</span>,
                          textValue: m.id,
                        }))
                  }
                />
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className=" shrink-0"
                  onClick={handleLoadModels}
                  disabled={modelsMutation.isPending || !baseUrl}
                  title="从配置的接口拉取 /v1/models 列表"
                >
                  {modelsMutation.isPending ? "加载中…" : "拉取模型"}
                </Button>
              )}
            </div>
            {modelsLoaded && (
              <datalist id="llm-models-datalist">
                {models.map((m) => (
                  <option key={m.id} value={m.id} />
                ))}
              </datalist>
            )}
          </label>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" onClick={handleSave} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "保存中…" : "保存"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleTest}
            disabled={testMutation.isPending || !baseUrl || !model}
          >
            {testMutation.isPending ? "测试中…" : "测试连接"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
