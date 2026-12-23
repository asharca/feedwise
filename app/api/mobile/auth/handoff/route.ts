import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { createLoginCode } from "@/lib/mobile/login-code";

const ALLOWED_CALLBACK = "feedwise://auth-callback";

function publicOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL;
  if (configured?.trim()) return configured.trim().replace(/\/+$/, "");
  return new URL(req.url).origin;
}

export function isAllowedMobileCallback(callback: string | null): callback is string {
  return callback === ALLOWED_CALLBACK;
}

/**
 * Browser handoff endpoint for the native clients. Reuses the existing web `/login`
 * page (including Google OAuth and email login) and redirects back to the app's custom
 * scheme. iOS receives the bearer session token itself, because only the app that opened
 * an `ASWebAuthenticationSession` sees its callback. Android gives no such guarantee, so
 * a request with a PKCE `code_challenge` receives a code for `/api/mobile/auth/token`.
 */
export async function GET(req: Request): Promise<Response> {
  const params = new URL(req.url).searchParams;
  const callback = params.get("callback");
  if (!isAllowedMobileCallback(callback)) {
    return NextResponse.json({ success: false, error: "Invalid callback URL" }, { status: 400 });
  }
  const codeChallenge = params.get("code_challenge");
  if (codeChallenge !== null && !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return NextResponse.json({ success: false, error: "Invalid code challenge" }, { status: 400 });
  }

  const session = await getSession();
  if (!session?.session?.token) {
    const returnTo =
      `/api/mobile/auth/handoff?callback=${encodeURIComponent(callback)}` +
      (codeChallenge ? `&code_challenge=${codeChallenge}` : "");
    const loginUrl = `${publicOrigin(req)}/login?redirect=${encodeURIComponent(returnTo)}`;
    const res = NextResponse.redirect(loginUrl, 302);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const target = codeChallenge
    ? `${callback}?code=${await createLoginCode(session.session.token, codeChallenge)}`
    : `${callback}#token=${encodeURIComponent(session.session.token)}`;
  const res = NextResponse.redirect(target, 302);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
