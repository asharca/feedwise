import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { applyMobileMutations, MobileMutationsBatchSchema } from "@/lib/mobile/sync";

export const POST = withAuth(async (req, session) => {
  const body = await req.json();
  const { mutations } = MobileMutationsBatchSchema.parse(body);
  const data = await applyMobileMutations(session.user.id, mutations);
  return NextResponse.json({ success: true, data });
});
