// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { streamAiChat } from "@/lib/query/ai-chat";

const request = { chatId: null, question: "你好" };
const frame = (event: string, data: object) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const started = frame("started", { conversationId: "c/1", turnId: "t1" });
const done = frame("done", {
  reply: "你好，世界",
  articles: [],
  activities: [],
  mutatedDomains: [],
});
/** One response body in awkward chunks; it may break before the end. */
function reply(content: string, broken = false) {
  const bytes = new TextEncoder().encode(content);
  let at = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        if (at < bytes.length) controller.enqueue(bytes.slice(at, (at += 7)));
        else if (broken) controller.error(new TypeError("network error"));
        else controller.close();
      },
    }),
  );
}
async function run(delays?: number[]) {
  const events: ChatStreamEvent[] = [];
  await streamAiChat(request, new AbortController().signal, (event) => events.push(event), delays);
  return events;
}
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => {
  fetchMock.mockReset();
});

it("follows the same turn again after the connection drops", async () => {
  fetchMock
    .mockResolvedValueOnce(reply(started + frame("text", { offset: 0, text: "你好" }), true))
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(reply(started + done));
  const events = await run([0, 0]);
  expect(events.at(-1)).toMatchObject({ type: "done", reply: "你好，世界" });
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    "/api/ai/chat",
    "/api/ai/chat/turns/t1",
    "/api/ai/chat/turns/t1",
  ]);
});

it("keeps following while a proxy answers for a restarting server, but not when refused", async () => {
  fetchMock
    .mockResolvedValueOnce(reply(started, true))
    .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
    .mockResolvedValueOnce(reply(started + done));
  expect((await run([0, 0])).at(-1)).toMatchObject({ type: "done" });
  fetchMock.mockReset();
  fetchMock
    .mockResolvedValueOnce(reply(started, true))
    .mockResolvedValueOnce(Response.json({ success: false, error: "对话不存在" }, { status: 404 }));
  await expect(run([0, 0])).rejects.toThrow("对话不存在");
});

it("gives up on a turn whose replays bring nothing new", async () => {
  fetchMock.mockImplementation(async () =>
    reply(started + frame("text", { offset: 0, text: "你好" }), true),
  );
  await expect(run([0, 0])).rejects.toThrow("连接已断开");
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("never sends the message again when the turn did not start", async () => {
  fetchMock.mockRejectedValueOnce(new TypeError("offline"));
  await expect(run([0])).rejects.toThrow("offline");
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("gives up after the last retry and reports a refusal at once", async () => {
  fetchMock.mockResolvedValueOnce(reply(started, true)).mockRejectedValue(new TypeError("offline"));
  await expect(run([0, 0])).rejects.toThrow("连接已断开");
  expect(fetchMock).toHaveBeenCalledTimes(3);
  fetchMock.mockReset();
  fetchMock.mockResolvedValueOnce(
    Response.json({ success: false, error: "尚未配置 AI 模型" }, { status: 400 }),
  );
  await expect(run([0])).rejects.toThrow("尚未配置 AI 模型");
});
