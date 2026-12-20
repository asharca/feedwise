import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api/with-auth";
import { isGoogleLoginEnabled } from "@/lib/auth";

export const GET = withAuth(async (_req, session) => {
  return NextResponse.json({
    success: true,
    data: {
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        image: session.user.image ?? null,
      },
      serverVersion: "1",
      features: {
        googleLogin: isGoogleLoginEnabled(),
        hot: true,
        market: true,
      },
    },
  });
});
