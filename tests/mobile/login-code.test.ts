// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), stored: new Map<string, string>() }));

vi.mock("@/lib/auth/session", () => ({ getSession: mocks.getSession }));
vi.mock("ioredis", () => ({
  default: class {
    async set(key: string, value: string) {
      mocks.stored.set(key, value);
    }
    async getdel(key: string) {
      const value = mocks.stored.get(key) ?? null;
      mocks.stored.delete(key);
      return value;
    }
  },
}));

import { GET as handoff } from "@/app/api/mobile/auth/handoff/route";
import { POST as exchange } from "@/app/api/mobile/auth/token/route";

const verifier = "v".repeat(43);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const handoffUrl = (codeChallenge: string) =>
  `https://feedwise.example/api/mobile/auth/handoff?callback=feedwise://auth-callback&code_challenge=${codeChallenge}`;
const redeem = (code: string, codeVerifier: string) =>
  exchange(
    new Request("https://feedwise.example/api/mobile/auth/token", {
      method: "POST",
      body: JSON.stringify({ code, codeVerifier }),
    }),
  );

async function login() {
  const res = await handoff(new Request(handoffUrl(challenge)));
  const location = res.headers.get("location")!;
  expect(location).toMatch(/^feedwise:\/\/auth-callback\?code=/);
  expect(location).not.toContain("session-token");
  return new URL(location).searchParams.get("code")!;
}

describe("Android browser login", () => {
  beforeEach(() => {
    mocks.stored.clear();
    mocks.getSession.mockResolvedValue({ session: { token: "session-token" } });
  });

  it("exchanges a code for the session token once", async () => {
    const code = await login();
    const res = await redeem(code, verifier);
    expect(await res.json()).toEqual({ success: true, data: { token: "session-token" } });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await redeem(code, verifier)).status).toBe(400);
  });

  it("refuses an intercepted code and spends it", async () => {
    const code = await login();
    expect((await redeem(code, "x".repeat(43))).status).toBe(400);
    expect((await redeem(code, verifier)).status).toBe(400);
  });

  it("keeps the challenge through the login page", async () => {
    mocks.getSession.mockResolvedValue(null);
    const res = await handoff(new Request(handoffUrl(challenge)));
    const returnTo = new URL(res.headers.get("location")!).searchParams.get("redirect")!;
    expect(new URL(returnTo, "https://feedwise.example").searchParams.get("code_challenge")).toBe(
      challenge,
    );
  });

  it("rejects a malformed challenge", async () => {
    expect((await handoff(new Request(handoffUrl("short")))).status).toBe(400);
  });
});
