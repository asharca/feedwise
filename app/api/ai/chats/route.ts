import { withAuth } from "@/lib/api/with-auth";
import { listChats } from "@/lib/db/queries/ai-chats";

export const GET = withAuth(async (_req, { user }) =>
  Response.json({ success: true, data: await listChats(user.id) }),
);
