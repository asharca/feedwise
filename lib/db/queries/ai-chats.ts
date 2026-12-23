import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { ChatTrace } from "@/lib/ai/chat-trace";
import { db } from "@/lib/db";
import { aiChatMessages, aiChats } from "@/lib/db/schema";

const MAX_LISTED_CHATS = 100;
const MAX_HISTORY_MESSAGES = 20;

/** Longer than any turn runs: by then whatever was writing the reply is gone. */
const abandoned = sql<boolean>`${aiChatMessages.createdAt} < now() - interval '20 minutes'`;

export function listChats(userId: string) {
  return db
    .select({ id: aiChats.id, title: aiChats.title, updatedAt: aiChats.updatedAt })
    .from(aiChats)
    .where(eq(aiChats.userId, userId))
    .orderBy(desc(aiChats.updatedAt))
    .limit(MAX_LISTED_CHATS);
}

export async function getChat(userId: string, id: string) {
  const [chat] = await db
    .select({ id: aiChats.id, title: aiChats.title })
    .from(aiChats)
    .where(and(eq(aiChats.id, id), eq(aiChats.userId, userId)));
  if (!chat) return null;
  const messages = await db
    .select({
      id: aiChatMessages.id,
      role: aiChatMessages.role,
      status: aiChatMessages.status,
      content: aiChatMessages.content,
      trace: aiChatMessages.trace,
      turnId: aiChatMessages.turnId,
      abandoned,
    })
    .from(aiChatMessages)
    .where(eq(aiChatMessages.chatId, id))
    .orderBy(aiChatMessages.seq);
  return { ...chat, messages };
}

export interface StartedReply {
  chatId: string;
  replyId: string;
  conversationId: string | null;
  history: { role: "user" | "assistant"; content: string }[];
}

/**
 * Store a question with its pending reply. A null `chatId` starts a chat. Asking
 * again right after a failed reply replaces the failed attempt.
 */
export function startReply(
  userId: string,
  chatId: string | null,
  question: string,
): Promise<StartedReply | "missing" | "busy"> {
  return db.transaction(async (tx) => {
    const [chat] = chatId
      ? await tx
          .update(aiChats)
          .set({ updatedAt: sql`now()` })
          .where(and(eq(aiChats.id, chatId), eq(aiChats.userId, userId)))
          .returning()
      : await tx
          .insert(aiChats)
          .values({ userId, title: question.replace(/\s+/g, " ").slice(0, 60) })
          .returning();
    if (!chat) return "missing";

    const recent = await tx
      .select({
        id: aiChatMessages.id,
        role: aiChatMessages.role,
        status: aiChatMessages.status,
        content: aiChatMessages.content,
        abandoned,
      })
      .from(aiChatMessages)
      .where(eq(aiChatMessages.chatId, chat.id))
      .orderBy(desc(aiChatMessages.seq))
      .limit(MAX_HISTORY_MESSAGES);
    const [last, asked] = recent;
    if (last?.status === "pending" && !last.abandoned) return "busy";
    if (last && last.status !== "done" && asked?.content === question) {
      await tx.delete(aiChatMessages).where(inArray(aiChatMessages.id, [last.id, asked.id]));
      recent.splice(0, 2);
    } else if (last?.status === "pending") {
      await tx
        .update(aiChatMessages)
        .set({ status: "error", content: "回复中断" })
        .where(eq(aiChatMessages.id, last.id));
    }

    const [, reply] = await tx
      .insert(aiChatMessages)
      .values([
        { chatId: chat.id, role: "user", status: "done", content: question },
        { chatId: chat.id, role: "assistant", status: "pending", content: "" },
      ])
      .returning({ id: aiChatMessages.id });
    const earlier = recent
      .filter((message) => message.status === "done")
      .map(({ role, content }) => ({ role, content }))
      .reverse();
    return {
      chatId: chat.id,
      replyId: reply.id,
      conversationId: chat.conversationId,
      history: [...earlier, { role: "user", content: question }],
    };
  });
}

/** From here on the reply can be followed again, by any of the user's devices. */
export async function saveReplyTurn(
  reply: { chatId: string; replyId: string },
  turnId: string,
  conversationId: string,
) {
  await db.transaction(async (tx) => {
    await tx.update(aiChats).set({ conversationId }).where(eq(aiChats.id, reply.chatId));
    await tx.update(aiChatMessages).set({ turnId }).where(eq(aiChatMessages.id, reply.replyId));
  });
}

/** The first observer to see the end stores it; later ones change nothing. */
export async function settleReply(
  replyId: string,
  result: { status: "done" | "error"; content: string; trace?: ChatTrace },
) {
  await db
    .update(aiChatMessages)
    .set(result)
    .where(and(eq(aiChatMessages.id, replyId), eq(aiChatMessages.status, "pending")));
}

export async function findReplyByTurn(userId: string, turnId: string) {
  const [reply] = await db
    .select({ replyId: aiChatMessages.id, chatId: aiChatMessages.chatId })
    .from(aiChatMessages)
    .innerJoin(aiChats, eq(aiChats.id, aiChatMessages.chatId))
    .where(and(eq(aiChatMessages.turnId, turnId), eq(aiChats.userId, userId)));
  return reply ?? null;
}

export async function deleteChat(userId: string, id: string) {
  const [chat] = await db
    .delete(aiChats)
    .where(and(eq(aiChats.id, id), eq(aiChats.userId, userId)))
    .returning({ conversationId: aiChats.conversationId });
  return chat ?? null;
}
