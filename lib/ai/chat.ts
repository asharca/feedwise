import { callChatWithTools, type LlmChatMessage } from "@/lib/digest/llm-chat";
import { withLlmRetry } from "@/lib/digest/llm-client";
import type { LlmConfig } from "@/lib/digest/llm-config";
import { getRsshubBaseUrl } from "@/lib/feeds/rsshub";
import {
  createChatTools,
  type ChatToolActivity,
  type ChatToolRuntime,
  type CitedArticle,
  type MutatedDomain,
} from "@/lib/ai/chat-tools";

const MAX_TOOL_ROUNDS = 6;
const MAX_HISTORY_MESSAGES = 20;

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AiChatResult {
  reply: string;
  articles: CitedArticle[];
  activities: ChatToolActivity[];
  mutatedDomains: MutatedDomain[];
}

export function buildAiChatSystemPrompt(rsshubBaseUrl: string): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    `你是 Feedwise 的 AI 阅读与订阅助手（今天日期：${today}）。`,
    "你可以帮助用户检索与总结订阅文章、查看热榜趋势、管理文章状态，以及从 RSSHub 或任意 RSS/Atom 链接添加订阅。",
    `当前配置的 RSSHub 实例地址为：${rsshubBaseUrl}。`,
    "",
    "使用工具的准则：",
    "1. 当用户想添加某平台或网站的订阅（尤其是 RSSHub 源）时，先调用 `search_rsshub_routes` 查询可用路由和参数格式（查看 `path`、`example`、`parameters`），不要凭记忆乱猜路由。",
    "2. 如果路由无需额外必填参数、或用户已给出明确对象（如用户名/ID/分类/榜单），直接调用 `subscribe_feed` 帮用户添加订阅（传入 RSSHub 路径如 `/github/trending/daily/any` 或完整 URL），并在需要时放入合适文件夹。",
    "3. 如果路由缺少必须的参数（如具体的 B 站 UID、微博 UID、GitHub 仓库名），先展示找到的候选路由和示例，简明询问用户想订阅的具体目标后再添加。",
    "4. 如果 `subscribe_feed` 返回抓取失败，结合错误信息说明原因或尝试修正参数。",
    "5. 当用户询问近期订阅内容、某主题进展或文章细节时，优先使用 `search_articles`、`list_recent_articles`、`get_article` 获取真实数据后再回答，不要编造不存在的文章。",
    "6. 默认使用简洁清晰的中文回复，直接给出结论、已执行的操作结果或下一步建议。",
  ].join("\n");
}

export async function runAiChat(
  userId: string,
  history: ConversationTurn[],
  llmConfig: LlmConfig,
  deps?: {
    chat?: typeof callChatWithTools;
    tools?: ChatToolRuntime;
    rsshubBaseUrl?: string;
  },
): Promise<AiChatResult> {
  const chatFn = deps?.chat ?? callChatWithTools;
  const tools = deps?.tools ?? createChatTools(userId);
  const system = buildAiChatSystemPrompt(deps?.rsshubBaseUrl ?? getRsshubBaseUrl());

  const messages: LlmChatMessage[] = history
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content }));

  let finalReply = "";

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await withLlmRetry(() =>
      chatFn(llmConfig, {
        system,
        messages,
        tools: tools.definitions,
      }),
    );

    if (response.toolCalls.length === 0) {
      finalReply = response.content;
      break;
    }

    messages.push({
      role: "assistant",
      content: response.content,
      toolCalls: response.toolCalls,
    });

    for (const tc of response.toolCalls) {
      const outcome = await tools.execute(tc.name, tc.arguments);
      messages.push({
        role: "tool",
        toolCallId: tc.id,
        name: tc.name,
        content: outcome.content,
        isError: outcome.isError,
      });
    }

    // If this was the final tool round, request one closing text summary without tools.
    if (round === MAX_TOOL_ROUNDS - 1) {
      const closing = await withLlmRetry(() =>
        chatFn(llmConfig, {
          system,
          messages,
        }),
      );
      finalReply = closing.content;
    }
  }

  return {
    reply: finalReply || "已完成操作。",
    articles: tools.getCitedArticles(),
    activities: tools.getActivities(),
    mutatedDomains: tools.getMutatedDomains(),
  };
}
