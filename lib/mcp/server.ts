import * as queries from "@/lib/db/queries/mcp";
import { getHotBoards, getHotTrending } from "@/lib/hot/boards";
import { createToolServer } from "./tools";

export function createMcpServer(userId: string) {
  return createToolServer(userId, {
    ...queries,
    hotBoards: getHotBoards,
    hotTrending: getHotTrending,
  });
}
