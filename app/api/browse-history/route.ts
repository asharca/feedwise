import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { recordVisit } from "@/lib/db/queries/interests";

const visitSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("hotEvent"), key: z.uuid() }),
  z.strictObject({ kind: z.literal("marketAsset"), key: z.string().min(1).max(80) }),
]);

export const POST = withAuth(async (req, { user }) => {
  const { kind, key } = visitSchema.parse(await req.json().catch(() => null));
  if (!(await recordVisit(user.id, kind, key)))
    return Response.json({ success: false, error: "页面不存在" }, { status: 404 });
  return Response.json({ success: true });
});
