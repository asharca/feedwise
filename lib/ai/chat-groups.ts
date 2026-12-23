import type { AiChatSummary } from "@/lib/query/ai-chat";

/** Group chats, newest first, by the reader's own calendar days. */
export function groupChatsByDay(chats: AiChatSummary[], now: Date) {
  const daysAgo = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).getTime();
  const groups = [
    { label: "今天", since: daysAgo(0), chats: [] as AiChatSummary[] },
    { label: "昨天", since: daysAgo(1), chats: [] as AiChatSummary[] },
    { label: "近 7 天", since: daysAgo(7), chats: [] as AiChatSummary[] },
    { label: "更早", since: -Infinity, chats: [] as AiChatSummary[] },
  ];
  for (const chat of chats) {
    const at = new Date(chat.updatedAt).getTime();
    groups.find((group) => at >= group.since)?.chats.push(chat);
  }
  return groups.filter((group) => group.chats.length > 0);
}
