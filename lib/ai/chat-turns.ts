import IORedis from "ioredis";
import { mergeTraces, type ChatTrace } from "@/lib/ai/chat-trace";

/** Longer than the longest turn, so its tools stay usable and its record readable. */
export const TURN_TTL_SECONDS = 20 * 60;

let redis: IORedis | undefined;
function connection() {
  return (redis ??= new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379"));
}
const traceKey = (trace: string) => `ai-chat:trace:${trace}`;
const turnKey = (userId: string, turnId: string) => `ai-chat:turn:${userId}:${turnId}`;

/** MCP calls of one turn run in parallel; each appends its own entry. */
export async function appendTurnTrace(trace: string, entry: ChatTrace) {
  await connection()
    .multi()
    .rpush(traceKey(trace), JSON.stringify(entry))
    .expire(traceKey(trace), TURN_TTL_SECONDS)
    .exec();
}

export async function readTurnTrace(trace: string): Promise<ChatTrace> {
  const entries = await connection().lrange(traceKey(trace), 0, -1);
  return mergeTraces(entries.map((entry): ChatTrace => JSON.parse(entry)));
}

/** Lets a reconnecting client find the record of the turn it follows. */
export async function rememberTurn(userId: string, turnId: string, trace: string) {
  await connection().set(turnKey(userId, turnId), trace, "EX", TURN_TTL_SECONDS);
}

export function findTurnTrace(userId: string, turnId: string): Promise<string | null> {
  return connection().get(turnKey(userId, turnId));
}
