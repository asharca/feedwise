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
  turnInput,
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
/** Speaks the ToolPlane external app contract. */
const server = createServer((req, res) => {
  void (async () => {
    seen.push({
      method: req.method,
      url: req.url,
      user: req.headers["x-toolplane-end-user"],
      body: await json(req),
    });
    if (req.headers.authorization !== "Bearer app-key") return void res.writeHead(401).end("{}");
    const id = /conversations\/([^/]+)/.exec(req.url ?? "")?.[1];
    if (id && missing.has(id))
      return void res
        .writeHead(404, { "content-type": "application/json" })
        .end(JSON.stringify({ error: { code: "conversation_not_found" } }));
    if (req.method === "DELETE") return void res.writeHead(204).end();
    if (req.url === "/conversations")
      return void res.writeHead(201).end(JSON.stringify({ id: "new" }));
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (event: string, data: object) =>
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.write(": ping\n\n");
    send("started", { conversation_id: id, turn_id: "turn-1" });
    send("text", { offset: 0, text: "你好" });
    send("tool", { id: "c1", name: "search_articles", status: "running" });
    send("completed", { status: turnStatus, text: "你好，世界" });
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
const turnBody = () => seen.find((request) => request.url?.endsWith("/turns"))?.body;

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
  const events = await run("alice", "existing");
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
    input: "第二问",
    mcp_tokens: { "mcp-1": "token-of-alice" },
  });
  expect(events.map((event) => event.type)).toEqual(["started", "text", "tool", "done"]);
  expect(events.at(-1)).toEqual({
    type: "done",
    reply: "你好，世界",
    conversationId: "existing",
    ...trace,
  });
  expect(seen.some((request) => request.method === "DELETE")).toBe(false);
});

it("carries the history into a new conversation when the old one is gone", async () => {
  missing.add("gone");
  const events = await run("alice", "gone");
  expect(events.at(-1)).toMatchObject({ type: "done", conversationId: "new" });
  const inputs = seen
    .filter((request) => request.url?.endsWith("/turns"))
    .map((request) => request.body?.input);
  expect(inputs).toEqual(["第二问", turnInput(historyOf(), true)]);
  expect(inputs[1]).toContain("助手：第一答");
});
const historyOf = () => [
  { role: "user" as const, content: "第一问" },
  { role: "assistant" as const, content: "第一答" },
  { role: "user" as const, content: "第二问" },
];

it("removes the conversation of a client that cannot continue it", async () => {
  await run("alice");
  expect(seen.at(-1)).toMatchObject({ method: "DELETE", url: "/conversations/new" });
  seen = [];
  await run("alice", null);
  expect(seen.some((request) => request.method === "DELETE")).toBe(false);
});

it("reports a failed turn without details and keeps a stopped reply", async () => {
  turnStatus = "failed";
  expect((await run("alice", "existing")).at(-1)).toEqual({
    type: "error",
    error: "AI 回复失败，请重试",
  });
  turnStatus = "cancelled";
  expect((await run("alice", "existing")).at(-1)).toMatchObject({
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
      { userId, conversationId: "existing", turnId: "turn-1" },
      undefined,
      deps,
    ))
      events.push(event);
    return events;
  };
  expect((await resume("alice")).at(-1)).toMatchObject({ type: "done", articles: trace.articles });
  seen = [];
  await expect(resume("bob")).rejects.toMatchObject({ code: "turn_not_found" });
  expect(seen).toEqual([]);
});

it("never shows the service's own error to the user", () => {
  expect(toolPlaneErrorMessage(new Error("connect ECONNREFUSED 10.0.0.1"))).toBe(
    "AI 对话服务暂时不可用，请稍后再试",
  );
});

it("drops the oldest messages first when the history is too long", () => {
  const long = "长".repeat(15_000);
  const input = turnInput(
    [
      { role: "user", content: long },
      { role: "assistant", content: `近${long.slice(0, 5_000)}` },
      { role: "user", content: "新问题" },
    ],
    true,
  );
  expect(input.length).toBeLessThanOrEqual(20_000);
  expect(input).toContain("助手：近");
  expect(input).not.toContain("用户：长");
});
