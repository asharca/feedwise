import { NextResponse } from "next/server";
import { z } from "zod";
import { redeemLoginCode } from "@/lib/mobile/login-code";

const ExchangeSchema = z.object({
  code: z.string().min(1).max(256),
  codeVerifier: z.string().min(43).max(128),
});

/** Exchanges the code from the browser handoff for the bearer session token. */
export async function POST(req: Request): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const parsed = ExchangeSchema.safeParse(await req.json().catch(() => null));
  const token = parsed.success
    ? await redeemLoginCode(parsed.data.code, parsed.data.codeVerifier)
    : null;
  if (!token) {
    return NextResponse.json(
      { success: false, error: "登录凭据无效或已过期，请重新登录" },
      { status: 400, headers },
    );
  }
  return NextResponse.json({ success: true, data: { token } }, { headers });
}
