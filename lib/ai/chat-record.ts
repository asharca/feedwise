import type { ChatStreamEvent } from "@/lib/ai/chat-events";
import { saveReplyTurn, settleReply } from "@/lib/db/queries/ai-chats";

export interface ReplyRecord {
  chatId: string;
  replyId: string;
}

/**
 * Store a reply as its events pass through. Events that stop without a final one
 * leave it pending: the turn still runs and is stored when it is followed again.
 */
export async function* recordReply(
  events: AsyncIterable<ChatStreamEvent>,
  reply: ReplyRecord,
  describeError: (error: unknown) => string,
): AsyncGenerator<ChatStreamEvent> {
  yield { type: "chat", chatId: reply.chatId };
  try {
    for await (const event of events) {
      if (event.type === "started") await saveReplyTurn(reply, event.turnId, event.conversationId);
      else if (event.type === "done") {
        const { articles, activities, mutatedDomains } = event;
        await settleReply(reply.replyId, {
          status: "done",
          content: event.reply,
          trace: { articles, activities, mutatedDomains },
        });
      } else if (event.type === "error")
        await settleReply(reply.replyId, { status: "error", content: event.error });
      yield event;
    }
  } catch (cause) {
    const error = describeError(cause);
    await settleReply(reply.replyId, { status: "error", content: error });
    yield { type: "error", error };
  }
}
