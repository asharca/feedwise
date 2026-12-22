import * as queries from "@/lib/db/queries/mcp";
import type { ChatTrace } from "@/lib/ai/chat-trace";
import { searchRsshubRoutes } from "@/lib/feeds/rsshub";
import { subscribeReachableFeed } from "@/lib/feeds/subscribe";
import { getHotBoards, getHotTrending } from "@/lib/hot/boards";
import { createToolServer } from "./tools";

export function createMcpServer(userId: string, onTrace?: (trace: ChatTrace) => Promise<void>) {
  return createToolServer(
    userId,
    {
      ...queries,
      subscribeFeed: subscribeReachableFeed,
      rsshubRoutes: searchRsshubRoutes,
      hotBoards: getHotBoards,
      hotTrending: getHotTrending,
    },
    onTrace,
  );
}
