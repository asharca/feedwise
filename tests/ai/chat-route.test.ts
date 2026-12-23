// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(async () => ({ user: { id: "user-1" } })),
}));
vi.mock("@/lib/digest/llm-config", () => ({ getUserLlmConfig: vi.fn() }));
vi.mock("@/lib/db/queries/ai-chats", () => ({
  startReply: vi.fn(),
  saveReplyTurn: vi.fn(),
  settleReply: vi.fn(),
  findReplyByTurn: vi.fn(),
}));
vi.mock("@/lib/ai/chat", () => ({ runAiChat: vi.fn() }));

import { POST } from "@/app/api/ai/chat/route";
import { GET } from "@/app/api/ai/chat/turns/[turnId]/route";
import { runAiChat } from "@/lib/ai/chat";
import { settleReply, startReply } from "@/lib/db/queries/ai-chats";
import { getUserLlmConfig } from "@/lib/digest/llm-config";

const result = {
  reply: "你好",
  articles: [],
  activities: [],
  mutatedDomains: ["feeds" as const],
};
const context = { params: Promise.resolve({}) };
const send = (headers: Record<string, string> = {}, chat: { chatId?: string | null } = {}) =>
  POST(
    new Request("https://feedwise.test/api/ai/chat", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ messages: [{ role: "user", content: "你好" }], ...chat }),
    }),
    context,
  );

beforeEach(() => {
  vi.clearAllMocks();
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
    data: result,
  });
  expect(startReply).not.toHaveBeenCalled();
});

it("streams the same answer when asked for events", async () => {
  const response = await send({ accept: "text/event-stream" });
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const [, data] = /^event: done\ndata: (.*)$/m.exec(await response.text()) ?? [];
  expect(JSON.parse(data)).toEqual(result);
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
  const response = await GET(new Request("https://feedwise.test/api/ai/chat/turns/t1"), {
    params: Promise.resolve({ turnId: "t1" }),
  });
  expect(response.status).toBe(404);
});

const chatId = "186b54ed-491f-4294-82cb-2ff7dcddc92c";
it("answers a stored chat from its own history and stores the reply", async () => {
  const history = [
    { role: "user" as const, content: "之前" },
    { role: "assistant" as const, content: "回答" },
    { role: "user" as const, content: "你好" },
  ];
  vi.mocked(startReply).mockResolvedValue({ chatId, replyId: "r1", conversationId: null, history });
  const text = await (await send({ accept: "text/event-stream" }, { chatId })).text();
  expect(text.startsWith(`event: chat\ndata: {"chatId":"${chatId}"}`)).toBe(true);
  expect(startReply).toHaveBeenCalledWith("user-1", chatId, "你好");
  expect(runAiChat).toHaveBeenCalledWith("user-1", history, expect.anything());
  const { reply: content, ...trace } = result;
  expect(settleReply).toHaveBeenCalledWith("r1", { status: "done", content, trace });

  vi.mocked(runAiChat).mockRejectedValueOnce(new Error("模型超时"));
  expect(await (await send({ accept: "text/event-stream" }, { chatId })).text()).toContain(
    'event: error\ndata: {"error":"模型超时"}',
  );
  expect(settleReply).toHaveBeenLastCalledWith("r1", { status: "error", content: "模型超时" });
});

it("stores the reply although its reader left", async () => {
  vi.mocked(startReply).mockResolvedValue({
    chatId,
    replyId: "r1",
    conversationId: null,
    history: [],
  });
  const model = Promise.withResolvers<typeof result>();
  vi.mocked(runAiChat).mockReturnValueOnce(model.promise);
  const reader = (await send({ accept: "text/event-stream" }, { chatId: null })).body!.getReader();
  await reader.read();
  await reader.cancel();
  model.resolve(result);
  await vi.waitFor(() =>
    expect(settleReply).toHaveBeenCalledWith("r1", expect.objectContaining({ status: "done" })),
  );
});

it("refuses a chat that is not the user's or still has a reply on its way", async () => {
  vi.mocked(startReply).mockResolvedValueOnce("missing").mockResolvedValueOnce("busy");
  expect((await send({}, { chatId })).status).toBe(404);
  expect((await send({}, { chatId })).status).toBe(409);
  expect(runAiChat).not.toHaveBeenCalled();
});
