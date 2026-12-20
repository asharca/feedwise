import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/api/with-auth";
import { getMobileSync } from "@/lib/mobile/sync";

const QuerySchema = z.object({
  cursor: z.string().datetime().optional(),
  afterSeq: z
    .string()
    .regex(/^\d+$/)
    .transform((v) => Number(v))
    .refine((v) => Number.isSafeInteger(v) && v >= 0, "Invalid afterSeq")
    .optional(),
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform((v) => Number(v))
    .refine((v) => Number.isSafeInteger(v) && v >= 1 && v <= 200, "Invalid limit")
    .optional(),
});

export const GET = withAuth(async (req, session) => {
  const sp = new URL(req.url).searchParams;
  const parsed = QuerySchema.parse({
    cursor: sp.get("cursor") ?? undefined,
    afterSeq: sp.get("afterSeq") ?? undefined,
    limit: sp.get("limit") ?? undefined,
  });
  const origin = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.BETTER_AUTH_URL ||
    new URL(req.url).origin
  ).replace(/\/+$/, "");

  const data = await getMobileSync(
    session.user.id,
    {
      cursor: parsed.cursor ? new Date(parsed.cursor) : undefined,
      afterSeq: parsed.afterSeq,
      limit: parsed.limit,
    },
    origin,
  );
  return NextResponse.json({ success: true, data });
});
