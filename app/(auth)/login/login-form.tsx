"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { signIn } from "@/lib/auth/client";
import { Button, StatefulButton, type ButtonState } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { AUTH_FIELD_CLASSES, AuthCard } from "@/components/auth/auth-card";

/** Messages for errors better-auth appends to the error callback URL after Google sign-in. */
const OAUTH_ERRORS: Record<string, string> = {
  signup_disabled:
    "This Google account is not linked to a Feedwise account. Sign in with email first, or register with an invite code.",
  account_not_linked: "This Google account could not be linked to your Feedwise account.",
};

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.08-1.92 3.27-4.74 3.27-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.11A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.11V7.05H2.18A11 11 0 0 0 1 12c0 1.77.42 3.45 1.18 4.95l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const oauthError = searchParams.get("error");
  const [error, setError] = useState(
    oauthError ? (OAUTH_ERRORS[oauthError] ?? "Google sign-in failed. Please try again.") : "",
  );
  const [state, setState] = useState<ButtonState>("idle");
  const [googlePending, setGooglePending] = useState(false);

  // Same-origin paths only: "//host" and "/\host" are protocol-relative escapes.
  const redirect = searchParams.get("redirect");
  const safeRedirect = redirect && /^\/(?![/\\])/.test(redirect) ? redirect : "/reader";

  // The error state is a brief signal; return the button to idle so it can be retried.
  useEffect(() => {
    if (state !== "error") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setState("loading");
    try {
      // rememberMe: true keeps a persistent cookie (Max-Age = session.expiresIn)
      // instead of a browser-session cookie that disappears when the tab closes.
      const res = await signIn.email({ email, password, rememberMe: true });
      if (res.error) {
        setError(res.error.message ?? "Login failed");
        setState("error");
        return;
      }
      setState("success");
      router.push(safeRedirect);
    } catch {
      setError("Login failed");
      setState("error");
    }
  }

  async function handleGoogle() {
    setError("");
    setGooglePending(true);
    // Redirects to Google; on failure better-auth returns to /login?error=…
    const res = await signIn.social({
      provider: "google",
      callbackURL: safeRedirect,
      errorCallbackURL: "/login",
    });
    if (res?.error) {
      setError(res.error.message ?? "Google sign-in failed. Please try again.");
      setGooglePending(false);
    }
  }

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to Feedwise"
      footer={
        <>
          No account?{" "}
          <Link
            href="/register"
            className="font-medium text-foreground underline underline-offset-2 hover:text-muted-foreground"
          >
            Create one
          </Link>
        </>
      }
    >
      {googleEnabled && (
        <>
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            disabled={googlePending}
            onClick={handleGoogle}
          >
            <GoogleMark />
            {googlePending ? "Redirecting to Google..." : "Continue with Google"}
          </Button>
          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or sign in with email
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          required
          autoFocus
          autoComplete="email"
          leftIcon={<Mail />}
          classNames={AUTH_FIELD_CLASSES}
        />
        <Input
          label="Password"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={setPassword}
          required
          autoComplete="current-password"
          leftIcon={<Lock />}
          rightIcon={
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {showPassword ? <EyeOff /> : <Eye />}
            </button>
          }
          classNames={AUTH_FIELD_CLASSES}
        />
        {error && (
          <p role="alert" className="px-1 text-xs text-destructive">
            {error}
          </p>
        )}
        <StatefulButton
          type="submit"
          state={state}
          loadingText="Signing in..."
          successText="Signed in"
          errorText="Try again"
          icon={<ArrowRight className="size-4" />}
          className="mt-2 w-full"
        >
          Sign in
        </StatefulButton>
      </form>
    </AuthCard>
  );
}
