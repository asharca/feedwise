import { expect, it } from "vitest";
import { groupChatsByDay } from "@/lib/ai/chat-groups";

it("groups by calendar day rather than by elapsed hours", () => {
  const now = new Date(2026, 5, 15, 1, 0);
  const at = (day: number, hour: number) => ({
    id: `${day}-${hour}`,
    title: "",
    updatedAt: new Date(2026, 5, day, hour).toISOString(),
  });
  const groups = groupChatsByDay([at(15, 0), at(14, 23), at(14, 0), at(8, 0), at(7, 23)], now);
  expect(groups.map(({ label, chats }) => [label, chats.map((chat) => chat.id)])).toEqual([
    ["今天", ["15-0"]],
    ["昨天", ["14-23", "14-0"]],
    ["近 7 天", ["8-0"]],
    ["更早", ["7-23"]],
  ]);
});
