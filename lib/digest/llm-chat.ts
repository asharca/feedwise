import {
  LlmHttpError,
  LlmParseError,
  LlmRateLimitError,
  LlmTimeoutError,
  type LlmClientConfig,
} from "@/lib/digest/llm-client";

const CHAT_TIMEOUT_MS = 45_000;

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type LlmChatMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: LlmToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string; isError?: boolean };

export interface CallChatWithToolsInput {
  system: string;
  messages: LlmChatMessage[];
  tools?: LlmToolDefinition[];
  temperature?: number;
}

export interface LlmChatResponse {
  content: string;
  toolCalls: LlmToolCall[];
}

function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export function buildOpenAiChatBody(config: LlmClientConfig, input: CallChatWithToolsInput) {
  const messages: unknown[] = [{ role: "system", content: input.system }];

  for (const msg of input.messages) {
    if (msg.role === "user") {
      messages.push({ role: "user", content: msg.content });
    } else if (msg.role === "assistant") {
      const entry: Record<string, unknown> = {
        role: "assistant",
        content: msg.content || (msg.toolCalls?.length ? null : ""),
      };
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        entry.tool_calls = msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: "function",
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments),
          },
        }));
      }
      messages.push(entry);
    } else {
      messages.push({
        role: "tool",
        tool_call_id: msg.toolCallId,
        content: msg.content,
      });
    }
  }

  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: input.temperature ?? 0.3,
  };

  if (input.tools && input.tools.length > 0) {
    body.tools = input.tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }));
    body.tool_choice = "auto";
  }

  return body;
}

export function buildAnthropicChatBody(config: LlmClientConfig, input: CallChatWithToolsInput) {
  const messages: Array<{ role: "user" | "assistant"; content: string | unknown[] }> = [];

  for (const msg of input.messages) {
    if (msg.role === "user") {
      messages.push({ role: "user", content: msg.content });
    } else if (msg.role === "assistant") {
      if (msg.toolCalls && msg.toolCalls.length > 0) {
        const blocks: unknown[] = [];
        if (msg.content) blocks.push({ type: "text", text: msg.content });
        for (const tc of msg.toolCalls) {
          blocks.push({
            type: "tool_use",
            id: tc.id,
            name: tc.name,
            input: tc.arguments,
          });
        }
        messages.push({ role: "assistant", content: blocks });
      } else {
        messages.push({ role: "assistant", content: msg.content });
      }
    } else {
      // Anthropic requires consecutive tool_result blocks to be grouped inside a single user turn.
      const toolResultBlock: Record<string, unknown> = {
        type: "tool_result",
        tool_use_id: msg.toolCallId,
        content: msg.content,
      };
      if (msg.isError) toolResultBlock.is_error = true;

      const last = messages[messages.length - 1];
      if (last && last.role === "user" && Array.isArray(last.content)) {
        last.content.push(toolResultBlock);
      } else {
        messages.push({ role: "user", content: [toolResultBlock] });
      }
    }
  }

  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: 4096,
    system: input.system,
    messages,
    temperature: input.temperature ?? 0.3,
  };

  if (input.tools && input.tools.length > 0) {
    body.tools = input.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.parameters,
    }));
  }

  return body;
}

export function parseOpenAiChatResponse(json: unknown): LlmChatResponse {
  const typed = json as {
    error?: { message?: string };
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }> | null;
        tool_calls?: Array<{
          id?: string;
          function?: { name?: string; arguments?: unknown };
        }>;
      };
    }>;
  };

  if (typed.error && typeof typed.error.message === "string") {
    throw new LlmParseError(`Upstream error: ${typed.error.message}`, JSON.stringify(json));
  }

  const message = typed.choices?.[0]?.message;
  if (!message) {
    throw new LlmParseError("Missing choices[0].message", JSON.stringify(json).slice(0, 500));
  }

  let content = "";
  if (typeof message.content === "string") {
    content = message.content;
  } else if (Array.isArray(message.content)) {
    content = message.content
      .filter((b): b is { type?: string; text: string } => typeof b?.text === "string")
      .map((b) => b.text)
      .join("\n");
  }

  const toolCalls: LlmToolCall[] = Array.isArray(message.tool_calls)
    ? message.tool_calls
        .filter((tc) => typeof tc?.function?.name === "string")
        .map((tc, index) => ({
          id: tc.id || `call_${index}`,
          name: tc.function!.name!,
          arguments: parseToolArguments(tc.function?.arguments),
        }))
    : [];

  return { content: content.trim(), toolCalls };
}

export function parseAnthropicChatResponse(json: unknown): LlmChatResponse {
  const typed = json as {
    error?: { message?: string };
    content?:
      | string
      | Array<{
          type?: string;
          text?: string;
          id?: string;
          name?: string;
          input?: unknown;
        }>;
  };

  if (typed.error && typeof typed.error.message === "string") {
    throw new LlmParseError(`Upstream error: ${typed.error.message}`, JSON.stringify(json));
  }

  if (typeof typed.content === "string") {
    return { content: typed.content.trim(), toolCalls: [] };
  }

  if (!Array.isArray(typed.content)) {
    throw new LlmParseError(
      "Anthropic response had no content array",
      JSON.stringify(json).slice(0, 500),
    );
  }

  const textParts: string[] = [];
  const toolCalls: LlmToolCall[] = [];

  for (const block of typed.content) {
    if (block?.type === "text" && typeof block.text === "string") {
      textParts.push(block.text);
    } else if (block?.type === "tool_use" && typeof block.name === "string") {
      toolCalls.push({
        id: block.id || `tool_${toolCalls.length}`,
        name: block.name,
        arguments: parseToolArguments(block.input),
      });
    }
  }

  return { content: textParts.join("\n").trim(), toolCalls };
}

export async function callChatWithTools(
  config: LlmClientConfig,
  input: CallChatWithToolsInput,
  fetchImpl: typeof fetch = fetch,
): Promise<LlmChatResponse> {
  const format = config.format ?? "openai";
  const baseUrl = config.baseUrl.replace(/\/$/, "");

  const url = format === "anthropic" ? `${baseUrl}/messages` : `${baseUrl}/chat/completions`;
  const body =
    format === "anthropic"
      ? buildAnthropicChatBody(config, input)
      : buildOpenAiChatBody(config, input);
  const headers: Record<string, string> =
    format === "anthropic"
      ? {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
        }
      : {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apiKey}`,
        };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new LlmTimeoutError();
    throw e;
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429) throw new LlmRateLimitError();
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new LlmHttpError(res.status, text);
  }

  const responseText = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(responseText);
  } catch {
    throw new LlmParseError("Response body is not JSON", responseText.slice(0, 500));
  }

  return format === "anthropic"
    ? parseAnthropicChatResponse(json)
    : parseOpenAiChatResponse(json);
}
