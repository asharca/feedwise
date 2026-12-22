import { withAuth } from "@/lib/api/with-auth";
import { autoRuleDto } from "@/lib/interests/dto";
import { getAutoRules } from "@/lib/interests/refresh";

export const GET = withAuth(async (_req, { user }) => {
  const rows = await getAutoRules(user.id);
  return Response.json({ success: true, data: rows.map(autoRuleDto) });
});
