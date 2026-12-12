import { describe, expect, it } from "vitest";
import {
  buildAnthropicChatBody,
  buildOpenAiChatBody,
  parseAnthropicChatResponse,
  parseOpenAiChatResponse,
} from "@/lib/digest/llm-chat";
import type { LlmClientConfig } from "@/lib/digest/llm-client";

const openAiConfig: LlmClientConfig = {
  baseUrl: "https://api.openai.com/v1",
  apiKey: "sk-test",
  model: "gpt-4o-mini",
  format: "openai",
};

const anthropicConfig: LlmClientConfig = {
  baseUrl: "https://api.anthropic.com/v1",
  apiKey: "sk-ant-test",
  model: "claude-sonnet-4-5",
  format: "anthropic",
};

describe("llm-chat OpenAI formatting", () => {
  it("serializes tool definitions, assistant tool_calls, and tool results", () => {
    const body = buildOpenAiChatBody(openAiConfig, {
      system: "Be helpful",
      tools: [
        {
          name: "search_rsshub_routes",
          description: "Search routes",
          parameters: { type: "object", properties: { query: { type: "string" } } },
        },
      ],
      messages: [
        { role: "user", content: "订阅 github 热门" },
        {
          role: "assistant",
          content: "",
          toolCalls: [{ id: "call_1", name: "search_rsshub_routes", arguments: { query: "github" } }],
        },
        { role: "tool", toolCallId: "call_1", name: "search_rsshub_routes", content: "{\"routes\":[]}" },
      ],
    });

    expect(body.tools).toHaveLength(1);
    expect(body.tool_choice).toBe("auto");
    const msgs = body.messages as Array<Record<string, unknown>>;
    expect(msgs[0]).toEqual({ role: "system", content: "Be helpful" });
    expect(msgs[2]).toMatchObject({
      role: "assistant",
      content: null,
      tool_calls: [
        {
          id: "call_1",
          type: "function",
          function: { name: "search_rsshub_routes", arguments: "{\"query\":\"github\"}" },
        },
      ],
    });
    expect(msgs[3]).toEqual({
      role: "tool",
      tool_call_id: "call_1",
      content: "{\"routes\":[]}",
    });
  });

  it("parses OpenAI tool calls with string JSON arguments", () => {
    const res = parseOpenAiChatResponse({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              {
                id: "call_abc",
                function: {
                  name: "subscribe_feed",
                  arguments: "{\"url\":\"/github/trending/daily/any\",\"folder\":\"开发\"}",
                },
              },
            ],
          },
        },
      ],
    });

    expect(res.content).toBe("");
    expect(res.toolCalls).toEqual([
      {
        id: "call_abc",
        name: "subscribe_feed",
        arguments: { url: "/github/trending/daily/any", folder: "开发" },
      },
    ]);
  });
});

describe("llm-chat Anthropic formatting", () => {
  it("groups consecutive tool results into a single user message", () => {
    const body = buildAnthropicChatBody(anthropicConfig, {
      system: "Sys",
      messages: [
        { role: "user", content: "hi" },
        {
          role: "assistant",
          content: "checking",
          toolCalls: [
            { id: "t1", name: "list_feeds", arguments: {} },
            { id: "t2", name: "get_hot_trending", arguments: {} },
          ],
        },
        { role: "tool", toolCallId: "t1", name: "list_feeds", content: "{}" },
        { role: "tool", toolCallId: "t2", name: "get_hot_trending", content: "{}", isError: true },
      ],
    });

    const msgs = body.messages as Array<{ role: string; content: unknown }>;
    expect(msgs).toHaveLength(3);
    expect(msgs[2]?.role).toBe("user");
    expect(msgs[2]?.content).toEqual([
      { type: "tool_result", tool_use_id: "t1", content: "{}" },
      { type: "tool_result", tool_use_id: "t2", content: "{}", is_error: true },
    ]);
  });

  it("parses Anthropic text + tool_use blocks", () => {
    const res = parseAnthropicChatResponse({
      content: [
        { type: "text", text: "我来帮你查一下路由。" },
        {
          type: "tool_use",
          id: "toolu_1",
          name: "search_rsshub_routes",
          input: { query: "bilibili" },
        },
      ],
    });

    expect(res.content).toBe("我来帮你查一下路由。");
    expect(res.toolCalls).toEqual([
      { id: "toolu_1", name: "search_rsshub_routes", arguments: { query: "bilibili" } },
    ]);
  });
});
