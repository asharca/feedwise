"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatefulButton, type ButtonState } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import { AUTH_FIELD_CLASSES as FIELD_CLASSES, AuthCard } from "@/components/auth/auth-card";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<ButtonState>("idle");

  // The error state is a brief signal; return the button to idle so it can be retried.
  useEffect(() => {
    if (state !== "error") return;
    const timer = window.setTimeout(() => setState("idle"), 1800);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    setState("loading");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, code }),
      });
      const data = await res.json();

      if (!data.success) {
        setError(data.error ?? "Registration failed");
        setState("error");
      } else {
        setState("success");
        router.push("/login");
      }
    } catch {
      setError("Registration failed");
      setState("error");
    }
  }

  return (
    <AuthCard
      title="Create account"
      description="Start reading your feeds"
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-foreground underline underline-offset-2 hover:text-muted-foreground"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-3">
        <Input
          label="Name"
          value={name}
          onChange={setName}
          placeholder="Your name"
          autoFocus
          autoComplete="name"
          classNames={FIELD_CLASSES}
        />
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          required
          autoComplete="email"
          classNames={FIELD_CLASSES}
        />
        <Input
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          required
          autoComplete="new-password"
          classNames={FIELD_CLASSES}
        />
        <Input
          label="Confirm password"
          type="password"
          value={confirm}
          onChange={setConfirm}
          required
          autoComplete="new-password"
          error={error === "Passwords do not match"}
          classNames={FIELD_CLASSES}
        />
        <Input
          label="Registration Code"
          value={code}
          onChange={setCode}
          placeholder="Enter code"
          required
          classNames={FIELD_CLASSES}
        />
        {error && (
          <p role="alert" className="px-1 text-xs text-destructive">
            {error}
          </p>
        )}
        <StatefulButton
          type="submit"
          state={state}
          loadingText="Creating account..."
          successText="Account created"
          errorText="Try again"
          icon={<ArrowRight className="size-4" />}
          className="mt-2 w-full"
        >
          Create account
        </StatefulButton>
      </form>
    </AuthCard>
  );
}
