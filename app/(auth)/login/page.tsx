import { Suspense } from "react";
import { connection } from "next/server";
import { isGoogleLoginEnabled } from "@/lib/auth";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  // Render per request so Google credentials are read at runtime, not baked in at build.
  await connection();
  return (
    <Suspense>
      <LoginForm googleEnabled={isGoogleLoginEnabled()} />
    </Suspense>
  );
}
