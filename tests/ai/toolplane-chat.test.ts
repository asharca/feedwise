// @vitest-environment node
import { createServer, type IncomingMessage } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { createToolPlaneClient } from "@/lib/ai/toolplane";
import {
  resumeToolPlaneChat,
  runToolPlaneChat,
  toolPlaneErrorMessage,
  recentMessages,
  type ToolPlaneChatDeps,
} from "@/lib/ai/toolplane-chat";

interface Seen {
  method?: string;
  url?: string;
  user?: unknown;
  body: Record<string, unknown> | null;
}
let seen: Seen[] = [];
let missing: Set<string> = new Set();
let turnStatus = "completed";

async function json(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString() || "null");
}
/** Speaks the part of the OpenAI Responses API that ToolPlane serves. */
const server = createServer((req, res) => {
  void (async () => {
    seen.push({
      method: req.method,
      url: req.url,
      user: req.headers["x-toolplane-end-user"],
      body: await json(req),
    });
    if (req.headers.authorization !== "Bearer app-key") return void res.writeHead(401).end("{}");
    const body = seen.at(-1)?.body;
    const conversation = (body?.conversation as string | undefined) ?? "conv_new";
    if (missing.has(conversation))
      return void res
        .writeHead(404, { "content-type": "application/json" })
        .end(JSON.stringify({ error: { code: "conversation_not_found", message: "gone" } }));
    if (req.method === "DELETE")
      return void res.writeHead(200, { "content-type": "application/json" }).end("{}");
    res.writeHead(200, { "content-type": "text/event-stream" });
    let sequence_number = 0;
    const send = (type: string, data: object) =>
      res.write(
        `event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sequence_number++, ...data })}\n\n`,
      );
    const response = { id: "resp_1", conversation: { id: conversation }, output: [] as object[] };
    const call = { type: "mcp_call", id: "c1", name: "search_articles" };
    res.write(": ping\n\n");
    send("response.created", { response: { ...response, status: "in_progress" } });
    send("response.output_text.delta", { delta: "你好" });
    send("response.output_item.added", { item: { ...call, status: "in_progress" } });
    send("response.output_item.done", { item: { ...call, status: "completed" } });
    send("response.output_text.delta", { delta: "，世界" });
    send(`response.${turnStatus === "cancelled" ? "incomplete" : turnStatus}`, {
      response: {
        ...response,
        status: turnStatus,
        output: [{ type: "message", content: [{ type: "output_text", text: "你好，世界" }] }],
      },
    });
    res.end();
  })();
});

const trace = {
  articles: [{ id: "a1", title: "标题", feedTitle: "源", url: null, summary: "" }],
  activities: [{ name: "search_articles", label: "检索文章", status: "ok" as const }],
  mutatedDomains: ["feeds" as const],
};
const deps = {
  issueTurnToken: vi.fn(async (grant: { userId: string }) => `token-of-${grant.userId}`),
  rememberTurn: vi.fn(async () => undefined),
  findTurnTrace: vi.fn(async (userId: string) => (userId === "alice" ? "trace-1" : null)),
  readTurnTrace: vi.fn(async () => trace),
} satisfies ToolPlaneChatDeps;

const client = (userId: string) =>
  createToolPlaneClient(
    {
      apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      appKey: "app-key",
      mcpId: "mcp-1",
    },
    userId,
  );
async function run(userId: string, conversationId?: string | null) {
  const events: ChatStreamEvent[] = [];
  for await (const event of runToolPlaneChat(
    client(userId),
    "mcp-1",
    {
      userId,
      resource: "https://feedwise.test/api/mcp",
      history: [
        { role: "user", content: "第一问" },
        { role: "assistant", content: "第一答" },
        { role: "user", content: "第二问" },
      ],
      conversationId,
    },
    undefined,
    deps,
  ))
    events.push(event);
  return events;
}
const turnBody = () => seen.find((request) => request.url === "/responses")?.body;

beforeAll(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});
afterAll(() => {
  server.close();
});
beforeEach(() => {
  vi.clearAllMocks();
  seen = [];
  missing = new Set();
  turnStatus = "completed";
});

it("runs as the signed-in user with a token bound to this turn", async () => {
  const events = await run("alice", "conv_1");
  expect(seen.every((request) => request.user === "alice")).toBe(true);
  expect(deps.issueTurnToken).toHaveBeenCalledWith(
    expect.objectContaining({
      userId: "alice",
      resource: "https://feedwise.test/api/mcp",
      chatTurn: expect.any(String),
    }),
    expect.any(Number),
  );
  // ToolPlane holds the earlier messages of a continued conversation.
  expect(turnBody()).toMatchObject({
    input: [{ role: "user", content: "第二问" }],
    conversation: "conv_1",
    background: true,
    tools: [{ type: "mcp", server_label: "mcp-1", authorization: "token-of-alice" }],
  });
  expect(events.slice(0, -1)).toEqual([
    { type: "started", conversationId: "conv_1", turnId: "resp_1" },
    { type: "text", offset: 0, text: "你好" },
    { type: "tool", id: "c1", name: "search_articles", status: "running" },
    { type: "tool", id: "c1", name: "search_articles", status: "completed" },
    { type: "text", offset: 2, text: "，世界" },
  ]);
  expect(events.at(-1)).toEqual({
    type: "done",
    reply: "你好，世界",
    conversationId: "conv_1",
    ...trace,
  });
  expect(seen.some((request) => request.method === "DELETE")).toBe(false);
});

it("carries the history into a new conversation when the old one is gone", async () => {
  missing.add("conv_gone");
  const events = await run("alice", "conv_gone");
  expect(events.at(-1)).toMatchObject({ type: "done", conversationId: "conv_new" });
  expect(seen.map((request) => request.body?.input)).toEqual([
    [{ role: "user", content: "第二问" }],
    [
      { role: "user", content: "第一问" },
      { role: "assistant", content: "第一答" },
      { role: "user", content: "第二问" },
    ],
  ]);
});

it("removes the conversation of a client that cannot continue it", async () => {
  await run("alice");
  expect(seen.at(-1)).toMatchObject({ method: "DELETE", url: "/conversations/conv_new" });
  seen = [];
  await run("alice", null);
  expect(seen.some((request) => request.method === "DELETE")).toBe(false);
});

it("reports a failed turn without details and keeps a stopped reply", async () => {
  turnStatus = "failed";
  expect((await run("alice", "conv_1")).at(-1)).toEqual({
    type: "error",
    error: "AI 回复失败，请重试",
  });
  turnStatus = "cancelled";
  expect((await run("alice", "conv_1")).at(-1)).toMatchObject({
    type: "done",
    reply: "你好，世界",
    stopped: true,
  });
});

it("follows a turn again only for the user who started it", async () => {
  const resume = async (userId: string) => {
    const events: ChatStreamEvent[] = [];
    for await (const event of resumeToolPlaneChat(
      client(userId),
      { userId, turnId: "resp_1" },
      undefined,
      deps,
    ))
      events.push(event);
    return events;
  };
  expect((await resume("alice")).at(-1)).toMatchObject({ type: "done", articles: trace.articles });
  seen = [];
  await expect(resume("bob")).rejects.toThrow("Unknown AI chat turn");
  expect(seen).toEqual([]);
});

it("never shows the service's own error to the user", () => {
  expect(toolPlaneErrorMessage(new Error("connect ECONNREFUSED 10.0.0.1"))).toBe(
    "AI 对话服务暂时不可用，请稍后再试",
  );
});

it("drops the oldest messages first when the history is too long", () => {
  const long = "长".repeat(15_000);
  const kept = recentMessages([
    { role: "user", content: long },
    { role: "assistant", content: `近${long.slice(0, 5_000)}` },
    { role: "user", content: "新问题" },
  ]);
  expect(kept.map((message) => message.content[0])).toEqual(["近", "新"]);
  expect(recentMessages([{ role: "user", content: "长".repeat(20_000) }])).toHaveLength(1);
});
