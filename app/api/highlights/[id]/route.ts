import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { removeHighlight } from "@/lib/db/queries/highlights";

export const DELETE = withAuth(async (_req, { user }, ctx) => {
  const id = z.uuid().parse((await ctx.params).id);
  if (!(await removeHighlight(user.id, id)))
    return Response.json({ success: false, error: "片段不存在" }, { status: 404 });
  return Response.json({ success: true, data: true });
});
