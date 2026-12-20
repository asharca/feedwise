import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";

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
 * Browser handoff endpoint for native iOS `ASWebAuthenticationSession`.
 * Reuses the existing web `/login` page (including Google OAuth and email login)
 * and redirects back to the app custom scheme with the signed bearer session token.
 */
export async function GET(req: Request): Promise<Response> {
  const callback = new URL(req.url).searchParams.get("callback");
  if (!isAllowedMobileCallback(callback)) {
    return NextResponse.json({ success: false, error: "Invalid callback URL" }, { status: 400 });
  }

  const session = await getSession();
  if (!session?.session?.token) {
    const returnTo = `/api/mobile/auth/handoff?callback=${encodeURIComponent(callback)}`;
    const loginUrl = `${publicOrigin(req)}/login?redirect=${encodeURIComponent(returnTo)}`;
    const res = NextResponse.redirect(loginUrl, 302);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  const target = `${callback}#token=${encodeURIComponent(session.session.token)}`;
  const res = NextResponse.redirect(target, 302);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
