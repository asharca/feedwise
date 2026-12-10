"use client";
// asharca.github.io/ui/components/blocks/auth

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Atom, Eye, EyeOff, Lock, Mail, Mountain } from "lucide-react";
import { Button } from "@/components/motion/button";
import { Input, type InputProps } from "@/components/motion/input";
import { OTPInput } from "@/components/motion/otp-input";
import { EASE_OUT, SPRING_LAYOUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

export type AuthVariant =
  | "landscape-card"
  | "split-showcase"
  | "centered-card"
  | "magic-code"
  | "atlas-centered"
  | "atlas-split";
export type AuthValues = { name: string; email: string; password: string };
export type AuthResult = {
  authenticated: boolean;
  message?: string;
  fieldErrors?: Partial<Record<keyof AuthValues, string>>;
};
export interface AuthPageProps {
  variant?: AuthVariant;
  values?: AuthValues;
  defaultValues?: Partial<AuthValues>;
  onValuesChange?: (values: AuthValues) => void;
  mode?: "signin" | "signup";
  onModeChange?: (mode: "signin" | "signup") => void;
  onPassword?: (values: AuthValues, mode: "signin" | "signup") => Promise<AuthResult>;
  onSocial?: (provider: "google" | "github") => Promise<AuthResult>;
  onApple?: () => Promise<AuthResult>;
  onSendCode?: (email: string) => Promise<void>;
  onVerifyCode?: (email: string, code: string) => Promise<AuthResult>;
  onMagicLink?: (email: string) => Promise<void>;
  resendSeconds?: number;
  brand?: ReactNode;
  /** Genuine host-owned legal destinations; omitted destinations remain plain text. */
  termsHref?: string;
  privacyHref?: string;
  className?: string;
}

/** Original geometric artwork, independent of the public demo's brand assets. */
function AccountMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 44 44" className="size-full">
      <rect x="8" y="8" width="28" height="28" rx="8" fill="currentColor" />
      <rect x="16" y="16" width="12" height="12" rx="3" className="fill-background" />
    </svg>
  );
}

/** Original compact provider glyphs preserve the icon slot without importing brand artwork. */
function AccountProviderMark({
  provider,
  className,
}: {
  provider: "google" | "apple" | "github";
  className?: string;
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={cn("size-4 shrink-0", className)}>
      {provider === "google" ? (
        <>
          <path d="M13 4a6 6 0 0 0-9 0" fill="none" stroke="#ea4335" strokeWidth="2.7" />
          <path d="M4 4a6 6 0 0 0 0 8" fill="none" stroke="#fbbc05" strokeWidth="2.7" />
          <path d="M4 12a6 6 0 0 0 9-1" fill="none" stroke="#34a853" strokeWidth="2.7" />
          <path d="M8 8h6c0 1.3-.3 2.3-1 3" fill="none" stroke="#4285f4" strokeWidth="2.7" />
        </>
      ) : provider === "apple" ? (
        <>
          <path
            d="M8 4C6 2 2 4 2 7c0 4 3 7 4 7l2-1 2 1c2 0 4-4 4-6-2-1-2-3-1-4-2-1-4-1-5 0Z"
            fill="currentColor"
          />
          <path d="M8 3c0-2 2-3 4-3 0 2-2 3-4 3Z" fill="currentColor" />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="m4 5 1-2 2 1h2l2-1 1 2v3c0 2-1 3-3 3v3H7v-3c-2 0-3-1-3-3Z"
            className="fill-background"
          />
        </>
      )}
    </svg>
  );
}

function AccountCredentialField({
  leading,
  trailing,
  error,
  ...props
}: Omit<InputProps, "leftIcon" | "rightIcon" | "error"> & {
  leading: ReactNode;
  trailing?: ReactNode;
  error?: string;
}) {
  const errorId = useId();
  return (
    <div>
      <div
        className={cn(
          "flex h-10 items-center gap-2.5 rounded-full border border-border/70 bg-background px-3.5 transition-colors focus-within:ring-2 focus-within:ring-foreground/30 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground",
          error && "border-destructive",
        )}
      >
        {leading}
        <Input
          {...props}
          className="min-w-0 flex-1"
          error={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          classNames={{ field: "h-10 border-0 ring-0", input: "px-0 text-sm leading-6" }}
        />
        {trailing}
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function AccountArtwork({ kind }: { kind: "map" | "silk" | "tapestry" }) {
  const reduce = useReducedMotion();
  const mapId = useId();
  return (
    <div
      aria-hidden={kind === "silk" ? undefined : true}
      className={cn(
        "relative isolate overflow-hidden",
        kind === "map"
          ? "aspect-[1.78/1] w-full overflow-visible text-muted-foreground"
          : "min-h-60 rounded-3xl",
      )}
    >
      {kind === "map" ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 320"
          preserveAspectRatio="none"
          className="h-full w-full"
        >
          <defs>
            <pattern id={mapId} width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="5" cy="5" r="2" fill="currentColor" opacity=".16" />
            </pattern>
          </defs>
          <path
            d="M60 80 160 35 240 80 195 140 220 180 160 280 125 180 80 140ZM290 75 395 50 520 105 550 175 470 190 425 145 380 170 350 270 300 200 320 135Z"
            fill={`url(#${mapId})`}
          />
          {[
            [150, 95],
            [350, 115],
            [430, 140],
            [190, 185],
          ].map(([cx, cy], i) => (
            <motion.circle
              key={cx}
              cx={cx}
              cy={cy}
              r="5"
              initial={{ r: 5 }}
              className="fill-primary"
              animate={reduce ? undefined : { opacity: [0.4, 1, 0.4], r: [4, 7, 4] }}
              transition={{ duration: 3, delay: i * 0.5, repeat: Infinity }}
            />
          ))}
        </svg>
      ) : kind === "tapestry" ? (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 800"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 size-full"
        >
          <defs>
            <linearGradient id={`${mapId}-forest`} x2="0" y2="1">
              <stop stopColor="#637d62" />
              <stop offset="1" stopColor="#153323" />
            </linearGradient>
          </defs>
          <rect width="600" height="800" fill={`url(#${mapId}-forest)`} />
          <path
            d="M0 160h70v-35h65v35h50v-45h70v65h70v-40h60v45h80v-35h75v30h60v620H0Z"
            fill="#385b3b"
          />
          <path
            d="M0 235h50v-45h45v65h55v-30h45v45h60v-35h80v45h70v-55h65v35h75v-35h55v575H0Z"
            fill="#23452f"
          />
          <path
            d="M305 90h34v110h-20v90h-36v74h-68v86h28v95h78v65h-24v76h-60v114h92V675h52V555h-60v-85h-43v-83h45V276h36V182h-34Z"
            fill="#94c9bc"
          />
          <path
            d="M0 420h80v-50h45v85h55v-25h40v110h-48v100h-80v160H0ZM600 350h-65v-45h-45v90h-50v90h-55v85h50v110h60v120h105Z"
            fill="#173a27"
          />
          <path
            d="M0 590h50v-45h35v80h60v175H0ZM600 560h-55v-55h-35v95h-48v200h138Z"
            fill="#102d21"
          />
        </svg>
      ) : (
        <motion.svg
          aria-hidden="true"
          viewBox="0 0 600 1000"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 size-full"
          animate={reduce ? undefined : { scale: [1, 1.04, 1] }}
          transition={{ duration: 16, repeat: Infinity, ease: EASE_OUT }}
        >
          <defs>
            <linearGradient id={`${mapId}-silk`} x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#071d16" />
              <stop offset=".45" stopColor="#2b5a48" />
              <stop offset="1" stopColor="#0b241c" />
            </linearGradient>
          </defs>
          <rect width="600" height="1000" fill={`url(#${mapId}-silk)`} />
          <ellipse
            cx="400"
            cy="260"
            rx="330"
            ry="480"
            fill="none"
            stroke="#78ad94"
            strokeOpacity=".18"
            strokeWidth="120"
            transform="rotate(30 400 260)"
          />
          <ellipse
            cx="80"
            cy="780"
            rx="300"
            ry="420"
            fill="none"
            stroke="#427d65"
            strokeOpacity=".28"
            strokeWidth="100"
            transform="rotate(25 80 780)"
          />
        </motion.svg>
      )}
      {kind === "silk" && (
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="text-sm font-medium text-white/85">Support, supercharged</p>
          <h2 className="mt-3 max-w-md text-balance text-3xl font-medium leading-tight">
            Turn every customer conversation into a fast, on-brand resolution
          </h2>
        </div>
      )}
    </div>
  );
}

/** Authentication is only confirmed by an explicit host result. No credentials are persisted. */
export function AuthPage({
  variant = "centered-card",
  values: controlled,
  defaultValues,
  onValuesChange,
  mode: controlledMode,
  onModeChange,
  onPassword,
  onSocial,
  onApple,
  onSendCode,
  onVerifyCode,
  onMagicLink,
  resendSeconds = 30,
  brand = "Northstar",
  termsHref,
  privacyHref,
  className,
}: AuthPageProps) {
  const [internal, setInternal] = useState<AuthValues>({
    name: "",
    email: "",
    password: "",
    ...defaultValues,
  });
  const values = controlled ?? internal;
  const [internalMode, setMode] = useState<"signin" | "signup">(
    variant.startsWith("atlas") ? "signup" : "signin",
  );
  const mode = controlledMode ?? internalMode;
  const [show, setShow] = useState(false);
  const [emailOpen, setEmailOpen] = useState(variant !== "landscape-card");
  const [errors, setErrors] = useState<Partial<Record<keyof AuthValues, string>>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [authenticated, setAuthenticated] = useState(false);
  const reduce = useReducedMotion();
  const modeId = useId();
  const magic = variant === "magic-code";
  const atlas = variant.startsWith("atlas");
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  function update(key: keyof AuthValues, value: string) {
    const next = { ...values, [key]: value };
    if (!controlled) setInternal(next);
    onValuesChange?.(next);
    setErrors((old) => ({ ...old, [key]: undefined }));
  }
  function validate(password: boolean) {
    const next: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
      next.email = "Enter a valid email address.";
    if (password && mode === "signup" && !values.name.trim()) next.name = "Enter your name.";
    if (password && values.password.length < (mode === "signup" ? 8 : 1))
      next.password = mode === "signup" ? "Use at least 8 characters." : "Enter your password.";
    setErrors(next);
    return !Object.keys(next).length;
  }
  async function run(action: () => Promise<AuthResult | void>, success?: () => void) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      if (result) {
        setErrors(result.fieldErrors ?? {});
        if (result.authenticated) setAuthenticated(true);
        else setError(result.message ?? "Authentication was not completed.");
      } else success?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to continue. Please try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const emailOnly = atlas && Boolean(onMagicLink);
  const magicFooterError = sentTo ? undefined : error || errors.email;
  const form = (
    <div className={cn("mx-auto w-full", variant !== "landscape-card" && "max-w-sm")}>
      {variant !== "landscape-card" && (
        <div
          role="img"
          aria-label={typeof brand === "string" ? brand : "Account"}
          className={cn(
            "size-11 text-foreground",
            (variant === "centered-card" || magic) && "mx-auto",
            atlas && "size-9",
          )}
        >
          <AccountMark />
        </div>
      )}
      <div
        className={cn(
          variant !== "landscape-card" && "mt-6",
          (variant === "centered-card" || magic) && "mt-4 flex flex-col items-center text-center",
        )}
      >
        {variant === "landscape-card" && (
          <p className="mb-4 text-xs font-medium uppercase text-muted-foreground">
            Your personal workspace
          </p>
        )}
        <h1
          className={cn(
            "text-3xl font-medium",
            variant === "landscape-card" && "max-w-sm text-balance text-4xl tracking-tight",
            atlas && "text-balance tracking-[-0.03em]",
          )}
        >
          {magic ? (
            sentTo ? (
              "Check your inbox"
            ) : (
              <>Sign in to {brand}</>
            )
          ) : atlas ? (
            mode === "signup" ? (
              "Create your free account"
            ) : (
              "Welcome back"
            )
          ) : variant === "landscape-card" ? (
            "Back to your own pace."
          ) : variant === "split-showcase" ? (
            mode === "signin" ? (
              "Sign in"
            ) : (
              "Create an account"
            )
          ) : mode === "signup" ? (
            "Create an account"
          ) : (
            "Welcome back"
          )}
        </h1>
        <p
          className={cn(
            "mt-2 text-sm leading-5 text-muted-foreground",
            (variant === "centered-card" || magic) && "mt-1.5",
            (variant === "landscape-card" || atlas) && "leading-6",
            variant === "landscape-card" && "mt-4 max-w-sm",
            magic && "text-pretty",
            atlas && "max-w-xs text-pretty",
          )}
        >
          {magic ? (
            "Enter your email and we'll send a six-digit code — no password needed."
          ) : atlas ? (
            "Save your work, collaborate with your team, and pick up anywhere."
          ) : variant === "landscape-card" ? (
            "Your projects, saved notes, and next steps. All right where you left them."
          ) : variant === "centered-card" ? (
            <>Sign in to continue to {brand}.</>
          ) : (
            "Welcome back. Let's get you in."
          )}
        </p>
      </div>
      {variant === "centered-card" && (
        <fieldset
          className="m-0 mt-6 flex w-fit min-w-0 gap-1 rounded-full border border-border bg-muted/60 p-1"
          aria-label="Account mode"
        >
          {(["signin", "signup"] as const).map((m) => (
            <Button
              key={m}
              variant="ghost"
              className={cn("relative isolate h-8 px-6", mode === m && "text-foreground")}
              disabled={busy}
              aria-pressed={mode === m}
              onClick={() => {
                if (controlledMode === undefined) setMode(m);
                onModeChange?.(m);
                setError("");
                setErrors({});
              }}
            >
              {mode === m && (
                <motion.span
                  layoutId={reduce ? undefined : modeId}
                  className="absolute inset-0 -z-10 rounded-full bg-background"
                  transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                />
              )}
              <span>{m === "signin" ? "Sign in" : "Sign up"}</span>
            </Button>
          ))}
        </fieldset>
      )}
      {!magic && (onSocial || onApple) && (
        <>
          <div
            className={cn(
              "mt-7 grid gap-2.5",
              variant !== "landscape-card" && "grid-cols-2",
              variant === "centered-card" && "mt-6",
              variant === "landscape-card" && "mt-8 gap-3",
            )}
          >
            <Button
              variant="outline"
              className={cn("relative h-10 rounded-full hover:bg-muted", atlas && "h-9")}
              disabled={busy || !onSocial}
              onClick={() => onSocial && run(() => onSocial("google"))}
            >
              <AccountProviderMark
                provider="google"
                className={variant === "landscape-card" ? "absolute left-4" : undefined}
              />
              {variant === "landscape-card" ? "Sign in with Google" : "Google"}
            </Button>
            {variant === "landscape-card" && onApple && (
              <Button
                variant="outline"
                className="relative h-10 rounded-full hover:bg-muted"
                disabled={busy}
                onClick={() => run(onApple)}
              >
                <AccountProviderMark provider="apple" className="absolute left-4" />
                Sign in with Apple
              </Button>
            )}
            <Button
              variant="outline"
              className={cn("relative h-10 rounded-full hover:bg-muted", atlas && "h-9")}
              disabled={busy || !onSocial}
              onClick={() => onSocial && run(() => onSocial("github"))}
            >
              <AccountProviderMark
                provider="github"
                className={variant === "landscape-card" ? "absolute left-4" : undefined}
              />
              {variant === "landscape-card" ? "Sign in with GitHub" : "GitHub"}
            </Button>
          </div>
          <div
            className={cn(
              "my-6 flex items-center gap-3 text-xs text-muted-foreground",
              (variant === "landscape-card" || atlas) && "my-5",
              !atlas && variant !== "landscape-card" && "mb-4",
            )}
          >
            <span className="h-px flex-1 bg-border" />
            {variant === "landscape-card"
              ? "or keep it simple"
              : variant === "centered-card"
                ? "or continue with email"
                : "or"}
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      {!emailOpen && (
        <Button className="relative h-10 w-full rounded-full" onClick={() => setEmailOpen(true)}>
          <Mail className="absolute left-4 size-4" />
          Sign in with email
        </Button>
      )}
      {!emailOpen && error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <form
        noValidate
        hidden={!emailOpen}
        className={cn(magic && "mt-6 flex flex-col gap-3", !emailOpen && "hidden")}
        onSubmit={(event) => {
          event.preventDefault();
          if (magic && sentTo) {
            if (code.length !== 6) {
              setError("Enter all six digits.");
              return;
            }
            if (onVerifyCode) void run(() => onVerifyCode(sentTo, code));
          } else if (validate(!magic && !emailOnly)) {
            if (magic && onSendCode)
              void run(
                () => onSendCode(values.email),
                () => {
                  setSentTo(values.email);
                  setCooldown(resendSeconds);
                },
              );
            else if (emailOnly && onMagicLink)
              void run(
                () => onMagicLink(values.email),
                () => setNotice("Check your inbox for the sign-in link."),
              );
            else if (onPassword) void run(() => onPassword(values, mode));
          }
        }}
      >
        <motion.div
          key={magic ? (sentTo ? "code" : "email") : mode}
          className="space-y-3"
          initial={reduce ? false : { opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
        >
          {magic && sentTo ? (
            <>
              <p className="rounded-2xl bg-muted p-4 text-sm">
                Code sent to {sentTo.replace(/^(.{2}).*(@.*)$/, "$1•••$2")}
              </p>
              <OTPInput
                value={code}
                onChange={setCode}
                disabled={busy}
                autoFocus
                label="Six-digit code"
                status={error ? "error" : "idle"}
                errorMessage={error}
              />
              <div className="flex justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setSentTo("");
                    setCode("");
                    setError("");
                  }}
                >
                  Change email
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || cooldown > 0 || !onSendCode}
                  onClick={() =>
                    onSendCode &&
                    run(
                      () => onSendCode(sentTo),
                      () => {
                        setCooldown(resendSeconds);
                        setNotice("A new code was sent.");
                      },
                    )
                  }
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </Button>
              </div>
            </>
          ) : (
            <>
              {!magic && !emailOnly && mode === "signup" && (
                <Input
                  label="Full name"
                  autoComplete="name"
                  value={values.name}
                  onChange={(v) => update("name", v)}
                  error={errors.name}
                  disabled={busy}
                  classNames={{ field: "h-10", input: "text-sm" }}
                />
              )}
              {magic || atlas ? (
                <Input
                  aria-label="Email address"
                  placeholder={atlas ? "Email address" : "you@company.com"}
                  type="email"
                  autoComplete="email"
                  leftIcon={<Mail />}
                  value={values.email}
                  onChange={(v) => update("email", v)}
                  error={Boolean(errors.email)}
                  disabled={busy}
                  classNames={{ field: "h-10", input: "text-sm" }}
                />
              ) : (
                <AccountCredentialField
                  aria-label="Email address"
                  placeholder="you@company.com"
                  type="email"
                  autoComplete="email"
                  leading={<Mail />}
                  value={values.email}
                  onChange={(v) => update("email", v)}
                  error={errors.email}
                  disabled={busy}
                />
              )}
              {!magic && !emailOnly && (
                <AccountCredentialField
                  aria-label="Password"
                  placeholder="Password"
                  type={show ? "text" : "password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  leading={<Lock />}
                  trailing={
                    <button
                      type="button"
                      className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
                      aria-label={show ? "Hide password" : "Show password"}
                      aria-pressed={show}
                      disabled={busy}
                      onClick={() => setShow(!show)}
                    >
                      {show ? <EyeOff /> : <Eye />}
                    </button>
                  }
                  value={values.password}
                  onChange={(v) => update("password", v)}
                  error={errors.password}
                  disabled={busy}
                />
              )}
            </>
          )}
        </motion.div>
        {!magic && (
          <div className={cn(atlas ? "min-h-5 pt-1.5" : error || notice ? "mt-3" : "hidden")}>
            {(error || (atlas && errors.email)) && (
              <p role="alert" className="text-xs text-destructive">
                {error || errors.email}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sm text-muted-foreground">
                {notice}
              </p>
            )}
          </div>
        )}
        {variant === "centered-card" && (
          <div className="flex h-7 justify-end pt-2">
            {onMagicLink && !sentTo && (
              <Button
                variant="ghost"
                className="h-4 p-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground"
                disabled={busy}
                onClick={() =>
                  validate(false) &&
                  run(
                    () => onMagicLink(values.email),
                    () => setNotice("Check your inbox for the sign-in link."),
                  )
                }
              >
                Forgot password?
              </Button>
            )}
          </div>
        )}
        <Button
          type="submit"
          className={cn(
            "h-9 w-full rounded-full text-base",
            !magic && !atlas && "mt-4",
            atlas && "text-sm",
          )}
          disabled={
            busy ||
            (magic
              ? sentTo
                ? !onVerifyCode
                : !onSendCode
              : emailOnly
                ? !onMagicLink
                : !onPassword)
          }
        >
          {busy ? (
            "Please wait…"
          ) : magic ? (
            sentTo ? (
              "Verify code"
            ) : (
              <span className="inline-block">
                Continue
                <ArrowRight className="size-4" />
              </span>
            )
          ) : emailOnly ? (
            "Continue with email"
          ) : mode === "signup" ? (
            "Create account"
          ) : (
            "Sign in"
          )}
        </Button>
        {magic && (
          <p
            role={magicFooterError ? "alert" : notice ? "status" : undefined}
            aria-hidden={!magicFooterError && !notice ? true : undefined}
            className={cn(
              "min-h-4 text-center text-xs",
              magicFooterError ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {magicFooterError || notice || "\u00a0"}
          </p>
        )}
      </form>
      {(variant === "split-showcase" || atlas) && (
        <p className={cn("mt-2 text-sm text-muted-foreground", atlas && "mt-4")}>
          {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
          <button
            type="button"
            disabled={busy}
            className={cn(
              "rounded-full font-medium text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              atlas && "inline-block min-h-10 no-underline underline-offset-4 hover:underline",
            )}
            onClick={() => {
              const next = mode === "signin" ? "signup" : "signin";
              if (controlledMode === undefined) setMode(next);
              onModeChange?.(next);
              setErrors({});
              setError("");
            }}
          >
            {mode === "signin" ? "Create an account" : "Sign in"}
          </button>
        </p>
      )}
      {(variant === "landscape-card" || variant === "centered-card") && (
        <p
          className={cn(
            "text-center text-xs leading-5 text-muted-foreground/80",
            variant === "landscape-card" &&
              "mt-7 border-t border-border pt-5 text-muted-foreground",
          )}
        >
          {variant === "landscape-card"
            ? "By continuing, you agree to our "
            : "By continuing you agree to our "}
          {termsHref ? (
            <a
              href={termsHref}
              className="rounded-sm text-foreground underline underline-offset-2 hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              {variant === "landscape-card" ? "Terms of Service" : "Terms"}
            </a>
          ) : variant === "landscape-card" ? (
            "Terms of Service"
          ) : (
            "Terms"
          )}
          {variant === "landscape-card" ? " and acknowledge our " : " and "}
          {privacyHref ? (
            <a
              href={privacyHref}
              className="rounded-sm text-foreground underline underline-offset-2 hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              Privacy Policy
            </a>
          ) : (
            "Privacy Policy"
          )}
          .
        </p>
      )}
    </div>
  );
  if (authenticated)
    return (
      <motion.section
        initial={reduce ? false : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className={cn("rounded-3xl border border-border bg-card p-12 text-center", className)}
      >
        <h1 className="text-2xl font-semibold">You’re signed in</h1>
        <p className="mt-2 text-muted-foreground">Your account provider confirmed your identity.</p>
      </motion.section>
    );
  return (
    <section
      data-auth-variant={variant}
      aria-busy={busy}
      className={cn(
        "relative w-full overflow-hidden bg-background text-foreground",
        variant === "landscape-card" ? "px-4 py-10 sm:px-8" : "min-h-screen",
        className,
      )}
    >
      {variant === "atlas-centered" ? (
        <div className="relative flex min-h-screen items-start justify-center px-6 pt-16 sm:px-10 sm:pt-20">
          <div className="pointer-events-none absolute bottom-[-18%] left-[-30%] flex w-[125%] justify-center [mask-image:linear-gradient(to_bottom,transparent_0%,transparent_44%,black_74%)]">
            <AccountArtwork kind="map" />
          </div>
          <div className="relative z-10 w-full max-w-sm">{form}</div>
        </div>
      ) : variant === "centered-card" || magic ? (
        <div className="grid min-h-screen place-items-center px-4 py-16">
          <div className="w-full max-w-md rounded-3xl border border-border p-7 backdrop-blur-xl sm:p-8">
            {form}
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "grid",
            variant === "landscape-card"
              ? "mx-auto max-w-5xl overflow-hidden rounded-3xl border border-border p-2 md:grid-cols-2"
              : atlas
                ? "min-h-screen lg:grid-cols-[1.08fr_0.92fr]"
                : "min-h-screen lg:grid-cols-2",
          )}
        >
          <div
            className={cn(
              variant === "landscape-card"
                ? "flex items-center px-5 py-8 sm:p-10 md:px-12 md:py-10"
                : atlas
                  ? "flex items-center justify-center px-6 py-16 sm:px-10 lg:px-14"
                  : "flex items-center justify-center p-6 sm:p-12",
              variant === "landscape-card" && "order-2",
            )}
          >
            {form}
          </div>
          <div
            className={cn(
              "relative [&>div]:rounded-none",
              !atlas && "[&>div]:h-full",
              variant === "landscape-card"
                ? "order-1 h-60 overflow-hidden rounded-2xl sm:h-72 md:h-auto md:min-h-[38rem]"
                : atlas
                  ? "h-56 overflow-hidden border-t border-border bg-gradient-to-br from-[#285b9c] via-[#4378e8] to-[#9ac3df] [&>div]:absolute [&>div]:inset-x-[-5%] [&>div]:top-1/2 [&>div]:w-[110%] [&>div]:-translate-y-1/2 [&_svg]:text-white [&_pattern_circle]:opacity-80 [&_svg>circle]:fill-white lg:h-auto lg:min-h-screen lg:border-t-0 lg:[&>div]:inset-x-[-18%] lg:[&>div]:w-[136%]"
                  : "hidden min-h-[620px] lg:block",
            )}
          >
            <AccountArtwork
              kind={atlas ? "map" : variant === "landscape-card" ? "tapestry" : "silk"}
            />
            {variant === "landscape-card" && (
              <>
                <span className="absolute left-5 top-5 inline-flex items-center gap-2 rounded-full border border-border bg-background/95 px-3 py-2 text-sm font-medium backdrop-blur-md">
                  <Mountain className="size-4" />
                  {brand}
                </span>
                <div aria-hidden="true" className="absolute inset-0 grid place-items-center">
                  <div className="grid size-20 place-items-center rounded-full border border-border bg-background/90 text-foreground backdrop-blur-sm">
                    <Atom className="size-14" />
                  </div>
                </div>
              </>
            )}
            {variant === "atlas-split" && (
              <p className="absolute bottom-8 left-8 hidden rounded-full border border-border/60 bg-background/80 px-4 py-2 text-sm font-medium text-foreground backdrop-blur-sm lg:block">
                One account. Every workspace.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
