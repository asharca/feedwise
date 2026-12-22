// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(async () => ({ user: { id: "user-1" } })),
}));
vi.mock("@/lib/digest/llm-config", () => ({ getUserLlmConfig: vi.fn() }));
vi.mock("@/lib/ai/chat", () => ({ runAiChat: vi.fn() }));

import { POST } from "@/app/api/ai/chat/route";
import { GET } from "@/app/api/ai/chat/turns/[turnId]/route";
import { runAiChat } from "@/lib/ai/chat";
import { getUserLlmConfig } from "@/lib/digest/llm-config";

const result = {
  reply: "你好",
  articles: [],
  activities: [],
  mutatedDomains: ["feeds" as const],
};
const context = { params: Promise.resolve({}) };
const send = (headers: Record<string, string> = {}) =>
  POST(
    new Request("https://feedwise.test/api/ai/chat", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ messages: [{ role: "user", content: "你好" }] }),
    }),
    context,
  );

beforeEach(() => {
  for (const name of ["TOOLPLANE_API_URL", "TOOLPLANE_APP_KEY", "TOOLPLANE_MCP_ID"])
    vi.stubEnv(name, "");
  vi.mocked(getUserLlmConfig).mockResolvedValue({ model: "m" } as never);
  vi.mocked(runAiChat).mockResolvedValue(result);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it("keeps the JSON answer of the user's own model key", async () => {
  const response = await send();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    success: true,
    data: { ...result, conversationId: null },
  });
});

it("streams the same answer when asked for events", async () => {
  const response = await send({ accept: "text/event-stream" });
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const [, data] = /^event: done\ndata: (.*)$/m.exec(await response.text()) ?? [];
  expect(JSON.parse(data)).toEqual({ ...result, conversationId: null });
});

it("still asks for a model key, and reports a failed model as 502", async () => {
  vi.mocked(runAiChat).mockRejectedValueOnce(new Error("模型超时"));
  const failed = await send();
  expect(failed.status).toBe(502);
  expect(await failed.json()).toEqual({ success: false, error: "模型超时" });
  vi.mocked(getUserLlmConfig).mockResolvedValueOnce(null);
  expect((await send({ accept: "text/event-stream" })).status).toBe(400);
});

it("has no turn to follow without ToolPlane", async () => {
  const response = await GET(
    new Request("https://feedwise.test/api/ai/chat/turns/t1?conversationId=c1"),
    { params: Promise.resolve({ turnId: "t1" }) },
  );
  expect(response.status).toBe(404);
});
